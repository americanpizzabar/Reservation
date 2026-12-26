import { requireAdminApi } from "@/lib/auth";
import { getBookingById, isReceiptAvailable } from "@/lib/booking/service";
import { getPropertyById } from "@/lib/properties";
import { renderReceiptPdf } from "@/lib/receipt";

/** GET /api/admin/bookings/[id]/receipt — 管理画面からの領収書PDF出力 */
export async function GET(_request: Request, ctx: RouteContext<"/api/admin/bookings/[id]/receipt">) {
  const unauthorized = await requireAdminApi();
  if (unauthorized) return unauthorized;
  const { id } = await ctx.params;
  const booking = await getBookingById(id);
  if (!booking || !isReceiptAvailable(booking)) return new Response("Not found", { status: 404 });
  const property = await getPropertyById(booking.propertyId);
  if (!property) return new Response("Not found", { status: 404 });
  const pdf = await renderReceiptPdf(booking, property);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="receipt-${booking.bookingCode}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
