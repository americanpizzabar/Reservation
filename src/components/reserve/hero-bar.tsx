"use client";

import { useLocale, useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { formatShortDate } from "@/lib/calendar-utils";
import { cn } from "@/lib/utils";
import { useStay } from "./stay-context";

/** ヒーロー下部の予約バー。どの欄を押しても予約パネル（カレンダー・人数・総額）が開く */
export function HeroBar({ className }: { className?: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const ctx = useStay();
  if (!ctx) return null;
  const { stay, setPanelOpen, ready } = ctx;
  const cells = [
    { label: t("common.checkIn"), value: stay.checkIn ? formatShortDate(stay.checkIn, locale) : t("reserve.addDate"), set: Boolean(stay.checkIn) },
    { label: t("common.checkOut"), value: stay.checkOut ? formatShortDate(stay.checkOut, locale) : t("reserve.addDate"), set: Boolean(stay.checkOut) },
    { label: t("common.guests"), value: t("common.guestsCount", { count: stay.adults + stay.children }), set: true },
  ];
  return (
    <div className={cn("grid grid-cols-2 border border-gold/30 bg-[#0b0b0b]/80 text-left backdrop-blur-md md:grid-cols-[1fr_1fr_0.85fr_auto]", className)}>
      {cells.map((c, i) => (
        <button
          key={c.label}
          type="button"
          onClick={() => setPanelOpen(true)}
          className={cn(
            "cursor-pointer px-4 py-3 text-left transition-colors hover:bg-white/5 md:px-6 md:py-4",
            i === 0 && "border-r border-white/12",
            i === 1 && "md:border-r md:border-white/12",
            i === 2 && "hidden md:block",
          )}
        >
          <span className="block text-sm text-mist">{c.label}</span>
          <span className={cn("mt-0.5 block text-base", c.set ? "text-paper" : "text-paper/75")}>{c.value}</span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => setPanelOpen(true)}
        className={buttonVariants({ size: "lg", className: "col-span-2 h-13 md:col-span-1 md:h-auto md:px-9" })}
      >
        {ready ? t("reserve.seeTotal") : t("reserve.check")}
      </button>
    </div>
  );
}
