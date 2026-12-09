import { z } from "zod";
import { handleApiError, rateLimit, readJson } from "@/lib/api";
import { abandonPendingBooking } from "@/lib/booking/service";

const schema = z.object({ token: z.string().min(1).max(200) });

/**
 * POST /api/bookings/[id]/abandon
 * 決済画面から入力に戻ったときなど、未決済の予約手続きを取り消して日程の仮押さえを即時解放する。
 * （解放しないと、同じゲストが日程を選び直す際に自分の仮押さえで満室扱いになってしまう）
 */
export async function POST(request: Request, ctx: RouteContext<"/api/bookings/[id]/abandon">) {
  const limited = rateLimit(request, "abandon", 30, 10 * 60_000);
  if (limited) return limited;
  const { id } = await ctx.params;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  try {
    const released = await abandonPendingBooking(id, input.token);
    return Response.json({ released });
  } catch (error) {
    return handleApiError(error, "abandon");
  }
}
