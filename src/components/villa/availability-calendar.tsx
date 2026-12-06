"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDaysISO,
  addMonthsISO,
  compactYen,
  formatMonthTitle,
  monthEnd,
  monthGrid,
  monthStart,
  nightsBetween,
} from "@/lib/calendar-utils";
import { cn } from "@/lib/utils";

export type CalendarDayData = {
  date: string;
  status: "available" | "unavailable" | "past";
  price: number | null;
  basePrice: number | null;
  minNights: number;
};

type Props = {
  slug: string;
  today: string;
  checkIn: string | null;
  checkOut: string | null;
  onChange: (checkIn: string | null, checkOut: string | null) => void;
  minNightsDefault: number;
  months?: 1 | 2;
  className?: string;
};

const BOOKING_WINDOW_DAYS = 365;

export function AvailabilityCalendar({ slug, today, checkIn, checkOut, onChange, minNightsDefault, className }: Props) {
  const t = useTranslations("calendar");
  const locale = useLocale();
  const [cursor, setCursor] = useState(() => monthStart(checkIn ?? today));
  const [days, setDays] = useState<Map<string, CalendarDayData>>(new Map());
  const loadedMonths = useRef(new Set<string>());
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const lastDate = addDaysISO(today, BOOKING_WINDOW_DAYS);
  const weekdays = t("weekdays").split(",");

  const visibleMonths = useMemo(() => [cursor, addMonthsISO(cursor, 1)], [cursor]);

  const load = useCallback(
    async (months: string[]) => {
      const missing = months.filter((m) => !loadedMonths.current.has(m));
      if (missing.length === 0) return;
      missing.forEach((m) => loadedMonths.current.add(m));
      const from = missing[0];
      const to = monthEnd(missing[missing.length - 1]);
      setLoading(true);
      setFailed(false);
      try {
        const res = await fetch(`/api/villas/${slug}/calendar?from=${from}&to=${to}`);
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { days: CalendarDayData[] };
        setDays((prev) => {
          const next = new Map(prev);
          for (const d of data.days) next.set(d.date, d);
          return next;
        });
      } catch {
        missing.forEach((m) => loadedMonths.current.delete(m));
        setFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    // 表示中の2か月＋次の2か月を先読み
    void load([...visibleMonths, addMonthsISO(cursor, 2), addMonthsISO(cursor, 3)]);
  }, [cursor, visibleMonths, load]);

  const isNightAvailable = useCallback((date: string) => days.get(date)?.status === "available", [days]);

  const minNightsFor = useCallback((date: string) => days.get(date)?.minNights ?? minNightsDefault, [days, minNightsDefault]);

  /** checkIn から date までの全泊が空いているか（date はチェックアウト日） */
  const canCheckOutOn = useCallback(
    (date: string) => {
      if (!checkIn || date <= checkIn) return false;
      const nights = nightsBetween(checkIn, date);
      if (nights < minNightsFor(checkIn) || nights > 30) return false;
      for (let d = checkIn; d < date; d = addDaysISO(d, 1)) {
        if (!isNightAvailable(d)) return false;
      }
      return true;
    },
    [checkIn, isNightAvailable, minNightsFor],
  );

  const selectingCheckOut = Boolean(checkIn && !checkOut);

  function handleClick(date: string) {
    if (selectingCheckOut && canCheckOutOn(date)) {
      onChange(checkIn, date);
      setHover(null);
      return;
    }
    if (isNightAvailable(date)) {
      onChange(date, null);
    }
  }

  const rangeEnd = checkOut ?? (selectingCheckOut && hover && canCheckOutOn(hover) ? hover : null);
  const canPrev = cursor > monthStart(today);
  const canNext = addMonthsISO(cursor, 1) < monthStart(lastDate);

  return (
    <div className={className}>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setCursor((c) => addMonthsISO(c, -1))}
          disabled={!canPrev}
          className="cursor-pointer p-2 text-mist transition-colors hover:text-paper disabled:cursor-default disabled:opacity-20"
          aria-label={t("prev")}
        >
          <ChevronLeft className="h-5 w-5" strokeWidth={1.25} />
        </button>
        <p className="text-xs tracking-[0.2em] text-mist" aria-live="polite">
          {selectingCheckOut ? t("selectCheckOut") : t("selectCheckIn")}
          {selectingCheckOut && checkIn ? <span className="ml-3 text-amber">{t("minNights", { count: minNightsFor(checkIn) })}</span> : null}
        </p>
        <button
          type="button"
          onClick={() => setCursor((c) => addMonthsISO(c, 1))}
          disabled={!canNext}
          className="cursor-pointer p-2 text-mist transition-colors hover:text-paper disabled:cursor-default disabled:opacity-20"
          aria-label={t("next")}
        >
          <ChevronRight className="h-5 w-5" strokeWidth={1.25} />
        </button>
      </div>

      <div className={cn("mt-4 grid gap-10 md:grid-cols-2", loading && days.size === 0 && "animate-pulse")}>
        {visibleMonths.map((month, mi) => (
          <div key={month} className={cn(mi === 1 && "hidden md:block")}>
            <p className="mb-4 text-center font-display text-xl tracking-wide text-paper">{formatMonthTitle(month, locale)}</p>
            <div className="grid grid-cols-7 text-center text-[0.65rem] tracking-[0.15em] text-fog">
              {weekdays.map((w, i) => (
                <span key={w} className={cn("pb-3", i === 0 && "text-danger/70", i === 6 && "text-sky-300/60")}>
                  {w}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1" role="grid" onMouseLeave={() => setHover(null)}>
              {monthGrid(month).map((date, i) => {
                if (!date) return <span key={`e${i}`} />;
                const info = days.get(date);
                const past = date < today || date > lastDate;
                const available = !past && info?.status === "available";
                const checkoutCandidate = selectingCheckOut && canCheckOutOn(date);
                const selectable = !past && (checkoutCandidate || available);
                const isStart = date === checkIn;
                const isEnd = date === rangeEnd;
                const inRange = Boolean(checkIn && rangeEnd && date > checkIn && date < rangeEnd);
                const dimmedForCheckout = selectingCheckOut && !checkoutCandidate && !isStart && date > (checkIn ?? "");
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={!selectable}
                    onClick={() => handleClick(date)}
                    onMouseEnter={() => setHover(date)}
                    aria-pressed={isStart || isEnd}
                    aria-label={`${date}${info?.price && available ? ` ${info.price}` : ""}`}
                    className={cn(
                      "relative flex h-14 flex-col items-center justify-center text-sm transition-colors duration-200",
                      inRange && "bg-amber/12",
                      (isStart || isEnd) && "z-10 bg-amber text-ink-950",
                      isStart && rangeEnd && "rounded-l-none",
                      selectable && !isStart && !isEnd && "cursor-pointer hover:bg-white/6",
                      !selectable && !isStart && "cursor-default text-ink-600",
                      dimmedForCheckout && available && "text-fog",
                    )}
                  >
                    <span className={cn("tabular-nums", !available && !past && !checkoutCandidate && !isStart && "line-through decoration-ink-600")}>
                      {Number(date.slice(8))}
                    </span>
                    {info?.price != null && available && !past ? (
                      <span className={cn("mt-0.5 text-[0.6rem] tabular-nums", isStart || isEnd ? "text-ink-950/80" : "text-mist")}>
                        {compactYen(info.price, locale)}
                      </span>
                    ) : checkoutCandidate && !available ? (
                      <span className="mt-0.5 text-[0.55rem] text-amber/80">OUT</span>
                    ) : (
                      <span className="mt-0.5 h-3" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5 text-[0.7rem] tracking-wider text-fog">
        <div className="flex flex-wrap items-center gap-5">
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 border border-line-strong" />
            {t("available")}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-ink-600 line-through">15</span>
            {t("unavailable")}
          </span>
          <span className="flex items-center gap-2">
            <span className="h-3 w-3 bg-amber" />
            {t("selected")}
          </span>
        </div>
        {failed ? <span className="text-danger">{t("loadingFailed")}</span> : null}
        {checkIn ? (
          <button type="button" onClick={() => onChange(null, null)} className="cursor-pointer text-amber underline-offset-4 hover:underline">
            {t("clear")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
