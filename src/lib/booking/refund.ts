import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { getDb } from "@/db/client";
import { bookings, type Booking } from "@/db/schema";
import { notifySyncFailure, writeSyncLog } from "@/lib/channel-sync/service";
import { formatJPY } from "@/lib/money";
import { getPropertyById } from "@/lib/properties";
import { getStripe } from "@/lib/stripe";
import { getBookingById } from "./service";

/**
 * 返金の共通処理。
 *  - 返す前に Stripe の記録を確かめ、足りない分だけを返す。やり直しても、Stripe の画面で返した後でも、二重には返さない
 *  - 記録は「返金の合計」で合わせる。同じ返金の知らせが何度届いても、金額は1回分しか動かない
 */

/** 返金の処理を占有する時間（途中で落ちても、この時間が過ぎれば別の処理が引き継ぐ） */
export const REFUND_LEASE_MS = 90_000;
/** 通信は短めに打ち切り、占有している間に必ず終わるようにする */
const REQUEST: Stripe.RequestOptions = { timeout: 10_000, maxNetworkRetries: 1 };

async function refundedSoFar(stripe: Stripe, intentId: string): Promise<number> {
  const pi = await stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] }, REQUEST);
  return typeof pi.latest_charge === "object" && pi.latest_charge ? pi.latest_charge.amount_refunded : 0;
}

/** 返金の合計が total 円になるまで返金し、Stripe での実際の合計を返す */
export async function refundUpTo(booking: Pick<Booking, "bookingCode" | "stripePaymentIntentId">, total: number): Promise<number> {
  const stripe = getStripe();
  const intentId = booking.stripePaymentIntentId;
  if (!stripe || !intentId) throw new Error("Stripe が設定されていないため返金できません");
  const before = await refundedSoFar(stripe, intentId);
  if (before >= total) return before;
  try {
    await stripe.refunds.create(
      { payment_intent: intentId, amount: total - before, reason: "requested_by_customer", metadata: { booking_code: booking.bookingCode } },
      REQUEST,
    );
    return total;
  } catch (error) {
    // 応答が届かなかっただけで、返金はできていることがある
    const now = await refundedSoFar(stripe, intentId).catch(() => before);
    if (now >= total) return now;
    throw error;
  }
}

/** 返金できたかどうかが分からない失敗か（応答が途切れた・Stripe の障害）。はっきり断られた場合は false */
export function isUncertain(error: unknown): boolean {
  const type = (error as { type?: string } | null)?.type;
  return type === "StripeConnectionError" || type === "StripeAPIError" || type === "StripeIdempotencyError";
}

/** 返金の合計を記録するときの値。すでに記録した分は差し引き、入金予定額は増えた分だけ減らす */
export function refundedTo(total: number) {
  const next = sql`max(${bookings.refundAmount}, ${total})`;
  return {
    refundAmount: sql`${next}`,
    netAmount: sql`${bookings.netAmount} - (${next} - ${bookings.refundAmount})`,
    paymentStatus: sql`case
      when ${bookings.paymentStatus} = 'unpaid' then 'unpaid'
      when ${next} >= ${bookings.grandTotal} then 'refunded'
      when ${next} > 0 then 'partially_refunded'
      else ${bookings.paymentStatus} end`,
    refundPendingSince: sql`case when ${next} >= ${bookings.grandTotal} then null else ${bookings.refundPendingSince} end`,
  };
}

/**
 * 成立しなかった予約の支払いを全額返金する（refund_pending_since の付いた予約だけが対象）。
 * 失敗しても印が残るため、Stripe の通知の再送・画面の更新・定期処理のときに、もう一度呼べばよい。
 */
export async function settleRefund(booking: Booking): Promise<{ booking: Booking; settled: boolean }> {
  if (!booking.refundPendingSince) return { booking, settled: true };
  const db = await getDb();
  const now = new Date();
  const until = new Date(now.getTime() + REFUND_LEASE_MS);
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: until })
    .where(
      and(
        eq(bookings.id, booking.id),
        isNotNull(bookings.refundPendingSince),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now)),
      ),
    );
  if (claim.rowsAffected === 0) {
    const current = (await getBookingById(booking.id)) ?? booking;
    return { booking: current, settled: !current.refundPendingSince };
  }

  const log = (status: "success" | "error", message: string) =>
    writeSyncLog({ propertyId: booking.propertyId, provider: "stripe", syncType: "refund", status, message: `${booking.bookingCode}: ${message}` });
  let settled = false;
  try {
    const refunded = await refundUpTo(booking, booking.grandTotal);
    await db.update(bookings).set({ ...refundedTo(refunded), finalizeLeaseUntil: null }).where(eq(bookings.id, booking.id));
    settled = true;
    await log("success", `成立しなかった予約の ${formatJPY(refunded)} を返金しました`);
  } catch (error) {
    const message = `成立しなかった予約の ${formatJPY(booking.grandTotal)} を、まだ返金できていません（${(error as Error).message}）。自動でやり直します`;
    // 途切れた指示が Stripe に届いていたときのため、少しあけてから試し直す
    await db
      .update(bookings)
      .set({ finalizeLeaseUntil: new Date(Date.now() + 10_000) })
      .where(and(eq(bookings.id, booking.id), eq(bookings.finalizeLeaseUntil, until)));
    await log("error", message);
    const property = await getPropertyById(booking.propertyId);
    if (property) await notifySyncFailure(property, "refund", `${booking.bookingCode}: ${message}`, booking.bookingCode);
  }
  return { booking: (await getBookingById(booking.id)) ?? booking, settled };
}

/** Stripe の画面などで行われた返金を反映する（Webhook: charge.refunded） */
export async function applyExternalRefund(paymentIntentId: string, amountRefunded: number): Promise<void> {
  const db = await getDb();
  await db
    .update(bookings)
    .set(refundedTo(amountRefunded))
    .where(
      and(
        eq(bookings.stripePaymentIntentId, paymentIntentId),
        inArray(bookings.paymentStatus, ["paid", "partially_refunded"]),
        lt(bookings.refundAmount, amountRefunded),
      ),
    );
}
