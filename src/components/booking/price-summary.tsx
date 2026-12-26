"use client";

import { useTranslations } from "next-intl";
import { Price } from "@/components/site/currency";
import { formatShortDate } from "@/lib/calendar-utils";
import { formatJPY } from "@/lib/money";
import type { PriceBreakdown } from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** 料金明細（宿泊費・清掃費・オプション・税・合計）。最初の見積りから総額まで省略せずに見せる */
export function PriceSummary({
  breakdown,
  locale,
  savings,
  className,
}: {
  breakdown: PriceBreakdown;
  locale: string;
  /** 公式サイト割引として差し引いた額 */
  savings?: number;
  className?: string;
}) {
  const t = useTranslations("price");
  const single = breakdown.nights.length === 1;
  const row = "flex items-baseline justify-between gap-4 py-1.5 text-[0.95rem]";
  return (
    <div className={cn("text-soft", className)}>
      {single ? (
        <div className={row}>
          <span>{t("oneNight", { date: formatShortDate(breakdown.nights[0].date, locale) })}</span>
          <span className="price text-fg">{formatJPY(breakdown.accommodationTotal, locale)}</span>
        </div>
      ) : (
        <details className="group">
          <summary className={cn(row, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
            <span className="underline decoration-rule-strong underline-offset-4 group-open:decoration-accent">
              {t("nights", { count: breakdown.nightsCount })}
            </span>
            <span className="price text-fg">{formatJPY(breakdown.accommodationTotal, locale)}</span>
          </summary>
          <ul className="mb-2 border-l border-rule pl-4 text-sm text-faint">
            {breakdown.nights.map((n) => (
              <li key={n.date} className="flex justify-between py-0.5">
                <span>{formatShortDate(n.date, locale)}</span>
                <span className="price">{formatJPY(n.price, locale)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {breakdown.cleaningFee > 0 ? (
        <div className={row}>
          <span>{t("cleaning")}</span>
          <span className="price text-fg">{formatJPY(breakdown.cleaningFee, locale)}</span>
        </div>
      ) : null}
      {breakdown.addons.map((a) => (
        <div key={a.addonId} className={row}>
          <span>
            {locale === "ja" ? a.nameJa : a.nameEn}
            {a.quantity > 1 ? ` × ${a.quantity}` : ""}
          </span>
          <span className="price text-fg">{formatJPY(a.total, locale)}</span>
        </div>
      ))}
      {breakdown.lodgingTax > 0 ? (
        <div className={row}>
          <span>{t("lodgingTax")}</span>
          <span className="price text-fg">{formatJPY(breakdown.lodgingTax, locale)}</span>
        </div>
      ) : null}
      {breakdown.consumptionTaxExclusive > 0 ? (
        <div className={row}>
          <span>{t("consumptionTax")}</span>
          <span className="price text-fg">{formatJPY(breakdown.consumptionTaxExclusive, locale)}</span>
        </div>
      ) : null}
      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-rule pt-4">
        <span className="text-base text-fg">{t("total")}</span>
        <Price amount={breakdown.grandTotal} locale={locale} className="text-right font-display text-[2rem] font-medium leading-none text-fg" />
      </div>
      {savings && savings > 0 ? (
        <p className="mt-2 text-right text-sm text-accent">{t("directDiscount", { amount: formatJPY(savings, locale) })}</p>
      ) : null}
    </div>
  );
}
