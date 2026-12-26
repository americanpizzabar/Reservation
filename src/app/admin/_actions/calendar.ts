"use server";

import { and, eq, gte, lte } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { dailyInventoryRates, properties } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { requireAdmin } from "@/lib/auth";
import { setBeds24Blackout } from "@/lib/beds24/sync";
import { ensureInventoryRows } from "@/lib/booking/service";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { ChannelSyncError } from "@/lib/channel-sync/types";
import { diffDays, eachDay, isISODate, todayInTokyo } from "@/lib/dates";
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
  const [property] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!property) return fail("物件が見つかりません");
  const days = eachDay(from, to);
  const viaBeds24 = property.syncProvider === "beds24" && (op === "block" || op === "unblock");
  if (viaBeds24) {
    // 休止日は Beds24 に設定する（Airbnb などにも反映される）。失敗したら、サイト側も変えない
    const upcoming = days.filter((d) => d >= todayInTokyo());
    if (upcoming.length === 0) return fail("今日以降の日付を選んでください");
    try {
      await setBeds24Blackout(property, upcoming, op === "block");
    } catch (error) {
      if (error instanceof ChannelSyncError) return fail(`Beds24 に反映できなかったため、変更していません：${error.message}`);
      throw error;
    }
    // 連携前にサイトだけで設定したブロックも、解除のときに外す
    patch = { ownerBlocked: false };
    detail = "Beds24 に反映";
  }
  await ensureInventoryRows(propertyId, days);
  await db
    .update(dailyInventoryRates)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(dailyInventoryRates.propertyId, propertyId), gte(dailyInventoryRates.date, from), lte(dailyInventoryRates.date, to)));
  const label = viaBeds24 ? (op === "block" ? "休止日の設定" : "休止日の解除") : OP_LABEL[op];
  await writeSyncLog({
    propertyId,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `${label}: ${property.name} ${from}〜${to}${detail ? ` ${detail}` : ""}（${session.user.email}）`,
  });
  refreshPublicPages();
  refresh();
  const period = `${from === to ? from : `${from} 〜 ${to}`}（${days.length}日）`;
  if (viaBeds24) return ok(op === "block" ? `${period}を休止日にし、Beds24 に反映しました` : `${period}の休止を解除し、Beds24 に反映しました`);
  return ok(`${period}に「${label}${detail ? ` ${detail}` : ""}」を適用しました`);
}
