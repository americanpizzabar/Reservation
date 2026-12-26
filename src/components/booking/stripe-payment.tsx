"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

const stripeCache = new Map<string, Promise<Stripe | null>>();
function getStripePromise(key: string) {
  if (!stripeCache.has(key)) stripeCache.set(key, loadStripe(key));
  return stripeCache.get(key)!;
}

type Props = {
  publishableKey: string;
  clientSecret: string;
  locale: "ja" | "en";
  amountLabel: string;
  returnUrl: string;
  onSucceeded: (paymentIntentId: string) => Promise<void> | void;
};

export function StripePayment(props: Props) {
  const stripePromise = useMemo(() => getStripePromise(props.publishableKey), [props.publishableKey]);
  return (
    <Elements
      stripe={stripePromise}
      options={{
        clientSecret: props.clientSecret,
        locale: props.locale,
        appearance: {
          theme: "night",
          variables: {
            colorPrimary: "#d4a373",
            colorBackground: "#141414",
            colorText: "#f5f5f5",
            colorTextSecondary: "#c3c3c8",
            colorDanger: "#f09a9a",
            fontFamily: "Inter, 'Noto Sans JP', system-ui, sans-serif",
            borderRadius: "0px",
            spacingUnit: "5px",
          },
          rules: {
            ".Input": { border: "1px solid rgba(255,255,255,0.3)", boxShadow: "none" },
            ".Input:focus": { border: "1px solid #d4a373", boxShadow: "none" },
            ".Tab": { border: "1px solid rgba(255,255,255,0.3)" },
            ".Label": { color: "#c3c3c8" },
          },
        },
      }}
    >
      <PaymentForm {...props} />
    </Elements>
  );
}

function PaymentForm({ amountLabel, returnUrl, onSucceeded }: Props) {
  const t = useTranslations("booking");
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setMessage(null);
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: returnUrl },
      redirect: "if_required",
    });
    if (error) {
      setMessage(error.message ?? t("errorGeneric"));
      setSubmitting(false);
      return;
    }
    // requires_capture = カードの利用枠を確保した状態（Beds24 への登録を済ませてから、サーバー側で請求する）
    if (paymentIntent && ["succeeded", "processing", "requires_capture"].includes(paymentIntent.status)) {
      await onSucceeded(paymentIntent.id);
      return;
    }
    setMessage(t("failedLead"));
    setSubmitting(false);
  }

  return (
    <form onSubmit={onSubmit}>
      <PaymentElement options={{ layout: { type: "tabs", defaultCollapsed: false }, wallets: { applePay: "auto", googlePay: "auto" } }} />
      {message ? (
        <p className="mt-4 text-base text-alert" role="alert">
          {message}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="mt-8 w-full" disabled={!stripe || submitting}>
        {submitting ? t("paying") : t("pay", { amount: amountLabel })}
      </Button>
    </form>
  );
}
