/**
 * 初期データ投入。
 *  - デモモード: LUMINA FUJI + 疑似Airbnb在庫 + サンプル予約（全インスタンスで同一内容になるよう決定的に生成）
 *  - 本番: LUMINA FUJI の物件情報と写真だけを、最初のビルドのときに入れる（scripts/db-prepare.ts）
 * ※ scripts から tsx で実行されるため "server-only" を import しないこと。
 */
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { MockChannelAdapter } from "@/lib/channel-sync/mock";
import { addDays, eachNight, todayInTokyo, type ISODate } from "@/lib/dates";
import { computeBreakdown, type PricingSettings } from "@/lib/pricing";
import { agreedTimes } from "@/lib/stay-times";
import * as schema from "./schema";
import { LIVE_PROPERTY, SEED_PROPERTIES, type SeedProperty } from "./seed-content";

type DB = LibSQLDatabase<typeof schema>;

const DAY = 86_400_000;

function settingsOf(p: SeedProperty["property"], syncedCleaningFee: number | null): PricingSettings {
  return {
    directRateMultiplier: p.directRateMultiplier ?? 1,
    fallbackWeekdayPrice: p.fallbackWeekdayPrice,
    fallbackWeekendPrice: p.fallbackWeekendPrice,
    baseCleaningFee: p.baseCleaningFee ?? 0,
    syncedCleaningFee,
    lodgingTaxPerPersonNight: p.lodgingTaxPerPersonNight ?? 0,
    consumptionTaxMode: p.consumptionTaxMode ?? "inclusive",
  };
}

/** 物件・写真・オプションを一度にまとめて入れる（途中で止まって一部だけが残ることはない。すでにある行はそのまま） */
async function insertProperty(db: DB, seed: SeedProperty, opts: { demo: boolean }) {
  const p = seed.property;
  const property = db.insert(schema.properties).values({
    ...p,
    ...(opts.demo ? {} : LIVE_PROPERTY),
    icalExportToken: opts.demo ? `demo-ical-${p.slug}` : randomBytes(18).toString("base64url"),
  });
  const media = db.insert(schema.propertyMedia).values(
    seed.media.map((m, i) => ({
      id: `media_${p.slug}_${i + 1}`,
      propertyId: p.id,
      url: m.url,
      mediaType: "image" as const,
      category: m.category,
      sortOrder: i,
      isHero: m.isHero ?? false,
      altJa: m.altJa,
      altEn: m.altEn,
    })),
  );
  const addons = db.insert(schema.addons).values(
    seed.addons.map((a, i) => ({
      id: `addon_${p.slug}_${a.key}`,
      propertyId: p.id,
      kind: a.kind ?? ("extra" as const),
      maxMinutes: a.maxMinutes ?? null,
      nameJa: a.nameJa,
      nameEn: a.nameEn,
      descriptionJa: a.descriptionJa,
      descriptionEn: a.descriptionEn,
      price: a.price,
      pricingType: a.pricingType,
      unitLabelJa: a.unitLabelJa ?? null,
      unitLabelEn: a.unitLabelEn ?? null,
      maxQuantity: a.maxQuantity ?? 1,
      purposes: a.purposes,
      // 本番では、提供するものだけをオーナーが管理画面で「販売中」にする
      isActive: opts.demo && (a.isActive ?? true),
      sortOrder: i,
    })),
  );
  await db.batch([property.onConflictDoNothing(), media.onConflictDoNothing(), addons.onConflictDoNothing()]);
}

type GeneratedRow = typeof schema.dailyInventoryRates.$inferInsert;

async function insertInventory(db: DB, rows: GeneratedRow[]) {
  for (let i = 0; i < rows.length; i += 100) {
    await db.insert(schema.dailyInventoryRates).values(rows.slice(i, i + 100)).onConflictDoNothing();
  }
}

type DemoBookingSpec = {
  code: string;
  token: string;
  pin: string;
  property: SeedProperty;
  offset: number;
  nights: number;
  adults: number;
  children: number;
  addonKeys: { key: string; qty?: number }[];
  locale: "ja" | "en";
  status: "confirmed" | "cancelled";
  refundPercent?: number;
  purpose?: "stay" | "studio";
  guests: {
    fullName: string;
    email?: string;
    phone?: string;
    address: string;
    occupation: string;
    nationality: string;
    hasJapaneseAddress: boolean;
    passportNumber?: string;
  }[];
};

function demoBookingSpecs(): DemoBookingSpec[] {
  const fuji = SEED_PROPERTIES[0];
  return [
    {
      code: "LMN-DEMO01",
      token: "demo-access-token-01",
      pin: "246810",
      property: fuji,
      offset: 10,
      nights: 2,
      adults: 4,
      children: 0,
      addonKeys: [{ key: "early" }, { key: "breakfast" }],
      locale: "ja",
      status: "confirmed",
      guests: [
        { fullName: "山田 太郎", email: "taro.yamada@example.com", phone: "090-0000-0000", address: "東京都渋谷区神宮前1-2-3", occupation: "会社員", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "山田 花子", address: "東京都渋谷区神宮前1-2-3", occupation: "会社員", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "鈴木 一郎", address: "神奈川県横浜市中区1-1", occupation: "デザイナー", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "鈴木 美咲", address: "神奈川県横浜市中区1-1", occupation: "教員", nationality: "JP", hasJapaneseAddress: true },
      ],
    },
    {
      code: "LMN-DEMO02",
      token: "demo-access-token-02",
      pin: "135790",
      property: fuji,
      offset: 30,
      nights: 3,
      adults: 2,
      children: 1,
      addonKeys: [{ key: "breakfast" }, { key: "late" }],
      locale: "en",
      status: "confirmed",
      guests: [
        { fullName: "Emily Carter", email: "emily.carter@example.com", phone: "+1-555-0100", address: "1200 Market St, San Francisco, CA, USA", occupation: "Architect", nationality: "US", hasJapaneseAddress: false, passportNumber: "X12345678" },
        { fullName: "James Carter", address: "1200 Market St, San Francisco, CA, USA", occupation: "Engineer", nationality: "US", hasJapaneseAddress: false, passportNumber: "X87654321" },
        { fullName: "Lily Carter", address: "1200 Market St, San Francisco, CA, USA", occupation: "Student", nationality: "US", hasJapaneseAddress: false, passportNumber: "X11223344" },
      ],
    },
    {
      code: "LMN-DEMO03",
      token: "demo-access-token-03",
      pin: "975310",
      property: fuji,
      offset: 60,
      nights: 1,
      adults: 3,
      children: 0,
      addonKeys: [{ key: "breakfast" }],
      locale: "ja",
      status: "confirmed",
      guests: [
        { fullName: "佐藤 花子", email: "hanako.sato@example.com", phone: "080-0000-0000", address: "大阪府大阪市北区梅田1-1-1", occupation: "自営業", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "佐藤 健", address: "大阪府大阪市北区梅田1-1-1", occupation: "会社員", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "田中 結衣", address: "京都府京都市中京区1-1", occupation: "看護師", nationality: "JP", hasJapaneseAddress: true },
      ],
    },
    {
      code: "LMN-DEMO04",
      token: "demo-access-token-04",
      pin: "112233",
      property: fuji,
      offset: 45,
      nights: 2,
      adults: 2,
      children: 0,
      addonKeys: [{ key: "shoot", qty: 4 }],
      purpose: "studio",
      locale: "ja",
      status: "cancelled",
      refundPercent: 100,
      guests: [
        { fullName: "高橋 誠（株式会社サンプルプロダクション）", email: "makoto.takahashi@example.com", phone: "03-0000-0000", address: "東京都港区南青山2-2-2", occupation: "映像ディレクター", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "伊藤 彩", address: "東京都港区南青山2-2-2", occupation: "フォトグラファー", nationality: "JP", hasJapaneseAddress: true },
      ],
    },
    {
      code: "LMN-DEMO05",
      token: "demo-access-token-05",
      pin: "445566",
      property: fuji,
      offset: -16,
      nights: 2,
      adults: 2,
      children: 0,
      addonKeys: [],
      locale: "ja",
      status: "confirmed",
      guests: [
        { fullName: "中村 翔", email: "sho.nakamura@example.com", phone: "070-0000-0000", address: "愛知県名古屋市中区1-1", occupation: "会社役員", nationality: "JP", hasJapaneseAddress: true },
        { fullName: "中村 葵", address: "愛知県名古屋市中区1-1", occupation: "会社員", nationality: "JP", hasJapaneseAddress: true },
      ],
    },
  ];
}

/** デモ在庫（疑似Airbnb同期データ）とサンプル予約を投入 */
async function seedDemoInventoryAndBookings(db: DB, now: Date) {
  const today = todayInTokyo(now);
  const adapter = new MockChannelAdapter();
  const rowsByProperty = new Map<string, Map<ISODate, GeneratedRow>>();
  const cleaningByProperty = new Map<string, number | null>();

  for (const seed of SEED_PROPERTIES) {
    const p = seed.property;
    const result = await adapter.fetchDailyRatesAndAvailability(p.externalPropertyId ?? "", addDays(today, -30), addDays(today, 365));
    const rows = new Map<ISODate, GeneratedRow>();
    for (const d of result.days) {
      rows.set(d.date, {
        propertyId: p.id,
        date: d.date,
        isAvailable: d.available ?? true,
        minNights: d.minNights,
        syncedPrice: d.price,
        source: "mock",
        updatedAt: now,
      });
    }
    rowsByProperty.set(p.id, rows);
    cleaningByProperty.set(p.id, result.cleaningFee);
  }

  const bookingRows: (typeof schema.bookings.$inferInsert)[] = [];
  const guestRows: (typeof schema.bookingGuests.$inferInsert)[] = [];

  for (const spec of demoBookingSpecs()) {
    const p = spec.property.property;
    const rows = rowsByProperty.get(p.id)!;
    // 指定オフセット以降で、全泊がAirbnb側で空いている最初の期間を探す
    let checkIn = addDays(today, spec.offset);
    for (let i = 0; i < 60; i++) {
      const nights = eachNight(checkIn, addDays(checkIn, spec.nights));
      if (nights.every((d) => rows.get(d)?.isAvailable !== false && !rows.get(d)?.bookingId)) break;
      checkIn = addDays(checkIn, 1);
    }
    const checkOut = addDays(checkIn, spec.nights);
    const nights = eachNight(checkIn, checkOut);
    const addonDefs = spec.property.addons.map((a) => ({
      id: `addon_${p.slug}_${a.key}`,
      nameJa: a.nameJa,
      nameEn: a.nameEn,
      price: a.price,
      pricingType: a.pricingType,
      maxQuantity: a.maxQuantity ?? 1,
      isActive: true,
      kind: a.kind,
      maxMinutes: a.maxMinutes,
    }));
    const times = { checkIn: p.checkInTime ?? "15:00", checkOut: p.checkOutTime ?? "10:00" };
    const breakdown = computeBreakdown({
      settings: settingsOf(p, cleaningByProperty.get(p.id) ?? null),
      checkIn,
      checkOut,
      adults: spec.adults,
      children: spec.children,
      rows: nights.map((d) => ({ date: d, syncedPrice: rows.get(d)?.syncedPrice ?? null, overridePrice: null })),
      addonDefinitions: addonDefs,
      addonSelections: spec.addonKeys.map((a) => ({ addonId: `addon_${p.slug}_${a.key}`, quantity: a.qty ?? 1, minutes: addonDefs.find((d) => d.id === `addon_${p.slug}_${a.key}`)?.maxMinutes ?? undefined })),
      times,
    });
    const agreed = agreedTimes(times, breakdown.addons);
    const bookingId = `bk_demo_${spec.code.slice(-2)}`;
    const paidAt = new Date(now.getTime() - (spec.offset < 0 ? 40 : 3) * DAY);
    const stripeFee = Math.round(breakdown.grandTotal * 0.036);
    const refundAmount = spec.status === "cancelled" ? Math.floor((breakdown.grandTotal * (spec.refundPercent ?? 0)) / 100) : 0;
    const primary = spec.guests[0];

    bookingRows.push({
      id: bookingId,
      bookingCode: spec.code,
      accessToken: spec.token,
      propertyId: p.id,
      purpose: spec.purpose ?? "stay",
      checkIn,
      checkOut,
      checkInTime: agreed.checkIn,
      checkOutTime: agreed.checkOut,
      nights: nights.length,
      adults: spec.adults,
      children: spec.children,
      accommodationTotal: breakdown.accommodationTotal,
      cleaningFee: breakdown.cleaningFee,
      addonsTotal: breakdown.addonsTotal,
      taxTotal: breakdown.taxTotal,
      grandTotal: breakdown.grandTotal,
      consumptionTaxIncluded: breakdown.consumptionTaxIncluded,
      selectedAddons: breakdown.addons,
      priceBreakdown: breakdown,
      paymentMethod: "demo",
      stripePaymentIntentId: `pi_demo_${spec.code.slice(-2)}`,
      stripeFee,
      netAmount: breakdown.grandTotal - stripeFee - refundAmount,
      paidAt,
      status: spec.status,
      paymentStatus:
        spec.status === "cancelled" ? (refundAmount >= breakdown.grandTotal ? "refunded" : "partially_refunded") : "paid",
      refundAmount,
      cancelledAt: spec.status === "cancelled" ? new Date(now.getTime() - DAY) : null,
      cancellationReason: spec.status === "cancelled" ? "ゲスト都合（デモ）" : null,
      channelPushStatus: "skipped",
      locale: spec.locale,
      guestName: primary.fullName,
      guestEmail: primary.email ?? "guest@example.com",
      guestPhone: primary.phone ?? null,
      checkinPin: spec.pin,
      confirmationEmailSentAt: paidAt,
      createdAt: paidAt,
      updatedAt: paidAt,
    });
    spec.guests.forEach((g, i) => {
      guestRows.push({
        id: `guest_demo_${spec.code.slice(-2)}_${i + 1}`,
        bookingId,
        isPrimary: i === 0,
        fullName: g.fullName,
        email: g.email ?? null,
        phone: g.phone ?? null,
        address: g.address,
        occupation: g.occupation,
        nationality: g.nationality,
        hasJapaneseAddress: g.hasJapaneseAddress,
        passportNumber: g.passportNumber ?? null,
        createdAt: paidAt,
      });
    });

    if (spec.status === "confirmed") {
      for (const d of nights) {
        const existing = rows.get(d);
        rows.set(d, {
          ...(existing ?? { propertyId: p.id, date: d, isAvailable: true, source: "mock" as const, updatedAt: now }),
          bookingId,
        });
      }
    }
  }

  for (const [propertyId, rows] of rowsByProperty) {
    await insertInventory(db, [...rows.values()].filter((r) => r.date >= addDays(today, -30)));
    await db
      .update(schema.properties)
      .set({ syncedCleaningFee: cleaningByProperty.get(propertyId) ?? null, lastRatesSyncAt: now, lastIcalSyncAt: now })
      .where(eqId(propertyId));
  }

  await db.insert(schema.bookings).values(bookingRows);
  await db.insert(schema.bookingGuests).values(guestRows);

  await db.insert(schema.syncLogs).values(
    SEED_PROPERTIES.flatMap((s, i) => [
      {
        propertyId: s.property.id,
        provider: "mock",
        syncType: "rates" as const,
        status: "success" as const,
        message: "疑似Airbnbデータから396日分の価格・空室・最低泊数を同期しました",
        durationMs: 420 + i * 37,
        executedAt: new Date(now.getTime() - 60_000),
      },
      {
        propertyId: s.property.id,
        provider: "mock",
        syncType: "ical_import" as const,
        status: "success" as const,
        message: "iCal取込（デモ：Airbnb予約済み日を反映済み）",
        durationMs: 120 + i * 11,
        executedAt: new Date(now.getTime() - 30_000),
      },
    ]),
  );

  await db.insert(schema.inquiries).values({
    id: "inq_demo_01",
    propertyId: SEED_PROPERTIES[0].property.id,
    purpose: "studio",
    name: "小林 涼",
    company: "株式会社サンプル広告",
    email: "ryo.kobayashi@example.com",
    phone: "03-1111-2222",
    preferredDate: addDays(today, 21),
    message: "自動車広告のスチール撮影で日帰り利用を検討しています。夕景〜夜景の時間帯で6時間ほど想定しています。",
    locale: "ja",
    status: "new",
    createdAt: new Date(now.getTime() - 2 * DAY),
  });
}

function eqId(id: string) {
  return eq(schema.properties.id, id);
}

/** 物件が1件もないときだけ初期データを入れる。入れたら true */
export async function seedIfEmpty(db: DB, opts: { demo: boolean; now?: Date }): Promise<boolean> {
  const existing = await db.select({ id: schema.properties.id }).from(schema.properties).limit(1);
  if (existing.length > 0) return false;
  const now = opts.now ?? new Date();
  for (const seed of opts.demo ? SEED_PROPERTIES : SEED_PROPERTIES.slice(0, 1)) {
    await insertProperty(db, seed, opts);
  }
  if (opts.demo) await seedDemoInventoryAndBookings(db, now);
  return true;
}
