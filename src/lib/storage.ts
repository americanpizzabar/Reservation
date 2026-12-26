import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, isR2Enabled } from "./env";

/**
 * Cloudflare R2（S3互換）
 *  - 公開バケット: 物件写真・動画（R2_PUBLIC_BASE_URL で配信）
 *  - 非公開バケット: パスポート画像（管理画面から有効期限5分の署名付きURLでのみ閲覧）
 */
const globalForR2 = globalThis as unknown as { __luminaR2?: S3Client };

function client(): S3Client {
  if (!isR2Enabled()) throw new Error("R2 is not configured");
  globalForR2.__luminaR2 ??= new S3Client({
    region: "auto",
    endpoint: `https://${env.r2AccountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.r2AccessKeyId!, secretAccessKey: env.r2SecretAccessKey! },
    // 既定のままだと、署名付きURLに「中身が空のファイル」の検査値が入り、実際の写真を送ると断られる
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return globalForR2.__luminaR2;
}

export type BucketKind = "public" | "private";

function bucketName(kind: BucketKind): string {
  const name = kind === "public" ? env.r2PublicBucket : env.r2PrivateBucket;
  if (!name) throw new Error(`R2 ${kind} bucket is not configured`);
  return name;
}

export function isPublicUploadEnabled(): boolean {
  return isR2Enabled() && Boolean(env.r2PublicBucket && env.r2PublicBaseUrl);
}

export const PASSPORT_URL_TTL_SECONDS = 300;
/** 予約が確定するまでの、旅券画像の一時置き場 */
export const PENDING_PASSPORT_PREFIX = "passports/pending/";

export async function presignUpload(kind: BucketKind, key: string, contentType: string, expiresIn = 600): Promise<string> {
  return getSignedUrl(client(), new PutObjectCommand({ Bucket: bucketName(kind), Key: key, ContentType: contentType }), {
    expiresIn,
    signableHeaders: new Set(["content-type"]),
  });
}

export async function presignPrivateDownload(key: string, expiresIn = PASSPORT_URL_TTL_SECONDS): Promise<string> {
  return getSignedUrl(client(), new GetObjectCommand({ Bucket: bucketName("private"), Key: key }), { expiresIn });
}

export async function headObject(kind: BucketKind, key: string): Promise<{ size: number; contentType: string | undefined } | null> {
  try {
    const res = await client().send(new HeadObjectCommand({ Bucket: bucketName(kind), Key: key }));
    return { size: res.ContentLength ?? 0, contentType: res.ContentType };
  } catch {
    return null;
  }
}

export async function moveObject(kind: BucketKind, fromKey: string, toKey: string): Promise<void> {
  const bucket = bucketName(kind);
  await client().send(new CopyObjectCommand({ Bucket: bucket, CopySource: `${bucket}/${fromKey}`, Key: toKey }));
  await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: fromKey }));
}

/** 指定した場所にあるファイルの一覧（最大1万件） */
export async function listObjects(kind: BucketKind, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let next: string | undefined;
  do {
    const page = await client().send(new ListObjectsV2Command({ Bucket: bucketName(kind), Prefix: prefix, ContinuationToken: next }));
    for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key);
    next = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (next && keys.length < 10_000);
  return keys;
}

export async function deleteObject(kind: BucketKind, key: string): Promise<void> {
  await client().send(new DeleteObjectCommand({ Bucket: bucketName(kind), Key: key }));
}

export function publicUrlFor(key: string): string {
  return `${env.r2PublicBaseUrl}/${key}`;
}

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const ALLOWED_MEDIA_TYPES = [...ALLOWED_IMAGE_TYPES, "image/avif", "video/mp4", "video/webm"];
export const MAX_PASSPORT_BYTES = 10 * 1024 * 1024;

export function extensionFor(contentType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
    "image/avif": "avif",
    "video/mp4": "mp4",
    "video/webm": "webm",
  };
  return map[contentType] ?? "bin";
}
