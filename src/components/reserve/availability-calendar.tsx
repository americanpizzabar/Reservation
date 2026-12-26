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
  longDateAround,
  monthEnd,
  monthGrid,
  monthStart,
  nightsBetween,
} from "@/lib/calendar-utils";
import { firstCheckIn } from "@/lib/dates";
import { cn } from "@/lib/utils";

export type CalendarDayData = {
  date: string;
  status: "available" | "unavailable" | "past";
  price: number | null;
  basePrice: number | null;
  minNights: number;
  maxNights?: number;
  noCheckIn?: boolean;
  noCheckOut?: boolean;
};

type Props = {
  slug: string;
  today: string;
  checkIn: string | null;
  checkOut: string | null;
  onChange: (checkIn: string | null, checkOut: string | null) => void;
  minNightsDefault: number;
  /** 日程が未選択のときに、最初に表示する月 */
  initialMonth?: string | null;
  className?: string;
};

const BOOKING_WINDOW_DAYS = 365;
const MAX_STAY_NIGHTS = 30;

/** 空室データを取得。電波の途切れなど一時的な失敗は、少し待って1回だけやり直す */
async function fetchDays(url: string): Promise<CalendarDayData[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      // ブラウザーに残った少し前の空室は使わず、毎回問い合わせる（予約が重なって選び直すときに、埋まった日が空いて見えないように）
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { days: CalendarDayData[] }).days;
    } catch (error) {
      if (attempt > 0) throw error;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
}

/** チェックアウト日として見たときの状態（チェックイン日選択済み・チェックアウト未選択のときのみ） */
type CheckoutState = "ok" | "tooShort" | "noCheckOut" | "blocked";

export function AvailabilityCalendar({ slug, today, checkIn, checkOut, onChange, minNightsDefault, initialMonth, className }: Props) {
  const t = useTranslations("calendar");
  const locale = useLocale();
  // 今日の分は、前日で受付を締め切っている。月の最後の日には、次の月から表示する
  const firstDate = firstCheckIn(today);
  const [shown, setCursor] = useState(() => monthStart(checkIn ?? initialMonth ?? firstDate));
  // 作り置きしたページが前の月のものでも、過ぎた月は表示しない
  const cursor = shown < monthStart(firstDate) ? monthStart(firstDate) : shown;
  const [days, setDays] = useState<Map<string, CalendarDayData>>(new Map());
  const loadedMonths = useRef(new Set<string>());
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const lastDate = addDaysISO(today, BOOKING_WINDOW_DAYS);
  const weekdays = t("weekdays").split(",");

  // このカレンダー以外（URLからの復元・別の予約パネル）で日程が決まったら、その月を表示する
  const ownCheckIn = useRef(checkIn);
  useEffect(() => {
    if (!checkIn || checkIn === ownCheckIn.current) return;
    ownCheckIn.current = checkIn;
    setCursor(monthStart(checkIn));
  }, [checkIn]);

  const visibleMonths = useMemo(() => [cursor, addMonthsISO(cursor, 1)], [cursor]);

  const load = useCallback(
    async (months: string[]) => {
      const missing = months.filter((m) => !loadedMonths.current.has(m));
      if (missing.length === 0) return;
      missing.forEach((m) => loadedMonths.current.add(m));
      const from = missing[0];
      const to = monthEnd(missing[missing.length - 1]);
      setFailed(false);
      try {
        // 決済画面から離れた手続きの仮押さえが残っていれば先に解放（自分の仮押さえで満室表示にならないように）
        await releasePendingCheckout();
        const loaded = await fetchDays(`/api/villas/${slug}/calendar?from=${from}&to=${to}`);
        setDays((prev) => {
          const next = new Map(prev);
          for (const d of loaded) next.set(d.date, d);
          return next;
        });
      } catch {
        missing.forEach((m) => loadedMonths.current.delete(m));
        setFailed(true);
      }
    },
    [slug],
  );

  useEffect(() => {
    // 表示中の2か月＋次の2か月を先読み
    void load([...visibleMonths, addMonthsISO(cursor, 2), addMonthsISO(cursor, 3)]);
  }, [cursor, visibleMonths, load]);

  const isNightAvailable = useCallback(
    (date: string) => date >= firstDate && date <= lastDate && days.get(date)?.status === "available",
    [days, firstDate, lastDate],
  );

  /** その日にチェックインする場合の最低泊数 */
  const minNightsFor = useCallback((date: string) => days.get(date)?.minNights ?? minNightsDefault, [days, minNightsDefault]);
  /** その日にチェックインする場合の最長泊数 */
  const maxNightsFor = useCallback((date: string) => Math.min(MAX_STAY_NIGHTS, days.get(date)?.maxNights ?? MAX_STAY_NIGHTS), [days]);

  /**
   * その日をチェックイン日にできるか：当日が空室でチェックインでき、選べるチェックアウト日が一つ以上あること。
   * （最低泊数を満たせない日などを選ばせると、チェックアウト日を一つも選べず操作が行き詰まるため）
   * 未読込の日は空室とみなす（読込後に再判定される）。
   */
  const canCheckInOn = useCallback(
    (date: string) => {
      if (!isNightAvailable(date) || days.get(date)?.noCheckIn) return false;
      const min = minNightsFor(date);
      const max = maxNightsFor(date);
      for (let nights = 1; nights <= max; nights++) {
        const out = days.get(addDaysISO(date, nights));
        if (nights >= min && !out?.noCheckOut) return true;
        if (out && out.status !== "available") return false;
      }
      return false;
    },
    [days, isNightAvailable, minNightsFor, maxNightsFor],
  );

  const selectingCheckOut = Boolean(checkIn && !checkOut);
  const checkInMinNights = checkIn ? minNightsFor(checkIn) : 1;
  const checkInMaxNights = checkIn ? maxNightsFor(checkIn) : MAX_STAY_NIGHTS;

  /** チェックアウト候補としての判定（date はチェックアウト日。checkIn〜前日までの全泊が空いている必要がある） */
  const checkoutStateOf = useCallback(
    (date: string): CheckoutState | null => {
      if (!checkIn || checkOut || date <= checkIn) return null;
      const nights = nightsBetween(checkIn, date);
      if (nights > maxNightsFor(checkIn)) return "blocked";
      for (let d = checkIn; d < date; d = addDaysISO(d, 1)) {
        if (!isNightAvailable(d)) return "blocked";
      }
      if (nights < minNightsFor(checkIn)) return "tooShort";
      return days.get(date)?.noCheckOut ? "noCheckOut" : "ok";
    },
    [checkIn, checkOut, days, isNightAvailable, minNightsFor, maxNightsFor],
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
      // 最低泊数に満たない日・チェックアウトできない日は押せない（チェックイン日が黙って移動しないように）
      if (state === "tooShort" || state === "noCheckOut") return;
    }
    if (canCheckInOn(date)) {
      ownCheckIn.current = date;
      onChange(date, null);
      // 2か月目の末日を選んだときは、選べるチェックアウト日が見えるよう1か月送る
      if (addDaysISO(date, minNightsFor(date)) > monthEnd(visibleMonths[1])) setCursor(monthStart(date));
    }
  }

  // スマートフォンは1か月表示。月末から翌月にまたがるときだけ、翌月を続けて見せる（翌日のチェックアウトが隠れないように）
  const showNextOnMobile = Boolean(
    checkIn && checkIn >= cursor && checkIn <= monthEnd(cursor) && (checkOut ?? addDaysISO(checkIn, 7)) > monthEnd(cursor),
  );

  const rangeEnd = checkOut ?? (selectingCheckOut && hover && checkoutStateOf(hover) === "ok" ? hover : null);
  /** 空室データがまだ届いていない月（満室と見分けがつくよう、薄く表示して取り消し線は付けない） */
  const isPending = (month: string) =>
    !failed && monthGrid(month).some((d) => d !== null && d >= firstDate && d <= lastDate && !days.has(d));
  const visibleDates = useMemo(() => visibleMonths.flatMap((m) => monthGrid(m).filter((d): d is string => Boolean(d))), [visibleMonths]);
  const showMinStayLegend = !selectingCheckOut && visibleDates.some((d) => isNightAvailable(d) && minNightsFor(d) > 1);
  const canPrev = cursor > monthStart(firstDate);
  const canNext = addMonthsISO(cursor, 1) < monthStart(lastDate);

  const navBtn =
    "flex h-11 w-11 cursor-pointer items-center justify-center border border-rule text-soft transition-colors hover:border-accent hover:text-accent disabled:cursor-default disabled:opacity-30 disabled:hover:border-rule disabled:hover:text-soft";

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => setCursor(addMonthsISO(cursor, -1))} disabled={!canPrev} className={navBtn} aria-label={t("prev")}>
          <ChevronLeft className="h-5 w-5" strokeWidth={1.4} aria-hidden />
        </button>
        <p className="text-center text-base text-fg" aria-live="polite">
          {checkIn && checkOut ? t("selected", { count: nightsBetween(checkIn, checkOut) }) : selectingCheckOut ? t("selectCheckOut") : t("selectCheckIn")}
        </p>
        <button type="button" onClick={() => setCursor(addMonthsISO(cursor, 1))} disabled={!canNext} className={navBtn} aria-label={t("next")}>
          <ChevronRight className="h-5 w-5" strokeWidth={1.4} aria-hidden />
        </button>
      </div>

      {failed ? (
        <div role="alert" className="mt-4 text-center">
          <button type="button" onClick={() => void load(visibleMonths)} className="cursor-pointer border border-alert px-4 py-2 text-sm leading-6 text-alert">
            {t("loadingFailed")}
          </button>
        </div>
      ) : null}

      {selectingCheckOut && checkIn && checkInMinNights > 1 ? (
        <p className="mx-auto mt-4 w-fit border border-accent px-4 py-2 text-center text-sm leading-6 text-accent" role="status">
          {t("minNightsNotice", { count: checkInMinNights, date: formatShortDate(checkIn, locale) })}
        </p>
      ) : null}
      {selectingCheckOut && checkIn && checkInMaxNights < MAX_STAY_NIGHTS ? (
        <p className="mx-auto mt-4 w-fit border border-accent px-4 py-2 text-center text-sm leading-6 text-accent" role="status">
          {t("maxNightsNotice", { count: checkInMaxNights, date: formatShortDate(checkIn, locale) })}
        </p>
      ) : null}

      <div className="mt-6 grid gap-x-10 gap-y-10 md:grid-cols-2 xl:gap-x-14">
        {visibleMonths.map((month, mi) => (
          <div
            key={month}
            role="group"
            aria-label={formatMonthTitle(month, locale)}
            aria-busy={isPending(month)}
            className={cn("transition-opacity duration-500", isPending(month) && "opacity-50", mi === 1 && !showNextOnMobile && "hidden md:block")}
          >
            <p className="mb-5 text-center font-display text-[1.6rem] font-medium leading-none text-fg" aria-hidden>
              {formatMonthTitle(month, locale)}
            </p>
            <div className="grid grid-cols-7 text-center text-[0.8rem] text-faint" aria-hidden>
              {weekdays.map((w) => (
                <span key={w} className="pb-2.5">
                  {w}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1" onMouseLeave={() => setHover(null)}>
              {monthGrid(month).map((date, i) => {
                if (!date) return <span key={`e${i}`} />;
                const info = days.get(date);
                const past = date < firstDate || date > lastDate || info?.status === "past";
                const available = !past && info?.status === "available";
                const booked = !past && info !== undefined && !available;
                const coState = selectingCheckOut ? checkoutStateOf(date) : null;
                const checkoutCandidate = coState === "ok";
                const tooShort = coState === "tooShort";
                const noCheckOut = coState === "noCheckOut";
                const startable = canCheckInOn(date);
                const isStart = date === checkIn;
                const selectable = !past && !tooShort && !noCheckOut && (checkoutCandidate || startable || (selectingCheckOut && isStart));
                const isEnd = date === rangeEnd;
                const inRange = Boolean(checkIn && rangeEnd && date > checkIn && date < rangeEnd);
                const dimmedForCheckout = selectingCheckOut && !checkoutCandidate && !isStart && date > (checkIn ?? "");
                const nightMin = minNightsFor(date);
                // 空室だが、この日からはチェックインできない（チェックイン不可の日、最低泊数ぶんの連続した空きがない日）
                const notStartable = available && !startable && !checkoutCandidate;
                const showMinStayMark = !selectingCheckOut && available && startable && nightMin > 1 && !isStart;
                const reason =
                  date === today
                    ? t("deadline")
                    : tooShort
                      ? t("minNights", { count: checkInMinNights })
                      : noCheckOut
                        ? t("noCheckOut")
                        : notStartable
                          ? info?.noCheckIn || nightMin === 1
                            ? t("noCheckIn")
                            : t("minStayBlocked", { count: nightMin })
                          : showMinStayMark
                            ? t("minNights", { count: nightMin })
                            : undefined;
                const [before, after] = longDateAround(date, locale);
                const status = isStart ? t("checkInDay") : isEnd ? t("checkOutDay") : available ? t("available") : booked ? t("unavailable") : "";
                return (
                  <button
                    key={date}
                    type="button"
                    data-date={date}
                    disabled={!selectable}
                    onClick={() => handleClick(date)}
                    onMouseEnter={() => setHover(date)}
                    aria-pressed={isStart || isEnd}
                    title={reason}
                    className={cn(
                      "relative flex h-15 flex-col items-center justify-center text-[0.98rem] transition-colors duration-200",
                      inRange && "bg-accent/20",
                      (isStart || isEnd) && "z-10 bg-action text-on-action",
                      selectable && !isStart && !isEnd && "cursor-pointer text-fg hover:bg-accent/25",
                      !selectable && !isStart && !isEnd && "cursor-default text-faint/55",
                      (tooShort || noCheckOut || notStartable) && !isStart && !isEnd && "cursor-not-allowed text-faint",
                    )}
                  >
                    {showMinStayMark ? <span aria-hidden className="lamp absolute right-1.5 top-2 h-1.5! w-1.5!" /> : null}
                    <span className="sr-only">{before}</span>
                    <span className={cn("leading-none tabular-nums", booked && !checkoutCandidate && !isStart && !isEnd && "line-through")}>
                      {Number(date.slice(8))}
                    </span>
                    <span className="sr-only">
                      {[after, status, info?.price != null && available ? `¥${info.price.toLocaleString("en-US")}` : "", reason ?? ""].filter(Boolean).join(", ")}
                    </span>
                    {info?.price != null && available && !past ? (
                      <span
                        aria-hidden
                        className={cn(
                          "mt-1.5 text-xs leading-none tabular-nums",
                          isStart || isEnd ? "text-on-action/80" : tooShort || noCheckOut || notStartable || dimmedForCheckout ? "text-faint/60" : "text-soft",
                        )}
                      >
                        {compactYen(info.price, locale)}
                      </span>
                    ) : checkoutCandidate && !available ? (
                      <span aria-hidden className={cn("mt-1.5 text-xs leading-none", isEnd ? "text-on-action/80" : "text-accent")}>{t("out")}</span>
                    ) : (
                      <span className="mt-1.5 h-3" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-rule pt-5 text-sm text-faint">
        <span className="flex items-center gap-2">
          <span className="text-fg tabular-nums">15</span>
          {t("available")}
        </span>
        <span className="flex items-center gap-2">
          <span className="line-through tabular-nums">15</span>
          {t("unavailable")}
        </span>
        {showMinStayLegend ? (
          <span className="flex items-center gap-2.5">
            <span className="lamp h-1.5! w-1.5!" aria-hidden />
            {t("minStayLegend")}
          </span>
        ) : null}
        {checkIn ? (
          <button type="button" onClick={() => onChange(null, null)} className="text-link ml-auto cursor-pointer">
            {t("clear")}
          </button>
        ) : null}
      </div>
      <p className="notice mt-4 text-sm leading-6 text-faint">{t("deadline")}</p>
    </div>
  );
}
