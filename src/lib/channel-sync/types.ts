import type { SyncProvider } from "@/db/schema";
import type { Beds24Status } from "@/lib/beds24/types";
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
  /** 以下はサイトコントローラー（Beds24）だけが返す */
  maxNights?: number | null;
  noCheckIn?: boolean;
  noCheckOut?: boolean;
  /** チャネル側で休止にしている日 */
  blackout?: boolean;
};

export type ChannelRatesResult = {
  currency: string;
  cleaningFee: number | null;
  days: ChannelDailyRate[];
  warnings: string[];
  /**
   * days をチャネル側の最新の値としてそのまま置き換えるか（Beds24）。
   * false のときは、取得できなかった項目（null）に既存キャッシュを残す（Airbnb ミラーリング）。
   */
  authoritative?: boolean;
  /** 取り込んだ内容の要約（Beds24。管理画面の状況表示用） */
  beds24Status?: Beds24Status;
};

export type ChannelQuoteResult = {
  /** チャネル側で実際に検証できたか（false = 検証不能・キャッシュ判断にフォールバック） */
  verified: boolean;
  available: boolean;
  accommodationTotal: number | null;
  cleaningFee: number | null;
  minNights: number | null;
  message?: string;
  /** 1泊ごとの最新の値が分かる場合（Beds24）。平均単価ではなく、この値でキャッシュを置き換える */
  days?: ChannelDailyRate[];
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
  locale: "ja" | "en";
  /** ゲストからのご要望 */
  comments?: string | null;
  /** 料金の内訳（チャネル側のメモ用） */
  priceLines?: { label: string; amount: number }[];
  adminUrl?: string;
  /** 請求が発生しないテスト予約か（デモ決済、または Stripe のテスト用の鍵） */
  test?: boolean;
  /** 以前に登録を試みて結果が分からなかった予約か（二重登録を防ぐため、先に照会する） */
  attemptedBefore?: boolean;
};

/** チャネル側の予約を探すための条件（予約番号と日程） */
export type ChannelBookingKey = Pick<ChannelBookingPayload, "externalPropertyId" | "bookingCode" | "checkIn" | "checkOut">;

export type ChannelPushResult =
  | { status: "registered"; externalBookingId: string; message?: string }
  /** 登録先がない（iCal エクスポートなど別の方法で伝わる） */
  | { status: "skipped"; message?: string }
  /** 満室のため断られた */
  | { status: "unavailable"; message: string }
  /** 満室以外の理由で断られた（入力内容・権限など） */
  | { status: "rejected"; message: string };
export type ChannelCancelResult = { ok: boolean; skipped?: boolean; message?: string };

export interface ChannelSyncAdapter {
  readonly provider: SyncProvider;
  /**
   * 予約の確定より先にチャネルへ登録し、満室なら断られる方式か（Beds24）。
   * true の場合、請求は登録に成功してから行う（src/lib/booking/payment.ts）。
   */
  readonly registersBeforeConfirm: boolean;
  /** 未設定などで同期できない場合の理由（null = 同期可能） */
  configurationIssue(externalPropertyId: string | null): Promise<string | null>;
  fetchDailyRatesAndAvailability(externalPropertyId: string, fromDate: ISODate, toDate: ISODate): Promise<ChannelRatesResult>;
  verifyRealTimeQuote(
    externalPropertyId: string,
    checkIn: ISODate,
    checkOut: ISODate,
    guests: number,
  ): Promise<ChannelQuoteResult>;
  /** 予約の登録。同じ予約番号で何度呼んでも、登録は1件だけになること。結果が分からないときは例外を投げる */
  pushBooking(booking: ChannelBookingPayload): Promise<ChannelPushResult>;
  /** 登録済みの予約を探す（登録の結果が分からなくなったとき用。見つからなければ null） */
  findBooking?(booking: ChannelBookingKey): Promise<string | null>;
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
