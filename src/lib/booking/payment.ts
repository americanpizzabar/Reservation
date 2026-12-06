import "server-only";
import type Stripe from "stripe";
import type { Booking } from "@/db/schema";
import { getStripe } from "@/lib/stripe";
import { confirmBookingPayment, getBookingById } from "./service";

export type PaymentState = "confirmed" | "processing" | "requires_payment" | "conflict" | "cancelled" | "expired";

export type FinalizeResult = { state: PaymentState; booking: Booking; newlyConfirmed: boolean };

function financialsOf(pi: Stripe.PaymentIntent): { fee: number | null; net: number | null } {
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const bt = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
  return { fee: bt?.fee ?? null, net: bt?.net ?? null };
}

/**
 * Stripe の PaymentIntent を照会して予約を確定する（Webhook・戻りURL・クライアント確認の共通処理）。
 * PaymentIntent の metadata.booking_id と予約IDが一致する場合のみ確定する。
 */
export async function finalizeStripePayment(bookingId: string, paymentIntentId?: string | null): Promise<FinalizeResult | null> {
  const booking = await getBookingById(bookingId);
  if (!booking) return null;
  if (booking.status === "confirmed") return { state: "confirmed", booking, newlyConfirmed: false };
  if (booking.status === "cancelled") return { state: "cancelled", booking, newlyConfirmed: false };
  if (booking.paymentMethod !== "stripe") return { state: "requires_payment", booking, newlyConfirmed: false };

  const piId = booking.stripePaymentIntentId ?? paymentIntentId;
  const stripe = getStripe();
  if (!stripe || !piId) return { state: booking.status === "expired" ? "expired" : "requires_payment", booking, newlyConfirmed: false };

  const pi = await stripe.paymentIntents.retrieve(piId, { expand: ["latest_charge.balance_transaction"] });
  if (pi.metadata?.booking_id !== booking.id) {
    return { state: "requires_payment", booking, newlyConfirmed: false };
  }
  if (pi.status === "succeeded") {
    const { fee, net } = financialsOf(pi);
    const outcome = await confirmBookingPayment(booking.id, { method: "stripe", paymentIntentId: pi.id, fee, net });
    switch (outcome.status) {
      case "confirmed":
        return { state: "confirmed", booking: outcome.booking, newlyConfirmed: true };
      case "already_confirmed":
        return { state: "confirmed", booking: outcome.booking, newlyConfirmed: false };
      case "conflict":
        return { state: "conflict", booking: outcome.booking, newlyConfirmed: false };
      default:
        return { state: "cancelled", booking: outcome.booking, newlyConfirmed: false };
    }
  }
  if (pi.status === "processing") return { state: "processing", booking, newlyConfirmed: false };
  return { state: booking.status === "expired" ? "expired" : "requires_payment", booking, newlyConfirmed: false };
}
