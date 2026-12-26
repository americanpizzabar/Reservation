"use client";

import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { useRef } from "react";
import { errorMessageArgs } from "@/components/booking/use-quote";
import { Price } from "@/components/site/currency";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { nightsBetween } from "@/lib/calendar-utils";
import { AvailabilityCalendar } from "./availability-calendar";
import { useStay } from "./stay-context";
import { StaySummary } from "./stay-summary";

/** 日程・人数を選んで総額を確認する全画面パネル（ヘッダー・ヒーロー・下部バーから開く） */
export function ReserveSheet() {
  const t = useTranslations();
  const locale = useLocale();
  const ctx = useStay();
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  if (!ctx || ctx.hidden) return null;
  const { house, stay, ready, canBook, quote, bookHref, setRange, panelOpen, setPanelOpen } = ctx;
  const error = quote.data?.error ? errorMessageArgs(quote.data.error) : null;

  return (
    <Dialog.Root open={panelOpen} onOpenChange={setPanelOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[70] bg-ink-950/80 backdrop-blur-sm" />
        <Dialog.Content
          ref={content}
          className="tone-dark sheet-in fixed inset-0 z-[71] flex flex-col focus:outline-none lg:inset-x-auto lg:inset-y-0 lg:right-0 lg:w-[min(74rem,96vw)] lg:border-l lg:border-rule"
          onOpenAutoFocus={(e) => {
            // 最初のボタンに枠が出ないよう、パネル自体にフォーカスする
            e.preventDefault();
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            content.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            // パネルを開いたボタンへ戻す
            e.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-rule px-5 py-3 md:px-10 md:py-5">
            <div>
              <Dialog.Title className="font-display text-[1.6rem] font-medium leading-tight text-fg md:text-[2rem]">{t("reserve.title")}</Dialog.Title>
              <Dialog.Description className="sr-only">{t("reserve.pickDates")}</Dialog.Description>
            </div>
            <Dialog.Close className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center text-soft transition-colors hover:text-fg" aria-label={t("common.close")}>
              <X className="h-6 w-6" strokeWidth={1.4} aria-hidden />
            </Dialog.Close>
          </div>

          <div className="grid min-h-0 flex-1 content-start gap-10 overflow-y-auto overscroll-contain px-5 pb-10 pt-6 md:px-10 md:pt-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12">
            <AvailabilityCalendar
              slug={house.slug}
              today={house.today}
              checkIn={stay.checkIn}
              checkOut={stay.checkOut}
              onChange={setRange}
              minNightsDefault={house.minNightsDefault}
            />
            <div className="lg:hidden">
              <StaySummary hideAction />
            </div>
            <div className="hidden lg:block">
              <StaySummary />
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-4 border-t border-rule bg-surface px-5 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3.5 lg:hidden">
            <div className="min-w-0">
              {canBook && quote.data ? (
                <>
                  <Price amount={quote.data.breakdown.grandTotal} locale={locale} inline className="text-lg font-medium text-fg" />
                  <p className="text-sm text-faint">{t("reserve.totalFor", { count: nightsBetween(stay.checkIn!, stay.checkOut!) })}</p>
                </>
              ) : ready && !quote.loading && (error || quote.failed) ? (
                <p className="notice text-sm leading-5 text-alert">{error ? t(`errors.${error[0]}`, error[1]) : t("booking.errorGeneric")}</p>
              ) : (
                <p className="text-sm leading-6 text-soft">{ready ? t("common.loading") : t("reserve.pickDatesShort")}</p>
              )}
            </div>
            {canBook ? (
              <Link href={bookHref} className={buttonVariants({ className: "shrink-0" })}>
                {t("reserve.continueShort")}
              </Link>
            ) : (
              <button type="button" disabled className={buttonVariants({ className: "shrink-0" })}>
                {t("reserve.continueShort")}
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
