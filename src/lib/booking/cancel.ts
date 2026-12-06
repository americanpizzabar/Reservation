import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, properties, type Booking, type Property } from "@/db/schema";
import { normalizePolicy, calculateRefund, type RefundCalculation } from "@/lib/cancellation";
import { getChannelAdapter } from "@/lib/channel-sync";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { todayInTokyo } from "@/lib/dates";
import { sendCancellationNotice } from "@/lib/email/notifications";
import { getStripe } from "@/lib/stripe";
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
 * キャンセル実行：返金額（規定に基づく自動算出・管理者が調整可）を Stripe で返金し、在庫を即時解放
 */
export async function cancelBooking(
  bookingId: string,
  opts: { refundAmount: number; reason: string; notifyGuest: boolean },
): Promise<Booking> {
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) throw new BookingError("not_found", "予約が見つかりません", undefined, 404);
  if (booking.status === "cancelled") throw new BookingError("already_cancelled", "既にキャンセル済みです");
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);

  const maxRefundable = booking.paymentStatus === "unpaid" ? 0 : booking.grandTotal - booking.refundAmount;
  const refundAmount = Math.max(0, Math.min(Math.floor(opts.refundAmount), maxRefundable));

  if (refundAmount > 0 && booking.paymentMethod === "stripe") {
    const stripe = getStripe();
    if (!stripe || !booking.stripePaymentIntentId) throw new BookingError("stripe_unavailable", "Stripe が設定されていないため返金できません");
    await stripe.refunds.create(
      { payment_intent: booking.stripePaymentIntentId, amount: refundAmount, metadata: { booking_code: booking.bookingCode } },
      { idempotencyKey: `cancel-refund-${booking.id}-${refundAmount}` },
    );
  } else if (booking.paymentMethod === "stripe" && booking.status === "pending_payment" && booking.stripePaymentIntentId) {
    await getStripe()?.paymentIntents.cancel(booking.stripePaymentIntentId).catch(() => undefined);
  }

  const totalRefunded = booking.refundAmount + refundAmount;
  const now = new Date();
  await db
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
    })
    .where(eq(bookings.id, bookingId));

  // 在庫を即時解放（iCal エクスポートからも消えるため Airbnb 側も次回取込で解放）
  await db.update(dailyInventoryRates).set({ bookingId: null }).where(eq(dailyInventoryRates.bookingId, bookingId));
  await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: null, holdExpiresAt: null })
    .where(eq(dailyInventoryRates.holdBookingId, bookingId));

  if (property && booking.externalBookingId) {
    try {
      const result = await getChannelAdapter(property.syncProvider).cancelBooking(booking.externalBookingId);
      await writeSyncLog({
        propertyId: property.id,
        provider: property.syncProvider,
        syncType: "cancel_booking",
        status: result.ok ? "success" : "error",
        message: `${booking.bookingCode}: 外部予約 ${booking.externalBookingId} の取消${result.ok ? "完了" : "に失敗"}`,
      });
    } catch (error) {
      await writeSyncLog({
        propertyId: property.id,
        provider: property.syncProvider,
        syncType: "cancel_booking",
        status: "error",
        message: `${booking.bookingCode}: 外部予約の取消に失敗（${(error as Error).message}）`,
      });
    }
  }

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
