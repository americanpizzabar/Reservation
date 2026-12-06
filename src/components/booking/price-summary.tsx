"use client";

import { useTranslations } from "next-intl";
import { Price } from "@/components/site/currency";
import type { PriceBreakdown } from "@/lib/pricing";
import { formatJPY } from "@/lib/money";
import { cn } from "@/lib/utils";

/** 料金明細（宿泊費・清掃費・オプション・税・合計） */
export function PriceSummary({
  breakdown,
  locale,
  savings,
  className,
  showNightly = false,
}: {
  breakdown: PriceBreakdown;
  locale: string;
  savings?: number;
  className?: string;
  showNightly?: boolean;
}) {
  const t = useTranslations();
  const avg = breakdown.nightsCount ? Math.round(breakdown.accommodationTotal / breakdown.nightsCount) : 0;
  const row = "flex items-baseline justify-between gap-4 py-1.5 text-sm";
  return (
    <div className={cn("text-mist", className)}>
      <div className={row}>
        <span>{t("villa.nightsTimesAvg", { avg: formatJPY(avg, locale), count: breakdown.nightsCount })}</span>
        <span className="price text-paper">{formatJPY(breakdown.accommodationTotal, locale)}</span>
      </div>
      {showNightly ? (
        <ul className="mb-2 ml-3 border-l border-line pl-3 text-xs text-fog">
          {breakdown.nights.map((n) => (
            <li key={n.date} className="flex justify-between py-0.5">
              <span className="tabular-nums">{n.date}</span>
              <span className="price">{formatJPY(n.price, locale)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {breakdown.cleaningFee > 0 ? (
        <div className={row}>
          <span>{t("villa.cleaningFee")}</span>
          <span className="price text-paper">{formatJPY(breakdown.cleaningFee, locale)}</span>
        </div>
      ) : null}
      {breakdown.addons.map((a) => (
        <div key={a.addonId} className={row}>
          <span>
            {locale === "ja" ? a.nameJa : a.nameEn}
            {a.quantity > 1 ? ` × ${a.quantity}` : ""}
          </span>
          <span className="price text-paper">{formatJPY(a.total, locale)}</span>
        </div>
      ))}
      {breakdown.lodgingTax > 0 ? (
        <div className={row}>
          <span>{t("villa.lodgingTax")}</span>
          <span className="price text-paper">{formatJPY(breakdown.lodgingTax, locale)}</span>
        </div>
      ) : null}
      {breakdown.consumptionTaxExclusive > 0 ? (
        <div className={row}>
          <span>{t("villa.consumptionTax")}</span>
          <span className="price text-paper">{formatJPY(breakdown.consumptionTaxExclusive, locale)}</span>
        </div>
      ) : null}
      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-line pt-4">
        <span className="text-xs uppercase tracking-[0.2em] text-paper">{t("common.totalTaxIncluded")}</span>
        <Price amount={breakdown.grandTotal} locale={locale} className="text-right text-2xl text-paper" />
      </div>
      {savings && savings > 0 ? (
        <p className="mt-3 text-right text-xs text-amber">{t("villa.savings", { amount: formatJPY(savings, locale) })}</p>
      ) : null}
    </div>
  );
}
