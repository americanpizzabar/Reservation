import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// Crockford Base32（I, L, O, U を除外し読み間違いを防ぐ）
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % 32];
  return out;
}

export function newId(prefix: string): string {
  return `${prefix}_${randomCode(16).toLowerCase()}`;
}

/** 予約番号（例: LMN-7K3M9Q） */
export function newBookingCode(): string {
  return `LMN-${randomCode(6)}`;
}

/** ゲストポータル用アクセストークン */
export function newAccessToken(): string {
  return randomBytes(24).toString("base64url");
}

export function newCheckinPin(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}
