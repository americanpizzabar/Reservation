"use client";

import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Textarea } from "@/components/ui/field";
import { AvailabilityCalendar } from "@/components/villa/availability-calendar";
import { Stepper } from "@/components/villa/booking-card";
import { Link, useRouter } from "@/i18n/navigation";
import { localePrefix } from "@/i18n/routing";
import { formatShortDate, nightsBetween } from "@/lib/calendar-utils";
import { countryOptions } from "@/lib/countries";
import { formatJPY } from "@/lib/money";
import type { PriceBreakdown } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { emptyGuest, GuestForm, needsPassport, type GuestFormState } from "./guest-form";
import { HoldTimer } from "./hold-timer";
import { forgetPendingCheckout, releasePendingCheckout, rememberPendingCheckout } from "./pending-checkout";
import { PriceSummary } from "./price-summary";
import { StripePayment } from "./stripe-payment";
import { errorMessageArgs, useQuote } from "./use-quote";

type Purpose = "stay" | "studio" | "showroom";

export type AddonView = {
  id: string;
  name: string;
  description: string;
  price: number;
  pricingType: "per_stay" | "per_night" | "per_guest" | "per_unit";
  maxQuantity: number;
  purposes: Purpose[];
  unitLabel: string;
};

type CheckoutData = {
  bookingId: string;
  bookingCode: string;
  accessToken: string;
  holdExpiresAt: string;
  breakdown: PriceBreakdown;
  paymentMode: "stripe" | "demo";
  clientSecret: string | null;
  liveVerified: boolean;
};

type Props = {
  slug: string;
  propertyName: string;
  location: string;
  image?: { url: string; alt: string };
  maxGuests: number;
  minNightsDefault: number;
  today: string;
  addons: AddonView[];
  initial: { checkIn: string | null; checkOut: string | null; adults: number; children: number; purpose: Purpose };
  payment: { mode: "stripe" | "demo" | "unavailable"; publishableKey: string | null };
  uploadEnabled: boolean;
  demo: boolean;
  policyLines: string[];
  houseRules: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BookFlow(props: Props) {
  const t = useTranslations();
  const locale = useLocale() as "ja" | "en";
  const router = useRouter();
  const countries = useMemo(() => countryOptions(locale), [locale]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stay, setStay] = useState(props.initial);
  const [addonQty, setAddonQty] = useState<Record<string, number>>({});
  const totalGuests = stay.adults + stay.children;
  const [guests, setGuests] = useState<GuestFormState[]>(() => Array.from({ length: totalGuests }, () => emptyGuest(locale)));
  const [specialRequests, setSpecialRequests] = useState("");
  const [agree, setAgree] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<number, Partial<Record<keyof GuestFormState, string>>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutData | null>(null);
  const [expired, setExpired] = useState(false);
  const [paying, setPaying] = useState(false);

  const availableAddons = props.addons.filter((a) => a.purposes.includes(stay.purpose));
  const selectedAddons = availableAddons
    .filter((a) => (addonQty[a.id] ?? 0) > 0)
    .map((a) => ({ addonId: a.id, quantity: addonQty[a.id] }));

  const quote = useQuote({ slug: props.slug, ...stay, addons: selectedAddons });
  const q = quote.data;
  const ready = Boolean(stay.checkIn && stay.checkOut);
  const quoteError = ready && q?.error ? errorMessageArgs(q.error) : null;

  // 宿泊者数に合わせて名簿フォームの数を調整
  useEffect(() => {
    setGuests((prev) =>
      prev.length === totalGuests
        ? prev
        : prev.length > totalGuests
          ? prev.slice(0, totalGuests)
          : [...prev, ...Array.from({ length: totalGuests - prev.length }, () => emptyGuest(locale))],
    );
  }, [totalGuests, locale]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  const errorText = useCallback(
    (code: string, details?: unknown) => {
      const key = `errors.${code}`;
      if (!t.has(key)) return t("booking.errorGeneric");
      const d = (details ?? {}) as Record<string, unknown>;
      const num = (k: string, fallback: number) => (typeof d[k] === "number" ? (d[k] as number) : fallback);
      return t(key, {
        minNights: num("minNights", props.minNightsDefault),
        maxGuests: num("maxGuests", props.maxGuests),
        maxDays: num("maxDays", 365),
        maxNights: num("maxNights", 30),
      });
    },
    [t, props.maxGuests, props.minNightsDefault],
  );

  function validateGuests(): boolean {
    const errs: Record<number, Partial<Record<keyof GuestFormState, string>>> = {};
    const req = t("common.required");
    guests.forEach((g, i) => {
      const e: Partial<Record<keyof GuestFormState, string>> = {};
      if (!g.fullName.trim()) e.fullName = req;
      if (i === 0 && !EMAIL_RE.test(g.email.trim())) e.email = req;
      if (i === 0 && g.phone.replace(/\D/g, "").length < 6) e.phone = req;
      if (!g.sameAddress && !g.address.trim()) e.address = req;
      if (!g.occupation.trim()) e.occupation = req;
      if (!g.nationality) e.nationality = req;
      if (needsPassport(g)) {
        if (!g.passportNumber.trim()) e.passportNumber = req;
        if (props.uploadEnabled && !g.passportUploadToken) e.passportUploadToken = t("errors.passport_image_required");
      }
      if (Object.keys(e).length) errs[i] = e;
    });
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function submitCheckout() {
    setFormError(null);
    if (!validateGuests()) {
      setFormError(t("errors.guest_info"));
      return;
    }
    if (!agree) {
      setFormError(t("booking.agreeTerms"));
      return;
    }
    setSubmitting(true);
    try {
      const primary = guests[0];
      const res = await fetch("/api/bookings/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: props.slug,
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
          adults: stay.adults,
          children: stay.children,
          purpose: stay.purpose,
          addons: selectedAddons,
          locale,
          specialRequests: specialRequests.trim() || undefined,
          agreeTerms: true,
          previousBooking: checkout ? { id: checkout.bookingId, token: checkout.accessToken } : undefined,
          guests: guests.map((g, i) => ({
            fullName: g.fullName.trim(),
            email: i === 0 ? g.email.trim() : undefined,
            phone: i === 0 ? g.phone.trim() : undefined,
            address: (g.sameAddress ? primary.address : g.address).trim(),
            occupation: g.occupation.trim(),
            nationality: g.nationality,
            hasJapaneseAddress: g.nationality === "JP" ? true : g.hasJapaneseAddress,
            passportNumber: needsPassport(g) ? g.passportNumber.trim() : undefined,
            passportUploadToken: needsPassport(g) && g.passportUploadToken ? g.passportUploadToken : undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (typeof data?.details?.index === "number") {
          const idx = data.details.index as number;
          const field: keyof GuestFormState = String(data.error).startsWith("passport_") && data.error !== "passport_required" ? "passportUploadToken" : "passportNumber";
          setFieldErrors((prev) => ({ ...prev, [idx]: { ...prev[idx], [field]: errorText(data.error) } }));
        }
        setFormError(errorText(data.error, data.details));
        if (data.error === "unavailable") setStep(1);
        return;
      }
      setCheckout(data as CheckoutData);
      rememberPendingCheckout({ id: (data as CheckoutData).bookingId, token: (data as CheckoutData).accessToken });
      setExpired(false);
      setStep(3);
    } catch {
      setFormError(t("booking.errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  }

  const completeUrl = (c: CheckoutData) => `/book/${props.slug}/complete?booking=${c.bookingId}&t=${encodeURIComponent(c.accessToken)}`;

  async function onStripeSucceeded(paymentIntentId: string) {
    if (!checkout) return;
    setPaying(true);
    await fetch(`/api/bookings/${checkout.bookingId}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: checkout.accessToken, paymentIntentId }),
    }).catch(() => undefined);
    forgetPendingCheckout();
    router.push(completeUrl(checkout));
  }

  async function onDemoPay() {
    if (!checkout) return;
    setPaying(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/bookings/${checkout.bookingId}/demo-pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: checkout.accessToken }),
      });
      if (!res.ok) throw new Error(String(res.status));
      forgetPendingCheckout();
      router.push(completeUrl(checkout));
    } catch {
      setPaying(false);
      setFormError(t("booking.errorGeneric"));
    }
  }

  const onExpire = useCallback(() => setExpired(true), []);

  /** 決済画面から入力へ戻る：仮押さえを即時解放（日程を選び直す際に自分の仮押さえで満室扱いにならないように） */
  const backToDetails = useCallback(() => {
    void releasePendingCheckout();
    setExpired(false);
    setStep(2);
  }, []);
  const breakdown = step === 3 && checkout ? checkout.breakdown : q?.breakdown;
  const steps = [t("booking.step1"), t("booking.step2"), t("booking.step3")];
  const mobileTotal =
    ready && breakdown && !quoteError ? (
      <div className="flex items-baseline justify-between border-t border-line pt-5 lg:hidden">
        <span className="text-xs tracking-[0.18em] text-mist">{t("common.totalTaxIncluded")}</span>
        <span className="price text-2xl text-paper">{formatJPY(breakdown.grandTotal, locale)}</span>
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-28 pt-28 md:px-10 md:pt-36">
      <p className="eyebrow">{props.propertyName}</p>
      <h1 className="display mt-4 text-4xl md:text-5xl">{t("booking.title")}</h1>

      <ol className="mt-10 grid grid-cols-3 border-b border-line" aria-label="steps">
        {steps.map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3;
          const done = step > n;
          return (
            <li key={label} className={cn("relative pb-4", step === n ? "text-paper" : done ? "text-amber" : "text-fog")}>
              <button
                type="button"
                disabled={!done || step === 3}
                onClick={() => done && step !== 3 && setStep(n)}
                className="cursor-pointer text-left disabled:cursor-default"
              >
                <span className="block font-caps text-[0.6rem] tracking-[0.35em]">0{n}</span>
                <span className="mt-1 block text-xs tracking-wider md:text-sm">{label}</span>
              </button>
              {step === n ? <span className="absolute inset-x-0 -bottom-px h-px bg-amber" /> : null}
            </li>
          );
        })}
      </ol>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          {step === 1 ? (
            <div className="space-y-14">
              <section>
                <h2 className="eyebrow">{t("common.selectDates")}</h2>
                <div className="mt-6 border border-line bg-ink-900 p-4 md:p-6">
                  <AvailabilityCalendar
                    slug={props.slug}
                    today={props.today}
                    checkIn={stay.checkIn}
                    checkOut={stay.checkOut}
                    onChange={(checkIn, checkOut) => setStay((s) => ({ ...s, checkIn, checkOut }))}
                    minNightsDefault={props.minNightsDefault}
                  />
                </div>
              </section>
              <section className="grid gap-12 md:grid-cols-2">
                <div>
                  <h2 className="eyebrow">{t("common.guests")}</h2>
                  <div className="mt-4 divide-y divide-line border-y border-line">
                    <Stepper
                      label={t("common.adults")}
                      value={stay.adults}
                      min={1}
                      max={props.maxGuests - stay.children}
                      onChange={(v) => setStay((s) => ({ ...s, adults: v }))}
                    />
                    <Stepper
                      label={t("common.children")}
                      hint={t("common.childrenHint")}
                      value={stay.children}
                      min={0}
                      max={props.maxGuests - stay.adults}
                      onChange={(v) => setStay((s) => ({ ...s, children: v }))}
                    />
                  </div>
                  <p className="mt-3 text-xs text-fog">{t("common.maxGuests", { count: props.maxGuests })}</p>
                </div>
                <div>
                  <h2 className="eyebrow">{t("booking.purpose")}</h2>
                  <div className="mt-4 grid gap-2">
                    {(["stay", "studio", "showroom"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setStay((s) => ({ ...s, purpose: p }))}
                        aria-pressed={stay.purpose === p}
                        className={cn(
                          "flex cursor-pointer items-center justify-between border px-4 py-3 text-left text-sm transition-colors",
                          stay.purpose === p ? "border-amber text-paper" : "border-line text-mist hover:border-line-strong",
                        )}
                      >
                        {t(`booking.purpose_${p}`)}
                        <span className={cn("h-2 w-2 rounded-full", stay.purpose === p ? "bg-amber" : "bg-ink-600")} />
                      </button>
                    ))}
                  </div>
                </div>
              </section>
              <section>
                <h2 className="eyebrow">{t("booking.addons")}</h2>
                {availableAddons.length === 0 ? (
                  <p className="mt-4 text-sm text-fog">{t("booking.addonsNone")}</p>
                ) : (
                  <ul className="mt-4 divide-y divide-line border-y border-line">
                    {availableAddons.map((a) => (
                      <li key={a.id} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-[0.95rem] text-paper">{a.name}</p>
                          {a.description ? <p className="mt-1 text-xs leading-5 text-fog">{a.description}</p> : null}
                          <p className="mt-2 text-sm text-amber">
                            {formatJPY(a.price, locale)}{" "}
                            <span className="text-xs text-fog">
                              /{" "}
                              {a.pricingType === "per_night"
                                ? t("booking.perNight")
                                : a.pricingType === "per_guest"
                                  ? t("booking.perGuest")
                                  : a.pricingType === "per_unit"
                                    ? a.unitLabel || t("booking.perUnit")
                                    : t("booking.perStay")}
                            </span>
                          </p>
                        </div>
                        <div className="w-44 shrink-0">
                          <Stepper
                            label={t("booking.quantity")}
                            value={addonQty[a.id] ?? 0}
                            min={0}
                            max={a.maxQuantity}
                            onChange={(v) => setAddonQty((prev) => ({ ...prev, [a.id]: v }))}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {mobileTotal}
              <Button
                size="lg"
                className="w-full md:w-auto"
                disabled={!ready || !q?.ok || quote.loading}
                onClick={() => {
                  setFormError(null);
                  setStep(2);
                }}
              >
                {t("booking.toGuestInfo")}
              </Button>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-8">
              {props.demo ? <p className="border border-amber/40 px-4 py-3 text-xs leading-6 text-amber">{t("booking.demoDataNote")}</p> : null}
              <p className="border-l border-amber/60 pl-4 text-xs leading-6 text-mist">{t("booking.registryNote")}</p>
              {guests.map((g, i) => (
                <GuestForm
                  key={i}
                  index={i}
                  value={g}
                  onChange={(patch) => {
                    setGuests((prev) => prev.map((p, j) => (j === i ? { ...p, ...patch } : p)));
                    // 入力したフィールドのエラー表示を解除
                    setFieldErrors((prev) => {
                      if (!prev[i]) return prev;
                      const next = { ...prev[i] };
                      for (const k of Object.keys(patch) as (keyof GuestFormState)[]) delete next[k];
                      if ("sameAddress" in patch) delete next.address;
                      if ("nationality" in patch || "hasJapaneseAddress" in patch) {
                        delete next.passportNumber;
                        delete next.passportUploadToken;
                      }
                      return { ...prev, [i]: next };
                    });
                  }}
                  countries={countries}
                  uploadEnabled={props.uploadEnabled}
                  quoteToken={q?.quoteToken ?? null}
                  errors={fieldErrors[i] ?? {}}
                />
              ))}
              <Field label={t("booking.specialRequests")} htmlFor="requests">
                <Textarea
                  id="requests"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder={t("booking.specialRequestsPlaceholder")}
                  maxLength={2000}
                />
              </Field>
              <div className="space-y-4 border border-line p-5 md:p-6">
                <details className="group">
                  <summary className="cursor-pointer text-xs tracking-[0.18em] text-mist hover:text-paper">{t("booking.cancelPolicyTitle")}</summary>
                  <ul className="mt-3 space-y-1 text-xs leading-6 text-fog">
                    {props.policyLines.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </details>
                <details className="group">
                  <summary className="cursor-pointer text-xs tracking-[0.18em] text-mist hover:text-paper">{t("booking.houseRulesTitle")}</summary>
                  <ul className="mt-3 space-y-1 text-xs leading-6 text-fog">
                    {props.houseRules.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </details>
                <Checkbox
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                  label={
                    <>
                      {t("booking.agreeTerms")}（
                      <Link href="/legal/terms" target="_blank" className="text-amber underline-offset-4 hover:underline">
                        {t("booking.termsLink")}
                      </Link>{" "}
                      /{" "}
                      <Link href="/legal/privacy" target="_blank" className="text-amber underline-offset-4 hover:underline">
                        {t("booking.privacyLink")}
                      </Link>
                      ）
                    </>
                  }
                />
              </div>
              {formError ? (
                <p className="text-sm text-danger" role="alert">
                  {formError}
                </p>
              ) : null}
              {mobileTotal}
              <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
                <Button variant="ghost" onClick={() => setStep(1)}>
                  ← {t("common.back")}
                </Button>
                <Button size="lg" onClick={submitCheckout} disabled={submitting || props.payment.mode === "unavailable"}>
                  {submitting ? t("common.loading") : t("booking.toPayment")}
                </Button>
              </div>
              {props.payment.mode === "unavailable" ? <p className="text-sm text-danger">{t("errors.payments_unavailable")}</p> : null}
            </div>
          ) : null}

          {step === 3 && checkout ? (
            <div className="space-y-8">
              {expired ? (
                <div className="border border-danger/40 p-6">
                  <p className="text-sm text-danger">{t("booking.holdExpired")}</p>
                  <Button variant="outline" className="mt-6" onClick={backToDetails}>
                    {t("booking.restart")}
                  </Button>
                </div>
              ) : (
                <>
                  <HoldTimer expiresAt={checkout.holdExpiresAt} label={t("booking.holdTimer")} onExpire={onExpire} />
                  {checkout.liveVerified ? (
                    <p className="flex items-center gap-2 text-xs text-success">
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.5} /> {t("booking.liveVerified")}
                    </p>
                  ) : null}
                  <div className="border border-line bg-ink-900 p-5 md:p-8">
                    {checkout.paymentMode === "stripe" && checkout.clientSecret && props.payment.publishableKey ? (
                      <StripePayment
                        publishableKey={props.payment.publishableKey}
                        clientSecret={checkout.clientSecret}
                        locale={locale}
                        amountLabel={formatJPY(checkout.breakdown.grandTotal, locale)}
                        returnUrl={`${window.location.origin}${localePrefix(locale)}${completeUrl(checkout)}`}
                        onSucceeded={onStripeSucceeded}
                      />
                    ) : (
                      <div>
                        <p className="font-caps text-xs tracking-[0.3em] text-amber">{t("booking.demoPaymentTitle")}</p>
                        <p className="mt-4 text-sm leading-7 text-mist">{t("booking.demoPaymentBody")}</p>
                        <div className="mt-6 grid gap-3 border border-dashed border-line-strong p-4 text-sm text-fog sm:grid-cols-3">
                          <span className="tabular-nums">4242 4242 4242 4242</span>
                          <span className="tabular-nums">12 / 34</span>
                          <span className="tabular-nums">CVC 123</span>
                        </div>
                        <Button size="lg" className="mt-8 w-full" onClick={onDemoPay} disabled={paying}>
                          {paying ? t("booking.paying") : t("booking.demoPay")}
                        </Button>
                      </div>
                    )}
                    {checkout.paymentMode === "stripe" ? (
                      <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-fog">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                        {t("booking.securePayment")}
                      </p>
                    ) : null}
                  </div>
                  {formError ? <p className="text-sm text-danger">{formError}</p> : null}
                  <Button variant="ghost" onClick={backToDetails} disabled={paying}>
                    ← {t("booking.editDetails")}
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="border border-line bg-ink-900">
            {props.image ? (
              <div className="relative aspect-[16/9]">
                <Image src={props.image.url} alt={props.image.alt} fill sizes="380px" className="object-cover" />
              </div>
            ) : null}
            <div className="p-6">
              <p className="eyebrow">{props.location}</p>
              <p className="mt-2 font-caps text-xl tracking-[0.2em]">{props.propertyName}</p>
              <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-line py-4 text-sm">
                <div>
                  <dt className="text-[0.65rem] uppercase tracking-[0.2em] text-fog">{t("common.checkIn")}</dt>
                  <dd className="mt-1 text-paper">{stay.checkIn ? formatShortDate(stay.checkIn, locale) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-[0.65rem] uppercase tracking-[0.2em] text-fog">{t("common.checkOut")}</dt>
                  <dd className="mt-1 text-paper">{stay.checkOut ? formatShortDate(stay.checkOut, locale) : "—"}</dd>
                </div>
                <div className="col-span-2 text-mist">
                  {ready ? t("common.nights", { count: nightsBetween(stay.checkIn!, stay.checkOut!) }) + " · " : ""}
                  {t("common.guestsCount", { count: totalGuests })} · {t(`booking.purpose_${stay.purpose}`)}
                </div>
              </dl>
              <div className={cn("mt-5 transition-opacity", quote.loading && step !== 3 && "opacity-50")}>
                {!ready ? (
                  <p className="text-sm text-fog">{t("villa.selectDatesHint")}</p>
                ) : quoteError && step !== 3 ? (
                  <p className="text-sm text-danger" role="alert">
                    {t(`errors.${quoteError[0]}`, quoteError[1])}
                  </p>
                ) : breakdown ? (
                  <PriceSummary breakdown={breakdown} locale={locale} savings={step === 3 ? undefined : q?.directSavings} />
                ) : null}
              </div>
              {step === 1 && formError ? <p className="mt-4 text-sm text-danger">{formError}</p> : null}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
