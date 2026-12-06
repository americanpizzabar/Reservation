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
    const { breakdown, error } = await quoteStay({ ...input, property });
    // 旅券画像アップロード等、予約手続き中のみ許可する操作用の短期トークン
    const { token: quoteToken } = issueToken(`quote:${property.id}`, 60 * 60);
    return Response.json({
      ok: !error,
      error,
      breakdown,
      quoteToken,
      airbnbComparableTotal: breakdown.accommodationBaseTotal,
      directSavings: Math.max(0, breakdown.accommodationBaseTotal - breakdown.accommodationTotal),
    });
  } catch (error) {
    return handleApiError(error, "quote");
  }
}
