import { z } from "zod";
import { jsonError, readJson, sharedRateLimit } from "@/lib/api";
import { todayInTokyo } from "@/lib/dates";
import { isR2Enabled } from "@/lib/env";
import { randomCode } from "@/lib/ids";
import { issueToken, readToken } from "@/lib/signing";
import { ALLOWED_IMAGE_TYPES, MAX_PASSPORT_BYTES, PENDING_PASSPORT_PREFIX, extensionFor, presignUpload } from "@/lib/storage";

const schema = z.object({
  quoteToken: z.string().min(1).max(600),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

/**
 * POST /api/uploads/passport
 * 旅券画像のアップロード用署名付きURL（非公開バケット・有効期限10分）を発行
 * 予約手続き中（見積りトークン保持者）のみ利用可能
 */
export async function POST(request: Request) {
  const limited = await sharedRateLimit(request, "passport-upload", 20, 10 * 60_000);
  if (limited) return limited;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  if (!readToken(input.quoteToken)?.startsWith("quote:")) {
    return jsonError("session_expired", "お手続きの有効期限が切れました。最初からやり直してください", 401);
  }
  if (!isR2Enabled()) return Response.json({ enabled: false });
  if (!ALLOWED_IMAGE_TYPES.includes(input.contentType)) {
    return jsonError("invalid_type", "JPEG / PNG / WebP / HEIC 形式の画像を選択してください");
  }
  if (input.size > MAX_PASSPORT_BYTES) return jsonError("too_large", "画像サイズは10MB以下にしてください");

  const key = `${PENDING_PASSPORT_PREFIX}${todayInTokyo()}/${randomCode(24).toLowerCase()}.${extensionFor(input.contentType)}`;
  const uploadUrl = await presignUpload("private", key, input.contentType, 600);
  const { token: keyToken } = issueToken(`passport:${key}`, 60 * 60 * 2);
  return Response.json({ enabled: true, uploadUrl, keyToken, contentType: input.contentType });
}
