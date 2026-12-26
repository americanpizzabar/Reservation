import "server-only";
import Stripe from "stripe";
import { env, isStripeEnabled } from "./env";

const globalForStripe = globalThis as unknown as { __luminaStripe?: Stripe };

export function getStripe(): Stripe | null {
  if (!isStripeEnabled()) return null;
  globalForStripe.__luminaStripe ??= new Stripe(env.stripeSecretKey!, {
    appInfo: { name: "LUMINA FUJI Direct Booking", version: "1.0.0" },
    maxNetworkRetries: 2,
  });
  return globalForStripe.__luminaStripe;
}

/** 決済の手数料・純入金額を取得（JPY はゼロ小数通貨） */
export async function getPaymentFinancials(paymentIntentId: string): Promise<{ fee: number | null; net: number | null; amount: number; status: string; chargeId: string | null }> {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge.balance_transaction"] });
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const bt = charge && typeof charge.balance_transaction === "object" ? charge.balance_transaction : null;
  return {
    fee: bt?.fee ?? null,
    net: bt?.net ?? null,
    amount: pi.amount_received || pi.amount,
    status: pi.status,
    chargeId: charge?.id ?? null,
  };
}
