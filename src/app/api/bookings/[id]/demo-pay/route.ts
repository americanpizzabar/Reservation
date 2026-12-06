import { after } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, rateLimit, readJson } from "@/lib/api";
import { runPostConfirmation } from "@/lib/booking/post-confirm";
import { confirmBookingPayment, getBookingById } from "@/lib/booking/service";
import { isDemoPaymentAllowed } from "@/lib/env";
import { safeEqual } from "@/lib/ids";

const schema = z.object({ token: z.string().min(1).max(200) });

/**
 * POST /api/bookings/[id]/demo-pay
 * デモ決済（Stripe 未設定のサンドボックス環境のみ）。実際の請求は発生しません。
 */
export async function POST(request: Request, ctx: RouteContext<"/api/bookings/[id]/demo-pay">) {
  if (!isDemoPaymentAllowed()) return jsonError("forbidden", "デモ決済は無効です", 403);
  const limited = rateLimit(request, "demo-pay", 20, 60_000);
  if (limited) return limited;
  const { id } = await ctx.params;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  try {
    const booking = await getBookingById(id);
    if (!booking || !safeEqual(booking.accessToken, input.token) || booking.paymentMethod !== "demo") {
      return jsonError("not_found", "予約が見つかりません", 404);
    }
    const outcome = await confirmBookingPayment(id, { method: "demo" });
    if (outcome.status === "confirmed") after(() => runPostConfirmation(id));
    const state =
      outcome.status === "confirmed" || outcome.status === "already_confirmed"
        ? "confirmed"
        : outcome.status === "conflict"
          ? "conflict"
          : "cancelled";
    return Response.json({ state, bookingCode: outcome.booking.bookingCode });
  } catch (error) {
    return handleApiError(error, "demo-pay");
  }
}
