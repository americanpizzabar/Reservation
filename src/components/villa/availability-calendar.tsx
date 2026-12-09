"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { releasePendingCheckout } from "@/components/booking/pending-checkout";
import {
  addDaysISO,
  addMonthsISO,
  compactYen,
  formatMonthTitle,
  formatShortDate,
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
const MAX_STAY_NIGHTS = 30;

/** チェックアウト日として見たときの状態（チェックイン日選択済み・チェックアウト未選択のときのみ） */
type CheckoutState = "ok" | "tooShort" | "blocked";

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
        // 決済画面から離れた手続きの仮押さえが残っていれば先に解放（自分の仮押さえで満室表示にならないように）
        await releasePendingCheckout();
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

  const isNightAvailable = useCallback(
    (date: string) => date >= today && date <= lastDate && days.get(date)?.status === "available",
    [days, today, lastDate],
  );

  /** その日にチェックインする場合の最低泊数 */
  const minNightsFor = useCallback((date: string) => days.get(date)?.minNights ?? minNightsDefault, [days, minNightsDefault]);

  /**
   * その日をチェックイン日にできるか：当日が空室で、かつ最低泊数ぶん連続して空いていること。
   * （最低泊数を満たせない日を選ばせると、チェックアウト日を一つも選べず操作が行き詰まるため）
   * 未読込の日は空室とみなす（読込後に再判定される）。
   */
  const canCheckInOn = useCallback(
    (date: string) => {
      if (!isNightAvailable(date)) return false;
      const min = minNightsFor(date);
      for (let i = 1; i < min; i++) {
        const info = days.get(addDaysISO(date, i));
        if (info && info.status !== "available") return false;
      }
      return true;
    },
    [days, isNightAvailable, minNightsFor],
  );

  const selectingCheckOut = Boolean(checkIn && !checkOut);
  const checkInMinNights = checkIn ? minNightsFor(checkIn) : 1;

  /** チェックアウト候補としての判定（date はチェックアウト日。checkIn〜前日までの全泊が空いている必要がある） */
  const checkoutStateOf = useCallback(
    (date: string): CheckoutState | null => {
      if (!checkIn || checkOut || date <= checkIn) return null;
      const nights = nightsBetween(checkIn, date);
      if (nights > MAX_STAY_NIGHTS) return "blocked";
      for (let d = checkIn; d < date; d = addDaysISO(d, 1)) {
        if (!isNightAvailable(d)) return "blocked";
      }
      return nights < minNightsFor(checkIn) ? "tooShort" : "ok";
    },
    [checkIn, checkOut, isNightAvailable, minNightsFor],
  );

  function handleClick(date: string) {
    if (selectingCheckOut) {
      if (date === checkIn) {
        // 同じ日をもう一度押したら選択を解除
        onChange(null, null);
        return;
      }
      const state = checkoutStateOf(date);
      if (state === "ok") {
        onChange(checkIn, date);
        setHover(null);
        return;
      }
      // 最低泊数に満たない日は押せない（チェックイン日が黙って移動しないように）
      if (state === "tooShort") return;
    }
    if (canCheckInOn(date)) {
      onChange(date, null);
    }
  }

  const rangeEnd = checkOut ?? (selectingCheckOut && hover && checkoutStateOf(hover) === "ok" ? hover : null);
  const visibleDates = useMemo(() => visibleMonths.flatMap((m) => monthGrid(m).filter((d): d is string => Boolean(d))), [visibleMonths]);
  const showMinStayLegend = !selectingCheckOut && visibleDates.some((d) => isNightAvailable(d) && minNightsFor(d) > 1);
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
        <p className="text-center text-xs tracking-[0.2em] text-mist" aria-live="polite">
          {selectingCheckOut ? t("selectCheckOut") : t("selectCheckIn")}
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

      {selectingCheckOut && checkIn && checkInMinNights > 1 ? (
        <p className="mx-auto mt-3 w-fit border border-amber/40 bg-amber/8 px-4 py-2 text-center text-xs leading-5 text-amber" role="status">
          {t("minNightsNotice", { count: checkInMinNights, date: formatShortDate(checkIn, locale) })}
        </p>
      ) : null}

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
                const coState = selectingCheckOut ? checkoutStateOf(date) : null;
                const checkoutCandidate = coState === "ok";
                const tooShort = coState === "tooShort";
                const startable = canCheckInOn(date);
                const isStart = date === checkIn;
                const selectable = !past && !tooShort && (checkoutCandidate || startable || (selectingCheckOut && isStart));
                const isEnd = date === rangeEnd;
                const inRange = Boolean(checkIn && rangeEnd && date > checkIn && date < rangeEnd);
                const dimmedForCheckout = selectingCheckOut && !checkoutCandidate && !isStart && date > (checkIn ?? "");
                const nightMin = minNightsFor(date);
                // 空室だが最低泊数ぶんの連続した空きがなく、この日からはチェックインできない
                const minStayBlocked = available && !startable && !checkoutCandidate;
                const showMinStayMark = !selectingCheckOut && available && startable && nightMin > 1 && !isStart;
                const reason = tooShort
                  ? t("minNights", { count: checkInMinNights })
                  : minStayBlocked
                    ? t("minStayBlocked", { count: nightMin })
                    : showMinStayMark
                      ? t("minNights", { count: nightMin })
                      : undefined;
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={!selectable}
                    onClick={() => handleClick(date)}
                    onMouseEnter={() => setHover(date)}
                    aria-pressed={isStart || isEnd}
                    aria-label={`${date}${info?.price && available ? ` ${info.price}` : ""}${reason ? ` — ${reason}` : ""}`}
                    title={reason}
                    className={cn(
                      "relative flex h-14 flex-col items-center justify-center text-sm transition-colors duration-200",
                      inRange && "bg-amber/12",
                      (isStart || isEnd) && "z-10 bg-amber text-ink-950",
                      isStart && rangeEnd && "rounded-l-none",
                      selectable && !isStart && !isEnd && "cursor-pointer hover:bg-white/6",
                      !selectable && !isStart && "cursor-default text-ink-600",
                      (tooShort || minStayBlocked) && "cursor-not-allowed",
                      tooShort && "bg-amber/5",
                      dimmedForCheckout && available && !tooShort && "text-fog",
                    )}
                  >
                    {showMinStayMark ? <span aria-hidden className="absolute right-1.5 top-1.5 h-1 w-1 rounded-full bg-amber/80" /> : null}
                    <span className={cn("tabular-nums", !available && !past && !checkoutCandidate && !isStart && "line-through decoration-ink-600")}>
                      {Number(date.slice(8))}
                    </span>
                    {info?.price != null && available && !past ? (
                      <span
                        className={cn(
                          "mt-0.5 text-[0.6rem] tabular-nums",
                          isStart || isEnd ? "text-ink-950/80" : tooShort || minStayBlocked || dimmedForCheckout ? "text-ink-600" : "text-mist",
                        )}
                      >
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
          {showMinStayLegend ? (
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-amber/80" />
              {t("minStayLegend")}
            </span>
          ) : null}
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
