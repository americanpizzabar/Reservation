import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { channelConnections, type ChannelConnection } from "@/db/schema";
import { ChannelSyncError } from "@/lib/channel-sync/types";
import { env, isDemoMode } from "@/lib/env";
import { openSecret, sealSecret } from "@/lib/signing";
import type { ISODate } from "@/lib/dates";
import { BOOKING_REFERER, parseRooms } from "./mapping";
import type {
  Beds24Account,
  Beds24Availability,
  Beds24Booking,
  Beds24BookingStatus,
  Beds24CalendarRange,
  Beds24Room,
  Beds24WriteResult,
} from "./types";

/**
 * Beds24 API V2 との通信（https://beds24.com/api/v2/）
 *  - 更新用トークンは DB に暗号化して保存（または環境変数 BEDS24_REFRESH_TOKEN）。30日使わないと失効する
 *  - 24時間有効のアクセストークンも DB に保存し、サーバー間で使い回す（取り直すたびに利用枠を消費するため）
 *  - 利用枠は5分あたり100クレジット。応答ヘッダーで残りを把握し、急がない同期は残りが少ないとき見送る
 *  - トークンは画面・ログ・エラーメッセージに出さない
 */
export type Beds24ErrorKind =
  /** 未接続・設定不足 */
  | "config"
  /** 認証の失敗（接続し直しが必要） */
  | "auth"
  /** 利用枠の超過（処理は行われていない） */
  | "limit"
  /** 内容を理由に断られた（処理は行われていない） */
  | "rejected"
  /** 応答なし・相手側の障害（処理されたかどうか分からない） */
  | "unknown";

export class Beds24Error extends ChannelSyncError {
  constructor(
    message: string,
    readonly kind: Beds24ErrorKind,
  ) {
    super(message, "beds24", kind === "limit" || kind === "unknown");
    this.name = "Beds24Error";
  }
}

export const CONNECTION_ID = "beds24" as const;
const REFRESH_PURPOSE = "beds24-refresh-token";
const ACCESS_PURPOSE = "beds24-access-token";
const READ_TIMEOUT_MS = 12_000;
const WRITE_TIMEOUT_MS = 20_000;

/* -------------------------------------------------------------------------- */
/* 接続情報                                                                     */
/* -------------------------------------------------------------------------- */
export async function getConnection(): Promise<ChannelConnection | null> {
  const db = await getDb();
  const [row] = await db.select().from(channelConnections).where(eq(channelConnections.id, CONNECTION_ID)).limit(1);
  return row ?? null;
}

async function saveConnection(values: Partial<typeof channelConnections.$inferInsert>): Promise<void> {
  const db = await getDb();
  await db
    .insert(channelConnections)
    .values({ id: CONNECTION_ID, ...values })
    .onConflictDoUpdate({ target: channelConnections.id, set: { ...values, updatedAt: new Date() } });
}

export async function storeConnection(input: { refreshToken: string; token: string; expiresIn: number; account: Beds24Account }): Promise<void> {
  await saveConnection({
    refreshTokenEnc: sealSecret(input.refreshToken, REFRESH_PURPOSE),
    accessTokenEnc: sealSecret(input.token, ACCESS_PURPOSE),
    accessTokenExpiresAt: new Date(Date.now() + input.expiresIn * 1000),
    account: input.account,
    connectedAt: new Date(),
    lastError: null,
  });
  memory.token = null;
}

export async function clearConnection(): Promise<void> {
  const db = await getDb();
  await db.delete(channelConnections).where(eq(channelConnections.id, CONNECTION_ID));
  memory.token = null;
}

export async function noteWebhookReceived(at: Date): Promise<void> {
  const db = await getDb();
  await db.update(channelConnections).set({ lastWebhookAt: at }).where(eq(channelConnections.id, CONNECTION_ID));
}

/** 更新用トークンの取り出し。DB の接続情報を優先し、なければ環境変数を使う */
export function refreshTokenOf(connection: ChannelConnection | null): { token: string | null; source: "db" | "env" | null; unreadable: boolean } {
  if (connection?.refreshTokenEnc) {
    const token = openSecret(connection.refreshTokenEnc, REFRESH_PURPOSE);
    return { token, source: "db", unreadable: token === null };
  }
  const fromEnv = env.beds24.refreshToken ?? null;
  return { token: fromEnv, source: fromEnv ? "env" : null, unreadable: false };
}

/* -------------------------------------------------------------------------- */
/* 通信                                                                         */
/* -------------------------------------------------------------------------- */
type Memory = {
  token: { value: string; expiresAt: number } | null;
  /** 取り直し中のトークン（同時に呼ばれても1回だけ取り直す） */
  renewing: Promise<string> | null;
  credits: { remaining: number; until: number } | null;
};
const globalForBeds24 = globalThis as unknown as { __luminaBeds24?: Memory };
const memory = (globalForBeds24.__luminaBeds24 ??= { token: null, renewing: null, credits: null });

/** 直前の応答で分かっている利用枠の残り（不明なら null） */
export function creditsLeft(): number | null {
  return memory.credits && memory.credits.until > Date.now() ? memory.credits.remaining : null;
}

function noteCredits(headers: Headers) {
  const read = (...names: string[]) => {
    for (const n of names) {
      const v = Number(headers.get(n) ?? NaN);
      if (Number.isFinite(v)) return v;
    }
    return null;
  };
  const remaining = read("x-fivemincreditlimit-remaining", "x-five-min-limit-remaining");
  const resetsIn = read("x-fivemincreditlimit-resetsin", "x-five-min-limit-resets-in");
  if (remaining != null) memory.credits = { remaining, until: Date.now() + Math.min(300, Math.max(1, resetsIn ?? 300)) * 1000 };
}

type Envelope<T> = { success?: boolean; data?: T; error?: unknown; code?: number; pages?: { nextPageExists?: boolean } };

async function send(
  path: string,
  init: { method?: "GET" | "POST" | "DELETE"; headers: Record<string, string>; body?: unknown; timeoutMs?: number },
): Promise<{ status: number; json: unknown }> {
  if (isDemoMode()) throw new Beds24Error("デモモードでは Beds24 に接続しません", "config");
  const { method = "GET", headers, body } = init;
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${env.beds24.apiBase}${path}`, {
      method,
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      // トークンを別のホストへ送らないよう、転送には従わない
      redirect: "error",
      signal: AbortSignal.timeout(init.timeoutMs ?? (method === "GET" ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS)),
    });
    text = await res.text();
  } catch (error) {
    const timedOut = ["TimeoutError", "AbortError"].includes((error as Error).name);
    throw new Beds24Error(timedOut ? "Beds24 から時間内に応答がありませんでした" : "Beds24 に接続できませんでした", "unknown");
  }
  noteCredits(res.headers);
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* 下で状態コードに応じて扱う */
  }
  const detail = errorText(json);
  if (res.status === 429 || /usage limit|credit limit/i.test(detail)) {
    throw new Beds24Error("Beds24 の利用枠（5分間の上限）を超えました", "limit");
  }
  if (res.status === 401 || res.status === 403) {
    throw new Beds24Error(`Beds24 の認証に失敗しました（HTTP ${res.status}${detail ? `: ${detail}` : ""}）`, "auth");
  }
  if (res.status >= 500) throw new Beds24Error(`Beds24 側でエラーが発生しました（HTTP ${res.status}）`, "unknown");
  if (res.status >= 400) throw new Beds24Error(`Beds24 に断られました（HTTP ${res.status}${detail ? `: ${detail}` : ""}）`, "rejected");
  if (json === null) throw new Beds24Error("Beds24 の応答を読み取れませんでした", "unknown");
  return { status: res.status, json };
}

function errorText(json: unknown): string {
  const e = (json as Envelope<unknown> | null)?.error;
  if (typeof e === "string") return e.slice(0, 200);
  return e ? JSON.stringify(e).slice(0, 200) : "";
}

/** 24時間有効のアクセストークン（メモリ → DB → 更新用トークンで取り直し） */
async function accessToken(renew = false): Promise<string> {
  const usable = (expiresAt: number) => expiresAt > Date.now() + 5 * 60_000;
  if (!renew && memory.token && usable(memory.token.expiresAt)) return memory.token.value;
  const connection = await getConnection();
  if (!renew && connection?.accessTokenEnc && connection.accessTokenExpiresAt && usable(connection.accessTokenExpiresAt.getTime())) {
    const value = openSecret(connection.accessTokenEnc, ACCESS_PURPOSE);
    if (value) {
      memory.token = { value, expiresAt: connection.accessTokenExpiresAt.getTime() };
      return value;
    }
  }
  memory.renewing ??= renewAccessToken(connection).finally(() => {
    memory.renewing = null;
  });
  return memory.renewing;
}

async function renewAccessToken(connection: ChannelConnection | null): Promise<string> {
  const { token: refreshToken, unreadable } = refreshTokenOf(connection);
  if (unreadable) throw new Beds24Error("保存した接続情報を読み取れません。Beds24 に接続し直してください", "auth");
  if (!refreshToken) throw new Beds24Error("Beds24 に接続されていません", "config");
  try {
    const { json } = await send("/authentication/token", { headers: { refreshToken }, timeoutMs: 10_000 });
    const { token, expiresIn } = json as { token?: string; expiresIn?: number };
    if (!token) throw new Beds24Error("Beds24 の認証の応答を読み取れませんでした", "unknown");
    const expiresAt = Date.now() + (Number(expiresIn) || 3600) * 1000;
    memory.token = { value: token, expiresAt };
    if (env.betterAuthSecret) {
      await saveConnection({ accessTokenEnc: sealSecret(token, ACCESS_PURPOSE), accessTokenExpiresAt: new Date(expiresAt), lastError: null });
    }
    return token;
  } catch (error) {
    if (error instanceof Beds24Error && error.kind === "auth") {
      const message = "Beds24 の認証が切れています。招待コードを作り直して、接続し直してください";
      if (connection) await saveConnection({ lastError: message });
      throw new Beds24Error(message, "auth");
    }
    throw error;
  }
}

/** 認証付きの呼び出し。アクセストークンが無効になっていたら1回だけ取り直す（401 では処理されていない） */
async function call<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<Envelope<T>> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(attempt > 0);
    try {
      const { json } = await send(path, { ...init, headers: { token } });
      const envelope = json as Envelope<T>;
      if (!Array.isArray(json) && envelope.success === false) {
        throw new Beds24Error(`Beds24 に断られました（${errorText(json) || "理由の記載なし"}）`, "rejected");
      }
      return Array.isArray(json) ? { success: true, data: json as T } : envelope;
    } catch (error) {
      if (attempt === 0 && error instanceof Beds24Error && error.kind === "auth") continue;
      throw error;
    }
  }
}

function query(params: Record<string, string | number | boolean | (string | number)[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) q.append(key, String(v));
  }
  return q.toString();
}

/** 一覧の取得。続きのページがあれば最後まで読む */
async function callAll<T>(path: string, params: Parameters<typeof query>[0]): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await call<T[]>(`${path}?${query({ ...params, page: page > 1 ? page : undefined })}`);
    items.push(...(res.data ?? []));
    if (!res.pages?.nextPageExists) break;
  }
  return items;
}

/* -------------------------------------------------------------------------- */
/* 認証・物件                                                                   */
/* -------------------------------------------------------------------------- */
/** 招待コードを更新用トークンに交換する（コードは1回だけ・24時間以内に使える） */
export async function exchangeInviteCode(code: string): Promise<{ token: string; refreshToken: string; expiresIn: number }> {
  try {
    const { json } = await send("/authentication/setup", { headers: { code, deviceName: BOOKING_REFERER }, timeoutMs: 15_000 });
    const r = json as { token?: string; refreshToken?: string; expiresIn?: number };
    if (!r.token || !r.refreshToken) throw new Beds24Error("Beds24 の応答を読み取れませんでした", "unknown");
    return { token: r.token, refreshToken: r.refreshToken, expiresIn: Number(r.expiresIn) || 86_400 };
  } catch (error) {
    if (error instanceof Beds24Error && (error.kind === "auth" || error.kind === "rejected")) {
      throw new Beds24Error("この招待コードは使えません（期限切れ・使用済み・入力の誤りのいずれか）。Beds24 で新しいコードを作ってください", "rejected");
    }
    throw error;
  }
}

export async function fetchAccount(token?: string): Promise<Beds24Account> {
  const { json } = await send("/authentication/details", { headers: { token: token ?? (await accessToken()) }, timeoutMs: 10_000 });
  const details = json as {
    validToken?: boolean;
    token?: { ownerId?: number; deviceName?: string; scopes?: string[]; linkedProperties?: boolean };
  };
  if (details.validToken === false) throw new Beds24Error("Beds24 の認証が切れています", "auth");
  return {
    ownerId: details.token?.ownerId ?? null,
    deviceName: details.token?.deviceName ?? null,
    scopes: Array.isArray(details.token?.scopes) ? details.token.scopes.map(String) : [],
    linkedProperties: Boolean(details.token?.linkedProperties),
  };
}

/** 更新用トークンを Beds24 側でも無効にする（失敗しても続行する） */
export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  await send("/authentication/token", { method: "DELETE", headers: { refreshToken }, timeoutMs: 10_000 }).catch(() => undefined);
}

export async function fetchRooms(filter: { roomId?: string } = {}): Promise<Beds24Room[]> {
  const { roomId } = filter;
  const rooms = parseRooms(await callAll<unknown>("/properties", { includeAllRooms: roomId ? undefined : true, includePriceRules: true, roomId }));
  return roomId ? rooms.filter((r) => String(r.roomId) === roomId) : rooms;
}

/* -------------------------------------------------------------------------- */
/* 在庫・料金                                                                   */
/* -------------------------------------------------------------------------- */
export async function fetchCalendar(roomId: string, from: ISODate, to: ISODate): Promise<Beds24CalendarRange[]> {
  const rooms = await callAll<{ roomId?: number; calendar?: Beds24CalendarRange[] }>("/inventory/rooms/calendar", {
    roomId,
    startDate: from,
    endDate: to,
    includeNumAvail: true,
    includeMinStay: true,
    includeMaxStay: true,
    includeMultiplier: true,
    includeOverride: true,
    includePrices: true,
    includeLinkedPrices: true,
  });
  return rooms.filter((r) => r.roomId == null || String(r.roomId) === roomId).flatMap((r) => r.calendar ?? []);
}

export async function fetchAvailability(roomId: string, from: ISODate, to: ISODate): Promise<Beds24Availability> {
  const rooms = await callAll<{ roomId?: number; availability?: Beds24Availability }>("/inventory/rooms/availability", { roomId, startDate: from, endDate: to });
  const own = rooms.filter((r) => (r.roomId == null || String(r.roomId) === roomId) && r.availability);
  if (own.length === 0) throw new Beds24Error("Beds24 から、この部屋の空室情報を取得できませんでした（部屋が削除・変更されている可能性があります）", "rejected");
  return Object.assign({}, ...own.map((r) => r.availability));
}

/** 日別カレンダーの「休止」を設定・解除する */
export async function writeOverride(roomId: string, ranges: { from: ISODate; to: ISODate }[], override: "blackout" | "none"): Promise<void> {
  if (ranges.length === 0) return;
  const res = await call<Beds24WriteResult[]>("/inventory/rooms/calendar", {
    method: "POST",
    body: [{ roomId: Number(roomId), calendar: ranges.map((r) => ({ ...r, override })) }],
  });
  const failed = (res.data ?? []).find((r) => r?.success === false);
  if (failed) {
    const message = (failed.errors ?? []).map((e) => e?.message).filter(Boolean).join(" / ");
    throw new Beds24Error(`Beds24 に断られました（${message || "理由の記載なし"}）`, "rejected");
  }
}

/* -------------------------------------------------------------------------- */
/* 予約                                                                         */
/* -------------------------------------------------------------------------- */
export async function writeBooking(booking: Record<string, unknown>): Promise<Beds24WriteResult> {
  const res = await call<Beds24WriteResult[]>("/bookings", { method: "POST", body: [booking] });
  const result = res.data?.[0];
  if (!result) throw new Beds24Error("Beds24 の応答を読み取れませんでした", "unknown");
  return result;
}

const ALL_STATUSES: Beds24BookingStatus[] = ["confirmed", "request", "new", "black", "inquiry", "cancelled"];

/** この部屋に、その日に到着する予約（取り消されたものを除く） */
export async function fetchBookingsArriving(roomId: string, arrival: ISODate): Promise<Beds24Booking[]> {
  return callAll<Beds24Booking>("/bookings", { roomId, arrival, includeInfoItems: true });
}

/** 予約IDを指定して取得（取り消されたものを含む） */
export async function fetchBookingsById(ids: string[]): Promise<Beds24Booking[]> {
  const found: Beds24Booking[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    found.push(...(await callAll<Beds24Booking>("/bookings", { id: ids.slice(i, i + 50), status: ALL_STATUSES })));
  }
  return found;
}
