import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type Stripe from "stripe";
import { getDb } from "@/db/client";
import { bookings, type Property } from "@/db/schema";
import { refreshIfStale } from "@/lib/channel-sync/service";
import { isEmailEnabled } from "@/lib/env";
import { claimInterval } from "@/lib/limits";
import { getStripe } from "@/lib/stripe";
import { resumePayment } from "./payment";
import { MAIL_RETRY_MS } from "./post-confirm";
import { CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON } from "./service";

/**
 * 止まっている処理の再開と、古くなった空室・料金の更新。
 * 空室カレンダーが開かれたとき（応答を返した後）に行い、1日1回の定期処理を待たずに片付ける。
 */

/** やり直しの間隔：止まってからの時間の4分の1（30秒〜1時間）。長く続く失敗で、外部のサービスを呼び続けないようにする */
const retryInterval = (since: Date) => Math.min(3600_000, Math.max(30_000, (Date.now() - since.getTime()) / 4));

/**
 * 途中で止まっている処理を再開する（同期・定期処理・カレンダーの閲覧時に呼ばれる）。
 *  - Beds24 への登録を始めたまま、確定していない予約
 *  - 成立しなかったのに、返金が終わっていない予約
 *  - 確定・不成立のメールを送れていない予約（48時間以内）
 * force: 間隔をあけずに、すぐ試す（管理画面の「メンテナンス実行」）
 */
export async function resumePendingPayments(opts: { force?: boolean } = {}): Promise<void> {
  const db = await getDb();
  const now = new Date();
  const recent = new Date(now.getTime() - MAIL_RETRY_MS);
  const stuck = await db
    .select()
    .from(bookings)
    .where(
      and(
        or(
          and(eq(bookings.status, "pending_payment"), isNotNull(bookings.channelPushAttemptedAt)),
          isNotNull(bookings.refundPendingSince),
          and(
            eq(bookings.status, "confirmed"),
            gt(bookings.paidAt, recent),
            or(
              eq(bookings.channelPushStatus, "pending"),
              isEmailEnabled() ? or(isNull(bookings.confirmationEmailSentAt), isNull(bookings.ownerNotifiedAt)) : undefined,
            ),
          ),
          and(
            eq(bookings.status, "cancelled"),
            inArray(bookings.cancellationReason, [CONFLICT_CANCELLATION_REASON, CONFLICT_RELEASED_REASON, NOT_COMPLETED_REASON]),
            gt(bookings.cancelledAt, recent),
            isNull(bookings.notCompletedEmailSentAt),
          ),
        ),
        or(isNull(bookings.finalizeLeaseUntil), lt(bookings.finalizeLeaseUntil, now)),
      ),
    )
    // 試すたびに更新時刻が進むため、直らない予約があっても、ほかの予約が後回しにならない
    .orderBy(asc(bookings.updatedAt))
    .limit(20);
  for (const b of stuck) {
    const since = b.refundPendingSince ?? b.cancelledAt ?? b.paidAt ?? b.channelPushAttemptedAt ?? b.createdAt;
    if (opts.force || (await claimInterval(`resume/${b.id}`, retryInterval(since)))) await resumePayment(b.id);
  }
}

/** 支払いを待つのをやめるまでの時間（仮押さえの期限が過ぎてから。本人確認の途中の人を止めないため） */
const PAYMENT_GRACE_MS = 30 * 60_000;
/** まだ支払われておらず、取り消せる状態 */
const UNPAID_STATUSES: Stripe.PaymentIntent.Status[] = ["requires_payment_method", "requires_confirmation", "requires_action"];

/**
 * 支払われないまま期限が過ぎた手続きを閉じる：あとから支払えないよう Stripe 側も取り消す。
 * 支払いが済んでいたのに知らせが届いていなかった場合は、確定（または返金）まで進める。
 * 済んだ手続きは hold_expires_at を空にして、次からは調べない。戻り値は取り消した件数。
 */
export async function closeAbandonedPayments(limit: number): Promise<number> {
  const stripe = getStripe();
  if (!stripe) return 0;
  const db = await getDb();
  const open = await db
    .select({ id: bookings.id, intentId: bookings.stripePaymentIntentId })
    .from(bookings)
    .where(
      and(
        inArray(bookings.status, ["expired", "cancelled"]),
        eq(bookings.paymentStatus, "unpaid"),
        isNotNull(bookings.stripePaymentIntentId),
        lt(bookings.holdExpiresAt, new Date(Date.now() - PAYMENT_GRACE_MS)),
      ),
    )
    .orderBy(asc(bookings.updatedAt))
    .limit(limit);
  let cancelled = 0;
  const close = async ({ id, intentId }: (typeof open)[number]) => {
    try {
      const { status } = await stripe.paymentIntents.retrieve(intentId!);
      if (status === "succeeded" || status === "requires_capture") {
        await resumePayment(id);
        return;
      }
      if (UNPAID_STATUSES.includes(status)) {
        await stripe.paymentIntents.cancel(intentId!);
        cancelled++;
      } else if (status !== "canceled") return;
      await db.update(bookings).set({ holdExpiresAt: null }).where(and(eq(bookings.id, id), eq(bookings.paymentStatus, "unpaid")));
    } catch (error) {
      console.error("[payment] could not close", id, (error as Error).message);
      // 次は後回しにする
      await db.update(bookings).set({ updatedAt: new Date() }).where(eq(bookings.id, id));
    }
  };
  for (let i = 0; i < open.length; i += 10) await Promise.all(open.slice(i, i + 10).map(close));
  return cancelled;
}

/** 空室カレンダーの閲覧時などに行う。公開ページを作り直す必要があれば true */
export async function runUpkeep(property: Property): Promise<boolean> {
  try {
    await resumePendingPayments();
    await closeAbandonedPayments(5);
  } catch (error) {
    console.error("[upkeep] failed", (error as Error).message);
  }
  return refreshIfStale(property);
}
