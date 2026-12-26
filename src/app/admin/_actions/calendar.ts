"use server";

import { and, eq, gte, lte } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { dailyInventoryRates, properties } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { requireAdmin } from "@/lib/auth";
import { ensureInventoryRows } from "@/lib/booking/service";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { diffDays, eachDay, isISODate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { refreshPublicPages } from "@/lib/public-pages";

const schema = z.object({
  propertyId: z.string().min(1).max(64),
  from: z.string().refine(isISODate),
  to: z.string().refine(isISODate),
  op: z.enum(["override", "clearOverride", "block", "unblock", "minNights", "clearMinNights"]),
  price: z.string().optional(),
  minNights: z.string().optional(),
});

const OP_LABEL = {
  override: "料金上書き",
  clearOverride: "料金上書き解除",
  block: "オーナーブロック",
  unblock: "ブロック解除",
  minNights: "最低泊数設定（手動）",
  clearMinNights: "最低泊数の手動設定を解除",
} as const;

/** 管理カレンダー：日付範囲（両端を含む）に料金上書き・ブロック・最低泊数を設定 */
export async function updateCalendarAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const parsed = schema.safeParse(Object.fromEntries(["propertyId", "from", "to", "op", "price", "minNights"].map((k) => [k, formData.get(k) ?? undefined])));
  if (!parsed.success) return fail("入力内容を確認してください");
  const { propertyId, op } = parsed.data;
  const from = parsed.data.from <= parsed.data.to ? parsed.data.from : parsed.data.to;
  const to = parsed.data.from <= parsed.data.to ? parsed.data.to : parsed.data.from;
  if (diffDays(from, to) > 400) return fail("一度に設定できるのは400日までです");

  let patch: Partial<typeof dailyInventoryRates.$inferInsert>;
  let detail = "";
  switch (op) {
    case "override": {
      const price = Number(parsed.data.price);
      if (!Number.isInteger(price) || price < 1000 || price > 10_000_000) return fail("上書き料金は1,000〜10,000,000円の整数で入力してください");
      patch = { overridePrice: price };
      detail = formatJPY(price);
      break;
    }
    case "clearOverride":
      patch = { overridePrice: null };
      break;
    case "block":
      patch = { ownerBlocked: true };
      break;
    case "unblock":
      patch = { ownerBlocked: false };
      break;
    case "minNights": {
      const n = Number(parsed.data.minNights);
      if (!Number.isInteger(n) || n < 1 || n > 30) return fail("最低泊数は1〜30で入力してください");
      // 同期値（min_nights）とは別の列に保存し、Airbnb 同期で上書きされないようにする
      patch = { minNightsOverride: n };
      detail = `${n}泊`;
      break;
    }
    case "clearMinNights":
      patch = { minNightsOverride: null };
      break;
  }

  const db = await getDb();
  const [property] = await db.select({ id: properties.id, name: properties.name }).from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!property) return fail("物件が見つかりません");
  const days = eachDay(from, to);
  await ensureInventoryRows(propertyId, days);
  await db
    .update(dailyInventoryRates)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(dailyInventoryRates.propertyId, propertyId), gte(dailyInventoryRates.date, from), lte(dailyInventoryRates.date, to)));
  await writeSyncLog({
    propertyId,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `${OP_LABEL[op]}: ${property.name} ${from}〜${to}${detail ? ` ${detail}` : ""}（${session.user.email}）`,
  });
  refreshPublicPages();
  refresh();
  return ok(`${from} 〜 ${to}（${days.length}日）に「${OP_LABEL[op]}${detail ? ` ${detail}` : ""}」を適用しました`);
}
