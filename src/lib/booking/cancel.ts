import "server-only";
import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import { getDb, runBatch } from "@/db/client";
import { bookings, dailyInventoryRates, properties, type Booking, type Property } from "@/db/schema";
import { normalizePolicy, calculateRefund, type RefundCalculation } from "@/lib/cancellation";
import { getChannelAdapter } from "@/lib/channel-sync";
import { todayInTokyo } from "@/lib/dates";
import { sendCancellationNotice } from "@/lib/email/notifications";
import { formatJPY } from "@/lib/money";
import { getStripe } from "@/lib/stripe";
import { cancelInChannel, mayExistInChannel } from "./channel";
import { isUncertain, REFUND_LEASE_MS, refundedTo, refundUpTo } from "./refund";
import { BookingError, getBookingById } from "./service";

/** この予約に使うキャンセル規定（予約したときのもの。控えのない古い予約は、物件の現在の規定） */
export function bookingPolicy(booking: Pick<Booking, "cancellationPolicy">, property: Pick<Property, "cancellationPolicy">) {
  return normalizePolicy(booking.cancellationPolicy ?? property.cancellationPolicy);
}

export function refundPreview(booking: Booking, property: Property): RefundCalculation {
  return calculateRefund(
    {
      checkIn: booking.checkIn,
      accommodationTotal: booking.accommodationTotal,
      cleaningFee: booking.cleaningFee,
      addonsTotal: booking.addonsTotal,
      grandTotal: booking.grandTotal,
      refundAmount: booking.refundAmount,
      lodgingTax: booking.priceBreakdown?.lodgingTax ?? booking.taxTotal,
      consumptionTaxExclusive: booking.priceBreakdown?.consumptionTaxExclusive ?? 0,
    },
    bookingPolicy(booking, property),
    todayInTokyo(),
  );
}

/** 返金のあとの記録は、一時的な通信の失敗であきらめない */
async function persist<T>(save: () => Promise<T>): Promise<T> {
  for (const wait of [300, 1_500]) {
    try {
      return await save();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return save();
}

/**
 * キャンセル実行：返金額（規定に基づく自動算出・管理者が調整可）を Stripe で返金し、在庫を解放。
 * Beds24 に登録した予約は Beds24 側も取り消し、その結果を読み直してから日程を開ける。
 * 途中で通信が切れても、もう一度実行すれば続きから終わる（済んだ返金は差し引くため、二重には返さない）。
 */
export async function cancelBooking(
  bookingId: string,
  opts: {
    refundAmount: number;
    reason: string;
    notifyGuest: boolean;
    /** 画面を開いた時点の状態。その後に支払いや返金があったら、返金額を見直してもらう */
    seen?: { paid: boolean; refunded: number };
  },
): Promise<Booking> {
  const db = await getDb();
  const now = new Date();
  const until = new Date(now.getTime() + REFUND_LEASE_MS);
  // 予約の確定処理（Beds24 への登録・請求）の途中で取り消さないよう、処理権を取ってから進める
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: until })
    .where(
      and(
        eq(bookings.id, bookingId),
        ne(bookings.status, "cancelled"),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now)),
      ),
    );
  const booking = await getBookingById(bookingId);
  if (!booking) throw new BookingError("not_found", "予約が見つかりません", undefined, 404);
  if (booking.status === "cancelled") throw new BookingError("already_cancelled", "既にキャンセル済みです");
  if (claim.rowsAffected === 0) throw new BookingError("in_progress", "この予約は処理中です。1〜2分後にもう一度お試しください", undefined, 409);
  const release = () =>
    db
      .update(bookings)
      .set({ finalizeLeaseUntil: null })
      .where(and(eq(bookings.id, bookingId), eq(bookings.finalizeLeaseUntil, until)));

  const paid = booking.paymentStatus !== "unpaid";
  if (opts.seen && (opts.seen.paid !== paid || opts.seen.refunded !== booking.refundAmount)) {
    await release();
    const change = opts.seen.paid !== paid ? "お支払いが済みました" : `返金済みの額が ${formatJPY(booking.refundAmount)} に変わりました`;
    throw new BookingError("changed", `この画面を開いた後に、${change}。画面を更新して、返金額を確かめてください`, undefined, 409);
  }

  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);
  const maxRefundable = paid ? booking.grandTotal - booking.refundAmount : 0;
  const refundAmount = Math.max(0, Math.min(Math.floor(opts.refundAmount), maxRefundable));
  let refundedTotal = booking.refundAmount + refundAmount;
  /** 支払いの手続きを Stripe 側で閉じられなかったとき。印（期限）を残し、後で閉じ直す（closeAbandonedPayments） */
  let stillPayable = false;

  if (booking.paymentMethod === "stripe" && refundAmount > 0) {
    try {
      refundedTotal = await refundUpTo(booking, refundedTotal);
    } catch (error) {
      if (isUncertain(error)) {
        // 返金の指示が届いているかもしれないため、処理権は手放さず、期限が切れるまで次の返金をさせない
        console.error("[cancel] refund result unknown", (error as Error).message);
        throw new BookingError(
          "refund_unknown",
          "Stripe からの応答が途切れ、返金できたかを確かめられませんでした。2分ほどたってから画面を更新して、もう一度お試しください（済んでいる分は差し引くため、二重には返金しません）",
          undefined,
          502,
        );
      }
      await release();
      throw error;
    }
  } else if (booking.paymentMethod === "stripe" && booking.status !== "confirmed" && booking.stripePaymentIntentId) {
    // 未決済・利用枠の確保だけの場合は取り消す（行き違いで支払われていた場合は、確定処理の側で返金する）
    stillPayable = !(await getStripe()?.paymentIntents.cancel(booking.stripePaymentIntentId).catch(() => null));
  }

  const inChannel = mayExistInChannel(booking);
  // 在庫を解放（iCal エクスポートからも消えるため Airbnb 側も次回取込で解放）。
  // Beds24 に登録した予約は、Beds24 側の取消が済むまでサイトでも閉じておく（済んだら空室を読み直して開ける）
  const closed = inChannel && property && getChannelAdapter(property).registersBeforeConfirm ? { isAvailable: false } : {};
  const isCancelled = sql`exists (select 1 from ${bookings} where ${bookings.id} = ${bookingId} and ${bookings.status} = 'cancelled')`;
  let updated: Booking;
  try {
    const results = await persist(() =>
      runBatch(db, [
        db
          .update(bookings)
          .set({
            ...refundedTo(refundedTotal),
            status: "cancelled",
            cancelledAt: now,
            cancellationReason: opts.reason || null,
            holdExpiresAt: stillPayable ? now : null,
            finalizeLeaseUntil: null,
            clientKey: null,
            ...(inChannel ? { channelPushStatus: "cancel_pending" as const } : {}),
          })
          .where(and(eq(bookings.id, bookingId), eq(bookings.status, booking.status))),
        db
          .update(dailyInventoryRates)
          .set({ bookingId: null, ...closed })
          .where(and(eq(dailyInventoryRates.bookingId, bookingId), isCancelled)),
        db
          .update(dailyInventoryRates)
          .set({ holdBookingId: null, holdExpiresAt: null, ...closed })
          .where(and(eq(dailyInventoryRates.holdBookingId, bookingId), isCancelled)),
        db.select().from(bookings).where(eq(bookings.id, bookingId)),
      ]),
    );
    [updated] = results[3] as unknown as Booking[];
  } catch (error) {
    if (refundAmount === 0) throw error;
    console.error("[cancel] failed to record", (error as Error).message);
    throw new BookingError(
      "not_recorded",
      `${formatJPY(refundAmount)} の返金は済みましたが、キャンセルを記録できませんでした。2分ほどたってから画面を更新して、もう一度キャンセルしてください（二重には返金しません）`,
      undefined,
      500,
    );
  }
  // 記録できたのに応答だけが途切れて、やり直した場合も成功とする（この処理の時刻で見分ける）
  if (updated.status !== "cancelled" || updated.cancelledAt?.getTime() !== now.getTime()) {
    throw new BookingError("in_progress", "手続き中に予約の状態が変わりました。画面を更新して、もう一度お試しください", undefined, 409);
  }

  if (inChannel) await cancelInChannel(bookingId);
  if (opts.notifyGuest && property && booking.status === "confirmed") {
    await sendCancellationNotice(updated, property, refundAmount).catch((e) => console.error("[cancel] email failed", e));
  }
  return (await getBookingById(bookingId)) ?? updated;
}
