"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Price } from "@/components/site/currency";
import { buttonVariants } from "@/components/ui/button";
import { usePathname } from "@/i18n/navigation";
import { formatShortDate } from "@/lib/calendar-utils";
import { cn } from "@/lib/utils";
import { useStay } from "./stay-context";

/** スマートフォン下部の予約バー（トップページではヒーローを過ぎてから表示。入力の邪魔になるお問い合わせページでは出さない） */
export function MobileBar() {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const ctx = useStay();
  const [past, setPast] = useState(false);
  const isHome = pathname === "/";

  useEffect(() => {
    const onScroll = () => setPast(window.scrollY > window.innerHeight * 0.7);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!ctx || ctx.hidden || pathname === "/contact") return null;
  const { house, stay, canBook, quote, setPanelOpen } = ctx;
  const shown = !isHome || past;
  return (
    <aside
      aria-label={t("reserve.title")}
      inert={!shown}
      className={cn(
        "glass fixed inset-x-0 bottom-0 z-30 border-t border-line px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 transition-transform duration-500 ease-[var(--ease-luxe)] lg:hidden",
        shown ? "translate-y-0" : "translate-y-full",
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          {canBook && quote.data ? (
            <>
              <Price amount={quote.data.breakdown.grandTotal} locale={locale} inline className="text-lg font-medium text-paper" />
              <p className="truncate text-sm text-mist">
                {formatShortDate(stay.checkIn!, locale)} – {formatShortDate(stay.checkOut!, locale)}
              </p>
            </>
          ) : house.lowestPrice != null ? (
            <p className="text-sm leading-6 text-mist">
              {t.rich("reserve.fromPrice", {
                price: () => <Price amount={house.lowestPrice!} locale={locale} inline className="text-lg font-medium text-paper" />,
              })}
            </p>
          ) : null}
        </div>
        <button type="button" onClick={() => setPanelOpen(true)} className={buttonVariants({ className: "shrink-0" })}>
          {t("nav.reserve")}
        </button>
      </div>
    </aside>
  );
}
