"use client";

import { Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { errorMessageArgs } from "@/components/booking/use-quote";
import { PriceSummary } from "@/components/booking/price-summary";
import { Price } from "@/components/site/currency";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatShortDate, nightsBetween } from "@/lib/calendar-utils";
import { cn } from "@/lib/utils";
import { useVillaBooking } from "./booking-state";

function bookHref(slug: string, s: { checkIn: string | null; checkOut: string | null; adults: number; children: number }) {
  const q = new URLSearchParams({ checkIn: s.checkIn ?? "", checkOut: s.checkOut ?? "", adults: String(s.adults), children: String(s.children) });
  return `/book/${slug}?${q.toString()}`;
}

function scrollToCalendar() {
  document.getElementById("booking")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function Stepper({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between py-3">
      <div>
        <p className="text-sm text-paper">{label}</p>
        {hint ? <p className="text-[0.7rem] text-fog">{hint}</p> : null}
      </div>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => onChange(value - 1)}
          disabled={value <= min}
          className="flex h-8 w-8 cursor-pointer items-center justify-center border border-line-strong text-mist transition-colors hover:border-amber hover:text-amber disabled:cursor-default disabled:opacity-25"
          aria-label={`${label} -`}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="w-5 text-center tabular-nums text-paper">{value}</span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={value >= max}
          className="flex h-8 w-8 cursor-pointer items-center justify-center border border-line-strong text-mist transition-colors hover:border-amber hover:text-amber disabled:cursor-default disabled:opacity-25"
          aria-label={`${label} +`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function BookingCard({ lowestPrice }: { lowestPrice: number | null }) {
  const t = useTranslations();
  const locale = useLocale();
  const { slug, state, quote, maxGuests, setGuests } = useVillaBooking();
  const ready = Boolean(state.checkIn && state.checkOut);
  const q = quote.data;
  const error = ready && q?.error ? errorMessageArgs(q.error) : null;
  const canBook = ready && q?.ok && !quote.loading;

  return (
    <div className="glass border border-line p-7">
      <div className="flex items-baseline justify-between gap-3">
        {lowestPrice != null ? (
          <p className="text-sm text-mist">
            {t("common.fromPrefix")}
            <Price amount={lowestPrice} locale={locale} className="text-3xl font-light text-paper" inline />
            {t("common.from")} <span className="text-xs">{t("common.perNight")}</span>
          </p>
        ) : null}
        <span className="font-caps text-[0.58rem] tracking-[0.28em] text-amber">{t("villa.bookingCardDirect")}</span>
      </div>

      <button
        type="button"
        onClick={scrollToCalendar}
        className="mt-6 grid w-full cursor-pointer grid-cols-2 border border-line-strong text-left transition-colors hover:border-amber/60"
      >
        <span className="border-r border-line-strong px-4 py-3">
          <span className="block font-caps text-[0.58rem] tracking-[0.3em] text-amber">{t("common.checkIn")}</span>
          <span className="mt-1 block text-sm text-paper">{state.checkIn ? formatShortDate(state.checkIn, locale) : t("common.addDates")}</span>
        </span>
        <span className="px-4 py-3">
          <span className="block font-caps text-[0.58rem] tracking-[0.3em] text-amber">{t("common.checkOut")}</span>
          <span className="mt-1 block text-sm text-paper">{state.checkOut ? formatShortDate(state.checkOut, locale) : t("common.addDates")}</span>
        </span>
      </button>

      <div className="mt-4 divide-y divide-line border-y border-line">
        <Stepper
          label={t("common.adults")}
          value={state.adults}
          min={1}
          max={maxGuests - state.children}
          onChange={(v) => setGuests(v, state.children)}
        />
        <Stepper
          label={t("common.children")}
          hint={t("common.childrenHint")}
          value={state.children}
          min={0}
          max={maxGuests - state.adults}
          onChange={(v) => setGuests(state.adults, v)}
        />
      </div>

      <div className={cn("mt-6 min-h-12 transition-opacity", quote.loading && "opacity-50")}>
        {!ready ? (
          <p className="text-sm leading-6 text-fog">{t("villa.selectDatesHint")}</p>
        ) : error ? (
          <p className="text-sm text-danger" role="alert">
            {t(`errors.${error[0]}`, error[1])}
          </p>
        ) : q ? (
          <PriceSummary breakdown={q.breakdown} locale={locale} savings={q.directSavings} />
        ) : quote.failed ? (
          <p className="text-sm text-danger">{t("booking.errorGeneric")}</p>
        ) : null}
      </div>

      {canBook ? (
        <Link href={bookHref(slug, state)} className={buttonVariants({ size: "lg", className: "mt-7 w-full" })}>
          {t("common.bookNow")}
        </Link>
      ) : (
        <button type="button" onClick={scrollToCalendar} className={buttonVariants({ size: "lg", className: "mt-7 w-full" })}>
          {ready ? t("common.bookNow") : t("common.selectDates")}
        </button>
      )}
      <p className="mt-4 text-center text-[0.7rem] tracking-wider text-fog">{t("villa.bookingCardNoCharge")}</p>
    </div>
  );
}

export function MobileBookingBar({ lowestPrice }: { lowestPrice: number | null }) {
  const t = useTranslations();
  const locale = useLocale();
  const { slug, state, quote } = useVillaBooking();
  const ready = Boolean(state.checkIn && state.checkOut);
  const q = quote.data;
  const canBook = ready && q?.ok && !quote.loading;
  return (
    <div className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line px-5 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3.5 lg:hidden">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          {canBook && q ? (
            <>
              <Price amount={q.breakdown.grandTotal} locale={locale} className="text-lg text-paper" inline />
              <p className="truncate text-[0.7rem] text-mist">
                {formatShortDate(state.checkIn!, locale)} – {formatShortDate(state.checkOut!, locale)} ·{" "}
                {t("common.nights", { count: nightsBetween(state.checkIn!, state.checkOut!) })}
              </p>
            </>
          ) : lowestPrice != null ? (
            <p className="text-sm text-mist">
              {t("common.fromPrefix")}
              <Price amount={lowestPrice} locale={locale} className="text-lg text-paper" inline />
              {t("common.from")} <span className="text-xs">{t("common.perNight")}</span>
            </p>
          ) : null}
        </div>
        {canBook ? (
          <Link href={bookHref(slug, state)} className={buttonVariants({ className: "shrink-0" })}>
            {t("nav.reserve")}
          </Link>
        ) : (
          <button type="button" onClick={scrollToCalendar} className={buttonVariants({ className: "shrink-0" })}>
            {t("common.selectDates")}
          </button>
        )}
      </div>
    </div>
  );
}
