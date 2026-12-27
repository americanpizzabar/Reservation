import "server-only";
import { isIPv6 } from "node:net";
import { z } from "zod";
import { BookingError } from "@/lib/booking/service";
import { isISODate } from "@/lib/dates";
import { countUse } from "@/lib/limits";
import { sign } from "@/lib/signing";
import { MAX_WIDTH } from "@/lib/stay-times";

/** API 共通ユーティリティ */
export function jsonError(code: string, message: string, status = 400, details?: unknown): Response {
  return Response.json({ error: code, message, ...(details !== undefined ? { details } : {}) }, { status });
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_json", "リクエスト形式が正しくありません");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonError("validation", "入力内容を確認してください", 400, z.flattenError(parsed.error));
  }
  return parsed.data;
}

export function handleApiError(error: unknown, context: string): Response {
  if (error instanceof BookingError) {
    return jsonError(error.code, error.message, error.status, error.details);
  }
  console.error(`[api:${context}]`, error);
  return jsonError("internal", "サーバーでエラーが発生しました。時間をおいて再度お試しください", 500);
}

/* -------------------------------------------------------------------------- */
/* 回数の制限（接続元ごと・一定時間あたり）                                        */
/* -------------------------------------------------------------------------- */
const globalForRate = globalThis as unknown as { __luminaRate?: Map<string, { count: number; reset: number }> };
/** サーバー内で覚えておく接続元の数の上限（超えたら古いものから忘れる） */
const MAX_TRACKED = 5000;

/** 接続元のIPアドレス（Vercel が付け直すヘッダーのため、利用者は偽れない） */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/** 同じ人とみなす範囲。IPv6 は1人に /64 がまとめて割り当てられ、その中の番号は自由に変えられるため、上半分だけを見る */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [left, right] = ip.split("%")[0].split("::");
  const head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  const groups = right === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/** 接続元の目印（元のIPアドレスには戻せない） */
export function visitorKey(request: Request): string {
  return sign(`visitor|${networkOf(clientIp(request))}`).slice(0, 24);
}

function tooMany(resetAt: number): Response {
  return Response.json(
    { error: "rate_limited", message: "アクセスが集中しています。しばらくしてから再度お試しください" },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) } },
  );
}

/** サーバー内だけで数える軽い制限（閲覧・見積りなど） */
export function rateLimit(request: Request, bucket: string, max: number, windowMs: number): Response | null {
  const store = (globalForRate.__luminaRate ??= new Map());
  const key = `${bucket}:${networkOf(clientIp(request))}`;
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || entry.reset < now) {
    store.delete(key);
    store.set(key, { count: 1, reset: now + windowMs });
    if (store.size > MAX_TRACKED) store.delete(store.keys().next().value!);
    return null;
  }
  entry.count++;
  return entry.count > max ? tooMany(entry.reset) : null;
}

/**
 * 全サーバーの合計で数える制限（ログイン・予約の手続き・問い合わせなど、繰り返されると困る操作）。
 * 先にサーバー内で数え、大量の呼び出しでデータベースに負担をかけないようにする。
 */
export async function sharedRateLimit(request: Request, bucket: string, max: number, windowMs: number): Promise<Response | null> {
  const local = rateLimit(request, bucket, max, windowMs);
  if (local) return local;
  try {
    const { count, resetAt } = await countUse(`${bucket}/${visitorKey(request)}`, windowMs);
    return count > max ? tooMany(resetAt.getTime()) : null;
  } catch (error) {
    // 数えられないときは止めない（データベースが使えなければ、この後の処理が失敗を知らせる）
    console.error(`[limit:${bucket}]`, (error as Error).message);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* 共通スキーマ                                                                 */
/* -------------------------------------------------------------------------- */
/** 1行の文字：改行などの制御文字は空白にする（領収書やメールの件名の途中で行が変わらないように） */
export const singleLine = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((v) => v.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim())
    .pipe(z.string().max(max));

/** 暦にある日付だけを受け付ける */
export const isoDateSchema = z.string().refine(isISODate, "YYYY-MM-DD");

export const addonSelectionSchema = z.array(
  z.object({
    addonId: z.string().min(1).max(64),
    quantity: z.number().int().min(1).max(99),
    minutes: z.number().int().min(1).max(MAX_WIDTH).optional(),
  }),
).max(30);

export const stayRequestSchema = z.object({
  slug: z.string().min(1).max(80),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  adults: z.number().int().min(1).max(50),
  children: z.number().int().min(0).max(50).default(0),
  purpose: z.enum(["stay", "studio", "showroom"]).default("stay"),
  addons: addonSelectionSchema.default([]),
});
