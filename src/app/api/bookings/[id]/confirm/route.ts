import { after } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, rateLimit, readJson } from "@/lib/api";
import { finalizeStripePayment } from "@/lib/booking/payment";
import { runPostConfirmation } from "@/lib/booking/post-confirm";
import { getBookingById } from "@/lib/booking/service";
import { safeEqual } from "@/lib/ids";

const schema = z.object({ token: z.string().min(1).max(200), paymentIntentId: z.string().max(100).optional() });

/**
 * POST /api/bookings/[id]/confirm
 * クライアント側で決済完了後に呼び出し、Stripe に照会して予約を確定（Webhook 遅延時の保険）
 */
export async function POST(request: Request, ctx: RouteContext<"/api/bookings/[id]/confirm">) {
  const limited = rateLimit(request, "confirm", 30, 60_000);
  if (limited) return limited;
  const { id } = await ctx.params;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  try {
    const booking = await getBookingById(id);
    if (!booking || !safeEqual(booking.accessToken, input.token)) return jsonError("not_found", "予約が見つかりません", 404);
    const result = await finalizeStripePayment(id, input.paymentIntentId);
    if (!result) return jsonError("not_found", "予約が見つかりません", 404);
    if (result.newlyConfirmed) after(() => runPostConfirmation(id));
    return Response.json({ state: result.state, bookingCode: result.booking.bookingCode });
  } catch (error) {
    return handleApiError(error, "confirm");
  }
}
