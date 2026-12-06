import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { env, isDemoMode } from "./env";
import { safeEqual } from "./ids";

const globalForKey = globalThis as unknown as { __luminaSigningKey?: string };

/**
 * 署名鍵：BETTER_AUTH_SECRET を使用。
 * 未設定時 — デモ（サンドボックス）ではインスタンス間で共通の派生鍵、本番DB接続時はプロセス毎のランダム鍵
 * （本番では必ず BETTER_AUTH_SECRET を設定してください）
 */
export function signingSecret(): string {
  if (env.betterAuthSecret) return env.betterAuthSecret;
  if (!globalForKey.__luminaSigningKey) {
    globalForKey.__luminaSigningKey = isDemoMode()
      ? createHash("sha256")
          .update(`lumina-demo-sandbox:${process.env.VERCEL_PROJECT_ID ?? "local"}:${process.env.VERCEL_GIT_REPO_ID ?? ""}`)
          .digest("hex")
      : randomBytes(32).toString("hex");
    if (!isDemoMode()) console.warn("[security] BETTER_AUTH_SECRET is not set; using an ephemeral key");
  }
  return globalForKey.__luminaSigningKey;
}

export function sign(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("base64url");
}

export function verifySignature(payload: string, signature: string | null | undefined): boolean {
  return safeEqual(sign(payload), signature ?? "");
}

/** 有効期限付きトークン（payload|exp|sig） */
export function issueToken(payload: string, ttlSeconds: number): { token: string; expiresAt: number } {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = `${payload}|${expiresAt}`;
  return { token: `${Buffer.from(body).toString("base64url")}.${sign(body)}`, expiresAt };
}

export function readToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const body = Buffer.from(encoded, "base64url").toString();
  if (!verifySignature(body, signature)) return null;
  const idx = body.lastIndexOf("|");
  const exp = Number(body.slice(idx + 1));
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  return body.slice(0, idx);
}
