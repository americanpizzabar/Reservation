import "server-only";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { addons, dailyInventoryRates, properties, propertyMedia, type Addon, type Property, type PropertyMedia } from "@/db/schema";
import { addDays, todayInTokyo, type ISODate } from "@/lib/dates";
import { nightStatus, priceForNight, type InventoryRowLike, type NightRateInput, type PricingSettings } from "@/lib/pricing";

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

export async function listPublishedProperties(): Promise<Property[]> {
  const db = await getDb();
  return db.select().from(properties).where(eq(properties.isPublished, true)).orderBy(asc(properties.sortOrder), asc(properties.name));
}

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
  minNights: number;
  /** チェックイン不可でもチェックアウト日としては選択可能 */
  checkoutOnly?: boolean;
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
    const minNights = row?.minNights ?? property.minNightsDefault;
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
    });
  }
  return days;
}

/** カード表示用：向こう90日の最安単価 */
export async function lowestNightlyPrice(property: Property): Promise<number | null> {
  const today = todayInTokyo();
  const days = await buildPublicCalendar(property, today, addDays(today, 90));
  const prices = days.filter((d) => d.status === "available" && d.price != null).map((d) => d.price!);
  return prices.length ? Math.min(...prices) : null;
}

/** 画像が1枚も登録されていない物件で使う代替画像 */
export const FALLBACK_IMAGE = "/placeholders/living.jpg";

/** 実写ではなくイメージイラスト（public/placeholders）かどうか */
export function isIllustration(url: string | undefined): boolean {
  return Boolean(url?.startsWith("/placeholders/"));
}

/**
 * カテゴリの優先順で、まだ使っていない画像を1枚ずつ選ぶ関数を返す。
 * ヒーロー画像と選んだ画像は使用済みになるため、同じページ内で同じ写真が重ならない。
 */
export function createImagePicker(media: PropertyMedia[]): (...categories: string[]) => string {
  const images = media.filter((m) => m.mediaType === "image");
  const used = new Set(images.filter((m) => m.isHero).map((m) => m.url));
  return (...categories) => {
    const hit =
      categories.map((cat) => images.find((m) => m.category === cat && !used.has(m.url))).find(Boolean) ??
      images.find((m) => !used.has(m.url));
    if (hit) used.add(hit.url);
    return hit?.url ?? images[0]?.url ?? FALLBACK_IMAGE;
  };
}

export function heroMedia(media: PropertyMedia[]): { day?: PropertyMedia; night?: PropertyMedia; video?: PropertyMedia } {
  const heroes = media.filter((m) => m.isHero);
  const video = heroes.find((m) => m.mediaType === "video");
  const images = heroes.filter((m) => m.mediaType === "image");
  const fallback = media.filter((m) => m.mediaType === "image");
  return { video, day: images[0] ?? fallback[0], night: images[1] };
}
