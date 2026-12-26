import "server-only";
import { lt, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { rateLimits } from "@/db/schema";

/**
 * 回数の制限と、間隔をあけて行う処理の目印。
 * Vercel では複数のサーバーが同時に動き、入れ替わりもするため、データベースに置いて合計で数える。
 */

/** 1回使ったことを数え、期間内の回数を返す（1つの文で行うため、同時に呼ばれても数え漏れない） */
export async function countUse(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }> {
  const db = await getDb();
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);
  const over = lte(rateLimits.resetAt, now);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${over} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${over} then ${resetAt.getTime()} else ${rateLimits.resetAt} end`,
      },
    })
    .returning();
  return row;
}

/** 前回から ms 以上たっていれば true（同時に呼ばれても、true になるのは1つだけ） */
export async function claimInterval(key: string, ms: number): Promise<boolean> {
  const db = await getDb();
  const now = new Date();
  const next = { count: 1, resetAt: new Date(now.getTime() + ms) };
  const claim = await db
    .insert(rateLimits)
    .values({ key, ...next })
    .onConflictDoUpdate({ target: rateLimits.key, set: next, setWhere: lte(rateLimits.resetAt, now) });
  return claim.rowsAffected > 0;
}

/** 期間を過ぎた記録を消す（定期処理） */
export async function clearOldLimits(): Promise<void> {
  const db = await getDb();
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, new Date(Date.now() - 86_400_000)));
}
