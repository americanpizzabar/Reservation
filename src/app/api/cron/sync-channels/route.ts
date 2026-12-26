import { jsonError } from "@/lib/api";
import { runMaintenance } from "@/lib/booking/maintenance";
import { refreshIfStale, syncAllProperties } from "@/lib/channel-sync/service";
import { env, isDemoMode } from "@/lib/env";
import { safeEqual } from "@/lib/ids";
import { getSiteProperty } from "@/lib/properties";
import { refreshPublicPages } from "@/lib/public-pages";

/**
 * GET|POST /api/cron/sync-channels
 * Vercel Cron（Authorization: Bearer $CRON_SECRET）または外部スケジューラから実行。
 * CRON_SECRET がない本番では、呼び出し元を確かめられないため、だれでも開ける空室カレンダーと同じ範囲（古くなった空室と料金の更新）だけを行う。
 * Turso の無料プランは10日間アクセスがないとデータベースが休止するため、その場合も毎日1回は読み取る。
 *   ?types=rates,ical  同期種別の限定（省略時は両方）
 *   ?stale=1           前回同期から一定時間（iCal 15分 / 価格 6時間 / Beds24 10分）経過した物件のみ
 */
async function handle(request: Request) {
  const secret = env.cronSecret;
  if (secret) {
    if (!safeEqual(request.headers.get("authorization"), `Bearer ${secret}`)) {
      return jsonError("unauthorized", "unauthorized", 401);
    }
  } else if (!isDemoMode()) {
    const property = await getSiteProperty();
    if (property && (await refreshIfStale(property))) refreshPublicPages();
    const limited = "CRON_SECRET が未設定のため、古くなった空室と料金の更新だけを行いました";
    console.warn(`[cron] ${limited}`);
    return Response.json({ ok: true, limited });
  }

  const url = new URL(request.url);
  const typesParam = url.searchParams.get("types");
  const types = typesParam
    ? typesParam.split(",").filter((t): t is "rates" | "ical" => t === "rates" || t === "ical")
    : undefined;
  const started = Date.now();
  const maintenance = await runMaintenance();
  const results = await syncAllProperties({ types, onlyStale: url.searchParams.get("stale") === "1" });
  refreshPublicPages();
  const durationMs = Date.now() - started;
  console.log(`[cron] 定期処理を行いました（${durationMs}ms）`);
  return Response.json({ ok: true, durationMs, maintenance, results });
}

export { handle as GET, handle as POST };
