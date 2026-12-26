"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { properties } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { requireAdmin } from "@/lib/auth";
import { runMaintenance } from "@/lib/booking/maintenance";
import { syncAllProperties, syncProperty } from "@/lib/channel-sync/service";
import { refreshPublicPages } from "@/lib/public-pages";

const LABEL: Record<string, string> = { rates: "空室・料金", ical: "iCal" };

export async function syncNowAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const target = String(formData.get("propertyId") ?? "all");
  const typesRaw = String(formData.get("types") ?? "rates,ical");
  const types = typesRaw.split(",").filter((t): t is "rates" | "ical" => t === "rates" || t === "ical");
  if (types.length === 0) return fail("同期種別が不正です");
  try {
    if (target === "all") {
      const results = await syncAllProperties({ types });
      const failed = results.flatMap((r) => Object.entries(r.results).filter(([, v]) => !v.ok).map(([k, v]) => `${r.name} ${LABEL[k]}: ${v.message}`));
      refreshPublicPages();
      refresh();
      return failed.length ? fail(`一部失敗しました — ${failed.join(" / ")}`) : ok(`全${results.length}物件の同期が完了しました`);
    }
    const db = await getDb();
    const [property] = await db.select().from(properties).where(eq(properties.id, target)).limit(1);
    if (!property) return fail("物件が見つかりません");
    const results = await syncProperty(property, types);
    const lines = Object.entries(results).map(([k, v]) => `${LABEL[k]}: ${v.message}`);
    refreshPublicPages();
    refresh();
    return Object.values(results).every((r) => r.ok) ? ok(lines.join(" / ")) : fail(lines.join(" / "));
  } catch (error) {
    console.error("[admin] sync failed", error);
    return fail(`同期に失敗しました：${(error as Error).message}`);
  }
}

export async function runMaintenanceAction(_prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  const r = await runMaintenance();
  refresh();
  const summary = `仮押さえの解放 ${r.released}件 / 支払われなかった決済の取消 ${r.cancelledIntents}件 / 画像の削除 ${r.deletedImages}件 / 名簿の匿名化 ${r.anonymizedGuests}名`;
  if (r.failures.length) return fail(`一部の作業に失敗しました（${r.failures.join("、")}）。時間をおいてもう一度お試しください — ${summary}`);
  return r.pendingRefunds ? fail(`まだ返金できていない予約が ${r.pendingRefunds}件あります。「予約」で内容を確かめてください — ${summary}`) : ok(summary);
}
