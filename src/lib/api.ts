import "server-only";
import { z } from "zod";
import { BookingError } from "@/lib/booking/service";
import { isISODate } from "@/lib/dates";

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
/* 簡易レート制限（インスタンス内メモリ・固定ウィンドウ）                           */
/* -------------------------------------------------------------------------- */
const globalForRate = globalThis as unknown as { __luminaRate?: Map<string, { count: number; reset: number }> };

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export function rateLimit(request: Request, bucket: string, max: number, windowMs: number): Response | null {
  const store = (globalForRate.__luminaRate ??= new Map());
  const key = `${bucket}:${clientIp(request)}`;
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || entry.reset < now) {
    store.set(key, { count: 1, reset: now + windowMs });
    if (store.size > 5000) {
      for (const [k, v] of store) if (v.reset < now) store.delete(k);
    }
    return null;
  }
  entry.count++;
  if (entry.count > max) {
    return Response.json(
      { error: "rate_limited", message: "アクセスが集中しています。しばらくしてから再度お試しください" },
      { status: 429, headers: { "Retry-After": String(Math.ceil((entry.reset - now) / 1000)) } },
    );
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 共通スキーマ                                                                 */
/* -------------------------------------------------------------------------- */
/** 暦にある日付だけを受け付ける */
export const isoDateSchema = z.string().refine(isISODate, "YYYY-MM-DD");

export const addonSelectionSchema = z.array(
  z.object({ addonId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(99) }),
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
