import "server-only";
import { and, count, eq, inArray, isNotNull, isNull, like, lt, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings } from "@/db/schema";
import { releaseExpiredHolds, writeSyncLog } from "@/lib/channel-sync/service";
import { addDays, todayInTokyo } from "@/lib/dates";
import { isR2Enabled } from "@/lib/env";
import { clearOldLimits } from "@/lib/limits";
import { deleteObject, listObjects, PENDING_PASSPORT_PREFIX } from "@/lib/storage";
import { filePassportImages } from "./post-confirm";
import { CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON } from "./service";
import { closeAbandonedPayments, resumePendingPayments } from "./upkeep";

/** 宿泊者名簿の法定保管期間（3年） */
export const REGISTRY_RETENTION_DAYS = 365 * 3 + 1;
/** 成立しなかった手続きで入力された個人情報を残しておく日数（お問い合わせに答えられるように） */
export const UNFINISHED_RETENTION_DAYS = 30;
const ANONYMIZED = "（保管期限経過により削除）";
const DAY_MS = 86_400_000;

const NEVER_CONFIRMED = or(
  eq(bookings.status, "expired"),
  and(
    eq(bookings.status, "cancelled"),
    inArray(bookings.cancellationReason, [CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON]),
  ),
);

/** 旅券画像を消す：保管期限を過ぎたもの・成立しなかった手続きのもの・手続きに使われなかったもの */
async function removePassportImages(): Promise<number> {
  if (!isR2Enabled()) return 0;
  const db = await getDb();
  let deleted = 0;
  const remove = async (key: string) => {
    try {
      await deleteObject("private", key);
      deleted++;
      return true;
    } catch (error) {
      console.error("[maintenance] delete failed", (error as Error).message);
      return false;
    }
  };

  // 入力をやり直したときは、同じ画像を2つの手続きが指していることがある。成立した予約（と手続き中のもの）の画像は残す
  const inUse = db
    .select({ key: bookingGuests.passportImageR2Key })
    .from(bookingGuests)
    .innerJoin(bookings, eq(bookings.id, bookingGuests.bookingId))
    .where(and(isNotNull(bookingGuests.passportImageR2Key), inArray(bookings.status, ["confirmed", "pending_payment"]), sql`${bookings.checkOut} >= ${registryCutoff()}`));
  const unneeded = await db
    .select({ id: bookingGuests.id, key: bookingGuests.passportImageR2Key })
    .from(bookingGuests)
    .innerJoin(bookings, eq(bookings.id, bookingGuests.bookingId))
    .where(
      and(
        isNotNull(bookingGuests.passportImageR2Key),
        or(lt(bookings.checkOut, registryCutoff()), and(NEVER_CONFIRMED, lt(bookings.createdAt, new Date(Date.now() - DAY_MS)))),
      ),
    );
  const kept = new Set((await inUse).map((r) => r.key));
  for (const { id, key } of unneeded) {
    if (kept.has(key) || (await remove(key!))) {
      await db.update(bookingGuests).set({ passportImageR2Key: null }).where(eq(bookingGuests.id, id));
    }
  }

  // 確定した予約の画像が一時置き場に残っていたら、予約ごとの場所へ移し直す
  const misplaced = await db
    .selectDistinct({ id: bookings.id, bookingCode: bookings.bookingCode })
    .from(bookingGuests)
    .innerJoin(bookings, eq(bookings.id, bookingGuests.bookingId))
    .where(and(eq(bookings.status, "confirmed"), like(bookingGuests.passportImageR2Key, `${PENDING_PASSPORT_PREFIX}%`)));
  for (const booking of misplaced) await filePassportImages(booking);

  // アップロードだけして手続きをやめた画像（一時置き場は日付ごとに分かれている）
  const referenced = new Set((await db.select({ key: bookingGuests.passportImageR2Key }).from(bookingGuests).where(isNotNull(bookingGuests.passportImageR2Key))).map((r) => r.key));
  const before = `${PENDING_PASSPORT_PREFIX}${addDays(todayInTokyo(), -1)}/`;
  for (const key of await listObjects("private", PENDING_PASSPORT_PREFIX)) {
    if (key < before && !referenced.has(key)) await remove(key);
  }
  return deleted;
}

const registryCutoff = () => addDays(todayInTokyo(), -REGISTRY_RETENTION_DAYS);

/** 保管期限（3年）を過ぎた宿泊者名簿の個人情報を消す（会計の記録に使う予約データは残す） */
async function anonymizeRegistry(): Promise<number> {
  const db = await getDb();
  const result = await db
    .update(bookingGuests)
    .set({ address: ANONYMIZED, occupation: ANONYMIZED, email: null, phone: null, passportNumber: null })
    .where(
      and(
        inArray(bookingGuests.bookingId, db.select({ id: bookings.id }).from(bookings).where(lt(bookings.checkOut, registryCutoff()))),
        ne(bookingGuests.address, ANONYMIZED),
      ),
    );
  return result.rowsAffected;
}

/** 成立しなかった手続きの個人情報を消す（宿泊していないため、名簿として残す理由がない）。戻り値は手続きの件数 */
async function forgetUnfinished(): Promise<number> {
  const db = await getDb();
  const old = db
    .select({ id: bookings.id })
    .from(bookings)
    // 画像の削除がまだの人は、消し終わるまで残す
    .where(and(NEVER_CONFIRMED, isNull(bookings.refundPendingSince), lt(bookings.createdAt, new Date(Date.now() - UNFINISHED_RETENTION_DAYS * DAY_MS))));
  await db.delete(bookingGuests).where(and(inArray(bookingGuests.bookingId, old), isNull(bookingGuests.passportImageR2Key)));
  const result = await db
    .update(bookings)
    .set({ guestName: ANONYMIZED, guestEmail: "", guestPhone: null, specialRequests: null, clientKey: null })
    .where(and(inArray(bookings.id, old), isNull(bookings.paidAt), ne(bookings.guestName, ANONYMIZED)));
  return result.rowsAffected;
}

export type MaintenanceResult = {
  released: number;
  cancelledIntents: number;
  /** まだ返金できていない、成立しなかった予約 */
  pendingRefunds: number;
  deletedImages: number;
  anonymizedGuests: number;
  forgotten: number;
  /** 失敗した作業（次の回にやり直す） */
  failures: string[];
};

/** 定期処理（1日1回と、管理画面の「メンテナンス実行」）。1つの作業が失敗しても、残りは続ける */
export async function runMaintenance(): Promise<MaintenanceResult> {
  const failures: string[] = [];
  const step = async <T>(name: string, work: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      console.error(`[maintenance] ${name}`, (error as Error).message);
      failures.push(name);
      return fallback;
    }
  };
  const released = await step("期限切れの手続きの解放", releaseExpiredHolds, 0);
  await step("止まっている手続きの再開", () => resumePendingPayments({ force: true }), undefined);
  const cancelledIntents = await step("支払われなかった決済の取消", () => closeAbandonedPayments(200), 0);
  const deletedImages = await step("旅券画像の削除", removePassportImages, 0);
  const anonymizedGuests = await step("名簿の匿名化", anonymizeRegistry, 0);
  const forgotten = await step("成立しなかった手続きの個人情報の削除", forgetUnfinished, 0);
  await step("古い記録の整理", clearOldLimits, undefined);
  const pendingRefunds = await step("返金の確認", countPendingRefunds, 0);

  if (released || cancelledIntents || pendingRefunds || deletedImages || anonymizedGuests || forgotten || failures.length) {
    const parts = [
      `仮押さえの解放 ${released}件`,
      `支払われなかった決済の取消 ${cancelledIntents}件`,
      `返金待ち ${pendingRefunds}件`,
      `旅券画像の削除 ${deletedImages}件`,
      `名簿の匿名化 ${anonymizedGuests}名`,
      `成立しなかった手続きの個人情報の削除 ${forgotten}件`,
      ...(failures.length ? [`失敗：${failures.join("、")}`] : []),
    ];
    await writeSyncLog({
      propertyId: null,
      provider: "system",
      syncType: "maintenance",
      status: failures.length ? "error" : pendingRefunds ? "warning" : "success",
      message: parts.join(" / "),
    });
  }
  return { released, cancelledIntents, pendingRefunds, deletedImages, anonymizedGuests, forgotten, failures };
}

async function countPendingRefunds(): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ n: count() }).from(bookings).where(isNotNull(bookings.refundPendingSince));
  return row.n;
}
