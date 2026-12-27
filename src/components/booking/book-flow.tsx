"use client";

import { ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AvailabilityCalendar } from "@/components/reserve/availability-calendar";
import { useStay } from "@/components/reserve/stay-context";
import { useToday } from "@/components/reserve/use-today";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Textarea } from "@/components/ui/field";
import { Stepper } from "@/components/ui/stepper";
import { Link, useRouter } from "@/i18n/navigation";
import { localePrefix } from "@/i18n/routing";
import { formatShortDate, nightsBetween } from "@/lib/calendar-utils";
import { countryOptions } from "@/lib/countries";
import { formatJPY } from "@/lib/money";
import type { PriceBreakdown } from "@/lib/pricing";
import type { StayTimeChoice, StayTimeKind, StayTimes } from "@/lib/stay-times";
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
  pricingType: "per_stay" | "per_night" | "per_guest" | "per_unit" | "per_hour";
  maxQuantity: number;
  purposes: Purpose[];
  unitLabel: string;
};

/** アーリーチェックイン・レイトチェックアウトで選べる時刻 */
export type TimeOfferView = { id: string; kind: StayTimeKind; purposes: Purpose[]; choices: StayTimeChoice[] };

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
  /** 通常のチェックイン・チェックアウト時刻 */
  times: StayTimes;
  timeOffers: TimeOfferView[];
  initial: { checkIn: string | null; checkOut: string | null; adults: number; children: number; purpose: Purpose };
  /** 日程が未選択のときに、カレンダーで最初に表示する月 */
  initialMonth: string | null;
  /** trial：請求のない試し予約 / closed：まだ受け付けていない（日程と料金の目安だけを見られる） */
  state: "open" | "trial" | "closed";
  stripeKey: string | null;
  uploadEnabled: boolean;
  policyLines: string[];
  houseRules: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** ひし形の印が付いた、1つだけ選ぶ欄の1行 */
function ChoiceRow({
  name,
  value,
  checked,
  disabled = false,
  onSelect,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-14 items-center gap-4 border-b border-rule text-base text-soft transition-colors has-checked:text-fg",
        disabled ? "cursor-default opacity-50" : "cursor-pointer hover:text-fg",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onSelect} className="peer sr-only" />
      <span
        aria-hidden
        className="flex h-5 w-5 shrink-0 rotate-45 scale-[0.72] items-center justify-center border border-rule-strong peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
      />
      {children}
    </label>
  );
}

export function BookFlow(props: Props) {
  const t = useTranslations();
  const locale = useLocale() as "ja" | "en";
  const router = useRouter();
  const countries = useMemo(() => countryOptions(locale), [locale]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stay, setStay] = useState(props.initial);
  const [addonQty, setAddonQty] = useState<Record<string, number>>({});
  /** 通常の時刻から動かす幅（分）。選んでいなければ入らない */
  const [moved, setMoved] = useState<Partial<Record<StayTimeKind, number>>>({});
  const totalGuests = stay.adults + stay.children;
  const shared = useStay();
  const setSharedRange = shared?.setRange;
  const setSharedGuests = shared?.setGuests;
  const [guests, setGuests] = useState<GuestFormState[]>(() => Array.from({ length: totalGuests }, () => emptyGuest(locale)));
  const [specialRequests, setSpecialRequests] = useState("");
  const [agree, setAgree] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<number, Partial<Record<keyof GuestFormState, string>>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** 決済に進もうとして、選んだ日程が断られた理由（日程を選び直すまで表示する） */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutData | null>(null);
  /** 入力中に表示していた合計。決済に進むときの再計算で変わったときだけ入る */
  const [previousTotal, setPreviousTotal] = useState<number | null>(null);
  const [expired, setExpired] = useState(false);
  const [paying, setPaying] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);

  const availableAddons = props.addons.filter((a) => a.purposes.includes(stay.purpose));
  const selectedAddons = availableAddons
    .filter((a) => (addonQty[a.id] ?? 0) > 0)
    .map((a) => ({ addonId: a.id, quantity: addonQty[a.id] }));
  const timeOffers = props.timeOffers.filter((o) => o.purposes.includes(stay.purpose));
  const selectedTimes = timeOffers.flatMap((o) => {
    const minutes = moved[o.kind];
    return minutes ? [{ addonId: o.id, quantity: 1, minutes }] : [];
  });
  const selections = [...selectedAddons, ...selectedTimes];

  const today = useToday(props.today);
  const quote = useQuote({ slug: props.slug, ...stay, addons: selections }, `${today} ${refusal ?? ""}`);
  const q = quote.data;
  const ready = Boolean(stay.checkIn && stay.checkOut);
  const closed = props.state === "closed";
  const quoteError = ready && q?.error ? errorMessageArgs(q.error) : null;
  /** 選んだ日程の見積りを出せない理由 */
  const problem = quoteError ? t(`errors.${quoteError[0]}`, quoteError[1]) : ready && quote.failed && !q ? t("booking.errorGeneric") : null;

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

  // 日程を選び直して受けられなくなった時刻は、選択を外す（知らないうちに料金に戻らないように）
  useEffect(() => {
    if (!q?.ok) return;
    setMoved((m) => ({
      early_check_in: q.stayTimes.early_check_in ? m.early_check_in : undefined,
      late_check_out: q.stayTimes.late_check_out ? m.late_check_out : undefined,
    }));
  }, [q]);

  // ここで選び直した日程・人数を、トップページなどの予約欄にも引き継ぐ
  useEffect(() => {
    if (props.initial.checkIn || stay.checkIn) setSharedRange?.(stay.checkIn, stay.checkOut);
  }, [props.initial.checkIn, stay.checkIn, stay.checkOut, setSharedRange]);
  useEffect(() => setSharedGuests?.(stay.adults, stay.children), [stay.adults, stay.children, setSharedGuests]);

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
      if (i === 0 && !EMAIL_RE.test(g.email.trim())) e.email = g.email.trim() ? t("errors.email_invalid") : req;
      if (i === 0 && g.phone.replace(/\D/g, "").length < 6) e.phone = g.phone.trim() ? t("errors.phone_invalid") : req;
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

  /** 最初の未入力・誤りの欄へ移動して、入力できる状態にする */
  function focusFirstError() {
    requestAnimationFrame(() => {
      const field = detailsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!field) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    });
  }

  async function submitCheckout() {
    setFormError(null);
    if (!validateGuests()) {
      setFormError(t("errors.guest_info"));
      focusFirstError();
      return;
    }
    if (!agree) {
      setFormError(t("booking.agreeFirst"));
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
          addons: selections,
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
        const reason = errorText(data.error, data.details);
        // 手続き中に空室や条件が変わった場合や、締め切りを過ぎた場合は、日程の選び直しへ戻る
        if (["unavailable", "min_nights", "max_nights", "no_check_in", "no_check_out", "past_date", "too_late"].includes(data.error)) {
          setRefusal(reason);
          setStep(1);
        } else if (data.error === "stay_time_unavailable") {
          // 前後に予約が入ったか、受付の設定が変わった。通常の時刻に戻し、選べる時刻を取り直す
          setMoved({});
          setRefusal(reason);
          setStep(1);
          router.refresh();
        } else setFormError(reason);
        return;
      }
      const created = data as CheckoutData;
      setCheckout(created);
      setPreviousTotal(q && q.breakdown.grandTotal !== created.breakdown.grandTotal ? q.breakdown.grandTotal : null);
      rememberPendingCheckout({ id: created.bookingId, token: created.accessToken });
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
      <div className="flex items-baseline justify-between gap-4 border-t border-rule pt-5 lg:hidden">
        <span className="text-base text-soft">{t("common.totalTaxIncluded")}</span>
        <span className="price font-display text-[2rem] font-medium leading-none text-fg">{formatJPY(breakdown.grandTotal, locale)}</span>
      </div>
    ) : null;
  const unitOf = (a: AddonView) =>
    a.pricingType === "per_night"
      ? t("booking.perNight")
      : a.pricingType === "per_guest"
        ? t("booking.perGuest")
        : a.pricingType === "per_unit"
          ? a.unitLabel || t("booking.perUnit")
          : t("booking.perStay");

  return (
    <main className="tone-dark">
      <div className="wrap pb-28 pt-[calc(var(--banner-h,0px)+6.5rem)] lg:pt-[calc(var(--banner-h,0px)+9rem)]">
        <h1 className="h-section">{t("booking.title")}</h1>
        {closed ? (
          <div className="mt-8 flex flex-col items-start gap-5 border border-accent p-5 md:flex-row md:items-center md:justify-between md:gap-10 md:p-7">
            <p className="max-w-[44em] text-base leading-7 text-fg">{t("booking.closedNotice")}</p>
            <Link href="/contact" className="text-link shrink-0">
              {t("booking.closedContact")}
            </Link>
          </div>
        ) : null}

        <ol className="mt-9 grid grid-cols-3 gap-2 lg:mt-12" aria-label={t("booking.progress")}>
          {steps.map((label, i) => {
            const n = (i + 1) as 1 | 2 | 3;
            const done = step > n;
            const current = step === n;
            return (
              <li key={label} aria-current={current ? "step" : undefined} className={cn("border-t-2 pt-3", current || done ? "border-accent" : "border-rule")}>
                <button
                  type="button"
                  disabled={!done || step === 3}
                  onClick={() => done && step !== 3 && setStep(n)}
                  className={cn(
                    "min-h-11 cursor-pointer text-left text-sm leading-5 disabled:cursor-default md:text-base",
                    current ? "text-fg" : done ? "text-soft enabled:hover:text-accent" : "text-faint",
                  )}
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-10 grid gap-14 lg:mt-14 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-16">
          <div className="min-w-0">
            {step === 1 ? (
              <div className="space-y-16">
                <section aria-labelledby="book-dates">
                  <h2 id="book-dates" className="h-sub">
                    {t("booking.datesTitle")}
                  </h2>
                  {refusal ? (
                    <p className="notice mt-4 max-w-[40em] text-base text-alert" role="alert">
                      {refusal}
                    </p>
                  ) : null}
                  <div className="-mx-5 mt-6 border-y border-rule bg-surface px-3 py-6 sm:mx-0 sm:border-x sm:p-7">
                    <AvailabilityCalendar
                      slug={props.slug}
                      today={today}
                      checkIn={stay.checkIn}
                      checkOut={stay.checkOut}
                      onChange={(checkIn, checkOut) => {
                        // チェックアウト日も選び終えてから消す（途中で消すと、カレンダーの位置が動いて押し間違える）
                        if (checkOut || !checkIn) setRefusal(null);
                        setStay((s) => ({ ...s, checkIn, checkOut }));
                      }}
                      minNightsDefault={props.minNightsDefault}
                      initialMonth={props.initialMonth}
                    />
                  </div>
                  {/* 広い画面では、右のご予約内容に同じ文が見えている */}
                  {problem && !refusal ? (
                    <p className="notice mt-4 text-base text-alert lg:sr-only" role="alert">
                      {problem}
                    </p>
                  ) : null}
                </section>
                <div className="grid gap-14 md:grid-cols-2 md:gap-10">
                  <section aria-labelledby="book-guests">
                    <h2 id="book-guests" className="h-sub">
                      {t("booking.guestsTitle")}
                    </h2>
                    <div className="mt-5 divide-y divide-rule border-y border-rule">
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
                    <p className="label mt-3">{t("reserve.guestLimit", { count: props.maxGuests })}</p>
                  </section>
                  <fieldset>
                    <legend className="h-sub">{t("booking.purpose")}</legend>
                    <div className="mt-5 border-t border-rule">
                      {(["stay", "studio", "showroom"] as const).map((p) => (
                        <ChoiceRow
                          key={p}
                          name="purpose"
                          value={p}
                          checked={stay.purpose === p}
                          onSelect={() => setStay((s) => ({ ...s, purpose: p }))}
                        >
                          {t(`booking.purpose_${p}`)}
                        </ChoiceRow>
                      ))}
                    </div>
                  </fieldset>
                </div>
                {timeOffers.length ? (
                  <section aria-labelledby="book-times">
                    <h2 id="book-times" className="h-sub">
                      {t("booking.timesTitle")}
                    </h2>
                    <div className="mt-5 grid gap-8 md:grid-cols-2 md:gap-10">
                      {timeOffers.map((o) => {
                        const early = o.kind === "early_check_in";
                        const label = (time: string) => t(early ? "guide.from" : "guide.until", { time });
                        const unavailable = ready && q?.ok === true && !q.stayTimes[o.kind];
                        const current = unavailable ? 0 : (moved[o.kind] ?? 0);
                        const choices = [{ minutes: 0, time: early ? props.times.checkIn : props.times.checkOut, price: null }, ...o.choices];
                        return (
                          <fieldset key={o.kind}>
                            <legend className="label">{t(early ? "common.checkIn" : "common.checkOut")}</legend>
                            <div className="mt-3 border-t border-rule">
                              {choices.map((c) => (
                                <ChoiceRow
                                  key={c.minutes}
                                  name={o.kind}
                                  value={String(c.minutes)}
                                  checked={current === c.minutes}
                                  disabled={unavailable && c.minutes > 0}
                                  onSelect={() => setMoved((m) => ({ ...m, [o.kind]: c.minutes || undefined }))}
                                >
                                  <span className="flex min-w-0 flex-1 items-baseline justify-between gap-4">
                                    <span className="tabular-nums">{label(c.time)}</span>
                                    <span className="price text-[0.95rem] text-soft">
                                      {c.price == null ? t("booking.timeStandard") : c.price === 0 ? t("booking.timeFree") : `+${formatJPY(c.price, locale)}`}
                                    </span>
                                  </span>
                                </ChoiceRow>
                              ))}
                            </div>
                            {unavailable ? (
                              <p className="mt-3 text-[0.95rem] leading-6 text-soft">{t(early ? "booking.earlyUnavailable" : "booking.lateUnavailable")}</p>
                            ) : null}
                          </fieldset>
                        );
                      })}
                    </div>
                  </section>
                ) : null}
                {props.addons.length ? (
                  <section aria-labelledby="book-addons">
                    <h2 id="book-addons" className="h-sub">
                      {t("booking.addons")}
                    </h2>
                    {availableAddons.length === 0 ? (
                      <p className="body mt-4">{t("booking.addonsNone")}</p>
                    ) : (
                      <ul className="mt-5 divide-y divide-rule border-y border-rule">
                        {availableAddons.map((a) => (
                          <li key={a.id} className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
                            <div className="min-w-0">
                              <p className="text-base text-fg">{a.name}</p>
                              {a.description ? <p className="mt-1 text-[0.95rem] leading-6 text-soft">{a.description}</p> : null}
                              <p className="mt-2 text-[0.95rem] text-soft">
                                <span className="price text-fg">{formatJPY(a.price, locale)}</span> {unitOf(a)}
                              </p>
                            </div>
                            <div className="shrink-0 sm:w-56">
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
                ) : null}
                {mobileTotal}
                <Button
                  size="lg"
                  className="w-full md:w-auto"
                  disabled={closed || !ready || !q?.ok || quote.loading}
                  onClick={() => {
                    setFormError(null);
                    setRefusal(null);
                    setStep(2);
                  }}
                >
                  {t("booking.toGuestInfo")}
                </Button>
              </div>
            ) : null}

            {step === 2 ? (
              <div ref={detailsRef} className="space-y-12">
                <div className="space-y-4">
                  {props.state === "trial" ? (
                    <p className="border border-accent px-5 py-4 text-[0.95rem] leading-7 text-accent">{t("booking.demoDataNote")}</p>
                  ) : null}
                  <p className="body max-w-[44em]">{t("booking.registryNote")}</p>
                </div>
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
                <Field label={t("booking.specialRequests")} htmlFor="requests" hint={t("booking.specialRequestsPlaceholder")}>
                  <Textarea id="requests" value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} maxLength={2000} />
                </Field>
                <div className="border-t border-rule">
                  <Terms title={t("booking.cancelPolicyTitle")} lines={props.policyLines} />
                  <Terms title={t("booking.houseRulesTitle")} lines={props.houseRules} />
                  <div className="pt-6">
                    <Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)} label={t("booking.agreeTerms")} />
                    <p className="ml-8 mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
                      <Link href="/legal/terms" target="_blank" className="text-link">
                        {t("booking.termsLink")}
                      </Link>
                      <Link href="/legal/privacy" target="_blank" className="text-link">
                        {t("booking.privacyLink")}
                      </Link>
                    </p>
                  </div>
                </div>
                {formError ? (
                  <p className="notice text-base text-alert" role="alert">
                    {formError}
                  </p>
                ) : null}
                {mobileTotal}
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Button variant="ghost" onClick={() => setStep(1)}>
                    {t("common.back")}
                  </Button>
                  <Button size="lg" onClick={submitCheckout} disabled={submitting}>
                    {submitting ? t("common.loading") : t("booking.toPayment")}
                  </Button>
                </div>
              </div>
            ) : null}

            {step === 3 && checkout ? (
              <div className="space-y-8">
                {expired ? (
                  <div className="border border-alert p-6 md:p-8">
                    <p className="text-base leading-7 text-fg" role="alert">
                      {t("booking.holdExpired")}
                    </p>
                    <Button variant="outline" className="mt-6" onClick={backToDetails}>
                      {t("booking.restart")}
                    </Button>
                  </div>
                ) : (
                  <>
                    <HoldTimer expiresAt={checkout.holdExpiresAt} label={t("booking.holdTimer")} onExpire={onExpire} />
                    {previousTotal !== null ? (
                      <p className="border border-accent px-5 py-4 text-base leading-7 text-fg" role="status">
                        {t("booking.priceChanged", {
                          before: formatJPY(previousTotal, locale),
                          after: formatJPY(checkout.breakdown.grandTotal, locale),
                        })}
                      </p>
                    ) : null}
                    <div className="border border-rule bg-surface p-5 md:p-9">
                      {checkout.paymentMode === "stripe" && checkout.clientSecret && props.stripeKey ? (
                        <StripePayment
                          publishableKey={props.stripeKey}
                          clientSecret={checkout.clientSecret}
                          locale={locale}
                          amountLabel={formatJPY(checkout.breakdown.grandTotal, locale)}
                          returnUrl={`${window.location.origin}${localePrefix(locale)}${completeUrl(checkout)}`}
                          onSucceeded={onStripeSucceeded}
                        />
                      ) : (
                        <div>
                          <h2 className="h-sub">{t("booking.demoPaymentTitle")}</h2>
                          <p className="body mt-3">{t("booking.demoPaymentBody")}</p>
                          <Button size="lg" className="mt-8 w-full" onClick={onDemoPay} disabled={paying}>
                            {paying ? t("booking.paying") : t("booking.demoPay")}
                          </Button>
                        </div>
                      )}
                    </div>
                    {checkout.liveVerified || checkout.paymentMode === "stripe" ? (
                      <ul className="space-y-2 text-[0.95rem] leading-7 text-soft">
                        {checkout.liveVerified ? <Assurance>{t("booking.liveVerified")}</Assurance> : null}
                        {checkout.paymentMode === "stripe" ? <Assurance>{t("booking.securePayment")}</Assurance> : null}
                      </ul>
                    ) : null}
                    {formError ? (
                      <p className="notice text-base text-alert" role="alert">
                        {formError}
                      </p>
                    ) : null}
                    <Button variant="ghost" className="px-0" onClick={backToDetails} disabled={paying}>
                      {t("booking.editDetails")}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--banner-h,0px)+6.5rem)] lg:self-start">
            <div className="border border-rule bg-surface">
              {props.image ? (
                <div className="relative aspect-[16/9]">
                  <Image src={props.image.url} alt={props.image.alt} fill sizes="(min-width: 1024px) 25rem, 100vw" className="object-cover" />
                </div>
              ) : null}
              <div className="p-6 md:p-7">
                <p className="font-caps text-xl tracking-[0.1em] text-gold">{props.propertyName}</p>
                <p className="label mt-1">{props.location}</p>
                <dl className="mt-6 grid grid-cols-2 border border-rule">
                  <div className="border-r border-rule px-4 py-3">
                    <dt className="label">{t("common.checkIn")}</dt>
                    <dd className="text-base text-fg">{stay.checkIn ? formatShortDate(stay.checkIn, locale) : t("reserve.noDate")}</dd>
                  </div>
                  <div className="px-4 py-3">
                    <dt className="label">{t("common.checkOut")}</dt>
                    <dd className="text-base text-fg">{stay.checkOut ? formatShortDate(stay.checkOut, locale) : t("reserve.noDate")}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-[0.95rem] leading-7 text-soft">
                  {[
                    ready ? t("common.nights", { count: nightsBetween(stay.checkIn!, stay.checkOut!) }) : null,
                    t("common.guestsCount", { count: totalGuests }),
                    stay.purpose === "stay" ? null : t(`booking.purpose_${stay.purpose}`),
                  ]
                    .filter(Boolean)
                    .join(locale === "ja" ? "・" : ", ")}
                </p>
                <div className={cn("mt-4 border-t border-rule pt-4 transition-opacity", quote.loading && step !== 3 && "opacity-50")}>
                  {!ready || (step === 1 && refusal) ? (
                    <p className="text-[0.95rem] leading-7 text-soft">{t("booking.chooseDatesHint")}</p>
                  ) : problem && step !== 3 ? (
                    <p className="notice text-base text-alert" role={step === 1 ? undefined : "alert"}>
                      {problem}
                    </p>
                  ) : breakdown ? (
                    <PriceSummary breakdown={breakdown} locale={locale} savings={step === 3 ? undefined : q?.directSavings} />
                  ) : null}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

/** 同意の前に読める規定・ルール */
function Terms({ title, lines }: { title: string; lines: string[] }) {
  return (
    <details className="group border-b border-rule">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-base text-fg [&::-webkit-details-marker]:hidden">
        {title}
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-accent transition-transform duration-300 group-open:rotate-45" aria-hidden>
          <path d="M8 1.5v13M1.5 8h13" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </summary>
      <ul className="space-y-2 pb-6 pr-10 text-[0.95rem] leading-7 text-soft">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </details>
  );
}

function Assurance({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-accent" strokeWidth={1.5} aria-hidden />
      {children}
    </li>
  );
}
