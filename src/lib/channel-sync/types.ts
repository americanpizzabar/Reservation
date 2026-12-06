import type { SyncProvider } from "@/db/schema";
import type { ISODate } from "@/lib/dates";

/**
 * チャネル同期層（Phase 1: Airbnb ミラーリング / Phase 2: サイトコントローラー）
 * 実装クラスを差し替えるだけで同期方式を切り替えられるよう、ここでインターフェースを固定する。
 */
export type ChannelDailyRate = {
  date: ISODate;
  /** 掛け率適用前の公開価格（null = 取得できず → 既存キャッシュを維持） */
  price: number | null;
  /** null = 不明（既存値を維持） */
  available: boolean | null;
  minNights: number | null;
};

export type ChannelRatesResult = {
  currency: string;
  cleaningFee: number | null;
  days: ChannelDailyRate[];
  warnings: string[];
};

export type ChannelQuoteResult = {
  /** チャネル側で実際に検証できたか（false = 検証不能・キャッシュ判断にフォールバック） */
  verified: boolean;
  available: boolean;
  accommodationTotal: number | null;
  cleaningFee: number | null;
  minNights: number | null;
  message?: string;
};

export type ChannelBookingPayload = {
  externalPropertyId: string;
  bookingCode: string;
  checkIn: ISODate;
  checkOut: ISODate;
  adults: number;
  children: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string | null;
  grandTotal: number;
  currency: string;
};

export type ChannelPushResult = { externalBookingId: string | null; skipped?: boolean; message?: string };
export type ChannelCancelResult = { ok: boolean; skipped?: boolean; message?: string };

export interface ChannelSyncAdapter {
  readonly provider: SyncProvider;
  /** 未設定などで同期できない場合の理由（null = 同期可能） */
  configurationIssue(externalPropertyId: string | null): string | null;
  fetchDailyRatesAndAvailability(externalPropertyId: string, fromDate: ISODate, toDate: ISODate): Promise<ChannelRatesResult>;
  verifyRealTimeQuote(
    externalPropertyId: string,
    checkIn: ISODate,
    checkOut: ISODate,
    guests: number,
  ): Promise<ChannelQuoteResult>;
  pushBooking(booking: ChannelBookingPayload): Promise<ChannelPushResult>;
  cancelBooking(externalBookingId: string): Promise<ChannelCancelResult>;
}

export class ChannelSyncError extends Error {
  constructor(
    message: string,
    readonly provider: SyncProvider,
    readonly retryable = true,
  ) {
    super(message);
    this.name = "ChannelSyncError";
  }
}

/** タイムアウト付き fetch */
export async function fetchWithTimeout(input: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 10_000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...rest, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

/** "¥45,000" / "JP¥45,000" / "45,000円" → 45000 */
export function parsePriceString(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== "string") return null;
  const digits = value.replace(/[^\d.]/g, "");
  if (!digits) return null;
  const n = Math.round(Number(digits));
  return Number.isFinite(n) && n > 0 ? n : null;
}
