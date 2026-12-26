import "server-only";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dailyInventoryRates, properties, syncLogs, type Property } from "@/db/schema";
import { addDays, eachNight, todayInTokyo, type ISODate } from "@/lib/dates";
import { env } from "@/lib/env";
import { blockedNightsFromEvents, parseIcal } from "@/lib/ical";
import { getChannelAdapter } from ".";
import { fetchWithTimeout, type ChannelDailyRate, type ChannelQuoteResult } from "./types";

export type SyncType =
  | "rates"
  | "ical_import"
  | "quote_verify"
  | "push_booking"
  | "cancel_booking"
  | "maintenance"
  | "email"
  | "audit";

export async function writeSyncLog(entry: {
  propertyId: string | null;
  provider: string;
  syncType: SyncType;
  status: "success" | "warning" | "error";
  message: string;
  durationMs?: number;
}) {
  try {
    const db = await getDb();
    await db.insert(syncLogs).values({ ...entry, durationMs: entry.durationMs ?? null });
  } catch (error) {
    console.error("[sync-log] failed to write", error);
  }
}

async function notifySyncFailure(property: Property, syncType: SyncType, message: string) {
  // 管理者へ即時アラート（同一物件・同種別は6時間に1回まで）
  try {
    const db = await getDb();
    const since = new Date(Date.now() - 6 * 3600_000);
    const recent = await db
      .select({ id: syncLogs.id })
      .from(syncLogs)
      .where(
        and(
          eq(syncLogs.propertyId, property.id),
          eq(syncLogs.syncType, "email"),
          gte(syncLogs.executedAt, since),
          sql`${syncLogs.message} like ${`%[${syncType}]%`}`,
        ),
      )
      .limit(1);
    if (recent.length > 0) return;
    const { sendSyncAlert } = await import("@/lib/email/notifications");
    const sent = await sendSyncAlert({ property, syncType, message });
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "email",
      status: sent ? "success" : "warning",
      message: `[${syncType}] 管理者アラート${sent ? "送信" : "（メール未設定のため送信スキップ）"}: ${message.slice(0, 160)}`,
    });
  } catch (error) {
    console.error("[sync-alert] failed", error);
  }
}

/** 価格・在庫の upsert（null の項目は既存キャッシュを維持） */
async function upsertChannelDays(propertyId: string, days: ChannelDailyRate[], source: "airbnb" | "beds24" | "mock" | "feed") {
  const db = await getDb();
  const now = new Date();
  for (let i = 0; i < days.length; i += 100) {
    const chunk = days.slice(i, i + 100);
    const priced = chunk.filter((d) => d.price != null);
    if (priced.length) {
      await db
        .insert(dailyInventoryRates)
        .values(priced.map((d) => ({ propertyId, date: d.date, syncedPrice: d.price, source, updatedAt: now })))
        .onConflictDoUpdate({
          target: [dailyInventoryRates.propertyId, dailyInventoryRates.date],
          set: { syncedPrice: sql`excluded.synced_price`, source: sql`excluded.source`, updatedAt: now },
        });
    }
    const availability = chunk.filter((d) => d.available != null);
    if (availability.length) {
      await db
        .insert(dailyInventoryRates)
        .values(availability.map((d) => ({ propertyId, date: d.date, isAvailable: d.available!, updatedAt: now })))
        .onConflictDoUpdate({
          target: [dailyInventoryRates.propertyId, dailyInventoryRates.date],
          set: { isAvailable: sql`excluded.is_available`, updatedAt: now },
        });
    }
    const minNights = chunk.filter((d) => d.minNights != null);
    if (minNights.length) {
      await db
        .insert(dailyInventoryRates)
        .values(minNights.map((d) => ({ propertyId, date: d.date, minNights: d.minNights, updatedAt: now })))
        .onConflictDoUpdate({
          target: [dailyInventoryRates.propertyId, dailyInventoryRates.date],
          set: { minNights: sql`excluded.min_nights`, updatedAt: now },
        });
    }
  }
}

/** 価格ミラーリング（向こう SYNC_DAYS_AHEAD 日分） */
export async function syncRates(property: Property): Promise<{ ok: boolean; message: string }> {
  const started = Date.now();
  const adapter = getChannelAdapter(property.syncProvider);
  const issue = adapter.configurationIssue(property.externalPropertyId);
  if (property.syncProvider === "manual") {
    return { ok: true, message: "手動運用のため価格同期はありません" };
  }
  if (issue) {
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "rates",
      status: "warning",
      message: `${issue}（デフォルト単価で販売中）`,
      durationMs: Date.now() - started,
    });
    return { ok: false, message: issue };
  }
  const from = todayInTokyo();
  const to = addDays(from, env.syncDaysAhead);
  try {
    const result = await adapter.fetchDailyRatesAndAvailability(property.externalPropertyId!, from, to);
    const source =
      property.syncProvider === "beds24"
        ? "beds24"
        : property.syncProvider === "mock"
          ? "mock"
          : env.airbnb.priceStrategy === "feed"
            ? "feed"
            : "airbnb";
    await upsertChannelDays(property.id, result.days, source);
    const db = await getDb();
    await db
      .update(properties)
      .set({
        lastRatesSyncAt: new Date(),
        ...(result.cleaningFee != null ? { syncedCleaningFee: result.cleaningFee } : {}),
      })
      .where(eq(properties.id, property.id));
    const priced = result.days.filter((d) => d.price != null).length;
    const message = `${result.days.length}日分を同期（価格 ${priced}日）${result.warnings.length ? " / " + result.warnings.join(" / ") : ""}`;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "rates",
      status: result.warnings.length ? "warning" : "success",
      message,
      durationMs: Date.now() - started,
    });
    return { ok: true, message };
  } catch (error) {
    const message = `価格同期に失敗：直近キャッシュを維持し、期限切れ日程は曜日別デフォルト単価を適用します（${(error as Error).message}）`;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "rates",
      status: "error",
      message,
      durationMs: Date.now() - started,
    });
    await notifySyncFailure(property, "rates", message);
    return { ok: false, message };
  }
}

/** Airbnb → 自社サイト（iCal取込）：予約済み日程を反映 */
export async function importIcal(property: Property): Promise<{ ok: boolean; message: string }> {
  const started = Date.now();
  if (!property.airbnbIcalUrl) {
    if (property.syncProvider === "mock") {
      const db = await getDb();
      await db.update(properties).set({ lastIcalSyncAt: new Date() }).where(eq(properties.id, property.id));
      return { ok: true, message: "デモ：疑似Airbnbカレンダーの予約済み日は価格同期で反映済み" };
    }
    return { ok: false, message: "iCal URL 未設定" };
  }
  try {
    const res = await fetchWithTimeout(property.airbnbIcalUrl, {
      headers: { Accept: "text/calendar, text/plain;q=0.9" },
      timeoutMs: 12_000,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (!text.includes("BEGIN:VCALENDAR")) throw new Error("iCal 形式ではない応答です");
    const events = parseIcal(text);
    const today = todayInTokyo();
    const horizon = addDays(today, 540);
    const blocked = [...blockedNightsFromEvents(events)].filter((d) => d >= today && d <= horizon);
    const db = await getDb();
    const now = new Date();
    // 一括（アトミック）に「解除 → 再設定」することで、取込中に空室と誤判定される瞬間を作らない
    const statements = [
      db
        .update(dailyInventoryRates)
        .set({ icalBlocked: false, updatedAt: now })
        .where(and(eq(dailyInventoryRates.propertyId, property.id), gte(dailyInventoryRates.date, today))),
      ...chunk(blocked, 100).map((dates) =>
        db
          .insert(dailyInventoryRates)
          .values(dates.map((date) => ({ propertyId: property.id, date, icalBlocked: true, updatedAt: now })))
          .onConflictDoUpdate({
            target: [dailyInventoryRates.propertyId, dailyInventoryRates.date],
            set: { icalBlocked: true, updatedAt: now },
          }),
      ),
      db.update(properties).set({ lastIcalSyncAt: now }).where(eq(properties.id, property.id)),
    ];
    await db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
    const message = `${events.length}件のイベントを取込（ブロック ${blocked.length}泊）`;
    await writeSyncLog({
      propertyId: property.id,
      provider: "ical",
      syncType: "ical_import",
      status: "success",
      message,
      durationMs: Date.now() - started,
    });
    return { ok: true, message };
  } catch (error) {
    const message = `iCal取込に失敗：前回の取込結果を維持します（${(error as Error).message}）`;
    await writeSyncLog({
      propertyId: property.id,
      provider: "ical",
      syncType: "ical_import",
      status: "error",
      message,
      durationMs: Date.now() - started,
    });
    await notifySyncFailure(property, "ical_import", message);
    return { ok: false, message };
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 決済直前のリアルタイム検証（iCal即時取込 + チャネル見積り） */
export async function verifyBeforeCheckout(
  property: Property,
  checkIn: ISODate,
  checkOut: ISODate,
  guests: number,
): Promise<ChannelQuoteResult & { icalChecked: boolean }> {
  const started = Date.now();
  let icalChecked = false;
  if (property.airbnbIcalUrl) {
    const r = await importIcal(property);
    icalChecked = r.ok;
  }
  const adapter = getChannelAdapter(property.syncProvider);
  if (property.syncProvider === "manual" || adapter.configurationIssue(property.externalPropertyId)) {
    return { verified: false, available: true, accommodationTotal: null, cleaningFee: null, minNights: null, icalChecked };
  }
  try {
    const quote = await Promise.race([
      adapter.verifyRealTimeQuote(property.externalPropertyId!, checkIn, checkOut, guests),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 9_000)),
    ]);
    // ライブ価格が取れた場合は日別キャッシュを補正（平均単価で按分）
    if (quote.verified && quote.accommodationTotal != null) {
      const nights = eachNight(checkIn, checkOut);
      const avg = Math.round(quote.accommodationTotal / nights.length);
      await upsertChannelDays(
        property.id,
        nights.map((date) => ({ date, price: avg, available: null, minNights: null })),
        property.syncProvider === "beds24" ? "beds24" : property.syncProvider === "mock" ? "mock" : "airbnb",
      );
    }
    if (quote.verified && !quote.available) {
      await upsertChannelDays(
        property.id,
        eachNight(checkIn, checkOut).map((date) => ({ date, price: null, available: false, minNights: null })),
        property.syncProvider === "beds24" ? "beds24" : property.syncProvider === "mock" ? "mock" : "airbnb",
      );
    }
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "quote_verify",
      status: quote.verified ? "success" : "warning",
      message: `${checkIn}〜${checkOut}: ${quote.verified ? (quote.available ? "空室を確認" : "満室（他チャネルで予約済み）") : "検証不能（キャッシュで判定）"}`,
      durationMs: Date.now() - started,
    });
    return { ...quote, icalChecked };
  } catch (error) {
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "quote_verify",
      status: "warning",
      message: `リアルタイム検証に失敗（${(error as Error).message}）：キャッシュ・iCalで判定`,
      durationMs: Date.now() - started,
    });
    return { verified: false, available: true, accommodationTotal: null, cleaningFee: null, minNights: null, icalChecked };
  }
}

/** 期限切れの仮ロックを解放し、未決済予約を expired にする */
export async function releaseExpiredHolds(): Promise<number> {
  const db = await getDb();
  const now = new Date();
  const { bookings } = await import("@/db/schema");
  const expired = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, "pending_payment"), lt(bookings.holdExpiresAt, now)));
  await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: null, holdExpiresAt: null })
    .where(lt(dailyInventoryRates.holdExpiresAt, now));
  if (expired.length) {
    await db
      .update(bookings)
      .set({ status: "expired" })
      .where(and(inArray(bookings.id, expired.map((e) => e.id)), eq(bookings.status, "pending_payment")));
  }
  return expired.length;
}

export async function syncProperty(property: Property, types: ("rates" | "ical")[] = ["rates", "ical"]) {
  const results: Record<string, { ok: boolean; message: string }> = {};
  if (types.includes("ical")) results.ical = await importIcal(property);
  if (types.includes("rates")) results.rates = await syncRates(property);
  return results;
}

/** 定期バッチ：全物件の iCal 取込＋価格ミラーリング */
export async function syncAllProperties(opts: { types?: ("rates" | "ical")[]; onlyStale?: boolean } = {}) {
  const db = await getDb();
  const list = await db.select().from(properties);
  const now = Date.now();
  const results: { propertyId: string; name: string; results: Record<string, { ok: boolean; message: string }> }[] = [];
  for (const property of list) {
    const types = (opts.types ?? ["rates", "ical"]).filter((t) => {
      if (!opts.onlyStale) return true;
      const last = t === "rates" ? property.lastRatesSyncAt : property.lastIcalSyncAt;
      const maxAge = t === "rates" ? 6 * 3600_000 : 15 * 60_000;
      return !last || now - last.getTime() > maxAge;
    });
    if (types.length === 0) continue;
    results.push({ propertyId: property.id, name: property.name, results: await syncProperty(property, types) });
  }
  return results;
}

/**
 * 閲覧時の鮮度維持（Hobbyプランの1日1回Cronを補完）：
 * iCal は15分、価格は6時間を超えて古ければバックグラウンドで更新する。更新したら true を返す。
 */
export async function refreshIfStale(property: Property): Promise<boolean> {
  const now = Date.now();
  const tasks: ("rates" | "ical")[] = [];
  if (property.airbnbIcalUrl && (!property.lastIcalSyncAt || now - property.lastIcalSyncAt.getTime() > 15 * 60_000)) {
    tasks.push("ical");
  }
  if (
    property.syncProvider !== "manual" &&
    (!property.lastRatesSyncAt || now - property.lastRatesSyncAt.getTime() > 6 * 3600_000)
  ) {
    tasks.push("rates");
  }
  if (tasks.length === 0) return false;
  // 多重実行を避けるため、先に同期時刻を進めておく
  const db = await getDb();
  await db
    .update(properties)
    .set({
      ...(tasks.includes("ical") ? { lastIcalSyncAt: new Date() } : {}),
      ...(tasks.includes("rates") ? { lastRatesSyncAt: new Date() } : {}),
    })
    .where(eq(properties.id, property.id));
  await syncProperty(property, tasks);
  return true;
}

export async function recentSyncLogs(limit = 100) {
  const db = await getDb();
  return db.select().from(syncLogs).orderBy(desc(syncLogs.executedAt)).limit(limit);
}
