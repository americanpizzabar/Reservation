import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  addons,
  bookingGuests,
  bookings,
  inquiries,
  properties,
  propertyMedia,
  syncLogs,
  type Booking,
  type BookingStatus,
  type Property,
} from "@/db/schema";
import { receivedAmount } from "@/lib/accounting";
import { requireAdmin } from "@/lib/auth";
import { addDays, addMonths, eachDay, firstOfMonth, lastOfMonth, todayInTokyo, type ISODate } from "@/lib/dates";
import { effectiveMinNights, nightStatus, priceForNight, type NightStatus, type PriceSource } from "@/lib/pricing";
import { getInventoryRows, pricingSettings, toInventoryLike, toNightRateInput, withCurrentUrl } from "@/lib/properties";

export async function listAllProperties(): Promise<Property[]> {
  await requireAdmin();
  const db = await getDb();
  return db.select().from(properties).orderBy(asc(properties.sortOrder), asc(properties.name));
}

/* ------------------------------- ダッシュボード ------------------------------ */
export async function dashboardData() {
  await requireAdmin();
  const db = await getDb();
  const today = todayInTokyo();
  const monthFrom = firstOfMonth(today);
  const monthTo = lastOfMonth(today);
  const now = new Date();

  const [props, upcoming, inHouse, monthBookings, inquiryCount, holds, recentErrors] = await Promise.all([
    listAllProperties(),
    db
      .select({ b: bookings, propertyName: properties.name })
      .from(bookings)
      .innerJoin(properties, eq(properties.id, bookings.propertyId))
      .where(and(eq(bookings.status, "confirmed"), gte(bookings.checkIn, today), lte(bookings.checkIn, addDays(today, 14))))
      .orderBy(asc(bookings.checkIn))
      .limit(20),
    db
      .select({ b: bookings, propertyName: properties.name })
      .from(bookings)
      .innerJoin(properties, eq(properties.id, bookings.propertyId))
      .where(and(eq(bookings.status, "confirmed"), lte(bookings.checkIn, today), gt(bookings.checkOut, today)))
      .orderBy(asc(bookings.checkOut)),
    db
      .select()
      .from(bookings)
      .where(and(inArray(bookings.status, ["confirmed", "cancelled"]), gte(bookings.checkIn, monthFrom), lte(bookings.checkIn, monthTo))),
    db.select({ n: count() }).from(inquiries).where(eq(inquiries.status, "new")),
    db
      .select({ n: count() })
      .from(bookings)
      .where(and(eq(bookings.status, "pending_payment"), gt(bookings.holdExpiresAt, now))),
    db
      .select()
      .from(syncLogs)
      .where(and(eq(syncLogs.status, "error"), gt(syncLogs.executedAt, new Date(Date.now() - 86_400_000))))
      .orderBy(desc(syncLogs.executedAt))
      .limit(10),
  ]);

  const paid = monthBookings.filter((b) => b.paidAt);
  const revenue = paid.reduce((sum, b) => sum + receivedAmount(b), 0);
  const confirmedCount = monthBookings.filter((b) => b.status === "confirmed").length;

  // 今月の稼働率（自社予約＋他チャネル予約 ÷ オーナーの休止日を除く販売可能日数）
  const occupancy = await Promise.all(
    props.map(async (p) => {
      const rows = await getInventoryRows(p.id, monthFrom, monthTo);
      const days = eachDay(monthFrom, monthTo);
      let sellable = 0;
      let direct = 0;
      let external = 0;
      for (const d of days) {
        const r = rows.get(d);
        if ((r?.ownerBlocked || r?.channelBlackout) && !r.bookingId) continue;
        sellable++;
        if (r?.bookingId) direct++;
        else if (r && (r.icalBlocked || !r.isAvailable)) external++;
      }
      return { property: p, sellable, direct, external, rate: sellable ? (direct + external) / sellable : 0 };
    }),
  );

  return {
    today,
    properties: props,
    upcoming,
    inHouse,
    revenue,
    confirmedCount,
    newInquiries: inquiryCount[0]?.n ?? 0,
    activeHolds: holds[0]?.n ?? 0,
    recentErrors,
    occupancy,
  };
}

/* ---------------------------------- 予約一覧 --------------------------------- */
export type BookingFilters = {
  q?: string;
  status?: BookingStatus | "all";
  propertyId?: string;
  from?: ISODate;
  to?: ISODate;
  page?: number;
};

export const BOOKINGS_PAGE_SIZE = 50;

export async function listBookings(filters: BookingFilters) {
  await requireAdmin();
  const db = await getDb();
  const where: SQL[] = [];
  if (filters.status && filters.status !== "all") where.push(eq(bookings.status, filters.status));
  if (filters.propertyId) where.push(eq(bookings.propertyId, filters.propertyId));
  if (filters.from) where.push(gte(bookings.checkIn, filters.from));
  if (filters.to) where.push(lte(bookings.checkIn, filters.to));
  if (filters.q) {
    const q = `%${filters.q.trim().replace(/[%_\\]/g, "")}%`;
    where.push(or(like(bookings.bookingCode, q), like(bookings.guestName, q), like(bookings.guestEmail, q))!);
  }
  const cond = where.length ? and(...where) : undefined;
  const page = Math.min(Math.max(1, Math.trunc(filters.page ?? 1) || 1), 100_000);
  const [rows, total] = await Promise.all([
    db
      .select({ b: bookings, propertyName: properties.name })
      .from(bookings)
      .innerJoin(properties, eq(properties.id, bookings.propertyId))
      .where(cond)
      .orderBy(desc(bookings.createdAt))
      .limit(BOOKINGS_PAGE_SIZE)
      .offset((page - 1) * BOOKINGS_PAGE_SIZE),
    db.select({ n: count() }).from(bookings).where(cond),
  ]);
  return { rows, total: total[0]?.n ?? 0, page };
}

/* -------------------------------- 宿泊者名簿 -------------------------------- */
export async function registryRows(opts: { from: ISODate; to: ISODate; propertyId?: string; includeCancelled?: boolean }) {
  await requireAdmin();
  const db = await getDb();
  const where: SQL[] = [gte(bookings.checkIn, opts.from), lte(bookings.checkIn, opts.to)];
  where.push(inArray(bookings.status, opts.includeCancelled ? ["confirmed", "cancelled"] : ["confirmed"]));
  if (opts.propertyId) where.push(eq(bookings.propertyId, opts.propertyId));
  return db
    .select({
      guest: bookingGuests,
      bookingId: bookings.id,
      bookingCode: bookings.bookingCode,
      checkIn: bookings.checkIn,
      checkOut: bookings.checkOut,
      status: bookings.status,
      propertyName: properties.name,
    })
    .from(bookingGuests)
    .innerJoin(bookings, eq(bookings.id, bookingGuests.bookingId))
    .innerJoin(properties, eq(properties.id, bookings.propertyId))
    .where(and(...where))
    .orderBy(asc(bookings.checkIn), asc(bookings.bookingCode), desc(bookingGuests.isPrimary), asc(bookingGuests.createdAt));
}

/* ---------------------------------- 会計集計 --------------------------------- */
export async function monthlySummary(opts: { propertyId?: string; months?: number }) {
  await requireAdmin();
  const db = await getDb();
  const months = opts.months ?? 12;
  const today = todayInTokyo();
  const from = addMonths(firstOfMonth(today), -(months - 1));
  const to = lastOfMonth(addMonths(firstOfMonth(today), 2));
  const where: SQL[] = [gte(bookings.checkIn, from), lte(bookings.checkIn, to), isNotNull(bookings.paidAt)];
  if (opts.propertyId) where.push(eq(bookings.propertyId, opts.propertyId));
  const rows = await db.select().from(bookings).where(and(...where));
  const byMonth = new Map<string, { month: string; count: number; nights: number; gross: number; refunds: number; fees: number; net: number }>();
  for (let m = from; m <= to; m = addMonths(m, 1)) {
    byMonth.set(m.slice(0, 7), { month: m.slice(0, 7), count: 0, nights: 0, gross: 0, refunds: 0, fees: 0, net: 0 });
  }
  for (const b of rows) {
    const e = byMonth.get(b.checkIn.slice(0, 7));
    if (!e) continue;
    e.count += b.status === "confirmed" ? 1 : 0;
    e.nights += b.status === "confirmed" ? b.nights : 0;
    e.gross += b.grandTotal;
    e.refunds += b.refundAmount;
    e.fees += b.stripeFee ?? 0;
    e.net += b.grandTotal - b.refundAmount - (b.stripeFee ?? 0);
  }
  return [...byMonth.values()].reverse();
}

/* ---------------------------------- 同期状況 --------------------------------- */
export async function syncLogsList(opts: { propertyId?: string; status?: "success" | "warning" | "error"; limit?: number }) {
  await requireAdmin();
  const db = await getDb();
  const where: SQL[] = [];
  if (opts.propertyId) where.push(eq(syncLogs.propertyId, opts.propertyId));
  if (opts.status) where.push(eq(syncLogs.status, opts.status));
  return db
    .select()
    .from(syncLogs)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(syncLogs.executedAt))
    .limit(opts.limit ?? 150);
}

export async function lastSyncByProperty() {
  await requireAdmin();
  const db = await getDb();
  const rows = await db
    .select({
      propertyId: syncLogs.propertyId,
      syncType: syncLogs.syncType,
      status: syncLogs.status,
      message: syncLogs.message,
      executedAt: sql<number>`max(${syncLogs.executedAt})`,
    })
    .from(syncLogs)
    .where(inArray(syncLogs.syncType, ["rates", "ical_import"]))
    .groupBy(syncLogs.propertyId, syncLogs.syncType);
  return rows;
}

/* -------------------------------- Beds24 連携 ------------------------------- */
/** 確認が必要な予約：Beds24 との食い違い・取消の未完了・Beds24 に未登録（これからの滞在だけ） */
async function channelAttentionWhere() {
  const db = await getDb();
  const today = todayInTokyo();
  const linked = db.select({ id: properties.id }).from(properties).where(eq(properties.syncProvider, "beds24"));
  return and(
    gte(bookings.checkOut, today),
    or(
      isNotNull(bookings.channelIssue),
      eq(bookings.channelPushStatus, "cancel_pending"),
      and(
        eq(bookings.status, "confirmed"),
        gte(bookings.checkIn, today),
        inArray(bookings.channelPushStatus, ["pending", "skipped", "failed"]),
        inArray(bookings.propertyId, linked),
      ),
    ),
  );
}

export async function channelAttention(): Promise<Booking[]> {
  await requireAdmin();
  const db = await getDb();
  return db.select().from(bookings).where(await channelAttentionWhere()).orderBy(asc(bookings.checkIn)).limit(100);
}

export async function channelAttentionCount(): Promise<number> {
  await requireAdmin();
  const db = await getDb();
  const [row] = await db.select({ n: count() }).from(bookings).where(await channelAttentionWhere());
  return row?.n ?? 0;
}

/* --------------------------------- お問い合わせ -------------------------------- */
export async function listInquiries(status?: "new" | "in_progress" | "closed") {
  await requireAdmin();
  const db = await getDb();
  return db
    .select({ i: inquiries, propertyName: properties.name })
    .from(inquiries)
    .leftJoin(properties, eq(properties.id, inquiries.propertyId))
    .where(status ? eq(inquiries.status, status) : undefined)
    .orderBy(desc(inquiries.createdAt))
    .limit(200);
}

/* --------------------------------- 物件詳細 --------------------------------- */
export async function propertyDetail(id: string) {
  await requireAdmin();
  const db = await getDb();
  const [p] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  if (!p) return null;
  const [media, addonRows] = await Promise.all([
    db.select().from(propertyMedia).where(eq(propertyMedia.propertyId, id)).orderBy(asc(propertyMedia.sortOrder)),
    db.select().from(addons).where(eq(addons.propertyId, id)).orderBy(asc(addons.sortOrder)),
  ]);
  return { property: p, media: media.map(withCurrentUrl), addons: addonRows };
}

/* ------------------------------- 管理カレンダー ------------------------------- */
export type AdminCalendarDay = {
  date: ISODate;
  price: number;
  basePrice: number;
  source: PriceSource;
  syncedPrice: number | null;
  overridePrice: number | null;
  /** 実際に適用される最低泊数（手動設定 ＞ 同期値 ＞ 物件既定） */
  minNights: number;
  /** 適用中の最低泊数の出どころ */
  minNightsSource: "manual" | "synced" | "default";
  status: NightStatus;
  ownerBlocked: boolean;
  /** 他の予約サイトの予約・Beds24 側の受付停止 */
  icalBlocked: boolean;
  /** Beds24 で休止にしている日 */
  blackout: boolean;
  /** Beds24 で設定した条件（最長泊数・チェックイン不可・チェックアウト不可） */
  limits: string[];
  booking: { id: string; code: string; guestName: string } | null;
  holdUntil: string | null;
};

export async function adminCalendarMonth(property: Property, month: ISODate): Promise<AdminCalendarDay[]> {
  await requireAdmin();
  const db = await getDb();
  const from = firstOfMonth(month);
  const to = lastOfMonth(month);
  const rows = await getInventoryRows(property.id, from, to);
  const settings = pricingSettings(property);
  const bookingIds = [...new Set([...rows.values()].map((r) => r.bookingId).filter((v): v is string => Boolean(v)))];
  const bookingRows = bookingIds.length
    ? await db
        .select({ id: bookings.id, code: bookings.bookingCode, guestName: bookings.guestName })
        .from(bookings)
        .where(inArray(bookings.id, bookingIds))
    : [];
  const byId = new Map(bookingRows.map((b) => [b.id, b]));
  const now = new Date();
  return eachDay(from, to).map((date) => {
    const row = rows.get(date);
    const rate = toNightRateInput(property, row, date, now);
    const p = priceForNight(settings, date, rate);
    const status = nightStatus(row ? toInventoryLike(row) : undefined, now);
    return {
      date,
      price: p.price,
      basePrice: p.basePrice,
      source: p.source,
      syncedPrice: rate.syncedPrice,
      overridePrice: row?.overridePrice ?? null,
      minNights: effectiveMinNights(row, property.minNightsDefault),
      minNightsSource: row?.minNightsOverride != null ? "manual" : row?.minNights != null ? "synced" : "default",
      status,
      ownerBlocked: row?.ownerBlocked ?? false,
      icalBlocked: Boolean(row && !row.bookingId && !row.channelBlackout && (row.icalBlocked || !row.isAvailable)),
      blackout: Boolean(row?.channelBlackout && !row.bookingId),
      limits: [
        ...(row?.maxNights != null ? [`最長${row.maxNights}泊`] : []),
        ...(row?.noCheckIn ? ["IN不可"] : []),
        ...(row?.noCheckOut ? ["OUT不可"] : []),
      ],
      booking: row?.bookingId ? (byId.get(row.bookingId) ?? { id: row.bookingId, code: "—", guestName: "" }) : null,
      holdUntil: status === "held" && row?.holdExpiresAt ? row.holdExpiresAt.toISOString() : null,
    };
  });
}

