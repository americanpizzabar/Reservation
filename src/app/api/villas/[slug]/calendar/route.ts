import { after, type NextRequest } from "next/server";
import { jsonError, rateLimit } from "@/lib/api";
import { refreshIfStale } from "@/lib/channel-sync/service";
import { addDays, diffDays, isISODate, todayInTokyo } from "@/lib/dates";
import { BOOKING_WINDOW_DAYS } from "@/lib/pricing";
import { buildPublicCalendar, getPropertyBySlug } from "@/lib/properties";
import { refreshPublicPages } from "@/lib/public-pages";

/**
 * GET /api/villas/[slug]/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD
 * 日別の空室状況と算出済み料金（掛け率・上書き価格適用後）
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/villas/[slug]/calendar">) {
  const limited = rateLimit(request, "calendar", 240, 60_000);
  if (limited) return limited;
  const { slug } = await ctx.params;
  const property = await getPropertyBySlug(slug);
  if (!property) return jsonError("not_found", "物件が見つかりません", 404);

  const today = todayInTokyo();
  const fromParam = request.nextUrl.searchParams.get("from");
  const toParam = request.nextUrl.searchParams.get("to");
  const last = addDays(today, 2 * BOOKING_WINDOW_DAYS);
  const from = isISODate(fromParam) && fromParam >= addDays(today, -31) && fromParam <= last ? fromParam : today;
  let to = isISODate(toParam) ? toParam : addDays(from, 92);
  if (to < from) return jsonError("invalid_range", "期間指定が正しくありません");
  if (diffDays(from, to) > 400) to = addDays(from, 400);

  const days = await buildPublicCalendar(property, from, to);
  // Hobby プランの Cron（1日1回）を補完：古いキャッシュは応答後にバックグラウンド更新
  after(async () => {
    try {
      if (await refreshIfStale(property)) refreshPublicPages();
    } catch (error) {
      console.error("[calendar] refresh failed", error);
    }
  });

  return Response.json(
    { slug: property.slug, currency: "JPY", minNightsDefault: property.minNightsDefault, days },
    // 仮押さえ（決済手続き中）の確保・解放がすぐ反映されるよう、CDN キャッシュはごく短時間に留める
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10" } },
  );
}
