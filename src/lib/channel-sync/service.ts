import "server-only";
import { and, desc, eq, gte, isNotNull, isNull, lt, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, properties, syncLogs, type Property } from "@/db/schema";
import { addDays, eachNight, todayInTokyo, type ISODate } from "@/lib/dates";
import { env } from "@/lib/env";
import { blockedNightsFromEvents, parseIcal } from "@/lib/ical";
import { BOOKING_WINDOW_DAYS, MAX_STAY_NIGHTS } from "@/lib/pricing";
import { getChannelAdapter } from ".";
import { ChannelSyncError, fetchWithTimeout, type ChannelDailyRate, type ChannelQuoteResult, type ChannelRatesResult } from "./types";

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

export async function notifySyncFailure(property: Property, syncType: SyncType, message: string) {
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

type Db = Awaited<ReturnType<typeof getDb>>;
const runBatch = (db: Db, statements: unknown[]) =>
  db.batch(statements as unknown as Parameters<typeof db.batch>[0]) as unknown as Promise<{ rowsAffected: number }[]>;

/** チャネル側の最新の値で日別の行を置き換える文を作る（空欄も含めてそのまま反映する） */
export function replaceDaysStatements(db: Db, propertyId: string, days: ChannelDailyRate[], at: Date, setWhere?: SQL) {
  return chunk(days, 100).map((part) =>
    db
      .insert(dailyInventoryRates)
      .values(
        part.map((d) => ({
          propertyId,
          date: d.date,
          isAvailable: d.available ?? false,
          // 在庫の元がサイトコントローラーに一本化されるため、以前の iCal 取込のブロックは引き継がない
          icalBlocked: false,
          minNights: d.minNights,
          maxNights: d.maxNights ?? null,
          noCheckIn: d.noCheckIn ?? false,
          noCheckOut: d.noCheckOut ?? false,
          channelBlackout: d.blackout ?? false,
          syncedPrice: d.price,
          source: "beds24" as const,
          updatedAt: at,
        })),
      )
      .onConflictDoUpdate({
        target: [dailyInventoryRates.propertyId, dailyInventoryRates.date],
        set: {
          isAvailable: sql`excluded.is_available`,
          icalBlocked: false,
          minNights: sql`excluded.min_nights`,
          maxNights: sql`excluded.max_nights`,
          noCheckIn: sql`excluded.no_check_in`,
          noCheckOut: sql`excluded.no_check_out`,
          channelBlackout: sql`excluded.channel_blackout`,
          syncedPrice: sql`excluded.synced_price`,
          source: sql`excluded.source`,
          updatedAt: at,
        },
        setWhere,
      }),
  );
}

/**
 * 期間全体の同期結果を反映する（Beds24）。
 * 後から始めた同期が先に終わっていれば、古い結果で上書きしない（文をまとめて実行し、開始時刻で判定する）。
 * 取り込みの途中で変わった日（決済前の確認・休止日の設定・取消の直後など）も、新しい方の値を残す。
 */
async function replaceAllDays(property: Property, result: ChannelRatesResult, startedAt: Date): Promise<boolean> {
  const db = await getDb();
  const isLatest = and(
    sql`(select ${properties.lastRatesSyncAt} from ${properties} where ${properties.id} = ${property.id}) = ${startedAt.getTime()}`,
    lte(dailyInventoryRates.updatedAt, startedAt),
  );
  const statements = [
    db
      .update(properties)
      .set({ lastRatesSyncAt: startedAt, syncedCleaningFee: result.cleaningFee, beds24Status: result.beds24Status ?? null })
      .where(
        and(
          eq(properties.id, property.id),
          eq(properties.syncProvider, property.syncProvider),
          property.externalPropertyId ? eq(properties.externalPropertyId, property.externalPropertyId) : undefined,
          or(isNull(properties.lastRatesSyncAt), lte(properties.lastRatesSyncAt, startedAt)),
        ),
      ),
    ...replaceDaysStatements(db, property.id, result.days, startedAt, isLatest),
  ];
  const [claim] = await runBatch(db, statements);
  return claim.rowsAffected > 0;
}

/** 同期する日数。Beds24 は、情報のない日を販売しないよう、予約できる最後の日＋最長の滞在日数までを必ず含める */
function syncDays(property: Property): number {
  return property.syncProvider === "beds24" ? Math.max(env.syncDaysAhead, BOOKING_WINDOW_DAYS + MAX_STAY_NIGHTS) : env.syncDaysAhead;
}

/** 価格ミラーリング（向こう SYNC_DAYS_AHEAD 日分） */
export async function syncRates(property: Property): Promise<{ ok: boolean; message: string }> {
  const started = Date.now();
  const adapter = getChannelAdapter(property);
  if (property.syncProvider === "manual") {
    return { ok: true, message: "手動運用のため価格同期はありません" };
  }
  const issue = await adapter.configurationIssue(property.externalPropertyId);
  if (issue) {
    const message = `${issue}（${adapter.registersBeforeConfirm ? "空室を確認できないため、予約の受付を止めています" : "デフォルト単価で販売中"}）`;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "rates",
      status: adapter.registersBeforeConfirm ? "error" : "warning",
      message,
      durationMs: Date.now() - started,
    });
    if (adapter.registersBeforeConfirm) await notifySyncFailure(property, "rates", message);
    return { ok: false, message: issue };
  }
  const from = todayInTokyo();
  const to = addDays(from, syncDays(property));
  try {
    const result = await adapter.fetchDailyRatesAndAvailability(property.externalPropertyId!, from, to);
    const priced = result.days.filter((d) => d.price != null).length;
    let message = `${result.days.length}日分を同期（価格 ${priced}日）${result.warnings.length ? " / " + result.warnings.join(" / ") : ""}`;
    if (result.authoritative) {
      const applied = await replaceAllDays(property, result, new Date(started));
      if (!applied) message = "より新しい同期が終わっていたため、この結果は使いませんでした";
    } else {
      const source =
        property.syncProvider === "mock" ? "mock" : env.airbnb.priceStrategy === "feed" ? "feed" : "airbnb";
      await upsertChannelDays(property.id, result.days, source);
      const db = await getDb();
      await db
        .update(properties)
        .set({
          lastRatesSyncAt: new Date(),
          ...(result.cleaningFee != null ? { syncedCleaningFee: result.cleaningFee } : {}),
        })
        .where(eq(properties.id, property.id));
    }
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
    const reason = (error as Error).message;
    const message = adapter.registersBeforeConfirm
      ? `取り込みに失敗：カレンダーは前回の内容のままです。予約の前に空室を確認できないあいだは受け付けません（${reason}）`
      : `価格同期に失敗：直近キャッシュを維持し、期限切れ日程は曜日別デフォルト単価を適用します（${reason}）`;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "rates",
      status: "error",
      message,
      durationMs: Date.now() - started,
    });
    // Beds24 は頻繁に取り込むため、一時的な通信の失敗は1時間続いてから知らせる
    const brief =
      adapter.registersBeforeConfirm &&
      error instanceof ChannelSyncError &&
      error.retryable &&
      property.lastRatesSyncAt != null &&
      Date.now() - property.lastRatesSyncAt.getTime() < 3600_000;
    if (!brief) await notifySyncFailure(property, "rates", message);
    return { ok: false, message };
  }
}

/** 指定した期間だけをチャネルから読み直す（予約の取消・休止日の変更の直後など） */
export async function refreshChannelDays(property: Property, from: ISODate, to: ISODate): Promise<void> {
  const adapter = getChannelAdapter(property);
  if (!property.externalPropertyId || (await adapter.configurationIssue(property.externalPropertyId))) return;
  const start = from < todayInTokyo() ? todayInTokyo() : from;
  if (to < start) return;
  // 泊数の条件は先の日付も見て決まるため、長めに取得して必要な日だけを反映する
  const result = await adapter.fetchDailyRatesAndAvailability(property.externalPropertyId, start, addDays(to, MAX_STAY_NIGHTS));
  if (!result.authoritative) return;
  const db = await getDb();
  await runBatch(db, replaceDaysStatements(db, property.id, result.days.filter((d) => d.date <= to), new Date()));
}

/** Airbnb → 自社サイト（iCal取込）：予約済み日程を反映 */
export async function importIcal(property: Property): Promise<{ ok: boolean; message: string }> {
  const started = Date.now();
  if (property.syncProvider === "beds24") {
    return { ok: true, message: "Beds24 が各予約サイトの予約をまとめて管理しているため、iCal 取込は使いません" };
  }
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
    await runBatch(db, statements);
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
  const adapter = getChannelAdapter(property);
  let icalChecked = false;
  if (property.airbnbIcalUrl && property.syncProvider !== "beds24") {
    const r = await importIcal(property);
    icalChecked = r.ok;
  }
  const unverified = { verified: false, available: true, accommodationTotal: null, cleaningFee: null, minNights: null, icalChecked };
  if (property.syncProvider === "manual") return unverified;
  const issue = await adapter.configurationIssue(property.externalPropertyId);
  if (issue) {
    if (adapter.registersBeforeConfirm) await notifySyncFailure(property, "quote_verify", `${issue}（空室を確認できないため、予約の受付を止めています）`);
    return unverified;
  }
  try {
    const quote = await Promise.race([
      adapter.verifyRealTimeQuote(property.externalPropertyId!, checkIn, checkOut, guests),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 9_000)),
    ]);
    if (quote.days) {
      // 1泊ごとの最新の料金・条件が分かる場合は、その値に置き換える
      const db = await getDb();
      await runBatch(db, replaceDaysStatements(db, property.id, quote.days, new Date()));
    } else {
      const source = property.syncProvider === "mock" ? "mock" : "airbnb";
      // ライブ価格が取れた場合は日別キャッシュを補正（平均単価で按分）
      if (quote.verified && quote.accommodationTotal != null) {
        const nights = eachNight(checkIn, checkOut);
        const avg = Math.round(quote.accommodationTotal / nights.length);
        await upsertChannelDays(
          property.id,
          nights.map((date) => ({ date, price: avg, available: null, minNights: null })),
          source,
        );
      }
      if (quote.verified && !quote.available) {
        await upsertChannelDays(
          property.id,
          eachNight(checkIn, checkOut).map((date) => ({ date, price: null, available: false, minNights: null })),
          source,
        );
      }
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
    const reason = (error as Error).message === "timeout" ? "時間内に応答がありませんでした" : (error as Error).message;
    await writeSyncLog({
      propertyId: property.id,
      provider: property.syncProvider,
      syncType: "quote_verify",
      status: "warning",
      message: `${checkIn}〜${checkOut}: リアルタイム検証に失敗（${reason}）${adapter.registersBeforeConfirm ? "" : "：キャッシュ・iCalで判定"}`,
      durationMs: Date.now() - started,
    });
    return unverified;
  }
}

/** 期限切れの仮ロックを解放し、未決済予約を expired にする */
export async function releaseExpiredHolds(): Promise<number> {
  const db = await getDb();
  const now = new Date();
  // 支払いが済み、Beds24 への登録を始めた予約は、確定処理が終わるまで日程を手放さない
  const finalizing = db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, "pending_payment"), isNotNull(bookings.channelPushAttemptedAt)));
  await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: null, holdExpiresAt: null })
    .where(and(lt(dailyInventoryRates.holdExpiresAt, now), notInArray(dailyInventoryRates.holdBookingId, finalizing)));
  const expired = await db
    .update(bookings)
    .set({ status: "expired" })
    .where(and(eq(bookings.status, "pending_payment"), lt(bookings.holdExpiresAt, now), isNull(bookings.channelPushAttemptedAt)));
  return expired.rowsAffected;
}

export async function syncProperty(property: Property, types: ("rates" | "ical")[] = ["rates", "ical"]) {
  const results: Record<string, { ok: boolean; message: string }> = {};
  if (property.syncProvider === "beds24") {
    // 空室・料金・予約が Beds24 にまとまっているため、種別を分けずに1回で同期し、予約の照合まで行う
    results.rates = await syncRates(property);
    const { followUpBeds24 } = await import("@/lib/beds24/sync");
    await followUpBeds24(property, results.rates.ok);
    return results;
  }
  if (types.includes("ical")) results.ical = await importIcal(property);
  if (types.includes("rates")) results.rates = await syncRates(property);
  return results;
}

/** Beds24 は変更通知（Webhook）で随時取り込む。通知の対象外の項目や取りこぼしを、この間隔で補う */
const BEDS24_MAX_AGE_MS = 10 * 60_000;
const RATES_MAX_AGE_MS = 6 * 3600_000;
const ICAL_MAX_AGE_MS = 15 * 60_000;

const isOlder = (at: Date | null, maxAgeMs: number, now: number) => !at || now - at.getTime() > maxAgeMs;

/** 定期バッチ：全物件の iCal 取込＋価格ミラーリング */
export async function syncAllProperties(opts: { types?: ("rates" | "ical")[]; onlyStale?: boolean } = {}) {
  const db = await getDb();
  const list = await db.select().from(properties);
  const now = Date.now();
  const results: { propertyId: string; name: string; results: Record<string, { ok: boolean; message: string }> }[] = [];
  for (const property of list) {
    const types = (opts.types ?? ["rates", "ical"]).filter((t) => {
      if (!opts.onlyStale) return true;
      if (property.syncProvider === "beds24") return t === "rates" && isOlder(property.lastRatesSyncAt, BEDS24_MAX_AGE_MS, now);
      return t === "rates" ? isOlder(property.lastRatesSyncAt, RATES_MAX_AGE_MS, now) : isOlder(property.lastIcalSyncAt, ICAL_MAX_AGE_MS, now);
    });
    if (types.length === 0) continue;
    results.push({ propertyId: property.id, name: property.name, results: await syncProperty(property, types) });
  }
  return results;
}

/**
 * 閲覧時の鮮度維持（Hobbyプランの1日1回Cronを補完）：
 * iCal は15分、価格は6時間（Beds24 は10分）を超えて古ければバックグラウンドで更新する。更新したら true を返す。
 */
export async function refreshIfStale(property: Property): Promise<boolean> {
  const now = Date.now();
  if (property.syncProvider === "beds24") {
    const { refreshBeds24 } = await import("@/lib/beds24/sync");
    return refreshBeds24(property, isOlder(property.lastRatesSyncAt, BEDS24_MAX_AGE_MS, now));
  }
  const tasks: ("rates" | "ical")[] = [];
  if (property.airbnbIcalUrl && isOlder(property.lastIcalSyncAt, ICAL_MAX_AGE_MS, now)) tasks.push("ical");
  if (property.syncProvider !== "manual" && isOlder(property.lastRatesSyncAt, RATES_MAX_AGE_MS, now)) tasks.push("rates");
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
