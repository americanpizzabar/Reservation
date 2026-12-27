import "server-only";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, properties, type Booking, type Property } from "@/db/schema";
import { getChannelAdapter } from "@/lib/channel-sync";
import { notifySyncFailure, refreshChannelDays, writeSyncLog } from "@/lib/channel-sync/service";
import type { ChannelBookingPayload } from "@/lib/channel-sync/types";
import { addDays } from "@/lib/dates";
import { getSiteUrl, isStripeTestMode } from "@/lib/env";
import { bookingTimes } from "@/lib/stay-times";

/** 自社予約 → チャネル（Beds24 など）へ登録する内容。宿泊者名簿（旅券・住所・職業）は含めない */
export function channelPayload(booking: Booking, property: Property): ChannelBookingPayload {
  return {
    externalPropertyId: property.externalPropertyId ?? "",
    bookingCode: booking.bookingCode,
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    adults: booking.adults,
    children: booking.children,
    guestName: booking.guestName,
    guestEmail: booking.guestEmail,
    guestPhone: booking.guestPhone,
    grandTotal: booking.grandTotal,
    currency: booking.currency,
    locale: booking.locale,
    comments: booking.specialRequests,
    priceLines: [
      { label: "宿泊料", amount: booking.accommodationTotal },
      { label: "清掃費", amount: booking.cleaningFee },
      { label: "オプション", amount: booking.addonsTotal },
      { label: "税", amount: booking.taxTotal },
    ].filter((l) => l.amount > 0),
    times: bookingTimes(booking, property),
    adminUrl: `${getSiteUrl()}/admin/bookings/${booking.id}`,
    test: booking.paymentMethod === "demo" || isStripeTestMode(),
    attemptedBefore: booking.channelPushAttemptedAt != null,
  };
}

/** チャネル側に、この予約が残っている可能性があるか（登録の結果が分からないままの場合を含む） */
export function mayExistInChannel(booking: Pick<Booking, "externalBookingId" | "channelPushStatus" | "channelPushAttemptedAt">): boolean {
  if (booking.channelPushStatus === "cancelled") return false;
  return Boolean(booking.externalBookingId || booking.channelPushAttemptedAt);
}

/**
 * 確定済みの予約を連携先に登録する（連携を始める前に入った予約など）。結果は予約に記録する。
 * 登録できなくても予約は取り消さない。連携先が満室のときは、内容を確かめてもらう必要があるため channel_issue に残す。
 */
export async function registerInChannel(bookingId: string): Promise<{ ok: boolean; message: string }> {
  const db = await getDb();
  const now = new Date();
  // 二重に押しても1回だけ登録する
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: new Date(now.getTime() + 60_000) })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "confirmed"), or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now))));
  if (claim.rowsAffected === 0) return { ok: false, message: "この予約は登録の処理中か、確定していません" };
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);
  const save = (values: Partial<typeof bookings.$inferInsert>) =>
    db.update(bookings).set({ ...values, finalizeLeaseUntil: null }).where(eq(bookings.id, bookingId));
  if (!property) {
    await save({});
    return { ok: false, message: "物件が見つかりません" };
  }
  const adapter = getChannelAdapter(property);
  const log = (status: "success" | "error", message: string) =>
    writeSyncLog({ propertyId: property.id, provider: property.syncProvider, syncType: "push_booking", status, message: `${booking.bookingCode}: ${message}` });

  const issue = await adapter.configurationIssue(property.externalPropertyId);
  if (issue) {
    await save(adapter.registersBeforeConfirm ? {} : { channelPushStatus: "skipped" });
    return { ok: false, message: issue };
  }
  try {
    const payload = channelPayload(booking, property);
    if (adapter.registersBeforeConfirm && !booking.channelPushAttemptedAt) {
      await db.update(bookings).set({ channelPushAttemptedAt: now }).where(eq(bookings.id, bookingId));
    }
    const result = await adapter.pushBooking(payload);
    if (result.status === "registered") {
      await save({ channelPushStatus: "pushed", externalBookingId: result.externalBookingId, channelIssue: null });
      const message = `連携先に登録しました（予約ID ${result.externalBookingId}）`;
      await log("success", message);
      return { ok: true, message };
    }
    if (result.status === "skipped") {
      await save({ channelPushStatus: "skipped" });
      await log("success", result.message ?? "登録の対象外");
      return { ok: true, message: result.message ?? "登録の対象外" };
    }
    const message =
      result.status === "unavailable"
        ? "連携先ではこの日程がすでに埋まっているため、登録できませんでした。他の予約と重なっていないか確かめてください"
        : `連携先に登録を断られました（${result.message}）`;
    // 登録されていないことは確かめてある
    await save({ channelPushStatus: "failed", channelIssue: message, channelPushAttemptedAt: null });
    await log("error", message);
    return { ok: false, message };
  } catch (error) {
    const message = `連携先に登録できませんでした（${(error as Error).message}）`;
    await save({ channelPushStatus: "failed" });
    await log("error", message);
    return { ok: false, message };
  }
}

/**
 * チャネル側の予約を取り消す（サイト側は取消済みで channel_push_status が cancel_pending の予約が対象）。
 * 終わらなければ cancel_pending のまま残り、次の同期のときに自動でやり直す。
 * 取り消しが済むまで、その日程はサイトでも閉じたままにする（済んだら空室を読み直して開ける）。
 */
export async function cancelInChannel(bookingId: string): Promise<boolean> {
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking || booking.status === "confirmed" || booking.channelPushStatus !== "cancel_pending") return false;
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);
  if (!property) return false;
  const adapter = getChannelAdapter(property);
  const log = (status: "success" | "warning" | "error", message: string) =>
    writeSyncLog({ propertyId: property.id, provider: property.syncProvider, syncType: "cancel_booking", status, message: `${booking.bookingCode}: ${message}` });
  const save = (values: Partial<typeof bookings.$inferInsert>) =>
    db.update(bookings).set(values).where(and(eq(bookings.id, booking.id), eq(bookings.channelPushStatus, "cancel_pending")));

  if (!adapter.registersBeforeConfirm) {
    // 連携を解除した後など、自動では取り消せないとき
    const message = booking.externalBookingId ? `連携先の予約 ${booking.externalBookingId} は自動では取り消されません。連携先の画面で取り消してください` : null;
    await save({ channelPushStatus: message ? "failed" : "skipped", channelIssue: message });
    if (message) await log("warning", message);
    return false;
  }

  try {
    const issue = await adapter.configurationIssue(property.externalPropertyId);
    if (issue) throw new Error(issue);
    const externalId =
      booking.externalBookingId ??
      (await adapter.findBooking?.({
        externalPropertyId: property.externalPropertyId!,
        bookingCode: booking.bookingCode,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
      })) ??
      null;
    const result = externalId ? await adapter.cancelBooking(externalId) : { ok: true, message: "連携先に予約は残っていませんでした" };
    if (!result.ok) throw new Error(result.message ?? "理由の記載なし");
    await save(
      externalId
        ? { channelPushStatus: "cancelled", externalBookingId: externalId, channelIssue: null }
        : { channelPushStatus: "failed", channelPushAttemptedAt: null, channelIssue: null },
    );
    await log("success", externalId ? `連携先の予約 ${externalId} を取り消しました` : result.message!);
  } catch (error) {
    const message = `連携先の予約を取り消せませんでした（${(error as Error).message}）。自動でやり直します。急ぐ場合は連携先の画面で取り消してください`;
    await log("error", message);
    await notifySyncFailure(property, "cancel_booking", `${booking.bookingCode}: ${message}`);
    return false;
  }
  await refreshChannelDays(property, booking.checkIn, addDays(booking.checkOut, -1)).catch((error) =>
    console.error("[channel] refresh after cancel failed", (error as Error).message),
  );
  return true;
}
