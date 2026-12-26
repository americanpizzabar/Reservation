import { jsonError } from "@/lib/api";
import { runMaintenance } from "@/lib/booking/maintenance";
import { syncAllProperties } from "@/lib/channel-sync/service";
import { env, isDemoMode } from "@/lib/env";
import { safeEqual } from "@/lib/ids";
import { refreshPublicPages } from "@/lib/public-pages";

/**
 * GET|POST /api/cron/sync-channels
 * Vercel Cron（Authorization: Bearer $CRON_SECRET）または外部スケジューラから実行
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
    return jsonError("not_configured", "CRON_SECRET を設定してください", 401);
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
  return Response.json({ ok: true, durationMs: Date.now() - started, maintenance, results });
}

export { handle as GET, handle as POST };
