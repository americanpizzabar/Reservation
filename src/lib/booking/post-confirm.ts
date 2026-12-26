import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings, properties } from "@/db/schema";
import { getChannelAdapter } from "@/lib/channel-sync";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { sendBookingConfirmation, sendOwnerBookingNotification } from "@/lib/email/notifications";
import { isR2Enabled } from "@/lib/env";
import { refreshPublicPages } from "@/lib/public-pages";
import { moveObject } from "@/lib/storage";

/**
 * 予約確定後の副作用（Webhook 応答後に after() で実行）
 *  - ゲスト確認メール / オーナー通知メール
 *  - チャネル（SC）への予約通知（Airbnb ミラーリング時は iCal エクスポートで反映）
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

  if (booking.channelPushStatus === "pending" || booking.channelPushStatus === "failed") {
    const adapter = getChannelAdapter(property.syncProvider);
    try {
      if (adapter.configurationIssue(property.externalPropertyId)) throw new Error("skip");
      const result = await adapter.pushBooking({
        externalPropertyId: property.externalPropertyId!,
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
      });
      await db
        .update(bookings)
        .set({ channelPushStatus: result.skipped ? "skipped" : "pushed", externalBookingId: result.externalBookingId })
        .where(eq(bookings.id, bookingId));
      await writeSyncLog({
        propertyId: property.id,
        provider: property.syncProvider,
        syncType: "push_booking",
        status: "success",
        message: `${booking.bookingCode}: ${result.skipped ? result.message ?? "スキップ" : `外部予約ID ${result.externalBookingId}`}`,
      });
    } catch (error) {
      const skipped = (error as Error).message === "skip";
      await db.update(bookings).set({ channelPushStatus: skipped ? "skipped" : "failed" }).where(eq(bookings.id, bookingId));
      if (!skipped) {
        await writeSyncLog({
          propertyId: property.id,
          provider: property.syncProvider,
          syncType: "push_booking",
          status: "error",
          message: `${booking.bookingCode}: SCへの予約通知に失敗（${(error as Error).message}）。iCal で在庫は保護されています`,
        });
      }
    }
  }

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
