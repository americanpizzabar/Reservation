"use client";

import { useLocale, useTranslations } from "next-intl";
import { errorMessageArgs } from "@/components/booking/use-quote";
import { PriceSummary } from "@/components/booking/price-summary";
import { Price } from "@/components/site/currency";
import { buttonVariants } from "@/components/ui/button";
import { Stepper } from "@/components/ui/stepper";
import { Link } from "@/i18n/navigation";
import { addDaysISO, formatPlainDate, formatShortDate } from "@/lib/calendar-utils";
import { cn } from "@/lib/utils";
import { useStay } from "./stay-context";

/** 選択中の日程・人数・総額。予約パネルとトップページの料金欄で共用する */
export function StaySummary({ className, hideAction = false }: { className?: string; hideAction?: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const ctx = useStay();
  if (!ctx) return null;
  const { house, stay, ready, canBook, quote, bookHref, setGuests } = ctx;
  const q = quote.data;
  const error = ready && q?.error ? errorMessageArgs(q.error) : null;
  const freeUntil = stay.checkIn && house.fullRefundDays != null ? addDaysISO(stay.checkIn, -house.fullRefundDays) : null;

  return (
    <div className={className}>
      <dl className="grid grid-cols-2 border border-rule">
        {(["checkIn", "checkOut"] as const).map((key, i) => (
          <div key={key} className={cn("px-4 py-3.5", i === 0 && "border-r border-rule")}>
            <dt className="text-sm text-faint">{t(`common.${key}`)}</dt>
            <dd className={cn("mt-0.5 text-base", stay[key] ? "text-fg" : "text-faint")}>
              {stay[key] ? formatShortDate(stay[key], locale) : t("reserve.noDate")}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-2 divide-y divide-rule border-b border-rule">
        <Stepper
          label={t("common.adults")}
          value={stay.adults}
          min={1}
          max={house.maxGuests - stay.children}
          onChange={(v) => setGuests(v, stay.children)}
        />
        <Stepper
          label={t("common.children")}
          hint={t("common.childrenHint")}
          value={stay.children}
          min={0}
          max={house.maxGuests - stay.adults}
          onChange={(v) => setGuests(stay.adults, v)}
        />
      </div>
      <p className="mt-3 text-sm text-faint">{t("reserve.guestLimit", { count: house.maxGuests })}</p>

      <div className={cn("mt-6 transition-opacity duration-300", quote.loading && "opacity-50")} aria-live="polite">
        {!ready ? (
          <>
            {house.lowestPrice != null ? (
              <p className="flex flex-wrap items-baseline gap-x-2 text-soft">
                {t.rich("reserve.fromPrice", {
                  price: () => (
                    <Price amount={house.lowestPrice!} locale={locale} inline className="font-display text-[2rem] font-medium leading-none text-fg" />
                  ),
                })}
              </p>
            ) : null}
            <p className="mt-3 text-[0.95rem] leading-7 text-soft">{t("reserve.pickDates")}</p>
          </>
        ) : error ? (
          <p className="notice text-base text-alert" role="alert">
            {t(`errors.${error[0]}`, error[1])}
          </p>
        ) : q ? (
          <PriceSummary breakdown={q.breakdown} locale={locale} savings={q.directSavings} />
        ) : quote.failed ? (
          <p className="notice text-base text-alert">{t("booking.errorGeneric")}</p>
        ) : null}
      </div>

      {ready && !error ? (
        <p className="mt-5 flex items-start gap-3 text-[0.95rem] leading-6 text-soft">
          <span className="lamp mt-2" aria-hidden />
          <span>
            {freeUntil && freeUntil >= house.today
              ? t("reserve.freeUntil", { date: formatPlainDate(freeUntil, locale) })
              : t("reserve.freePassed")}{" "}
            <Link href="/guide#cancellation" className="text-link">
              {t("reserve.cancelTerms")}
            </Link>
          </span>
        </p>
      ) : null}

      {hideAction ? null : (
        <div className="mt-7">
          {canBook ? (
            <Link href={bookHref} className={buttonVariants({ size: "lg", className: "w-full" })}>
              {t("reserve.continue")}
            </Link>
          ) : (
            <button type="button" disabled className={buttonVariants({ size: "lg", className: "w-full" })}>
              {t("reserve.chooseDates")}
            </button>
          )}
          <p className="mt-3 text-center text-sm text-faint">{t("reserve.noCharge")}</p>
        </div>
      )}
    </div>
  );
}
