import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, ne, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings } from "@/db/schema";
import { releaseExpiredHolds, writeSyncLog } from "@/lib/channel-sync/service";
import { addDays, todayInTokyo } from "@/lib/dates";
import { isR2Enabled } from "@/lib/env";
import { deleteObject } from "@/lib/storage";
import { getStripe } from "@/lib/stripe";
import { resumePayment } from "./payment";
import { CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON } from "./service";

/** 法定保管期間（3年）経過後の宿泊者名簿画像を自動削除 */
export const REGISTRY_RETENTION_DAYS = 365 * 3 + 1;
const ANONYMIZED = "（保管期限経過により削除）";

export async function runMaintenance() {
  const db = await getDb();
  const released = await releaseExpiredHolds();

  // 期限切れの未決済 PaymentIntent をキャンセル（遅延決済の防止）
  const stripe = getStripe();
  let cancelledIntents = 0;
  if (stripe) {
    const stale = await db
      .select({ id: bookings.id, pi: bookings.stripePaymentIntentId })
      .from(bookings)
      .where(and(eq(bookings.status, "expired"), eq(bookings.paymentStatus, "unpaid"), isNotNull(bookings.stripePaymentIntentId)))
      .orderBy(desc(bookings.createdAt))
      .limit(50);
    for (const b of stale) {
      try {
        const pi = await stripe.paymentIntents.retrieve(b.pi!);
        if (["requires_payment_method", "requires_confirmation", "requires_action"].includes(pi.status)) {
          await stripe.paymentIntents.cancel(b.pi!);
          cancelledIntents++;
        } else if (pi.status === "requires_capture" || pi.status === "succeeded") {
          // 支払いの通知が届かず止まっていた予約：空いていれば確定し、だめなら請求の取消・返金をする
          await resumePayment(b.id);
        }
      } catch {
        /* noop */
      }
    }
  }

  // パスポート画像の削除（保管期限切れ・未成立予約）
  let deletedImages = 0;
  if (isR2Enabled()) {
    const cutoff = addDays(todayInTokyo(), -REGISTRY_RETENTION_DAYS);
    const expiredBookings = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(lt(bookings.checkOut, cutoff));
    const abandoned = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          or(
            eq(bookings.status, "expired"),
            inArray(bookings.cancellationReason, [CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON]),
          ),
          lt(bookings.createdAt, new Date(Date.now() - 86_400_000)),
        ),
      );
    const ids = [...expiredBookings, ...abandoned].map((b) => b.id);
    if (ids.length) {
      const guests = await db
        .select({ id: bookingGuests.id, key: bookingGuests.passportImageR2Key })
        .from(bookingGuests)
        .where(and(inArray(bookingGuests.bookingId, ids), isNotNull(bookingGuests.passportImageR2Key)));
      for (const g of guests) {
        try {
          await deleteObject("private", g.key!);
          await db.update(bookingGuests).set({ passportImageR2Key: null }).where(eq(bookingGuests.id, g.id));
          deletedImages++;
        } catch (error) {
          console.error("[maintenance] delete failed", error);
        }
      }
    }
  }

  // 保管期限（3年）を過ぎた宿泊者名簿の個人情報を匿名化（会計記録の予約データは保持）
  const registryCutoff = addDays(todayInTokyo(), -REGISTRY_RETENTION_DAYS);
  const anonymized = await db
    .update(bookingGuests)
    .set({ address: ANONYMIZED, occupation: ANONYMIZED, email: null, phone: null, passportNumber: null })
    .where(
      and(
        inArray(bookingGuests.bookingId, db.select({ id: bookings.id }).from(bookings).where(lt(bookings.checkOut, registryCutoff))),
        ne(bookingGuests.address, ANONYMIZED),
      ),
    );
  const anonymizedGuests = anonymized.rowsAffected;

  if (released || cancelledIntents || deletedImages || anonymizedGuests) {
    await writeSyncLog({
      propertyId: null,
      provider: "system",
      syncType: "maintenance",
      status: "success",
      message: `仮ロック解放 ${released}件 / 未決済PaymentIntent取消 ${cancelledIntents}件 / 保管期限切れ画像削除 ${deletedImages}件 / 名簿匿名化 ${anonymizedGuests}名`,
    });
  }
  return { released, cancelledIntents, deletedImages, anonymizedGuests };
}
