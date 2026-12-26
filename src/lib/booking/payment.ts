import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { after } from "next/server";
import type Stripe from "stripe";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, type Booking, type Property } from "@/db/schema";
import { getChannelAdapter, type ChannelSyncAdapter } from "@/lib/channel-sync";
import { notifySyncFailure, refreshChannelDays, writeSyncLog } from "@/lib/channel-sync/service";
import { ChannelSyncError } from "@/lib/channel-sync/types";
import { addDays, eachNight } from "@/lib/dates";
import { sendBookingNotCompleted } from "@/lib/email/notifications";
import { getPropertyById } from "@/lib/properties";
import { getStripe } from "@/lib/stripe";
import { cancelInChannel, channelPayload, mayExistInChannel } from "./channel";
import { runPostConfirmation } from "./post-confirm";
import {
  CONFLICT_CANCELLATION_REASON,
  CONFLICT_RELEASED_REASON,
  confirmBookingPayment,
  ensureInventoryRows,
  getBookingById,
  NOT_COMPLETED_REASON,
} from "./service";

export type PaymentState =
  | "confirmed"
  | "processing"
  | "requires_payment"
  /** 他の予約と重なって不成立（返金または請求なし） */
  | "conflict"
  /** 予約システムに登録できず不成立（請求なし） */
  | "not_completed"
  | "cancelled"
  | "expired";

export type FinalizeResult = {
  state: PaymentState;
  booking: Booking;
  newlyConfirmed: boolean;
  /** 連携先（Beds24）や決済の応答を待っている。間隔をあけて finalizePayment を呼び直せば続きから進む */
  resumable?: boolean;
};

/** 1回の確定処理が占有する時間（途中で落ちても、この時間が過ぎれば別の処理が引き継ぐ） */
const LEASE_MS = 90_000;
/** 結果が分からなかったとき、次に試すまで空ける時間 */
const BACKOFF_MS = 10_000;
/** 登録を始めてから、これを過ぎても結果が出なければあきらめ、請求せずに終える */
const DEADLINE_MS = 30 * 60_000;
/** 登録をまだ一度も試みていない支払いを受け付ける期限（サイトの停止などで確定処理が遅れた場合） */
const LATE_START_MS = 2 * 3600_000;
/** 確定処理のあいだ日程を押さえておく時間（期限まで他のお客様に渡さない） */
const HOLD_MS = DEADLINE_MS + 15 * 60_000;

/* -------------------------------------------------------------------------- */
/* 支払いの状態                                                                 */
/* -------------------------------------------------------------------------- */
type Payment =
  | { status: "none" | "processing" | "canceled" }
  /** カードの利用枠だけを押さえた状態（まだ請求していない）。intentId が null なのはデモ決済 */
  | { status: "authorized"; intentId: string | null; authorizedAt: number | null }
  | { status: "captured"; intentId: string | null; fee: number | null; net: number | null };
type SettledPayment = Extract<Payment, { intentId: string | null }>;

const EXPAND = ["latest_charge.balance_transaction"];

function toPayment(pi: Stripe.PaymentIntent): Payment {
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  switch (pi.status) {
    case "succeeded": {
      const bt = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
      return { status: "captured", intentId: pi.id, fee: bt?.fee ?? null, net: bt?.net ?? null };
    }
    case "requires_capture":
      return { status: "authorized", intentId: pi.id, authorizedAt: (charge?.created ?? pi.created) * 1000 };
    case "processing":
      return { status: "processing" };
    case "canceled":
      return { status: "canceled" };
    default:
      return { status: "none" };
  }
}

async function readPayment(booking: Booking, opts: { paymentIntentId?: string | null; demoPaid?: boolean }): Promise<Payment> {
  if (booking.paymentMethod !== "stripe") {
    // デモ決済は「支払う」を押した時点、または登録を始めた記録があれば支払い済みとみなす
    return opts.demoPaid || booking.channelPushAttemptedAt ? { status: "authorized", intentId: null, authorizedAt: null } : { status: "none" };
  }
  const stripe = getStripe();
  const intentId = booking.stripePaymentIntentId ?? opts.paymentIntentId;
  if (!stripe || !intentId) return { status: "none" };
  const pi = await stripe.paymentIntents.retrieve(intentId, { expand: EXPAND });
  // 別の予約の PaymentIntent で確定させない
  return pi.metadata?.booking_id === booking.id ? toPayment(pi) : { status: "none" };
}

/** 押さえておいた利用枠に請求する。すでに請求済み・取消済みなら、その状態を返す */
async function capture(payment: SettledPayment): Promise<Payment> {
  if (payment.status === "captured") return payment;
  if (!payment.intentId) return { status: "captured", intentId: null, fee: null, net: null };
  const stripe = getStripe()!;
  try {
    return toPayment(await stripe.paymentIntents.capture(payment.intentId, { expand: EXPAND }));
  } catch (error) {
    const current = toPayment(await stripe.paymentIntents.retrieve(payment.intentId, { expand: EXPAND }));
    if (current.status === "authorized") throw error;
    return current;
  }
}

/** 予約が成立しなかったとき、利用枠を放すか全額を返金する。戻り値は返金額（請求していなければ 0） */
async function release(booking: Booking, payment: Payment): Promise<number> {
  if (payment.status !== "authorized" && payment.status !== "captured") return 0;
  if (!payment.intentId) return 0;
  const stripe = getStripe()!;
  if (payment.status === "authorized") {
    try {
      await stripe.paymentIntents.cancel(payment.intentId);
      return 0;
    } catch (error) {
      const current = toPayment(await stripe.paymentIntents.retrieve(payment.intentId));
      if (current.status === "canceled") return 0;
      if (current.status !== "captured") throw error;
    }
  }
  await stripe.refunds.create(
    { payment_intent: payment.intentId, reason: "requested_by_customer" },
    { idempotencyKey: `conflict-refund-${booking.id}` },
  );
  return booking.grandTotal;
}

/** 取り消した予約に、行き違いで支払いが届いていた場合：利用枠を放すか、全額を返金して記録する */
async function returnPayment(booking: Booking, payment: Payment): Promise<void> {
  if (booking.paymentStatus !== "unpaid") return;
  const refunded = await release(booking, payment);
  if (!refunded) return;
  const db = await getDb();
  await db
    .update(bookings)
    .set({ paidAt: new Date(), refundAmount: refunded, paymentStatus: "refunded", stripeFee: payment.status === "captured" ? payment.fee : null })
    .where(and(eq(bookings.id, booking.id), eq(bookings.paymentStatus, "unpaid")));
}

/* -------------------------------------------------------------------------- */
/* 予約の確定                                                                   */
/* -------------------------------------------------------------------------- */
/** 成立しなかった予約を、画面でどう伝えるか */
export function stateOfCancelled(booking: Pick<Booking, "cancellationReason">): PaymentState {
  switch (booking.cancellationReason) {
    case CONFLICT_CANCELLATION_REASON:
    case CONFLICT_RELEASED_REASON:
      return "conflict";
    case NOT_COMPLETED_REASON:
      return "not_completed";
    default:
      return "cancelled";
  }
}

/**
 * 支払いの状態を照会して予約を確定する（Stripe Webhook・戻りURL・画面からの確認・再開処理の共通処理）。
 * 何度呼ばれても、確定・請求・登録はそれぞれ1回だけ行われる。
 *
 *  - Beds24 連携中：利用枠の確保 → Beds24 に登録（満室なら断られる）→ 請求 → 確定
 *  - それ以外　　：請求 → 確定（在庫が競合していたら全額返金）
 */
export async function finalizePayment(
  bookingId: string,
  opts: { paymentIntentId?: string | null; demoPaid?: boolean } = {},
): Promise<FinalizeResult | null> {
  const booking = await getBookingById(bookingId);
  if (!booking) return null;
  if (booking.status === "confirmed") return { state: "confirmed", booking, newlyConfirmed: false };

  if (booking.status === "cancelled") {
    if (booking.paymentStatus === "unpaid") await returnPayment(booking, await readPayment(booking, opts));
    return { state: stateOfCancelled(booking), booking, newlyConfirmed: false };
  }

  const payment = await readPayment(booking, opts);
  const property = await getPropertyById(booking.propertyId);
  if (!property) return null;
  const adapter = getChannelAdapter(property);
  const settled = payment.status === "authorized" || payment.status === "captured";
  // 登録を始めたあとに支払いが取り消されていた場合も、後始末（連携先の取消）まで進める
  const lost = payment.status === "canceled" && booking.channelPushAttemptedAt != null;
  if (!settled && !lost) {
    const state = payment.status === "processing" ? "processing" : booking.status === "expired" ? "expired" : "requires_payment";
    return { state, booking, newlyConfirmed: false };
  }

  if (!adapter.registersBeforeConfirm && !booking.channelPushAttemptedAt) {
    const captured = await capture(payment as SettledPayment);
    if (captured.status !== "captured") return { state: "requires_payment", booking, newlyConfirmed: false };
    return confirmCaptured(booking, property, captured);
  }

  const lease = await claimLease(booking.id);
  if (!lease) {
    const current = (await getBookingById(booking.id)) ?? booking;
    if (current.status === "confirmed") return { state: "confirmed", booking: current, newlyConfirmed: false };
    if (current.status === "cancelled") return { state: stateOfCancelled(current), booking: current, newlyConfirmed: false };
    return { state: "processing", booking: current, newlyConfirmed: false, resumable: true };
  }
  try {
    return await registerThenConfirm(lease.booking, property, adapter, payment);
  } catch (error) {
    const reason = (error as Error).message;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "push_booking",
      status: "error",
      message: `${booking.bookingCode}: 予約の確定を保留しています（${reason}）。自動でやり直します。まだ請求はしていません`,
    });
    // 待っても直らない種類の失敗（認証切れなど）は、すぐに知らせる
    if (error instanceof ChannelSyncError && !error.retryable) {
      await notifySyncFailure(property, "push_booking", `${booking.bookingCode}: 予約の確定を保留しています（${reason}）`);
    }
    await releaseLease(booking.id, lease.until, new Date(Date.now() + BACKOFF_MS));
    return { state: "processing", booking: (await getBookingById(booking.id)) ?? booking, newlyConfirmed: false, resumable: true };
  }
}

/** Beds24 に登録してから請求し、確定する。途中で落ちても、もう一度呼べば続きから進む */
async function registerThenConfirm(booking: Booking, property: Property, adapter: ChannelSyncAdapter, payment: Payment): Promise<FinalizeResult> {
  const now = new Date();
  if (payment.status === "canceled") {
    return closeUnconfirmed(booking, property, payment, "not_completed", "カードの利用枠が取り消されていました");
  }
  if (payment.status !== "authorized" && payment.status !== "captured") {
    return { state: "requires_payment", booking, newlyConfirmed: false };
  }
  if (isOverdue(booking, payment, now)) {
    return closeUnconfirmed(booking, property, payment, "not_completed", "時間内に連携先へ登録できませんでした");
  }
  if (!(await holdNights(booking, now))) {
    return closeUnconfirmed(booking, property, payment, "conflict", "手続き中に日程が埋まりました");
  }

  if (!booking.externalBookingId) {
    const issue = await adapter.configurationIssue(property.externalPropertyId);
    if (issue) throw new ChannelSyncError(issue, adapter.provider, false);
    const payload = channelPayload(booking, property);
    const db = await getDb();
    // 応答が途切れても「登録したかもしれない」ことが分かるよう、先に印を付ける
    if (!booking.channelPushAttemptedAt) {
      await db.update(bookings).set({ channelPushAttemptedAt: now }).where(eq(bookings.id, booking.id));
      booking = { ...booking, channelPushAttemptedAt: now };
    }
    const result = await adapter.pushBooking(payload);
    if (result.status === "unavailable" || result.status === "rejected") {
      // 登録されていないことは確かめてあるため、連携先の取消は不要
      const refused: Booking = { ...booking, channelPushAttemptedAt: null };
      return result.status === "unavailable"
        ? closeUnconfirmed(refused, property, payment, "conflict", `連携先が満室のため登録を断られました（${result.message}）`)
        : closeUnconfirmed(refused, property, payment, "not_completed", `連携先に登録を断られました（${result.message}）`);
    }
    const externalBookingId = result.status === "registered" ? result.externalBookingId : null;
    const channelPushStatus = externalBookingId ? "pushed" : "skipped";
    await db.update(bookings).set({ externalBookingId, channelPushStatus }).where(eq(bookings.id, booking.id));
    booking = { ...booking, externalBookingId, channelPushStatus };
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "push_booking",
      status: result.message ? "warning" : "success",
      message: `${booking.bookingCode}: 連携先に登録しました（予約ID ${externalBookingId}）${result.message ? ` / ${result.message}` : ""}`,
    });
  }

  const captured = await capture(payment);
  if (captured.status !== "captured") {
    return closeUnconfirmed(booking, property, captured, "not_completed", "カードに請求できませんでした");
  }
  return confirmCaptured(booking, property, captured);
}

/** 待つのをやめて、予約を成立させずに終えるべきか */
function isOverdue(booking: Booking, payment: SettledPayment, now: Date): boolean {
  // 登録も請求も済んでいれば、あとは確定するだけ
  if (booking.externalBookingId && payment.status === "captured") return false;
  if (booking.channelPushAttemptedAt) return now.getTime() - booking.channelPushAttemptedAt.getTime() > DEADLINE_MS;
  return payment.status === "authorized" && payment.authorizedAt != null && now.getTime() - payment.authorizedAt > LATE_START_MS;
}

async function confirmCaptured(booking: Booking, property: Property, payment: Extract<Payment, { status: "captured" }>): Promise<FinalizeResult> {
  const outcome = await confirmBookingPayment(booking.id, {
    method: booking.paymentMethod,
    paymentIntentId: payment.intentId ?? undefined,
    fee: payment.fee,
    net: payment.net,
  });
  switch (outcome.status) {
    case "confirmed":
      return { state: "confirmed", booking: outcome.booking, newlyConfirmed: true };
    case "already_confirmed":
      return { state: "confirmed", booking: outcome.booking, newlyConfirmed: false };
    case "conflict":
      // 返金と取消は confirmBookingPayment で済んでいる。連携先の後始末とお知らせを行う
      if (mayExistInChannel(outcome.booking)) await cancelPendingInChannel(outcome.booking.id);
      await notifyNotCompleted(outcome.booking, property, "conflict");
      return { state: "conflict", booking: outcome.booking, newlyConfirmed: false };
    default:
      // 請求の直前に管理画面で取り消されていた場合：返金して、連携先も取り消す
      await returnPayment(outcome.booking, payment);
      if (mayExistInChannel(outcome.booking)) await cancelPendingInChannel(outcome.booking.id);
      return { state: stateOfCancelled(outcome.booking), booking: outcome.booking, newlyConfirmed: false };
  }
}

/** 予約を成立させずに終える：請求しない（または返金）→ 日程を手放す → 連携先の取消 → お知らせ */
async function closeUnconfirmed(
  booking: Booking,
  property: Property,
  payment: Payment,
  reason: "conflict" | "not_completed",
  detail: string,
): Promise<FinalizeResult> {
  const refunded = await release(booking, payment);
  const now = new Date();
  const inChannel = mayExistInChannel(booking);
  const db = await getDb();
  const closed = await db
    .update(bookings)
    .set({
      status: "cancelled",
      cancelledAt: now,
      cancellationReason: reason === "not_completed" ? NOT_COMPLETED_REASON : refunded ? CONFLICT_CANCELLATION_REASON : CONFLICT_RELEASED_REASON,
      paymentStatus: refunded ? "refunded" : "unpaid",
      ...(refunded ? { paidAt: now, refundAmount: refunded, stripeFee: payment.status === "captured" ? payment.fee : null } : {}),
      ...(inChannel ? { channelPushStatus: "cancel_pending" as const } : { channelPushStatus: "failed" as const, channelPushAttemptedAt: null }),
      holdExpiresAt: null,
      finalizeLeaseUntil: null,
    })
    .where(and(eq(bookings.id, booking.id), inArray(bookings.status, ["pending_payment", "expired"])));
  await db
    .update(dailyInventoryRates)
    // 連携先の取消が済むまでは、サイトでも閉じておく（済んだら空室を読み直して開ける）
    .set({ holdBookingId: null, holdExpiresAt: null, ...(inChannel ? { isAvailable: false } : {}) })
    .where(eq(dailyInventoryRates.holdBookingId, booking.id));
  const current = (await getBookingById(booking.id)) ?? booking;
  if (closed.rowsAffected > 0) {
    const message = `${booking.bookingCode}: 予約は成立しませんでした（${detail}）。${refunded ? "全額を返金しました" : "請求はしていません"}`;
    await writeSyncLog({ propertyId: property.id, provider: property.syncProvider, syncType: "push_booking", status: "error", message });
    if (inChannel) await cancelInChannel(booking.id);
    else {
      await refreshChannelDays(property, booking.checkIn, addDays(booking.checkOut, -1)).catch((error) =>
        console.error("[finalize] refresh failed", (error as Error).message),
      );
    }
    await notifyNotCompleted(current, property, reason);
    if (reason === "not_completed") await notifySyncFailure(property, "push_booking", message);
  }
  return { state: reason, booking: current, newlyConfirmed: false };
}

/** 確定できなかったことをゲストにメールで伝える（失敗しても処理は続ける） */
async function notifyNotCompleted(booking: Booking, property: Property, reason: "conflict" | "not_completed") {
  try {
    const sent = await sendBookingNotCompleted(booking, property, reason);
    await writeSyncLog({
      propertyId: property.id,
      provider: "resend",
      syncType: "email",
      status: sent ? "success" : "warning",
      message: `${booking.bookingCode} 予約不成立のお知らせ${sent ? "送信" : "（メール未設定のため送信スキップ）"}`,
    });
  } catch (error) {
    await writeSyncLog({
      propertyId: property.id,
      provider: "resend",
      syncType: "email",
      status: "error",
      message: `${booking.bookingCode} 予約不成立のお知らせの送信に失敗: ${(error as Error).message}`,
    });
  }
}

async function cancelPendingInChannel(bookingId: string) {
  const db = await getDb();
  await db.update(bookings).set({ channelPushStatus: "cancel_pending" }).where(eq(bookings.id, bookingId));
  await cancelInChannel(bookingId);
}

/* -------------------------------------------------------------------------- */
/* 続きの処理（メール・応答待ちの再開）                                            */
/* -------------------------------------------------------------------------- */
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** 応答を返した後に、間隔をあけて再開する（合計およそ4分。それ以降は画面の更新・Stripe の再送・次の同期が引き継ぐ） */
const RETRY_WAITS_MS = [15_000, 30_000, 60_000, 120_000];

/** 確定処理を行い、確定後の処理や応答待ちの再開は、画面への応答を返した後に行う（Route Handler 用） */
export async function completePayment(
  bookingId: string,
  opts: { paymentIntentId?: string | null; demoPaid?: boolean } = {},
): Promise<FinalizeResult | null> {
  const result = await finalizePayment(bookingId, opts);
  if (result?.newlyConfirmed) after(() => runPostConfirmation(bookingId));
  else if (result?.resumable) {
    after(async () => {
      for (const ms of RETRY_WAITS_MS) {
        await wait(ms);
        if (await resumePayment(bookingId, opts)) return;
      }
    });
  }
  return result;
}

/** 確定処理の続きを行う。決着がついたら（または続ける必要がなければ）true */
export async function resumePayment(bookingId: string, opts: { paymentIntentId?: string | null; demoPaid?: boolean } = {}): Promise<boolean> {
  try {
    const result = await finalizePayment(bookingId, opts);
    if (result?.newlyConfirmed) await runPostConfirmation(bookingId);
    return !result?.resumable;
  } catch (error) {
    console.error("[finalize] resume failed", (error as Error).message);
    return false;
  }
}

/** Stripe の通知用：画面側の処理と重なったときは少し待つ。それでも決着しなければ、通知を再送してもらう */
export async function settlePayment(bookingId: string, paymentIntentId: string): Promise<FinalizeResult | null> {
  for (let attempt = 0; ; attempt++) {
    const result = await finalizePayment(bookingId, { paymentIntentId });
    if (result?.newlyConfirmed) after(() => runPostConfirmation(bookingId));
    if (!result?.resumable || attempt >= 3) return result;
    await wait(2_500);
  }
}

/** 途中で止まっている確定処理を再開する（同期・定期処理・カレンダーの閲覧時に呼ばれる） */
export async function resumePendingPayments(): Promise<void> {
  const db = await getDb();
  const stuck = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.status, "pending_payment"),
        isNotNull(bookings.channelPushAttemptedAt),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, new Date())),
      ),
    )
    .limit(10);
  for (const { id } of stuck) await resumePayment(id);
}

/* -------------------------------------------------------------------------- */
/* 占有と仮押さえ                                                               */
/* -------------------------------------------------------------------------- */
/** 同じ予約の確定処理が同時に走らないようにする（条件付き更新で1つだけが取れる） */
async function claimLease(bookingId: string): Promise<{ until: Date; booking: Booking } | null> {
  const db = await getDb();
  const now = new Date();
  const until = new Date(now.getTime() + LEASE_MS);
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: until, status: "pending_payment" })
    .where(
      and(
        eq(bookings.id, bookingId),
        inArray(bookings.status, ["pending_payment", "expired"]),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now)),
      ),
    );
  if (claim.rowsAffected === 0) return null;
  const booking = await getBookingById(bookingId);
  return booking ? { until, booking } : null;
}

async function releaseLease(bookingId: string, until: Date, next: Date) {
  const db = await getDb();
  await db
    .update(bookings)
    .set({ finalizeLeaseUntil: next })
    .where(and(eq(bookings.id, bookingId), eq(bookings.finalizeLeaseUntil, until)));
}

/** 確定処理のあいだ、全泊を押さえておく（仮押さえの期限が切れていても、空いていれば取り直す） */
async function holdNights(booking: Booking, now: Date): Promise<boolean> {
  const db = await getDb();
  const nights = eachNight(booking.checkIn, booking.checkOut);
  await ensureInventoryRows(booking.propertyId, nights);
  const held = await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: booking.id, holdExpiresAt: new Date(now.getTime() + HOLD_MS) })
    .where(
      and(
        eq(dailyInventoryRates.propertyId, booking.propertyId),
        inArray(dailyInventoryRates.date, nights),
        isNull(dailyInventoryRates.bookingId),
        or(
          eq(dailyInventoryRates.holdBookingId, booking.id),
          and(
            eq(dailyInventoryRates.ownerBlocked, false),
            eq(dailyInventoryRates.isAvailable, true),
            eq(dailyInventoryRates.icalBlocked, false),
            or(isNull(dailyInventoryRates.holdBookingId), lt(dailyInventoryRates.holdExpiresAt, now)),
          ),
        ),
      ),
    );
  return held.rowsAffected === nights.length;
}
