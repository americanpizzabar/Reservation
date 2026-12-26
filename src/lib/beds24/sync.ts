import "server-only";
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, properties, type Property } from "@/db/schema";
import { cancelInChannel } from "@/lib/booking/channel";
import { resumePendingPayments } from "@/lib/booking/payment";
import { getChannelAdapter } from "@/lib/channel-sync";
import { refreshChannelDays, syncProperty, writeSyncLog } from "@/lib/channel-sync/service";
import { todayInTokyo, type ISODate } from "@/lib/dates";
import { sendSyncAlert } from "@/lib/email/notifications";
import { creditsLeft, fetchBookingsById, fetchCalendar, getConnection, noteWebhookReceived, writeOverride } from "./client";
import { describeMismatch, toRanges } from "./mapping";

/**
 * Beds24 との同期のきっかけと、同期の後の処理
 *  - 変更通知（Webhook）：印を付けてすぐ応答し、続けて届いた通知をまとめて1回だけ同期する
 *  - カレンダーの閲覧：前回から10分以上たっていれば、応答の後に同期する（通知の対象外の項目と、取りこぼしの補完）
 *  - 定期処理（1日1回）と管理画面の「今すぐ同期」
 */
/** 続けて届く通知をまとめるために待つ時間 */
const SETTLE_MS = 3_000;
/** 依頼した同期が終わっていないとき、次に試すまでの間隔（認証切れのときは長くする） */
const RETRY_MS = 60_000;
const RETRY_BROKEN_MS = 10 * 60_000;
/** 急がない同期を見送る、利用枠の残り（予約の登録に使う分を残す） */
const RESERVED_CREDITS = 20;

async function readProperty(id: string): Promise<Property | null> {
  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.id, id)).limit(1);
  return property ?? null;
}

/** 変更通知の受付：対象の部屋に「同期が必要」の印だけを付ける。この連携で使っていない部屋なら null */
export async function noteChange(roomId: string): Promise<{ propertyId: string; marker: Date } | null> {
  const marker = new Date();
  await noteWebhookReceived(marker);
  const db = await getDb();
  const [property] = await db
    .select({ id: properties.id })
    .from(properties)
    .where(and(eq(properties.syncProvider, "beds24"), eq(properties.externalPropertyId, roomId)))
    .limit(1);
  if (!property) return null;
  await db.update(properties).set({ channelSyncRequestedAt: marker }).where(eq(properties.id, property.id));
  return { propertyId: property.id, marker };
}

/**
 * 印の付いた同期を行う。待つ間に新しい通知が届いていれば、そちらに任せる。
 * 終わったら印を消し、失敗したら残す（次の閲覧か定期処理がやり直す）。
 */
export async function runRequestedSync(propertyId: string, marker: Date, settleMs = SETTLE_MS): Promise<boolean> {
  if (settleMs > 0) await new Promise((resolve) => setTimeout(resolve, settleMs));
  const property = await readProperty(propertyId);
  if (property?.syncProvider !== "beds24" || property.channelSyncRequestedAt?.getTime() !== marker.getTime()) return false;
  const { rates } = await syncProperty(property);
  if (!rates.ok) return false;
  const db = await getDb();
  await db
    .update(properties)
    .set({ channelSyncRequestedAt: null })
    .where(and(eq(properties.id, propertyId), eq(properties.channelSyncRequestedAt, marker)));
  return true;
}

/** カレンダーが閲覧されたときの更新。取り込んだら true */
export async function refreshBeds24(property: Property, stale: boolean): Promise<boolean> {
  await resumePendingPayments();
  const requested = property.channelSyncRequestedAt;
  if (!stale && !requested) return false;
  if (await getChannelAdapter(property).configurationIssue(property.externalPropertyId)) return false;
  if (requested) {
    // 印が新しい間は、ほかの処理が同期している
    const wait = (await getConnection())?.lastError ? RETRY_BROKEN_MS : RETRY_MS;
    if (Date.now() - requested.getTime() < wait) return false;
  }
  const credits = creditsLeft();
  if (credits != null && credits < RESERVED_CREDITS) return false;
  // 同時に開かれたページのうち、印を付けられた1つだけが同期する
  const marker = new Date();
  const db = await getDb();
  const claim = await db
    .update(properties)
    .set({ channelSyncRequestedAt: marker })
    .where(
      and(
        eq(properties.id, property.id),
        requested ? eq(properties.channelSyncRequestedAt, requested) : isNull(properties.channelSyncRequestedAt),
      ),
    );
  return claim.rowsAffected > 0 && runRequestedSync(property.id, marker, 0);
}

/** 同期の後の処理：止まっている確定処理の再開 → 終わっていない取消のやり直し → 予約の照合 */
export async function followUpBeds24(property: Property, synced: boolean): Promise<void> {
  try {
    // 取り込みに失敗していても、期限を過ぎた手続きは請求せずに終えられるよう、再開だけは行う
    await resumePendingPayments();
    if (!synced) return;
    await retryCancellations(property.id);
    await reconcileBookings(property);
  } catch (error) {
    console.error("[beds24] follow-up failed", (error as Error).message);
  }
}

async function retryCancellations(propertyId: string): Promise<void> {
  const db = await getDb();
  const pending = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.propertyId, propertyId), eq(bookings.channelPushStatus, "cancel_pending")))
    .orderBy(asc(bookings.updatedAt))
    .limit(10);
  for (const { id } of pending) await cancelInChannel(id);
}

/**
 * サイトの予約と Beds24 の予約を照合する。
 * Beds24 側で取り消し・日程変更されていたら知らせる（自動では返金や変更をしない）。
 */
async function reconcileBookings(property: Property): Promise<void> {
  const db = await getDb();
  const own = await db
    .select({
      id: bookings.id,
      bookingCode: bookings.bookingCode,
      checkIn: bookings.checkIn,
      checkOut: bookings.checkOut,
      externalBookingId: bookings.externalBookingId,
      channelIssue: bookings.channelIssue,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.propertyId, property.id),
        eq(bookings.status, "confirmed"),
        eq(bookings.channelPushStatus, "pushed"),
        isNotNull(bookings.externalBookingId),
        // 到着日を過ぎた予約は Beds24 の応答に含まれないことがあるため、これからの予約だけを見る
        gt(bookings.checkIn, todayInTokyo()),
      ),
    );
  if (own.length === 0) return;
  const remote = new Map((await fetchBookingsById(own.map((b) => b.externalBookingId!))).map((b) => [String(b.id), b]));
  for (const booking of own) {
    const issue = describeMismatch(
      { checkIn: booking.checkIn, checkOut: booking.checkOut, roomId: property.externalPropertyId },
      remote.get(booking.externalBookingId!),
    );
    if (issue === booking.channelIssue) continue;
    await db.update(bookings).set({ channelIssue: issue }).where(eq(bookings.id, booking.id));
    const message = issue ? `${booking.bookingCode}: ${issue}。サイトの予約は確定のままです。内容を確かめて、必要ならサイトの管理画面でキャンセルしてください` : `${booking.bookingCode}: Beds24 との食い違いは解消しました`;
    await writeSyncLog({ propertyId: property.id, provider: "beds24", syncType: "push_booking", status: issue ? "error" : "success", message });
    if (issue) await sendSyncAlert({ property, syncType: "push_booking", message }).catch(() => false);
  }
}

/**
 * 休止日の設定・解除：Beds24 の日別カレンダーを変え、その結果を読み直す。
 * 解除は、いま休止になっている日だけを戻す（チェックイン不可など、ほかの設定を消さないため）。
 */
export async function setBeds24Blackout(property: Property, dates: ISODate[], blocked: boolean): Promise<void> {
  const roomId = property.externalPropertyId;
  if (!roomId || dates.length === 0) return;
  const sorted = [...dates].sort();
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  let targets = sorted;
  if (!blocked) {
    const closed = (await fetchCalendar(roomId, first, last)).filter((r) => r.override === "blackout" && r.from);
    targets = sorted.filter((d) => closed.some((r) => r.from! <= d && d <= (r.to ?? r.from!)));
  }
  await writeOverride(roomId, toRanges(targets), blocked ? "blackout" : "none");
  await refreshChannelDays(property, first, last);
}

/** サイトだけで閉じている日（連携を始める前のオーナーブロックや、連携の解除で残した日） */
export async function siteOnlyBlocks(propertyId: string): Promise<ISODate[]> {
  const db = await getDb();
  const rows = await db
    .select({ date: dailyInventoryRates.date })
    .from(dailyInventoryRates)
    .where(
      and(
        eq(dailyInventoryRates.propertyId, propertyId),
        eq(dailyInventoryRates.ownerBlocked, true),
        isNull(dailyInventoryRates.bookingId),
        gte(dailyInventoryRates.date, todayInTokyo()),
      ),
    )
    .orderBy(asc(dailyInventoryRates.date));
  return rows.map((r) => r.date);
}

/**
 * サイトだけで閉じている日を、Beds24 の休止日に移す（ほかの予約サイトも閉じる）。
 * Beds24 で予約が入っている日と、すでに休止の日は、サイトの印を外すだけにする
 * （予約が取り消されたとき、休止のまま売り逃さないように）。
 */
export async function moveSiteBlocks(property: Property): Promise<{ moved: number; cleared: number }> {
  const roomId = property.externalPropertyId;
  const dates = await siteOnlyBlocks(property.id);
  if (!roomId || dates.length === 0) return { moved: 0, cleared: 0 };
  const [first, last] = [dates[0], dates[dates.length - 1]];
  const ranges = await fetchCalendar(roomId, first, last);
  const settled = new Set(
    dates.filter((d) => ranges.some((r) => r.from && r.from <= d && d <= (r.to ?? r.from) && (r.override === "blackout" || (r.numAvail != null && Number(r.numAvail) <= 0)))),
  );
  const targets = dates.filter((d) => !settled.has(d));
  await writeOverride(roomId, toRanges(targets), "blackout");
  await refreshChannelDays(property, first, last);
  const db = await getDb();
  for (let i = 0; i < dates.length; i += 100) {
    await db
      .update(dailyInventoryRates)
      .set({ ownerBlocked: false })
      .where(and(eq(dailyInventoryRates.propertyId, property.id), inArray(dailyInventoryRates.date, dates.slice(i, i + 100)), eq(dailyInventoryRates.isAvailable, false)));
  }
  return { moved: targets.length, cleared: settled.size };
}
