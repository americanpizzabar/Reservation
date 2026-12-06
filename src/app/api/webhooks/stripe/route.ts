import { after } from "next/server";
import type Stripe from "stripe";
import { jsonError } from "@/lib/api";
import { applyExternalRefund } from "@/lib/booking/cancel";
import { finalizeStripePayment } from "@/lib/booking/payment";
import { runPostConfirmation } from "@/lib/booking/post-confirm";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { env } from "@/lib/env";
import { getStripe } from "@/lib/stripe";

export const maxDuration = 30;

/**
 * POST /api/webhooks/stripe
 * 署名検証 → 決済成功で予約確定（stripe_payment_intent_id のユニーク制約＋状態遷移の条件付き更新で冪等）
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = env.stripeWebhookSecret;
  if (!stripe || !secret) return jsonError("not_configured", "Stripe webhook is not configured", 503);

  const signature = request.headers.get("stripe-signature");
  if (!signature) return jsonError("bad_request", "missing signature", 400);
  const payload = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (error) {
    console.warn("[stripe-webhook] signature verification failed", (error as Error).message);
    return jsonError("bad_signature", "invalid signature", 400);
  }

  try {
    switch (event.type) {
      case "payment_intent.succeeded": {
        const pi = event.data.object;
        const bookingId = pi.metadata?.booking_id;
        if (!bookingId) break;
        const result = await finalizeStripePayment(bookingId, pi.id);
        if (result?.newlyConfirmed) after(() => runPostConfirmation(bookingId));
        if (result?.state === "conflict") {
          console.warn(`[stripe-webhook] ${result.booking.bookingCode}: inventory conflict, refunded`);
        }
        break;
      }
      case "payment_intent.payment_failed": {
        const pi = event.data.object;
        console.info(`[stripe-webhook] payment failed for ${pi.metadata?.booking_code ?? pi.id}: ${pi.last_payment_error?.code ?? "unknown"}`);
        break;
      }
      case "charge.refunded": {
        const charge = event.data.object;
        const piId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
        if (piId) await applyExternalRefund(piId, charge.amount_refunded);
        break;
      }
      case "charge.dispute.created": {
        const dispute = event.data.object;
        await writeSyncLog({
          propertyId: null,
          provider: "stripe",
          syncType: "maintenance",
          status: "error",
          message: `チャージバック（不審請求の申立）が発生しました: ${dispute.id} / ¥${dispute.amount.toLocaleString()}。Stripe ダッシュボードで対応してください`,
        });
        break;
      }
      default:
        break;
    }
    return Response.json({ received: true });
  } catch (error) {
    console.error("[stripe-webhook] handler failed", error);
    // 500 を返して Stripe に再送させる
    return jsonError("handler_failed", "webhook handler failed", 500);
  }
}
