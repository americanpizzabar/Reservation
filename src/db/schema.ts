/**
 * データベーススキーマ（Turso / libSQL + Drizzle ORM）
 * 仕様書「5. データベース設計」をベースに、運用上必要な列を追加しています。
 */
import { relations, sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { Beds24Account, Beds24Settings, Beds24Status } from "@/lib/beds24/types";
import type { CancellationPolicy } from "@/lib/cancellation";
import type { PriceBreakdown } from "@/lib/pricing";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

export const SYNC_PROVIDERS = ["airbnb_mirror", "beds24", "manual", "mock"] as const;
export type SyncProvider = (typeof SYNC_PROVIDERS)[number];

export const LICENSE_TYPES = ["minpaku", "ryokan", "tokku"] as const;
export type LicenseType = (typeof LICENSE_TYPES)[number];

export const MEDIA_CATEGORIES = ["exterior", "view", "living", "lighting", "dining", "bedroom", "bath", "bbq"] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const BOOKING_PURPOSES = ["stay", "studio", "showroom"] as const;
export type BookingPurpose = (typeof BOOKING_PURPOSES)[number];

export const BOOKING_STATUSES = ["pending_payment", "confirmed", "cancelled", "expired"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ["unpaid", "paid", "partially_refunded", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ADDON_PRICING_TYPES = ["per_stay", "per_night", "per_guest", "per_unit", "per_hour"] as const;
/** extra：一般のオプション / それ以外：チェックイン・チェックアウト時刻の変更（物件ごとに1件ずつ） */
export const ADDON_KINDS = ["extra", "early_check_in", "late_check_out"] as const;
export type AddonPricingType = (typeof ADDON_PRICING_TYPES)[number];

export const RATE_SOURCES = ["airbnb", "beds24", "mock", "live", "feed"] as const;
export type RateSource = (typeof RATE_SOURCES)[number];

/**
 * 自社予約をチャネル（Beds24 など）へ登録した状態
 *   pending=未登録 / pushed=登録済み / skipped=登録先なし / failed=登録に失敗
 *   cancel_pending=キャンセル済みだがチャネル側の取消が未完了（自動で再試行）/ cancelled=チャネル側も取消済み
 *   settled=食い違いや未登録をオーナーが確認済み（以後は照合・お知らせの対象にしない）
 */
export const CHANNEL_PUSH_STATUSES = ["pending", "pushed", "skipped", "failed", "cancel_pending", "cancelled", "settled"] as const;
export type ChannelPushStatus = (typeof CHANNEL_PUSH_STATUSES)[number];

/* -------------------------------------------------------------------------- */
/* 1. properties（物件マスタ）                                                  */
/* -------------------------------------------------------------------------- */
export const properties = sqliteTable("properties", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  taglineJa: text("tagline_ja"),
  taglineEn: text("tagline_en"),
  descriptionJa: text("description_ja"),
  descriptionEn: text("description_en"),
  locationJa: text("location_ja"),
  locationEn: text("location_en"),

  // 運営主体・インボイス
  entityName: text("entity_name").notNull(),
  entityNameEn: text("entity_name_en"),
  /** 事業者の所在地・電話番号・責任者（特定商取引法に基づく表記と領収書に使う。未入力なら「請求時に開示」） */
  entityAddress: text("entity_address"),
  entityAddressEn: text("entity_address_en"),
  entityPhone: text("entity_phone"),
  entityRepresentative: text("entity_representative"),
  entityType: text("entity_type", { enum: ["individual", "corporation"] }).notNull().default("individual"),
  invoiceRegistrationNumber: text("invoice_registration_number"),
  issueQualifiedInvoice: integer("issue_qualified_invoice", { mode: "boolean" }).notNull().default(false),

  // 法令表記
  licenseType: text("license_type", { enum: LICENSE_TYPES }).notNull().default("minpaku"),
  licenseNumber: text("license_number"),

  /** 番地までの住所。公開ページには出さず、予約確定後のページと確認用にだけ使う */
  address: text("address").notNull(),
  addressEn: text("address_en"),
  /** 公開ページの地図の中心（おおよその位置） */
  latitude: real("latitude"),
  longitude: real("longitude"),
  maxGuests: integer("max_guests").notNull(),
  bedrooms: integer("bedrooms").notNull().default(1),
  beds: integer("beds").notNull().default(1),
  bathrooms: integer("bathrooms").notNull().default(1),
  checkInTime: text("check_in_time").notNull().default("15:00"),
  checkOutTime: text("check_out_time").notNull().default("11:00"),

  // 料金設定
  baseCleaningFee: integer("base_cleaning_fee").notNull().default(0),
  syncedCleaningFee: integer("synced_cleaning_fee"),
  directRateMultiplier: real("direct_rate_multiplier").notNull().default(1),
  fallbackWeekdayPrice: integer("fallback_weekday_price").notNull(),
  fallbackWeekendPrice: integer("fallback_weekend_price").notNull(),
  minNightsDefault: integer("min_nights_default").notNull().default(1),
  lodgingTaxPerPersonNight: integer("lodging_tax_per_person_night").notNull().default(0),
  consumptionTaxMode: text("consumption_tax_mode", { enum: ["inclusive", "exclusive"] }).notNull().default("inclusive"),
  cancellationPolicy: text("cancellation_policy", { mode: "json" }).$type<CancellationPolicy>().notNull(),

  // コンテンツ
  amenities: text("amenities", { mode: "json" }).$type<string[]>().notNull().$defaultFn(() => []),
  featureTagsJa: text("feature_tags_ja", { mode: "json" }).$type<string[]>().notNull().$defaultFn(() => []),
  featureTagsEn: text("feature_tags_en", { mode: "json" }).$type<string[]>().notNull().$defaultFn(() => []),
  houseRulesJa: text("house_rules_ja"),
  houseRulesEn: text("house_rules_en"),
  checkinGuideJa: text("checkin_guide_ja"),
  checkinGuideEn: text("checkin_guide_en"),
  accessJa: text("access_ja"),
  accessEn: text("access_en"),
  studioInfoJa: text("studio_info_ja"),
  studioInfoEn: text("studio_info_en"),
  showroomInfoJa: text("showroom_info_ja"),
  showroomInfoEn: text("showroom_info_en"),
  contactEmail: text("contact_email"),

  // チャネル同期
  syncProvider: text("sync_provider", { enum: SYNC_PROVIDERS }).notNull().default("airbnb_mirror"),
  externalPropertyId: text("external_property_id"),
  airbnbIcalUrl: text("airbnb_ical_url"),
  icalExportToken: text("ical_export_token").notNull(),
  lastRatesSyncAt: integer("last_rates_sync_at", { mode: "timestamp_ms" }),
  lastIcalSyncAt: integer("last_ical_sync_at", { mode: "timestamp_ms" }),
  /** Beds24 連携の設定（部屋・使う料金・最低泊数を反映するか など。管理画面「Beds24連携」で設定） */
  beds24Settings: text("beds24_settings", { mode: "json" }).$type<Beds24Settings>(),
  /** Beds24 から最後に取り込んだ内容の要約（管理画面の状況表示用） */
  beds24Status: text("beds24_status", { mode: "json" }).$type<Beds24Status>(),
  /** Beds24 から変更通知を受けた時刻（続けて届いた通知を1回の同期にまとめるための目印。同期を始めると空に戻す） */
  channelSyncRequestedAt: integer("channel_sync_requested_at", { mode: "timestamp_ms" }),

  isPublished: integer("is_published", { mode: "boolean" }).notNull().default(false),
  isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* -------------------------------------------------------------------------- */
/* 2. property_media（写真・動画管理）                                          */
/* -------------------------------------------------------------------------- */
export const propertyMedia = sqliteTable(
  "property_media",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    r2Key: text("r2_key"),
    url: text("url").notNull(),
    mediaType: text("media_type", { enum: ["image", "video"] }).notNull().default("image"),
    category: text("category", { enum: MEDIA_CATEGORIES }).notNull().default("exterior"),
    sortOrder: integer("sort_order").notNull().default(0),
    isHero: integer("is_hero", { mode: "boolean" }).notNull().default(false),
    altJa: text("alt_ja"),
    altEn: text("alt_en"),
    createdAt: createdAt(),
  },
  (t) => [index("property_media_property_idx").on(t.propertyId, t.sortOrder)],
);

/* -------------------------------------------------------------------------- */
/* 3. daily_inventory_rates（日別在庫・料金キャッシュ）                          */
/*    is_available = チャネル（Airbnb/SC）側カレンダーの空き状況                  */
/*    channel_blackout = Beds24 側で休止にしている日（is_available も false）      */
/*    ical_blocked = iCal取込による予約済み                                     */
/*    owner_blocked = オーナー利用ブロック、booking_id = 自社予約の本ロック          */
/*    hold_* = 決済画面遷移時の仮ロック（10分）                                   */
/* -------------------------------------------------------------------------- */
export const dailyInventoryRates = sqliteTable(
  "daily_inventory_rates",
  {
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    isAvailable: integer("is_available", { mode: "boolean" }).notNull().default(true),
    icalBlocked: integer("ical_blocked", { mode: "boolean" }).notNull().default(false),
    ownerBlocked: integer("owner_blocked", { mode: "boolean" }).notNull().default(false),
    /** チャネル同期で取り込んだ最低泊数（チェックイン日に適用。同期のたびに更新） */
    minNights: integer("min_nights"),
    /** 管理画面で設定した最低泊数（同期値より優先。同期では上書きされない） */
    minNightsOverride: integer("min_nights_override"),
    /** この日にチェックインする場合の最長泊数（チャネル同期。null = 制限なし） */
    maxNights: integer("max_nights"),
    /** チェックイン・チェックアウトできない日（チャネル同期） */
    noCheckIn: integer("no_check_in", { mode: "boolean" }).notNull().default(false),
    noCheckOut: integer("no_check_out", { mode: "boolean" }).notNull().default(false),
    channelBlackout: integer("channel_blackout", { mode: "boolean" }).notNull().default(false),
    syncedPrice: integer("synced_price"),
    /** 取り込んだ料金の時刻（更新が止まったまま、古い料金で売り続けないようにするため） */
    priceSyncedAt: integer("price_synced_at", { mode: "timestamp_ms" }),
    overridePrice: integer("override_price"),
    source: text("source", { enum: RATE_SOURCES }),
    holdBookingId: text("hold_booking_id"),
    holdExpiresAt: integer("hold_expires_at", { mode: "timestamp_ms" }),
    bookingId: text("booking_id"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.propertyId, t.date] }),
    index("daily_inventory_booking_idx").on(t.bookingId),
    index("daily_inventory_hold_idx").on(t.holdBookingId),
  ],
);

/* -------------------------------------------------------------------------- */
/* 4. addons（追加オプションマスタ）                                            */
/* -------------------------------------------------------------------------- */
export const addons = sqliteTable(
  "addons",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ADDON_KINDS }).notNull().default("extra"),
    /** アーリーチェックイン・レイトチェックアウトで、通常の時刻から動かせる幅の上限（分） */
    maxMinutes: integer("max_minutes"),
    nameJa: text("name_ja").notNull(),
    nameEn: text("name_en").notNull(),
    descriptionJa: text("description_ja"),
    descriptionEn: text("description_en"),
    price: integer("price").notNull(),
    pricingType: text("pricing_type", { enum: ADDON_PRICING_TYPES }).notNull().default("per_stay"),
    unitLabelJa: text("unit_label_ja"),
    unitLabelEn: text("unit_label_en"),
    maxQuantity: integer("max_quantity").notNull().default(1),
    purposes: text("purposes", { mode: "json" }).$type<BookingPurpose[]>().notNull().$defaultFn(() => ["stay"]),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("addons_property_idx").on(t.propertyId),
    uniqueIndex("addons_property_kind_uq").on(t.propertyId, t.kind).where(sql`${t.kind} <> 'extra'`),
  ],
);

/* -------------------------------------------------------------------------- */
/* 5. bookings（予約トランザクション）                                          */
/* -------------------------------------------------------------------------- */
export type SelectedAddon = {
  addonId: string;
  nameJa: string;
  nameEn: string;
  pricingType: AddonPricingType;
  unitPrice: number;
  quantity: number;
  total: number;
  /** アーリーチェックイン・レイトチェックアウトのとき、その種類と、選んだ時刻 */
  kind?: "early_check_in" | "late_check_out";
  time?: string;
};

export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    bookingCode: text("booking_code").notNull().unique(),
    accessToken: text("access_token").notNull(),
    propertyId: text("property_id")
      .notNull()
      .references(() => properties.id),
    purpose: text("purpose", { enum: BOOKING_PURPOSES }).notNull().default("stay"),
    checkIn: text("check_in").notNull(),
    checkOut: text("check_out").notNull(),
    /** 予約したときの時刻（アーリーチェックイン・レイトチェックアウトを反映。あとで物件の時刻を変えても、この予約は変わらない） */
    checkInTime: text("check_in_time"),
    checkOutTime: text("check_out_time"),
    nights: integer("nights").notNull(),
    adults: integer("adults").notNull(),
    children: integer("children").notNull().default(0),
    accommodationTotal: integer("accommodation_total").notNull(),
    cleaningFee: integer("cleaning_fee").notNull(),
    addonsTotal: integer("addons_total").notNull().default(0),
    taxTotal: integer("tax_total").notNull().default(0),
    grandTotal: integer("grand_total").notNull(),
    consumptionTaxIncluded: integer("consumption_tax_included").notNull().default(0),
    currency: text("currency").notNull().default("JPY"),
    selectedAddons: text("selected_addons", { mode: "json" }).$type<SelectedAddon[]>().notNull().$defaultFn(() => []),
    priceBreakdown: text("price_breakdown", { mode: "json" }).$type<PriceBreakdown>(),
    paymentMethod: text("payment_method", { enum: ["stripe", "demo"] }).notNull().default("stripe"),
    stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
    stripeFee: integer("stripe_fee"),
    netAmount: integer("net_amount"),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
    status: text("status", { enum: BOOKING_STATUSES }).notNull().default("pending_payment"),
    paymentStatus: text("payment_status", { enum: PAYMENT_STATUSES }).notNull().default("unpaid"),
    refundAmount: integer("refund_amount").notNull().default(0),
    /** 成立しなかった予約の支払いを全額返金することになった時刻（返金が済むと空に戻す。残っている間は自動でやり直す） */
    refundPendingSince: integer("refund_pending_since", { mode: "timestamp_ms" }),
    /** 予約したときのキャンセル規定（あとで物件の規定を変えても、この予約には当時の規定を使う） */
    cancellationPolicy: text("cancellation_policy", { mode: "json" }).$type<CancellationPolicy>(),
    cancelledAt: integer("cancelled_at", { mode: "timestamp_ms" }),
    cancellationReason: text("cancellation_reason"),
    holdExpiresAt: integer("hold_expires_at", { mode: "timestamp_ms" }),
    externalBookingId: text("external_booking_id"),
    channelPushStatus: text("channel_push_status", { enum: CHANNEL_PUSH_STATUSES }).notNull().default("pending"),
    /** チャネルへの登録を最初に試みた時刻（応答が途切れて結果が分からないとき、二重登録を防ぐために照会する目印） */
    channelPushAttemptedAt: integer("channel_push_attempted_at", { mode: "timestamp_ms" }),
    /** チャネル側の予約との食い違い（取消・日程変更など。null = 問題なし） */
    channelIssue: text("channel_issue"),
    /** 予約確定の処理権（同じ予約の確定処理が同時に走らないようにする） */
    finalizeLeaseUntil: integer("finalize_lease_until", { mode: "timestamp_ms" }),
    locale: text("locale", { enum: ["ja", "en"] }).notNull().default("ja"),
    guestName: text("guest_name").notNull(),
    guestEmail: text("guest_email").notNull(),
    guestPhone: text("guest_phone"),
    specialRequests: text("special_requests"),
    checkinPin: text("checkin_pin"),
    confirmationEmailSentAt: integer("confirmation_email_sent_at", { mode: "timestamp_ms" }),
    ownerNotifiedAt: integer("owner_notified_at", { mode: "timestamp_ms" }),
    /** 予約が成立しなかったことをお客様に伝えた時刻 */
    notCompletedEmailSentAt: integer("not_completed_email_sent_at", { mode: "timestamp_ms" }),
    /** 手続きをした端末の目印（IPアドレスを元に戻せない形にしたもの）。1人が多くの日程を押さえるのを防ぐためだけに使い、確定したら消す */
    clientKey: text("client_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("bookings_property_checkin_idx").on(t.propertyId, t.checkIn),
    index("bookings_status_idx").on(t.status),
  ],
);

/* -------------------------------------------------------------------------- */
/* 6. booking_guests（法定宿泊者名簿）                                          */
/* -------------------------------------------------------------------------- */
export const bookingGuests = sqliteTable(
  "booking_guests",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
    fullName: text("full_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    address: text("address").notNull(),
    occupation: text("occupation").notNull(),
    nationality: text("nationality").notNull().default("JP"),
    hasJapaneseAddress: integer("has_japanese_address", { mode: "boolean" }).notNull().default(true),
    passportNumber: text("passport_number"),
    passportImageR2Key: text("passport_image_r2_key"),
    createdAt: createdAt(),
  },
  (t) => [index("booking_guests_booking_idx").on(t.bookingId)],
);

/* -------------------------------------------------------------------------- */
/* channel_connections（外部サービスの接続情報。現在は Beds24 のみ）              */
/*    トークンは暗号化して保存する（鍵は BETTER_AUTH_SECRET から作る）             */
/* -------------------------------------------------------------------------- */
export const channelConnections = sqliteTable("channel_connections", {
  id: text("id", { enum: ["beds24"] }).primaryKey(),
  refreshTokenEnc: text("refresh_token_enc"),
  accessTokenEnc: text("access_token_enc"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
  /** 接続先アカウント（ownerId・許可されている操作） */
  account: text("account", { mode: "json" }).$type<Beds24Account>(),
  connectedAt: integer("connected_at", { mode: "timestamp_ms" }),
  /** 認証に失敗した理由（null = 正常） */
  lastError: text("last_error"),
  /** 変更通知（Webhook）を最後に受け取った時刻 */
  lastWebhookAt: integer("last_webhook_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* -------------------------------------------------------------------------- */
/* 7. sync_logs（同期ログ）                                                     */
/* -------------------------------------------------------------------------- */
export const syncLogs = sqliteTable(
  "sync_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    propertyId: text("property_id"),
    provider: text("provider").notNull(),
    syncType: text("sync_type", {
      enum: ["rates", "ical_import", "quote_verify", "push_booking", "cancel_booking", "refund", "maintenance", "email", "audit"],
    }).notNull(),
    status: text("status", { enum: ["success", "warning", "error"] }).notNull(),
    message: text("message"),
    durationMs: integer("duration_ms"),
    executedAt: integer("executed_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("sync_logs_executed_idx").on(t.executedAt), index("sync_logs_property_idx").on(t.propertyId)],
);

/* -------------------------------------------------------------------------- */
/* 8. inquiries（撮影・ショールーム問い合わせ）                                  */
/* -------------------------------------------------------------------------- */
export const inquiries = sqliteTable("inquiries", {
  id: text("id").primaryKey(),
  propertyId: text("property_id").references(() => properties.id, { onDelete: "set null" }),
  purpose: text("purpose", { enum: BOOKING_PURPOSES }).notNull(),
  name: text("name").notNull(),
  company: text("company"),
  email: text("email").notNull(),
  phone: text("phone"),
  preferredDate: text("preferred_date"),
  message: text("message").notNull(),
  locale: text("locale").notNull().default("ja"),
  status: text("status", { enum: ["new", "in_progress", "closed"] }).notNull().default("new"),
  createdAt: createdAt(),
});

/* -------------------------------------------------------------------------- */
/* rate_limits（回数の制限と、定期処理を行った時刻の目印）                        */
/*    サーバーが何台あっても合計で数えられるよう、データベースに置く                */
/* -------------------------------------------------------------------------- */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: integer("reset_at", { mode: "timestamp_ms" }).notNull(),
});

/* -------------------------------------------------------------------------- */
/* Better Auth（管理画面認証）                                                  */
/* -------------------------------------------------------------------------- */
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* -------------------------------------------------------------------------- */
/* Relations                                                                   */
/* -------------------------------------------------------------------------- */
export const propertiesRelations = relations(properties, ({ many }) => ({
  media: many(propertyMedia),
  addons: many(addons),
  bookings: many(bookings),
}));

export const propertyMediaRelations = relations(propertyMedia, ({ one }) => ({
  property: one(properties, { fields: [propertyMedia.propertyId], references: [properties.id] }),
}));

export const addonsRelations = relations(addons, ({ one }) => ({
  property: one(properties, { fields: [addons.propertyId], references: [properties.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  property: one(properties, { fields: [bookings.propertyId], references: [properties.id] }),
  guests: many(bookingGuests),
}));

export const bookingGuestsRelations = relations(bookingGuests, ({ one }) => ({
  booking: one(bookings, { fields: [bookingGuests.bookingId], references: [bookings.id] }),
}));

export type Property = typeof properties.$inferSelect;
export type NewProperty = typeof properties.$inferInsert;
export type PropertyMedia = typeof propertyMedia.$inferSelect;
export type DailyInventoryRate = typeof dailyInventoryRates.$inferSelect;
export type Addon = typeof addons.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type BookingGuest = typeof bookingGuests.$inferSelect;
export type ChannelConnection = typeof channelConnections.$inferSelect;
export type SyncLog = typeof syncLogs.$inferSelect;
export type Inquiry = typeof inquiries.$inferSelect;
