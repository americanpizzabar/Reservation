import { z } from "zod";
import { jsonError, readJson } from "@/lib/api";
import { requireAdminApi } from "@/lib/auth";
import { randomCode } from "@/lib/ids";
import { ALLOWED_MEDIA_TYPES, extensionFor, isPublicUploadEnabled, presignUpload, publicUrlFor } from "@/lib/storage";

const schema = z.object({
  propertyId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  contentType: z.string().max(100),
  size: z.number().int().positive().max(200 * 1024 * 1024),
});

/** POST /api/admin/media/upload-url — 物件写真・動画を公開バケットへ直接アップロードするための署名付きURL */
export async function POST(request: Request) {
  const unauthorized = await requireAdminApi();
  if (unauthorized) return unauthorized;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  if (!isPublicUploadEnabled()) return Response.json({ enabled: false });
  if (!ALLOWED_MEDIA_TYPES.includes(input.contentType)) return jsonError("invalid_type", "対応していないファイル形式です");
  const key = `properties/${input.propertyId}/${Date.now()}-${randomCode(8).toLowerCase()}.${extensionFor(input.contentType)}`;
  const uploadUrl = await presignUpload("public", key, input.contentType, 900);
  return Response.json({ enabled: true, uploadUrl, key, publicUrl: publicUrlFor(key) });
}
