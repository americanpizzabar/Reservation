"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuote, type QuoteResponse } from "@/components/booking/use-quote";
import { useToday } from "@/components/reserve/use-today";
import { usePathname } from "@/i18n/navigation";
import { firstCheckIn, isISODate, todayInTokyo } from "@/lib/dates";

/** 公開中の物件のうち、予約UIで使う項目（サーバーから渡す） */
export type StayHouse = {
  slug: string;
  name: string;
  maxGuests: number;
  minNightsDefault: number;
  /** 日本時間の今日 */
  today: string;
  /** 向こう90日の最安単価 */
  lowestPrice: number | null;
  /** 全額返金でキャンセルできるのは何日前までか */
  fullRefundDays: number | null;
};

export type StaySelection = { checkIn: string | null; checkOut: string | null; adults: number; children: number };

type StayContextValue = {
  house: StayHouse;
  stay: StaySelection;
  /** チェックイン・チェックアウトの両方が選択済み */
  ready: boolean;
  /** 見積りが取れて、そのまま予約手続きに進める */
  canBook: boolean;
  quote: { data: QuoteResponse | null; loading: boolean; failed: boolean };
  bookHref: string;
  setRange: (checkIn: string | null, checkOut: string | null) => void;
  setGuests: (adults: number, children: number) => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  /** 予約手続き・予約確認の画面では予約ボタン類を出さない */
  hidden: boolean;
};

const StayContext = createContext<StayContextValue | null>(null);

const STORAGE_KEY = "lumina_stay";

function clampGuests(adults: number, children: number, max: number): [number, number] {
  const a = Math.max(1, Math.min(max, Math.floor(adults) || 1));
  return [a, Math.max(0, Math.min(max - a, Math.floor(children) || 0))];
}

/** URL（共有リンク）→ sessionStorage（言語切替・再読み込み）の順に前回の選択を復元 */
function restore(maxGuests: number): StaySelection | null {
  const earliest = firstCheckIn(todayInTokyo());
  const parse = (get: (key: string) => string | null | undefined): StaySelection | null => {
    const checkIn = get("checkIn") ?? "";
    const checkOut = get("checkOut") ?? "";
    const adultsRaw = get("adults");
    const valid = isISODate(checkIn) && checkIn >= earliest;
    if (!valid && !adultsRaw) return null;
    const [adults, children] = clampGuests(Number(adultsRaw ?? 2), Number(get("children") ?? 0), maxGuests);
    return {
      checkIn: valid ? checkIn : null,
      checkOut: valid && isISODate(checkOut) && checkOut > checkIn ? checkOut : null,
      adults,
      children,
    };
  };
  const query = new URLSearchParams(window.location.search);
  const fromUrl = parse((k) => query.get(k));
  if (fromUrl) return fromUrl;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null") as Record<string, unknown> | null;
    return saved ? parse((k) => (saved[k] == null ? null : String(saved[k]))) : null;
  } catch {
    return null;
  }
}

/** 日程・人数の選択と見積りを、サイト全体（ヘッダー・トップ・予約パネル）で共有する */
export function StayProvider({ house: rendered, children }: { house: StayHouse; children: ReactNode }) {
  const today = useToday(rendered.today);
  const house = useMemo(() => ({ ...rendered, today }), [rendered, today]);
  const pathname = usePathname();
  const hidden = pathname.startsWith("/book/") || pathname.startsWith("/stays/");
  const [stay, setStay] = useState<StaySelection>({ checkIn: null, checkOut: null, adults: 2, children: 0 });
  const [panelOpen, setPanelOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  const ready = Boolean(stay.checkIn && stay.checkOut);

  // 復元は初回表示時のみ。復元が反映されてから保存・URL反映を始める
  useEffect(() => {
    const saved = restore(rendered.maxGuests);
    if (saved) setStay(saved);
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stay));
    } catch {
      // プライベートブラウズ等で保存できない場合は何もしない
    }
    // トップページでは選択内容をURLにも反映（そのまま共有できるように）
    if (pathname !== "/") return;
    const url = new URL(window.location.href);
    const before = url.search;
    const set = (k: string, v: string | null) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k));
    set("checkIn", ready ? stay.checkIn : null);
    set("checkOut", ready ? stay.checkOut : null);
    set("adults", ready ? String(stay.adults) : null);
    set("children", ready && stay.children ? String(stay.children) : null);
    if (url.search !== before) window.history.replaceState(window.history.state, "", url.toString());
  }, [restored, stay, ready, pathname]);

  // ページを移動したら予約パネルを閉じる
  useEffect(() => setPanelOpen(false), [pathname]);

  const quote = useQuote(
    {
      slug: house.slug,
      checkIn: hidden ? null : stay.checkIn,
      checkOut: hidden ? null : stay.checkOut,
      adults: stay.adults,
      children: stay.children,
      purpose: "stay",
      addons: [],
    },
    today,
  );

  const setRange = useCallback((checkIn: string | null, checkOut: string | null) => {
    setStay((s) => (s.checkIn === checkIn && s.checkOut === checkOut ? s : { ...s, checkIn, checkOut }));
  }, []);
  const setGuests = useCallback(
    (adults: number, children: number) => {
      const [a, c] = clampGuests(adults, children, house.maxGuests);
      setStay((s) => (s.adults === a && s.children === c ? s : { ...s, adults: a, children: c }));
    },
    [house.maxGuests],
  );

  const value = useMemo<StayContextValue>(() => {
    const query = new URLSearchParams({
      ...(stay.checkIn ? { checkIn: stay.checkIn } : {}),
      ...(stay.checkOut ? { checkOut: stay.checkOut } : {}),
      adults: String(stay.adults),
      children: String(stay.children),
    });
    return {
      house,
      stay,
      ready,
      canBook: ready && Boolean(quote.data?.ok) && !quote.loading,
      quote,
      bookHref: `/book/${house.slug}?${query.toString()}`,
      setRange,
      setGuests,
      panelOpen,
      setPanelOpen,
      hidden,
    };
  }, [house, stay, ready, quote, setRange, setGuests, panelOpen, hidden]);

  return <StayContext.Provider value={value}>{children}</StayContext.Provider>;
}

/** 公開中の物件がない場合は null（予約ボタン類を表示しない） */
export function useStay(): StayContextValue | null {
  return useContext(StayContext);
}
