import "server-only";
import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings, properties, type Booking, type Property } from "@/db/schema";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { sendBookingConfirmation, sendOwnerBookingNotification } from "@/lib/email/notifications";
import { isEmailEnabled, isR2Enabled } from "@/lib/env";
import { refreshPublicPages } from "@/lib/public-pages";
import { moveObject, PENDING_PASSPORT_PREFIX } from "@/lib/storage";
import { registerInChannel } from "./channel";

/** メールの送信を占有する時間（途中で落ちても、この時間が過ぎれば別の処理が引き継ぐ） */
const LEASE_MS = 90_000;
/** 送れなかったとき、間をおいて試し直すまでの時間 */
const RETRY_WAITS_MS = [2_000, 10_000];
/** 確定からこの時間を過ぎたら、自動での送り直しをやめる（管理画面からはいつでも送れる） */
export const MAIL_RETRY_MS = 48 * 3600_000;

/** 確定後の処理を行うべきか。確定した直後のほか、途中で止まっていたときや、メールを送れなかったときにも行う */
export function needsPostConfirmation({ booking, newlyConfirmed }: { booking: Booking; newlyConfirmed: boolean }): boolean {
  if (newlyConfirmed) return true;
  if (booking.status !== "confirmed" || !booking.paidAt || Date.now() - booking.paidAt.getTime() > MAIL_RETRY_MS) return false;
  return booking.channelPushStatus === "pending" || (isEmailEnabled() && !(booking.confirmationEmailSentAt && booking.ownerNotifiedAt));
}

/**
 * 予約確定後の副作用（応答を返した後に実行）。画面と Stripe の通知から重ねて呼ばれても、それぞれ1回だけ行う。
 *  - ゲスト確認メール / オーナー通知メール
 *  - 連携先への予約登録（Beds24 は確定前に登録済み。Airbnb ミラーリング時は iCal エクスポートで反映）
 *  - パスポート画像を pending/ から予約別フォルダへ移動
 *  - 作り置きの公開ページを更新（「1泊¥○○から」は空いている日の最安値のため）
 */
export async function runPostConfirmation(bookingId: string): Promise<void> {
  const db = await getDb();
  const until = new Date(Date.now() + LEASE_MS);
  const claim = await db
    .update(bookings)
    .set({ finalizeLeaseUntil: until })
    .where(
      and(
        eq(bookings.id, bookingId),
        eq(bookings.status, "confirmed"),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, new Date())),
      ),
    );
  if (claim.rowsAffected === 0) return;
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);
  if (property) {
    // 片方だけ送れなかったときに、送れた方を二重に送らないよう、別々に記録する
    if (!booking.confirmationEmailSentAt && (await deliver(booking, property, "予約確認メール", () => sendBookingConfirmation(booking, property, { once: true })))) {
      await db.update(bookings).set({ confirmationEmailSentAt: new Date() }).where(eq(bookings.id, bookingId));
    }
    if (!booking.ownerNotifiedAt && (await deliver(booking, property, "オーナーへの通知メール", () => sendOwnerBookingNotification(booking, property)))) {
      await db.update(bookings).set({ ownerNotifiedAt: new Date() }).where(eq(bookings.id, bookingId));
    }
  }
  await db
    .update(bookings)
    .set({ finalizeLeaseUntil: null })
    .where(and(eq(bookings.id, bookingId), eq(bookings.finalizeLeaseUntil, until)));
  if (!property) return;

  // Beds24 の予約は確定の前に登録済み。それ以外の方式では、ここで連携先へ伝える（iCal エクスポートの場合は対象外）
  if (booking.channelPushStatus === "pending" || booking.channelPushStatus === "failed") await registerInChannel(bookingId);
  await filePassportImages(booking);
  refreshPublicPages();
}

/** メールを送り、結果を記録する。一時的な失敗は間をおいて試し直す。もう送らなくてよければ true（送れた・宛先がない） */
async function deliver(booking: Booking, property: Property, what: string, send: () => Promise<boolean>): Promise<boolean> {
  const log = (status: "success" | "warning" | "error", message: string) =>
    writeSyncLog({ propertyId: property.id, provider: "resend", syncType: "email", status, message: `${booking.bookingCode} ${message}` });
  for (let attempt = 0; ; attempt++) {
    try {
      const sent = await send();
      await log(sent ? "success" : "warning", sent ? `${what}を送信` : `${what}は送っていません（メールまたは宛先が未設定）`);
      return sent || isEmailEnabled();
    } catch (error) {
      if (attempt < RETRY_WAITS_MS.length) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_WAITS_MS[attempt]));
        continue;
      }
      await log("error", `${what}を送れませんでした: ${(error as Error).message}`);
      return false;
    }
  }
}

/** 確定した予約の旅券画像を、一時置き場から予約ごとの場所へ移す */
export async function filePassportImages(booking: Pick<Booking, "id" | "bookingCode">): Promise<void> {
  if (!isR2Enabled()) return;
  const db = await getDb();
  const guests = await db
    .select()
    .from(bookingGuests)
    .where(and(eq(bookingGuests.bookingId, booking.id), isNotNull(bookingGuests.passportImageR2Key)));
  for (const guest of guests) {
    const key = guest.passportImageR2Key!;
    if (!key.startsWith(PENDING_PASSPORT_PREFIX)) continue;
    const dest = `passports/${booking.bookingCode}/${guest.id}.${key.split(".").pop()}`;
    try {
      await moveObject("private", key, dest);
      await db.update(bookingGuests).set({ passportImageR2Key: dest }).where(eq(bookingGuests.id, guest.id));
    } catch (error) {
      console.error("[post-confirm] passport move failed", (error as Error).message);
    }
  }
}
