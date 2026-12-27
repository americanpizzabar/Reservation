import { handleApiError, jsonError, rateLimit, readJson, stayRequestSchema } from "@/lib/api";
import { quoteStay } from "@/lib/booking/service";
import { getPropertyBySlug } from "@/lib/properties";
import { issueToken } from "@/lib/signing";

/**
 * POST /api/bookings/quote
 * 日程・人数・オプションから料金内訳を算出（在庫キャッシュに基づく。副作用なし）
 */
export async function POST(request: Request) {
  const limited = rateLimit(request, "quote", 120, 60_000);
  if (limited) return limited;
  const input = await readJson(request, stayRequestSchema);
  if (input instanceof Response) return input;
  try {
    const property = await getPropertyBySlug(input.slug);
    if (!property) return jsonError("not_found", "物件が見つかりません", 404);
    const { breakdown, error, stayTimes } = await quoteStay({ ...input, property });
    // 旅券画像のアップロードを、予約の手続き中だけに限るための目印。入力に時間がかかっても切れないよう長めにする
    const { token: quoteToken } = issueToken(`quote:${property.id}`, 6 * 60 * 60);
    return Response.json({
      ok: !error,
      error,
      breakdown,
      stayTimes,
      quoteToken,
      airbnbComparableTotal: breakdown.accommodationBaseTotal,
      directSavings: Math.max(0, breakdown.accommodationBaseTotal - breakdown.accommodationTotal),
    });
  } catch (error) {
    return handleApiError(error, "quote");
  }
}
