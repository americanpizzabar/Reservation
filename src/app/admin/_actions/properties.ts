"use server";

import { randomBytes } from "node:crypto";
import { and, asc, eq, gte, lte, max, ne, or } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, runBatch } from "@/db/client";
import {
  addons,
  BOOKING_PURPOSES,
  bookings,
  LICENSE_TYPES,
  MEDIA_CATEGORIES,
  properties,
  propertyMedia,
  SYNC_PROVIDERS,
} from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { isAllowedMediaUrl, isSafeExternalUrl, parsePolicyJson, splitTags } from "@/lib/admin/validation";
import { AMENITY_KEYS } from "@/lib/amenities";
import { requireAdmin } from "@/lib/auth";
import { DEFAULT_CANCELLATION_POLICY } from "@/lib/cancellation";
import { syncProperty, writeSyncLog } from "@/lib/channel-sync/service";
import { planSourceChange } from "@/lib/channel-sync/source";
import { formatDate, todayInTokyo } from "@/lib/dates";
import { isDemoMode } from "@/lib/env";
import { newId } from "@/lib/ids";
import { publishChanges } from "@/lib/public-pages";
import { bookingTimes, isTime, MAX_WIDTH, STAY_TIME_KINDS, stayTimesProblem, WIDTH_STEP } from "@/lib/stay-times";
import { deleteObject, isPublicUploadEnabled } from "@/lib/storage";

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const int = (min: number, max: number) =>
  z.coerce
    .number({ error: "数値を入力してください" })
    .int("整数で入力してください")
    .min(min, `${min.toLocaleString("ja-JP")} 以上で入力してください`)
    .max(max, `${max.toLocaleString("ja-JP")} 以下で入力してください`);
const optNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `${min}〜${max} の数値を入力してください` });
        return z.NEVER;
      }
      return n;
    });
const slugSchema = z.string().trim().regex(/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/, "スラッグは半角英小文字・数字・ハイフンで入力してください");

const propertySchema = z.object({
  name: z.string().trim().min(1, "物件名は必須です").max(80),
  slug: slugSchema,
  taglineJa: optText(200),
  taglineEn: optText(200),
  descriptionJa: optText(6000),
  descriptionEn: optText(6000),
  locationJa: optText(120),
  locationEn: optText(120),
  entityName: z.string().trim().min(1, "運営事業者名は必須です").max(120),
  entityNameEn: optText(120),
  entityAddress: optText(300),
  entityAddressEn: optText(300),
  entityPhone: optText(40),
  entityRepresentative: optText(120),
  entityType: z.enum(["individual", "corporation"]),
  invoiceRegistrationNumber: z
    .string()
    .trim()
    .regex(/^(T\d{13})?$/, "適格請求書発行事業者登録番号は T+13桁の数字で入力してください")
    .transform((v) => v || null),
  issueQualifiedInvoice: z.boolean(),
  licenseType: z.enum(LICENSE_TYPES),
  licenseNumber: optText(120),
  address: z.string().trim().min(1, "住所は必須です").max(300),
  addressEn: optText(300),
  latitude: optNumber(-90, 90),
  longitude: optNumber(-180, 180),
  maxGuests: int(1, 50),
  bedrooms: int(0, 50),
  beds: int(0, 100),
  bathrooms: int(0, 50),
  baseCleaningFee: int(0, 1_000_000),
  directRateMultiplier: z.coerce.number({ error: "数値を入力してください" }).min(0.5, "0.5〜1.5 の範囲で入力してください").max(1.5, "0.5〜1.5 の範囲で入力してください"),
  fallbackWeekdayPrice: int(1000, 10_000_000),
  fallbackWeekendPrice: int(1000, 10_000_000),
  minNightsDefault: int(1, 30),
  lodgingTaxPerPersonNight: int(0, 10_000),
  consumptionTaxMode: z.enum(["inclusive", "exclusive"]),
  houseRulesJa: optText(5000),
  houseRulesEn: optText(5000),
  checkinGuideJa: optText(5000),
  checkinGuideEn: optText(5000),
  accessJa: optText(3000),
  accessEn: optText(3000),
  studioInfoJa: optText(3000),
  studioInfoEn: optText(3000),
  showroomInfoJa: optText(3000),
  showroomInfoEn: optText(3000),
  contactEmail: z.union([z.literal(""), z.email("連絡先メールの形式が正しくありません")]).transform((v) => v || null),
  syncProvider: z.enum(SYNC_PROVIDERS),
  externalPropertyId: optText(300),
  airbnbIcalUrl: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || isSafeExternalUrl(v), "iCal URL は https の公開URLを入力してください")
    .transform((v) => v || null),
  isPublished: z.boolean(),
  sortOrder: int(-1000, 1000),
});

function readPropertyForm(formData: FormData) {
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(propertySchema.shape)) {
    const v = formData.get(key);
    raw[key] = typeof v === "string" ? v : "";
  }
  raw.issueQualifiedInvoice = formData.get("issueQualifiedInvoice") === "on";
  raw.isPublished = formData.get("isPublished") === "on";
  return propertySchema.safeParse(raw, JA);
}

/** 既定のエラーメッセージを日本語化（スキーマ側の個別メッセージが優先される） */
const JA = { error: z.locales.ja().localeError };

const FIELD_LABEL: Record<string, string> = {
  name: "物件名",
  slug: "URLスラッグ",
  taglineJa: "キャッチコピー（日本語）",
  taglineEn: "キャッチコピー（英語）",
  descriptionJa: "紹介文（日本語）",
  descriptionEn: "紹介文（英語）",
  locationJa: "エリア表示（日本語）",
  locationEn: "エリア表示（英語）",
  entityName: "運営事業者名",
  entityNameEn: "運営事業者名（英語）",
  entityAddress: "事業者の所在地",
  entityAddressEn: "事業者の所在地（英語）",
  entityPhone: "事業者の電話番号",
  entityRepresentative: "運営責任者",
  entityType: "運営主体",
  invoiceRegistrationNumber: "適格請求書発行事業者登録番号",
  licenseType: "許認可の種類",
  licenseNumber: "届出番号・許可番号",
  address: "住所（日本語）",
  addressEn: "住所（英語）",
  latitude: "緯度",
  longitude: "経度",
  maxGuests: "定員",
  bedrooms: "寝室",
  beds: "ベッド",
  bathrooms: "バスルーム",
  checkInTime: "チェックイン時刻",
  checkOutTime: "チェックアウト時刻",
  baseCleaningFee: "清掃費",
  directRateMultiplier: "自社サイト掛け率",
  fallbackWeekdayPrice: "デフォルト単価・平日",
  fallbackWeekendPrice: "デフォルト単価・週末/祝前日",
  minNightsDefault: "最低宿泊数（既定）",
  lodgingTaxPerPersonNight: "宿泊税等",
  consumptionTaxMode: "消費税の表示",
  houseRulesJa: "ハウスルール（日本語）",
  houseRulesEn: "ハウスルール（英語）",
  checkinGuideJa: "チェックイン案内（日本語）",
  checkinGuideEn: "チェックイン案内（英語）",
  accessJa: "アクセス（日本語）",
  accessEn: "アクセス（英語）",
  contactEmail: "ゲスト向け連絡先メール",
  syncProvider: "同期プロバイダ",
  externalPropertyId: "外部ID",
  airbnbIcalUrl: "Airbnb iCal URL",
  cancellationPolicy: "キャンセルポリシー",
  sortOrder: "表示順",
  url: "画像URL",
  category: "カテゴリ",
  altJa: "代替テキスト（日本語）",
  altEn: "代替テキスト（英語）",
  nameJa: "名称（日本語）",
  nameEn: "名称（英語）",
  price: "料金",
  pricingType: "料金タイプ",
  maxQuantity: "最大数量",
  maxMinutes: "時間幅",
  purposes: "対象の利用目的",
};

function firstError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "入力内容を確認してください";
  const key = String(issue.path[0] ?? "");
  return `${FIELD_LABEL[key] ?? (key || "入力")}：${issue.message}`;
}

async function slugTaken(slug: string, exceptId?: string) {
  const db = await getDb();
  const [row] = await db
    .select({ id: properties.id })
    .from(properties)
    .where(exceptId ? and(eq(properties.slug, slug), ne(properties.id, exceptId)) : eq(properties.slug, slug))
    .limit(1);
  return Boolean(row);
}

export async function updatePropertyAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = readPropertyForm(formData);
  if (!parsed.success) return fail(firstError(parsed.error));
  const policy = parsePolicyJson(String(formData.get("cancellationPolicy") ?? ""));
  if (!policy) return fail("キャンセルポリシーの設定が正しくありません");
  const amenities = formData.getAll("amenities").map(String).filter((a) => AMENITY_KEYS.includes(a));
  if (await slugTaken(parsed.data.slug, id)) return fail("このスラッグは既に使われています");

  const db = await getDb();
  const [before] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!before) return fail("物件が見つかりません");
  // Beds24 との連携は「Beds24連携」の画面だけで切り替える（部屋の確認と最初の取り込みが必要なため）
  const linked = before.syncProvider === "beds24";
  if (linked !== (parsed.data.syncProvider === "beds24")) return fail("Beds24 との連携の開始と解除は「Beds24連携」から行ってください");
  if (parsed.data.syncProvider === "mock" && !isDemoMode()) return fail("「デモ」の料金と空室は見本のため、本番のサイトでは選べません");
  const source = {
    syncProvider: parsed.data.syncProvider,
    externalPropertyId: linked ? before.externalPropertyId : parsed.data.externalPropertyId,
    airbnbIcalUrl: parsed.data.airbnbIcalUrl,
  };
  const change = planSourceChange(db, before, source);
  const [, ...results] = await runBatch(db, [
    db
      .update(properties)
      .set({
        ...parsed.data,
        ...source,
        ...change.patch,
        cancellationPolicy: policy,
        amenities,
        featureTagsJa: splitTags(String(formData.get("featureTagsJa") ?? "")),
        featureTagsEn: splitTags(String(formData.get("featureTagsEn") ?? "")),
      })
      .where(eq(properties.id, id)),
    ...change.close,
    ...change.clear,
  ]);
  const kept = results.slice(0, change.close.length).reduce((sum, r) => sum + r.rowsAffected, 0);
  await writeSyncLog({
    propertyId: id,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `物件情報を更新: ${parsed.data.name}（${session.user.email}）`,
  });
  const notes = kept ? [`取り込んだ予約などで閉じていた${kept}日は、「オーナーブロック」として閉じたままにしています。空いている日は「カレンダー」で解除してください`] : [];
  // 取り込み元を変えたときは、すぐに取り込んで結果を知らせる（入力の誤りに、その場で気づけるように）
  let failed = false;
  if (change.reads.length) {
    const [updated] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
    for (const result of Object.values(await syncProperty(updated, change.reads))) {
      failed ||= !result.ok;
      notes.push(result.message);
    }
  }
  publishChanges();
  refresh();
  const message = ["保存しました", ...notes].join("。");
  return failed ? fail(message) : ok(message);
}

/* --------------------------- チェックイン・チェックアウト -------------------------- */
const clock = z.string().refine(isTime, "時刻を入力してください");
const stayTimeSchema = z.object({
  maxMinutes: int(WIDTH_STEP, MAX_WIDTH).refine((v) => v % WIDTH_STEP === 0, "30分きざみで選んでください"),
  price: int(0, 1_000_000),
  pricingType: z.enum(["per_stay", "per_hour"]),
  purposes: z.array(z.enum(BOOKING_PURPOSES)).min(1, "対象の利用目的を1つ以上選択してください"),
});
const STAY_TIME_NAME = {
  early_check_in: { nameJa: "アーリーチェックイン", nameEn: "Early check-in" },
  late_check_out: { nameJa: "レイトチェックアウト", nameEn: "Late check-out" },
} as const;
/** お客様向けの文章のうち、時刻を直接書いてあるかもしれないもの */
const TIMED_TEXTS = ["houseRulesJa", "houseRulesEn", "checkinGuideJa", "checkinGuideEn", "descriptionJa", "descriptionEn"] as const;

/** 通常のチェックイン・チェックアウト時刻と、アーリーチェックイン・レイトチェックアウトの有無・時間幅・料金を保存する */
export async function saveStayTimesAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = z
    .object({ checkInTime: clock, checkOutTime: clock })
    .safeParse({ checkInTime: formData.get("checkInTime") ?? "", checkOutTime: formData.get("checkOutTime") ?? "" }, JA);
  if (!parsed.success) return fail(firstError(parsed.error));
  const { checkInTime, checkOutTime } = parsed.data;

  const db = await getDb();
  const [before] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!before) return fail("物件が見つかりません");
  const existing = await db.select().from(addons).where(and(eq(addons.propertyId, id), ne(addons.kind, "extra")));

  const widths = { early_check_in: 0, late_check_out: 0 };
  const writes = [];
  for (const kind of STAY_TIME_KINDS) {
    const row = existing.find((a) => a.kind === kind);
    if (formData.get(`${kind}.enabled`) !== "on") {
      // 提供をやめるときは、次に再開できるよう、幅と料金はそのまま残す
      if (row?.isActive) writes.push(db.update(addons).set({ isActive: false }).where(eq(addons.id, row.id)));
      continue;
    }
    const offer = stayTimeSchema.safeParse(
      {
        maxMinutes: formData.get(`${kind}.maxMinutes`),
        // 空欄を0円（無料）として扱わない
        price: formData.get(`${kind}.price`) || undefined,
        pricingType: formData.get(`${kind}.pricingType`),
        purposes: formData.getAll(`${kind}.purposes`),
      },
      JA,
    );
    if (!offer.success) return fail(`${STAY_TIME_NAME[kind].nameJa}の${firstError(offer.error)}`);
    widths[kind] = offer.data.maxMinutes;
    const values = { ...STAY_TIME_NAME[kind], ...offer.data, isActive: true };
    writes.push(
      row
        ? db.update(addons).set(values).where(eq(addons.id, row.id))
        : db.insert(addons).values({ id: newId("addon"), propertyId: id, kind, ...values }),
    );
  }
  const problem = stayTimesProblem({ checkIn: checkInTime, checkOut: checkOutTime }, widths.early_check_in, widths.late_check_out);
  if (problem) return fail(problem);

  // 入っている予約の時刻は変わらないため、新しい時刻で前後に予約が入ると、時間が重なるものがないか確かめる
  const [clash] = await db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.propertyId, id),
        eq(bookings.status, "confirmed"),
        gte(bookings.checkOut, todayInTokyo()),
        or(lte(bookings.checkInTime, checkOutTime), gte(bookings.checkOutTime, checkInTime)),
      ),
    )
    .orderBy(asc(bookings.checkIn))
    .limit(1);
  if (clash) {
    const t = bookingTimes(clash, before);
    return fail(
      `予約 ${clash.bookingCode}（${formatDate(clash.checkIn, "ja")} ${t.checkIn}〜${formatDate(clash.checkOut, "ja")} ${t.checkOut}）と、前後のお客様の時間が重なるため、この時刻には変更できません`,
    );
  }

  await runBatch(db, [db.update(properties).set({ checkInTime, checkOutTime }).where(eq(properties.id, id)), ...writes]);
  await writeSyncLog({
    propertyId: id,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `チェックイン・チェックアウトの設定を更新: ${checkInTime}／${checkOutTime}（${session.user.email}）`,
  });
  publishChanges();
  refresh();
  // 自由に書いた文章の中の時刻は自動では変わらないため、残っていれば知らせる
  const old = [before.checkInTime !== checkInTime && before.checkInTime, before.checkOutTime !== checkOutTime && before.checkOutTime].filter((v) => v !== false);
  const stale = TIMED_TEXTS.filter((k) => old.some((t) => before[k]?.includes(t)));
  return ok(
    ["保存しました", ...(stale.length ? [`${stale.map((k) => `「${FIELD_LABEL[k]}」`).join("")}の文章に、変更前の時刻が残っています。下の欄で直してください`] : [])].join("。"),
  );
}

const createSchema = propertySchema.pick({
  name: true,
  slug: true,
  address: true,
  entityName: true,
  maxGuests: true,
  fallbackWeekdayPrice: true,
  fallbackWeekendPrice: true,
});

export async function createPropertyAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = createSchema.safeParse(
    Object.fromEntries(Object.keys(createSchema.shape).map((k) => [k, formData.get(k) ?? ""])),
    JA,
  );
  if (!parsed.success) return fail(firstError(parsed.error));
  if (await slugTaken(parsed.data.slug)) return fail("このスラッグは既に使われています");
  const db = await getDb();
  const id = newId("prop");
  // 新規物件は一覧の末尾に追加する
  const [{ maxOrder }] = await db.select({ maxOrder: max(properties.sortOrder) }).from(properties);
  await db.insert(properties).values({
    id,
    ...parsed.data,
    sortOrder: (maxOrder ?? 0) + 1,
    cancellationPolicy: DEFAULT_CANCELLATION_POLICY,
    icalExportToken: randomBytes(18).toString("base64url"),
    syncProvider: "manual",
    isPublished: false,
  });
  redirect(`/admin/properties/${id}?created=1`);
}

export async function regenerateIcalTokenAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const db = await getDb();
  const res = await db.update(properties).set({ icalExportToken: randomBytes(18).toString("base64url") }).where(eq(properties.id, id));
  if (!res.rowsAffected) return fail("物件が見つかりません");
  await writeSyncLog({
    propertyId: id,
    provider: "admin",
    syncType: "audit",
    status: "warning",
    message: `iCal エクスポートURLを再発行（${session.user.email}）。Airbnb 側の登録URLを更新してください`,
  });
  refresh();
  return ok(isDemoMode() ? "再発行しました（デモ環境では再起動時に初期値へ戻ります）" : "再発行しました。Airbnb に新しいURLを登録し直してください");
}

/* ---------------------------------- 写真・動画 --------------------------------- */
const mediaSchema = z.object({
  propertyId: z.string().min(1).max(64),
  url: z.string().trim().min(1).max(1000).refine(isAllowedMediaUrl, "サイト内パス（/...）または R2 公開URLを指定してください"),
  r2Key: optText(500),
  category: z.enum(MEDIA_CATEGORIES),
  mediaType: z.enum(["image", "video"]),
  altJa: optText(200),
  altEn: optText(200),
  isHero: z.boolean(),
  sortOrder: int(-1000, 1000),
});

export async function addMediaAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const url = String(formData.get("url") ?? "").trim();
  const parsed = mediaSchema.safeParse({
    propertyId: formData.get("propertyId"),
    url,
    r2Key: formData.get("r2Key") ?? "",
    category: formData.get("category"),
    mediaType: formData.get("mediaType") || (/\.(mp4|webm)(\?|$)/i.test(url) ? "video" : "image"),
    altJa: formData.get("altJa") ?? "",
    altEn: formData.get("altEn") ?? "",
    isHero: formData.get("isHero") === "on",
    sortOrder: formData.get("sortOrder") || 0,
  }, JA);
  if (!parsed.success) return fail(firstError(parsed.error));
  const db = await getDb();
  await db.insert(propertyMedia).values({ id: newId("media"), ...parsed.data });
  publishChanges();
  refresh();
  return ok("追加しました");
}

export async function updateMediaAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = mediaSchema.pick({ category: true, altJa: true, altEn: true, isHero: true, sortOrder: true }).safeParse({
    category: formData.get("category"),
    altJa: formData.get("altJa") ?? "",
    altEn: formData.get("altEn") ?? "",
    isHero: formData.get("isHero") === "on",
    sortOrder: formData.get("sortOrder") || 0,
  }, JA);
  if (!parsed.success) return fail(firstError(parsed.error));
  const db = await getDb();
  await db.update(propertyMedia).set(parsed.data).where(eq(propertyMedia.id, id));
  publishChanges();
  refresh();
  return ok("更新しました");
}

export async function deleteMediaAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const db = await getDb();
  const [row] = await db.select().from(propertyMedia).where(eq(propertyMedia.id, id)).limit(1);
  if (!row) return fail("見つかりません");
  await db.delete(propertyMedia).where(eq(propertyMedia.id, id));
  if (row.r2Key && isPublicUploadEnabled()) await deleteObject("public", row.r2Key).catch(() => undefined);
  publishChanges();
  refresh();
  return ok("削除しました");
}

/* ---------------------------------- オプション --------------------------------- */
const addonSchema = z.object({
  propertyId: z.string().min(1).max(64),
  nameJa: z.string().trim().min(1, "名称（日本語）は必須です").max(80),
  nameEn: z.string().trim().min(1, "名称（英語）は必須です").max(80),
  descriptionJa: optText(300),
  descriptionEn: optText(300),
  price: int(0, 10_000_000),
  pricingType: z.enum(["per_stay", "per_night", "per_guest", "per_unit"]),
  unitLabelJa: optText(30),
  unitLabelEn: optText(30),
  maxQuantity: int(1, 99),
  purposes: z.array(z.enum(BOOKING_PURPOSES)).min(1, "対象の利用目的を1つ以上選択してください"),
  isActive: z.boolean(),
  sortOrder: int(-1000, 1000),
});

export async function saveAddonAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = addonSchema.safeParse({
    propertyId: formData.get("propertyId"),
    nameJa: formData.get("nameJa") ?? "",
    nameEn: formData.get("nameEn") ?? "",
    descriptionJa: formData.get("descriptionJa") ?? "",
    descriptionEn: formData.get("descriptionEn") ?? "",
    price: formData.get("price") || 0,
    pricingType: formData.get("pricingType"),
    unitLabelJa: formData.get("unitLabelJa") ?? "",
    unitLabelEn: formData.get("unitLabelEn") ?? "",
    maxQuantity: formData.get("maxQuantity") || 1,
    purposes: formData.getAll("purposes"),
    isActive: formData.get("isActive") === "on",
    sortOrder: formData.get("sortOrder") || 0,
  }, JA);
  if (!parsed.success) return fail(firstError(parsed.error));
  const db = await getDb();
  if (id) {
    await db.update(addons).set(parsed.data).where(and(eq(addons.id, id), eq(addons.propertyId, parsed.data.propertyId), eq(addons.kind, "extra")));
  } else {
    await db.insert(addons).values({ id: newId("addon"), ...parsed.data });
  }
  refresh();
  return ok(id ? "更新しました" : "追加しました");
}

export async function deleteAddonAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const db = await getDb();
  // 過去の予約明細は予約側に名称・単価を保持しているため削除しても影響なし
  await db.delete(addons).where(and(eq(addons.id, id), eq(addons.kind, "extra")));
  refresh();
  return ok("削除しました");
}
