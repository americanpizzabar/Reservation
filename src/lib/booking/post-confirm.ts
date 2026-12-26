import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings, properties } from "@/db/schema";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { sendBookingConfirmation, sendOwnerBookingNotification } from "@/lib/email/notifications";
import { isR2Enabled } from "@/lib/env";
import { refreshPublicPages } from "@/lib/public-pages";
import { moveObject } from "@/lib/storage";
import { registerInChannel } from "./channel";

/**
 * 予約確定後の副作用（Webhook 応答後に after() で実行）
 *  - ゲスト確認メール / オーナー通知メール
 *  - 連携先への予約登録（Beds24 は確定前に登録済み。Airbnb ミラーリング時は iCal エクスポートで反映）
 *  - パスポート画像を pending/ から予約別フォルダへ移動
 *  - 作り置きの公開ページを更新（「1泊¥○○から」は空いている日の最安値のため）
 */
export async function runPostConfirmation(bookingId: string): Promise<void> {
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking || booking.status !== "confirmed") return;
  const [property] = await db.select().from(properties).where(eq(properties.id, booking.propertyId)).limit(1);
  if (!property) return;

  if (!booking.confirmationEmailSentAt) {
    // 先に送信済み時刻を確保し、二重送信を防ぐ
    const claim = await db
      .update(bookings)
      .set({ confirmationEmailSentAt: new Date() })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, "confirmed")));
    if (claim.rowsAffected > 0) {
      try {
        const sent = await sendBookingConfirmation(booking, property);
        await sendOwnerBookingNotification(booking, property);
        await writeSyncLog({
          propertyId: property.id,
          provider: "resend",
          syncType: "email",
          status: sent ? "success" : "warning",
          message: `${booking.bookingCode} 予約確認メール${sent ? "送信" : "（メール未設定のため送信スキップ）"}`,
        });
      } catch (error) {
        await db.update(bookings).set({ confirmationEmailSentAt: null }).where(eq(bookings.id, bookingId));
        await writeSyncLog({
          propertyId: property.id,
          provider: "resend",
          syncType: "email",
          status: "error",
          message: `${booking.bookingCode} 予約確認メール送信失敗: ${(error as Error).message}`,
        });
      }
    }
  }

  // Beds24 の予約は確定の前に登録済み。それ以外の方式では、ここで連携先へ伝える（iCal エクスポートの場合は対象外）
  if (booking.channelPushStatus === "pending" || booking.channelPushStatus === "failed") await registerInChannel(bookingId);

  if (isR2Enabled()) {
    const guests = await db
      .select()
      .from(bookingGuests)
      .where(and(eq(bookingGuests.bookingId, bookingId), isNotNull(bookingGuests.passportImageR2Key)));
    for (const guest of guests) {
      const key = guest.passportImageR2Key!;
      if (!key.startsWith("passports/pending/")) continue;
      const dest = `passports/${booking.bookingCode}/${guest.id}.${key.split(".").pop()}`;
      try {
        await moveObject("private", key, dest);
        await db.update(bookingGuests).set({ passportImageR2Key: dest }).where(eq(bookingGuests.id, guest.id));
      } catch (error) {
        console.error("[post-confirm] passport move failed", error);
      }
    }
  }

  refreshPublicPages();
}
