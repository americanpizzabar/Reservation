"use client";

import { useEffect, useRef, useState } from "react";
import type { AddonSelection, PriceBreakdown, StayValidationError } from "@/lib/pricing";
import type { StayTimeKind } from "@/lib/stay-times";

export type QuoteRequest = {
  slug: string;
  checkIn: string | null;
  checkOut: string | null;
  adults: number;
  children: number;
  purpose: "stay" | "studio" | "showroom";
  addons: AddonSelection[];
};

export type QuoteResponse = {
  ok: boolean;
  error: StayValidationError | null;
  breakdown: PriceBreakdown;
  /** この日程で、アーリーチェックイン・レイトチェックアウトを受けられるか */
  stayTimes: Record<StayTimeKind, boolean>;
  quoteToken: string;
  airbnbComparableTotal: number;
  directSavings: number;
};

/** 日程・人数・オプションの変更に追従して見積りを取得。recheck（日本時間の今日など）が変わったときも、まだ受け付けられるかを確かめ直す */
export function useQuote(req: QuoteRequest, recheck: string) {
  const [data, setData] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(req);
  /** data がどの依頼への答えか */
  const answered = useRef<string | null>(null);

  useEffect(() => {
    const r = JSON.parse(key) as QuoteRequest;
    if (!r.checkIn || !r.checkOut) {
      setData(null);
      setLoading(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const res = await fetch("/api/bookings/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(r),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        setData((await res.json()) as QuoteResponse);
        answered.current = key;
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setFailed(true);
          // 前の日程の金額を、いま選んでいる日程のものとして見せない
          if (answered.current !== key) setData(null);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, recheck]);

  return { data, loading, failed };
}

/** 検証エラーを翻訳キー＋パラメータに変換 */
export function errorMessageArgs(error: StayValidationError): [string, Record<string, number>] {
  switch (error.code) {
    case "min_nights":
      return ["min_nights", { minNights: error.minNights }];
    case "max_guests":
      return ["max_guests", { maxGuests: error.maxGuests }];
    case "too_far":
      return ["too_far", { maxDays: error.maxDays }];
    case "too_long":
    case "max_nights":
      return [error.code, { maxNights: error.maxNights }];
    default:
      return [error.code, {}];
  }
}
