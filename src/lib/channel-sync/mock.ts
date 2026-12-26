import { addDays, dayOfWeek, eachDay, type ISODate } from "@/lib/dates";
import { isPeakNight } from "@/lib/holidays";
import type { ChannelSyncAdapter, ChannelRatesResult, ChannelQuoteResult } from "./types";

/**
 * デモ用の疑似Airbnbデータ。外部通信なしで「価格ミラーリング → キャッシュ → 自社価格算出」の流れを再現する。
 * external_property_id を "mock:<基準単価>:<清掃費>" 形式で指定可能（例: mock:52000:22000）。
 */
function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function parseMockId(id: string): { base: number; cleaning: number } {
  const [, base, cleaning] = id.split(":");
  return { base: Number(base) || 52000, cleaning: Number(cleaning) || 22000 };
}

function seasonalFactor(date: ISODate): number {
  const md = date.slice(5);
  if (md >= "12-29" || md <= "01-03") return 1.75;
  if (md >= "04-29" && md <= "05-05") return 1.55;
  if (md >= "08-08" && md <= "08-16") return 1.6;
  if (md >= "12-20" && md <= "12-25") return 1.3;
  const month = Number(date.slice(5, 7));
  return [1, 0.92, 0.85, 0.98, 1.02, 0.95, 0.88, 1.12, 1.3, 1.02, 1.08, 1.22, 1.05][month];
}

export function mockNightPrice(externalId: string, date: ISODate): number {
  const { base } = parseMockId(externalId);
  let price = base * seasonalFactor(date);
  const dow = dayOfWeek(date);
  if (dow === 6) price *= 1.38;
  else if (dow === 5) price *= 1.22;
  else if (isPeakNight(date)) price *= 1.3;
  price *= 0.96 + hash(`${externalId}|${date}`) * 0.08;
  return Math.round(price / 100) * 100;
}

/** 予約済みブロックの走査を常にこの日から始める（取得範囲によって結果が変わらないように固定） */
const BOOKED_WALK_ANCHOR: ISODate = "2024-01-01";

/**
 * 「Airbnb側で予約済み」の日を決定的に生成（2〜4泊の塊）。
 * 走査の起点を固定しているため、カレンダー同期・決済前のライブ検証など
 * どの期間で問い合わせても、同じ日付は常に同じ空き状況になる。
 */
export function mockAirbnbBookedNights(externalId: string, from: ISODate, to: ISODate): Set<ISODate> {
  const booked = new Set<ISODate>();
  let cursor = from < BOOKED_WALK_ANCHOR ? from : BOOKED_WALK_ANCHOR;
  while (cursor <= to) {
    const r = hash(`${externalId}|blk|${cursor}`);
    if (r < 0.11) {
      const len = 2 + Math.floor(hash(`${externalId}|len|${cursor}`) * 3);
      for (let i = 0; i < len; i++) {
        const night = addDays(cursor, i);
        if (night >= from && night <= to) booked.add(night);
      }
      cursor = addDays(cursor, len + 2);
    } else {
      cursor = addDays(cursor, 1);
    }
  }
  return booked;
}

export class MockChannelAdapter implements ChannelSyncAdapter {
  readonly provider = "mock" as const;
  readonly registersBeforeConfirm = false;

  async configurationIssue() {
    return null;
  }

  async fetchDailyRatesAndAvailability(externalPropertyId: string, fromDate: ISODate, toDate: ISODate): Promise<ChannelRatesResult> {
    const id = externalPropertyId || "mock:52000:22000";
    const booked = mockAirbnbBookedNights(id, fromDate, toDate);
    return {
      currency: "JPY",
      cleaningFee: parseMockId(id).cleaning,
      warnings: [],
      days: eachDay(fromDate, toDate).map((date) => ({
        date,
        price: mockNightPrice(id, date),
        available: !booked.has(date),
        // デモでは最低泊数の制約を付けない（物件の既定値・管理画面の設定に従う）
        minNights: null,
      })),
    };
  }

  async verifyRealTimeQuote(externalPropertyId: string, checkIn: ISODate, checkOut: ISODate): Promise<ChannelQuoteResult> {
    const id = externalPropertyId || "mock:52000:22000";
    const booked = mockAirbnbBookedNights(id, checkIn, checkOut);
    let total = 0;
    let available = true;
    for (let d = checkIn; d < checkOut; d = addDays(d, 1)) {
      if (booked.has(d)) available = false;
      total += mockNightPrice(id, d);
    }
    return {
      verified: true,
      available,
      accommodationTotal: total,
      cleaningFee: parseMockId(id).cleaning,
      minNights: null,
      message: "mock",
    };
  }

  async pushBooking() {
    return { status: "skipped" as const, message: "デモ：iCalエクスポート経由で同期" };
  }

  async cancelBooking() {
    return { ok: true, skipped: true };
  }
}
