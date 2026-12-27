import type { SyncProvider } from "@/db/schema";
import type { Beds24Status } from "@/lib/beds24/types";
import { isSafeExternalUrl } from "@/lib/admin/validation";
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
  /** この予約のチェックイン・チェックアウト時刻（チャネル側のメモ用） */
  times?: { checkIn: string; checkOut: string };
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

/** 制限時間付き fetch（制限時間には、本文を読み終わるまでを含む） */
export async function fetchWithTimeout(input: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 10_000, ...rest } = init;
  return fetch(input, { ...rest, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
}

/**
 * 管理画面で登録された外部のURLから、文字のデータを読み込む。
 * 転送先も含めて https の公開サイトだけを許し、大きすぎる応答は途中で打ち切る。
 */
export async function fetchPublicText(input: string, opts: { accept: string; timeoutMs: number; maxBytes: number }): Promise<string> {
  const signal = AbortSignal.timeout(opts.timeoutMs);
  let url = input;
  for (let hop = 0; ; hop++) {
    if (!isSafeExternalUrl(url)) throw new Error("https の公開サイトではないURLです");
    const res = await fetch(url, { headers: { Accept: opts.accept }, redirect: "manual", signal, cache: "no-store" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      await res.body?.cancel();
      if (hop >= 4) throw new Error("転送が多すぎます");
      url = new URL(next, url).toString();
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of (res.body ?? []) as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > opts.maxBytes) throw new Error("データが大きすぎます");
      chunks.push(chunk);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  }
}

/** "¥45,000" / "JP¥45,000" / "45,000円" → 45000 */
export function parsePriceString(value: unknown): number | null {
  // 0 や負の値は「料金なし」とみなす（0円で販売しない）
  if (typeof value === "number") return Number.isFinite(value) && Math.round(value) > 0 ? Math.round(value) : null;
  if (typeof value !== "string") return null;
  const digits = value.replace(/[^\d.]/g, "");
  if (!digits) return null;
  const n = Math.round(Number(digits));
  return Number.isFinite(n) && n > 0 ? n : null;
}
