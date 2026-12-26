import "server-only";
import { and, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, properties, type Booking, type Property } from "@/db/schema";
import { normalizePolicy, calculateRefund, type RefundCalculation } from "@/lib/cancellation";
import { getChannelAdapter } from "@/lib/channel-sync";
import { todayInTokyo } from "@/lib/dates";
import { sendCancellationNotice } from "@/lib/email/notifications";
import { getStripe } from "@/lib/stripe";
import { cancelInChannel, mayExistInChannel } from "./channel";
import { BookingError } from "./service";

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
    normalizePolicy(property.cancellationPolicy),
    todayInTokyo(),
  );
}

/**
 * キャンセル実行：返金額（規定に基づく自動算出・管理者が調整可）を Stripe で返金し、在庫を解放。
 * Beds24 に登録した予約は Beds24 側も取り消し、その結果を読み直してから日程を開ける。
 */
export async function cancelBooking(
  bookingId: string,
  opts: { refundAmount: number; reason: string; notifyGuest: boolean },
): Promise<Booking> {
  const db = await getDb();
  const now = new Date();
  // 予約の確定処理（Beds24 への登録・請求）の途中で取り消さないよう、処理権を取ってから進める
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: new Date(now.getTime() + 60_000) })
    .where(
      and(
        eq(bookings.id, bookingId),
        ne(bookings.status, "cancelled"),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now)),
      ),
    );
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) throw new BookingError("not_found", "予約が見つかりません", undefined, 404);
  if (booking.status === "cancelled") throw new BookingError("already_cancelled", "既にキャンセル済みです");
  if (claim.rowsAffected === 0) throw new BookingError("in_progress", "この予約は確定の処理中です。1〜2分後にもう一度お試しください", undefined, 409);
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);

  const maxRefundable = booking.paymentStatus === "unpaid" ? 0 : booking.grandTotal - booking.refundAmount;
  const refundAmount = Math.max(0, Math.min(Math.floor(opts.refundAmount), maxRefundable));

  try {
    if (refundAmount > 0 && booking.paymentMethod === "stripe") {
      const stripe = getStripe();
      if (!stripe || !booking.stripePaymentIntentId) throw new BookingError("stripe_unavailable", "Stripe が設定されていないため返金できません");
      await stripe.refunds.create(
        { payment_intent: booking.stripePaymentIntentId, amount: refundAmount, metadata: { booking_code: booking.bookingCode } },
        { idempotencyKey: `cancel-refund-${booking.id}-${refundAmount}` },
      );
    } else if (booking.paymentMethod === "stripe" && booking.status !== "confirmed" && booking.stripePaymentIntentId) {
      // 未決済・利用枠の確保だけの場合は取り消す（行き違いで支払われていた場合は、確定処理の側で返金する）
      await getStripe()?.paymentIntents.cancel(booking.stripePaymentIntentId).catch(() => undefined);
    }
  } catch (error) {
    await db.update(bookings).set({ finalizeLeaseUntil: null }).where(eq(bookings.id, bookingId));
    throw error;
  }

  const totalRefunded = booking.refundAmount + refundAmount;
  const inChannel = mayExistInChannel(booking);
  const cancelled = await db
    .update(bookings)
    .set({
      status: "cancelled",
      cancelledAt: now,
      cancellationReason: opts.reason || null,
      refundAmount: totalRefunded,
      paymentStatus:
        booking.paymentStatus === "unpaid"
          ? "unpaid"
          : totalRefunded >= booking.grandTotal
            ? "refunded"
            : totalRefunded > 0
              ? "partially_refunded"
              : "paid",
      netAmount: booking.netAmount != null ? booking.netAmount - refundAmount : null,
      holdExpiresAt: null,
      finalizeLeaseUntil: null,
      ...(inChannel ? { channelPushStatus: "cancel_pending" as const } : {}),
    })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, booking.status)));
  if (cancelled.rowsAffected === 0) {
    throw new BookingError("in_progress", "手続き中に予約の状態が変わりました。画面を更新して、もう一度お試しください", undefined, 409);
  }

  // 在庫を解放（iCal エクスポートからも消えるため Airbnb 側も次回取込で解放）。
  // Beds24 に登録した予約は、Beds24 側の取消が済むまでサイトでも閉じておく（済んだら空室を読み直して開ける）
  const closed = inChannel && property && getChannelAdapter(property).registersBeforeConfirm ? { isAvailable: false } : {};
  await db.update(dailyInventoryRates).set({ bookingId: null, ...closed }).where(eq(dailyInventoryRates.bookingId, bookingId));
  await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: null, holdExpiresAt: null, ...closed })
    .where(eq(dailyInventoryRates.holdBookingId, bookingId));
  if (inChannel) await cancelInChannel(bookingId);

  const [updated] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (opts.notifyGuest && property && booking.status === "confirmed") {
    await sendCancellationNotice(updated, property, refundAmount).catch((e) => console.error("[cancel] email failed", e));
  }
  return updated;
}

/** Stripe ダッシュボード等で行われた返金を反映（Webhook: charge.refunded） */
export async function applyExternalRefund(paymentIntentId: string, amountRefunded: number) {
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.stripePaymentIntentId, paymentIntentId)).limit(1);
  if (!booking) return;
  const refundAmount = Math.max(booking.refundAmount, amountRefunded);
  await db
    .update(bookings)
    .set({
      refundAmount,
      paymentStatus: refundAmount >= booking.grandTotal ? "refunded" : refundAmount > 0 ? "partially_refunded" : booking.paymentStatus,
    })
    .where(and(eq(bookings.id, booking.id), inArray(bookings.paymentStatus, ["paid", "partially_refunded", "refunded"])));
}
