import "server-only";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { cache } from "react";
import { getDb } from "@/db/client";
import { addons, dailyInventoryRates, properties, propertyMedia, type Addon, type Property, type PropertyMedia } from "@/db/schema";
import { addDays, todayInTokyo, type ISODate } from "@/lib/dates";
import { effectiveMinNights, nightStatus, priceForNight, type InventoryRowLike, type NightRateInput, type PricingSettings } from "@/lib/pricing";

export type InventoryRow = typeof dailyInventoryRates.$inferSelect;

export function pricingSettings(p: Property): PricingSettings {
  return {
    directRateMultiplier: p.directRateMultiplier,
    fallbackWeekdayPrice: p.fallbackWeekdayPrice,
    fallbackWeekendPrice: p.fallbackWeekendPrice,
    baseCleaningFee: p.baseCleaningFee,
    syncedCleaningFee: p.syncedCleaningFee,
    lodgingTaxPerPersonNight: p.lodgingTaxPerPersonNight,
    consumptionTaxMode: p.consumptionTaxMode,
  };
}

export function localized<T extends Record<string, unknown>>(record: T, field: string, locale: string): string {
  const ja = record[`${field}Ja`];
  const en = record[`${field}En`];
  const primary = locale === "ja" ? ja : en;
  const fallback = locale === "ja" ? en : ja;
  return (typeof primary === "string" && primary.trim() ? primary : typeof fallback === "string" ? fallback : "") ?? "";
}

/** 運営者名（英語のページでは、登録があれば英語名を使う） */
export function operatorName(property: Pick<Property, "entityName" | "entityNameEn">, locale: string): string {
  return locale === "ja" ? property.entityName : property.entityNameEn?.trim() || property.entityName;
}

export async function listPublishedProperties(): Promise<Property[]> {
  const db = await getDb();
  return db.select().from(properties).where(eq(properties.isPublished, true)).orderBy(asc(properties.sortOrder), asc(properties.name));
}

/**
 * 公開サイトで案内する物件（公開中の物件のうち並び順が先頭の1件）。
 * データ構造と管理画面は複数物件に対応したまま、サイトは LUMINA FUJI 専用として見せる。
 */
export const getSiteProperty = cache(async (): Promise<Property | null> => (await listPublishedProperties())[0] ?? null);

export async function getPropertyBySlug(slug: string, opts: { includeUnpublished?: boolean } = {}) {
  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.slug, slug)).limit(1);
  if (!property || (!property.isPublished && !opts.includeUnpublished)) return null;
  return property;
}

export async function getPropertyById(id: string) {
  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  return property ?? null;
}

export async function getMedia(propertyId: string): Promise<PropertyMedia[]> {
  const db = await getDb();
  return db.select().from(propertyMedia).where(eq(propertyMedia.propertyId, propertyId)).orderBy(asc(propertyMedia.sortOrder));
}

export async function getMediaForProperties(ids: string[]): Promise<Map<string, PropertyMedia[]>> {
  const db = await getDb();
  const all = await db.select().from(propertyMedia).orderBy(asc(propertyMedia.sortOrder));
  const map = new Map<string, PropertyMedia[]>();
  for (const m of all) {
    if (!ids.includes(m.propertyId)) continue;
    map.set(m.propertyId, [...(map.get(m.propertyId) ?? []), m]);
  }
  return map;
}

export async function getActiveAddons(propertyId: string): Promise<Addon[]> {
  const db = await getDb();
  return db
    .select()
    .from(addons)
    .where(and(eq(addons.propertyId, propertyId), eq(addons.isActive, true)))
    .orderBy(asc(addons.sortOrder));
}

export async function getInventoryRows(propertyId: string, from: ISODate, to: ISODate): Promise<Map<ISODate, InventoryRow>> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(dailyInventoryRates)
    .where(
      and(eq(dailyInventoryRates.propertyId, propertyId), gte(dailyInventoryRates.date, from), lte(dailyInventoryRates.date, to)),
    );
  return new Map(rows.map((r) => [r.date, r]));
}

export function toNightRateInput(row: InventoryRow | undefined, date: ISODate): NightRateInput {
  return { date, syncedPrice: row?.syncedPrice ?? null, overridePrice: row?.overridePrice ?? null };
}

export function toInventoryLike(row: InventoryRow): InventoryRowLike {
  return row;
}

export type CalendarDay = {
  date: ISODate;
  status: "available" | "unavailable" | "past";
  price: number | null;
  basePrice: number | null;
  /** この日にチェックインする場合の最低泊数 */
  minNights: number;
  /** 以下は、条件がある日だけに付く（Beds24 で設定した最長泊数・チェックイン不可・チェックアウト不可） */
  maxNights?: number;
  noCheckIn?: true;
  noCheckOut?: true;
};

/** 公開用カレンダー（日別の空き状況・算出済料金） */
export async function buildPublicCalendar(property: Property, from: ISODate, to: ISODate): Promise<CalendarDay[]> {
  const rows = await getInventoryRows(property.id, from, to);
  const settings = pricingSettings(property);
  const today = todayInTokyo();
  const now = new Date();
  const days: CalendarDay[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const row = rows.get(d);
    const minNights = effectiveMinNights(row, property.minNightsDefault);
    if (d < today) {
      days.push({ date: d, status: "past", price: null, basePrice: null, minNights });
      continue;
    }
    const status = nightStatus(row, now);
    const priced = priceForNight(settings, d, toNightRateInput(row, d));
    days.push({
      date: d,
      status: status === "available" ? "available" : "unavailable",
      price: status === "available" ? priced.price : null,
      basePrice: status === "available" ? priced.basePrice : null,
      minNights,
      ...(row?.maxNights != null ? { maxNights: row.maxNights } : {}),
      ...(row?.noCheckIn ? { noCheckIn: true as const } : {}),
      ...(row?.noCheckOut ? { noCheckOut: true as const } : {}),
    });
  }
  return days;
}

/** 向こう90日の最安単価（「1泊 ¥◯◯ から」の表示用） */
export const lowestNightlyPrice = cache(async (property: Property): Promise<number | null> => {
  const today = todayInTokyo();
  const days = await buildPublicCalendar(property, today, addDays(today, 90));
  const prices = days.filter((d) => d.status === "available" && d.price != null).map((d) => d.price!);
  return prices.length ? Math.min(...prices) : null;
});

export function heroMedia(media: PropertyMedia[]): { day?: PropertyMedia; night?: PropertyMedia; video?: PropertyMedia } {
  const heroes = media.filter((m) => m.isHero);
  const video = heroes.find((m) => m.mediaType === "video");
  const images = heroes.filter((m) => m.mediaType === "image");
  const fallback = media.filter((m) => m.mediaType === "image");
  return { video, day: images[0] ?? fallback[0], night: images[1] };
}
