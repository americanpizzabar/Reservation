import { DEFAULT_CANCELLATION_POLICY, normalizePolicy, type CancellationPolicy } from "@/lib/cancellation";

/** サーバーから取得する外部URL（iCal 等）：https・公開ホストのみ許可（SSRF 対策） */
export function isSafeExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[") || host.includes(":")) return false;
    return host.includes(".");
  } catch {
    return false;
  }
}

/** next/image で配信できる画像URL（サイト内パス、R2 公開バケット、許可済みホスト） */
export function isAllowedMediaUrl(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    const r2 = process.env.R2_PUBLIC_BASE_URL ? new URL(process.env.R2_PUBLIC_BASE_URL).hostname.toLowerCase() : null;
    return host === r2 || host.endsWith(".r2.dev") || host === "images.unsplash.com";
  } catch {
    return false;
  }
}

export function parsePolicyJson(raw: string): CancellationPolicy | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CancellationPolicy>;
    if (!Array.isArray(parsed.rules) || parsed.rules.length === 0 || parsed.rules.length > 10) return null;
    const policy = normalizePolicy({
      rules: parsed.rules.map((r) => ({ daysBefore: Number(r.daysBefore), refundPercent: Number(r.refundPercent) })),
      refundCleaningFee: Boolean(parsed.refundCleaningFee),
      refundLodgingTax: Boolean(parsed.refundLodgingTax ?? DEFAULT_CANCELLATION_POLICY.refundLodgingTax),
    });
    return policy.rules.length ? policy : null;
  } catch {
    return null;
  }
}

export function splitTags(raw: string): string[] {
  return raw
    .split(/[,、\n]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((t) => t.slice(0, 40));
}
