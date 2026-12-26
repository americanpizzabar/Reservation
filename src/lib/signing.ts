import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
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

/* -------------------------------------------------------------------------- */
/* 保存時の暗号化（外部サービスのトークンをDBに置くため）                          */
/*   AES-256-GCM。鍵は署名鍵から用途ごとに派生させる                               */
/* -------------------------------------------------------------------------- */
function encryptionKey(purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", signingSecret(), "lumina-secret-box", purpose, 32));
}

export function sealSecret(plain: string, purpose: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(purpose), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** 復号できないとき（鍵が変わった・値が壊れている）は null */
export function openSecret(sealed: string | null | undefined, purpose: string): string | null {
  const [version, iv, tag, body] = (sealed ?? "").split(".");
  if (version !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(purpose), Buffer.from(iv, "base64url"), { authTagLength: 16 });
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
