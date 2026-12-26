import "server-only";
import { addDays, addMonths, diffDays, eachNight, firstOfMonth, isISODate, type ISODate } from "@/lib/dates";
import { env } from "@/lib/env";
import {
  ChannelSyncError,
  fetchWithTimeout,
  parsePriceString,
  type ChannelDailyRate,
  type ChannelQuoteResult,
  type ChannelRatesResult,
  type ChannelSyncAdapter,
} from "./types";

/**
 * Phase 1: Airbnb 公開価格ミラーリング
 *
 * Airbnb の公式APIは認定パートナー限定のため、公開Webが利用する内部API（非公開・予告なく変更あり）
 * もしくは外部価格フィード（スクレイピングサービス／価格ツールの出力）から取得する。
 *  - AIRBNB_PRICE_STRATEGY=calendar : PdpAvailabilityCalendar で空き状況・最低泊数（価格は取得できた場合のみ）
 *  - AIRBNB_PRICE_STRATEGY=sampling : calendar + 直近N日を StaysPdpSections の見積りで価格サンプリング
 *  - AIRBNB_PRICE_STRATEGY=feed     : AIRBNB_PRICE_FEED_URL の JSON を取り込む（最も安定・推奨）
 * いずれも失敗時は例外を投げ、同期サービス側で「最後に取り込んだ料金（3日間）→ デフォルト単価」の順に切り替える。
 * ※ Airbnb の内部API利用は同社規約上のリスクを伴います。運用前に必ずご判断ください（Phase 1.5 で Beds24 推奨）。
 */
const AIRBNB_ORIGIN = "https://www.airbnb.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function airbnbHeaders(): HeadersInit {
  return {
    "X-Airbnb-API-Key": env.airbnb.apiKey,
    Accept: "application/json",
    "Accept-Language": "ja-JP,ja;q=0.9,en-US;q=0.8",
    "User-Agent": USER_AGENT,
  };
}

function persistedQueryUrl(operation: string, hash: string, variables: unknown): string {
  const params = new URLSearchParams({
    operationName: operation,
    locale: env.airbnb.locale,
    currency: "JPY",
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: hash } }),
  });
  return `${AIRBNB_ORIGIN}/api/v3/${operation}/${hash}?${params.toString()}`;
}

type CalendarDay = {
  calendarDate?: string;
  available?: boolean;
  minNights?: number;
  price?: { localPriceFormatted?: string | null } | null;
};

async function fetchCalendarMonths(listingId: string, from: ISODate, to: ISODate): Promise<ChannelDailyRate[]> {
  const days = new Map<ISODate, ChannelDailyRate>();
  let monthCursor = firstOfMonth(from);
  const lastMonth = firstOfMonth(to);
  while (monthCursor <= lastMonth) {
    const count = Math.min(12, Math.round(diffDays(monthCursor, lastMonth) / 30) + 1);
    const [year, month] = monthCursor.split("-").map(Number);
    const url = persistedQueryUrl("PdpAvailabilityCalendar", env.airbnb.calendarHash, {
      request: { count, listingId: String(listingId), month, year },
    });
    const res = await fetchWithTimeout(url, { headers: airbnbHeaders(), timeoutMs: 15_000 });
    if (!res.ok) {
      throw new ChannelSyncError(`Airbnb カレンダー取得に失敗しました (HTTP ${res.status})`, "airbnb_mirror");
    }
    const json = (await res.json()) as {
      errors?: { message?: string }[];
      data?: { merlin?: { pdpAvailabilityCalendar?: { calendarMonths?: { days?: CalendarDay[] }[] } } };
    };
    if (json.errors?.length) {
      throw new ChannelSyncError(
        `Airbnb API エラー: ${json.errors.map((e) => e.message).join(" / ")}（AIRBNB_CALENDAR_QUERY_HASH の更新が必要な可能性があります）`,
        "airbnb_mirror",
      );
    }
    const months = json.data?.merlin?.pdpAvailabilityCalendar?.calendarMonths;
    if (!Array.isArray(months)) {
      throw new ChannelSyncError("Airbnb カレンダーの応答形式が想定と異なります（仕様変更の可能性）", "airbnb_mirror");
    }
    for (const m of months) {
      for (const d of m.days ?? []) {
        if (!d.calendarDate || d.calendarDate < from || d.calendarDate > to) continue;
        days.set(d.calendarDate, {
          date: d.calendarDate,
          available: typeof d.available === "boolean" ? d.available : null,
          minNights: typeof d.minNights === "number" && d.minNights > 0 ? d.minNights : null,
          price: parsePriceString(d.price?.localPriceFormatted ?? null),
        });
      }
    }
    monthCursor = addMonths(monthCursor, count);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** オブジェクトツリーから条件に合うノードを収集 */
function collect(node: unknown, predicate: (v: Record<string, unknown>) => boolean, out: Record<string, unknown>[] = []) {
  if (Array.isArray(node)) {
    for (const item of node) collect(item, predicate, out);
  } else if (node && typeof node === "object") {
    const rec = node as Record<string, unknown>;
    if (predicate(rec)) out.push(rec);
    for (const value of Object.values(rec)) collect(value, predicate, out);
  }
  return out;
}

type PdpQuote = { accommodationTotal: number | null; cleaningFee: number | null; unavailable: boolean };

async function fetchPdpQuote(listingId: string, checkIn: ISODate, checkOut: ISODate, guests: number): Promise<PdpQuote> {
  const hash = env.airbnb.pdpHash;
  if (!hash) throw new ChannelSyncError("AIRBNB_PDP_QUERY_HASH が未設定のため見積り検証をスキップしました", "airbnb_mirror", false);
  const url = persistedQueryUrl("StaysPdpSections", hash, {
    id: Buffer.from(`StayListing:${listingId}`).toString("base64"),
    pdpSectionsRequest: {
      adults: String(Math.max(1, guests)),
      children: "0",
      infants: "0",
      pets: 0,
      checkIn,
      checkOut,
      layouts: ["SIDEBAR", "SINGLE_COLUMN"],
      sectionIds: ["BOOK_IT_SIDEBAR"],
    },
  });
  const res = await fetchWithTimeout(url, { headers: airbnbHeaders(), timeoutMs: 12_000 });
  if (!res.ok) throw new ChannelSyncError(`Airbnb 見積り取得に失敗しました (HTTP ${res.status})`, "airbnb_mirror");
  const json = await res.json();
  const text = JSON.stringify(json);
  const unavailable = /not available|ご利用いただけません|予約できません/i.test(text);

  const items = collect(json, (r) => typeof r.description === "string" && typeof r.priceString === "string");
  let accommodation: number | null = null;
  let cleaning: number | null = null;
  let discount = 0;
  for (const item of items) {
    const desc = String(item.description);
    const amount = parsePriceString(item.priceString);
    if (amount == null) continue;
    if (/(\d+)\s*(nights?|泊)/i.test(desc) && accommodation == null) accommodation = amount;
    else if (/clean|清掃/i.test(desc)) cleaning = amount;
    else if (/discount|割引/i.test(desc)) discount += amount;
  }
  if (accommodation == null) {
    const lines = collect(json, (r) => typeof r.primaryLine === "object" && r.primaryLine !== null);
    for (const line of lines) {
      const primary = line.primaryLine as Record<string, unknown>;
      const p = parsePriceString(primary.discountedPrice ?? primary.price);
      if (p != null) {
        accommodation = p;
        break;
      }
    }
  }
  return {
    accommodationTotal: accommodation != null ? Math.max(0, accommodation - discount) : null,
    cleaningFee: cleaning,
    unavailable: unavailable && accommodation == null,
  };
}

async function fetchPriceFeed(listingId: string, from: ISODate, to: ISODate): Promise<ChannelRatesResult> {
  const template = env.airbnb.priceFeedUrl;
  if (!template) throw new ChannelSyncError("AIRBNB_PRICE_FEED_URL が未設定です", "airbnb_mirror", false);
  const url = new URL(template.replace("{listingId}", encodeURIComponent(listingId)));
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  const res = await fetchWithTimeout(url.toString(), {
    headers: {
      Accept: "application/json",
      ...(env.airbnb.priceFeedToken ? { Authorization: `Bearer ${env.airbnb.priceFeedToken}` } : {}),
    },
    timeoutMs: 20_000,
  });
  if (!res.ok) throw new ChannelSyncError(`価格フィードの取得に失敗しました (HTTP ${res.status})`, "airbnb_mirror");
  const json = (await res.json()) as
    | { currency?: string; cleaningFee?: number; days?: unknown[] }
    | unknown[];
  const currency = (Array.isArray(json) ? null : json.currency?.trim().toUpperCase()) || "JPY";
  if (currency !== "JPY") throw new ChannelSyncError(`価格フィードの通貨が ${currency} です（日本円だけに対応しています）`, "airbnb_mirror", false);
  const rawDays = Array.isArray(json) ? json : (json.days ?? []);
  const days: ChannelDailyRate[] = [];
  for (const raw of rawDays) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const { date } = r;
    if (!isISODate(date) || date < from || date > to) continue;
    days.push({
      date,
      price: parsePriceString(r.price),
      available: typeof r.available === "boolean" ? r.available : null,
      minNights: Number.isInteger(r.minNights) && Number(r.minNights) > 0 ? Number(r.minNights) : null,
    });
  }
  return {
    currency,
    cleaningFee: Array.isArray(json) ? null : (parsePriceString(json.cleaningFee) ?? null),
    days,
    warnings: days.length === 0 ? ["価格フィードに対象期間のデータがありません"] : [],
  };
}

/** 滞在する夜の空室を調べる。空室と確かめたことにするのは全泊が分かったときだけ（1泊でも埋まっていれば、満室と確かめられる） */
function checkNights(days: ChannelDailyRate[], checkIn: ISODate, checkOut: ISODate) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const nights = eachNight(checkIn, checkOut).map((date) => byDate.get(date));
  const available = nights.every((d) => d?.available !== false);
  return { nights, available, verified: !available || nights.every((d) => d?.available === true) };
}

export class AirbnbMirrorAdapter implements ChannelSyncAdapter {
  readonly provider = "airbnb_mirror" as const;
  readonly registersBeforeConfirm = false;

  async configurationIssue(externalPropertyId: string | null) {
    if (!externalPropertyId) return "Airbnb リスティングID（external_property_id）が未設定です";
    if (env.airbnb.priceStrategy === "feed" && !env.airbnb.priceFeedUrl) return "AIRBNB_PRICE_FEED_URL が未設定です";
    return null;
  }

  async fetchDailyRatesAndAvailability(listingId: string, fromDate: ISODate, toDate: ISODate): Promise<ChannelRatesResult> {
    if (env.airbnb.priceStrategy === "feed") return fetchPriceFeed(listingId, fromDate, toDate);

    const days = await fetchCalendarMonths(listingId, fromDate, toDate);
    const warnings: string[] = [];
    let cleaningFee: number | null = null;

    if (env.airbnb.priceStrategy === "sampling") {
      if (!env.airbnb.pdpHash) {
        warnings.push("AIRBNB_PDP_QUERY_HASH 未設定のため価格サンプリングをスキップしました");
      } else {
        const deadline = Date.now() + 25_000;
        const targets = days.filter((d) => d.available !== false && d.price == null).slice(0, env.airbnb.sampleDays);
        let sampled = 0;
        for (let i = 0; i < targets.length && Date.now() < deadline; i += 3) {
          const batch = targets.slice(i, i + 3);
          await Promise.all(
            batch.map(async (day) => {
              const nights = Math.max(1, day.minNights ?? 1);
              try {
                const quote = await fetchPdpQuote(listingId, day.date, addDays(day.date, nights), 2);
                if (quote.accommodationTotal != null) {
                  day.price = Math.round(quote.accommodationTotal / nights);
                  sampled++;
                }
                if (quote.cleaningFee != null) cleaningFee = quote.cleaningFee;
              } catch {
                /* 個別日の失敗は無視（キャッシュ維持） */
              }
            }),
          );
        }
        warnings.push(`価格サンプリング: ${sampled}/${targets.length} 日`);
      }
    }
    if (days.every((d) => d.price == null)) {
      warnings.push("Airbnb の応答に価格が含まれていません（既存キャッシュ／デフォルト単価を使用）");
    }
    return { currency: "JPY", cleaningFee, days, warnings };
  }

  async verifyRealTimeQuote(listingId: string, checkIn: ISODate, checkOut: ISODate, guests: number): Promise<ChannelQuoteResult> {
    if (env.airbnb.priceStrategy === "feed") {
      const feed = await fetchPriceFeed(listingId, checkIn, addDays(checkOut, -1));
      const { nights, available, verified } = checkNights(feed.days, checkIn, checkOut);
      const prices = nights.map((d) => d?.price ?? null);
      return {
        verified,
        available,
        accommodationTotal: prices.every((p) => p != null) ? prices.reduce<number>((s, p) => s + (p ?? 0), 0) : null,
        cleaningFee: feed.cleaningFee,
        minNights: nights[0]?.minNights ?? null,
      };
    }
    if (env.airbnb.pdpHash) {
      const quote = await fetchPdpQuote(listingId, checkIn, checkOut, guests);
      if (quote.accommodationTotal != null || quote.unavailable) {
        return {
          verified: true,
          available: !quote.unavailable,
          accommodationTotal: quote.accommodationTotal,
          cleaningFee: quote.cleaningFee,
          minNights: null,
        };
      }
    }
    // 価格見積りが使えない場合はカレンダーで空き状況のみ検証
    const days = await fetchCalendarMonths(listingId, checkIn, addDays(checkOut, -1));
    const { nights, available, verified } = checkNights(days, checkIn, checkOut);
    return {
      verified,
      available,
      accommodationTotal: null,
      cleaningFee: null,
      minNights: nights[0]?.minNights ?? null,
      message: "calendar-only",
    };
  }

  async pushBooking() {
    // Airbnb への在庫反映は iCal エクスポート（/api/ical/[property_id].ics）経由
    return { status: "skipped" as const, message: "iCalエクスポート経由で Airbnb に反映されます" };
  }

  async cancelBooking() {
    return { ok: true, skipped: true, message: "iCalエクスポート経由で Airbnb に反映されます" };
  }
}
