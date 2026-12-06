import type { NextRequest } from "next/server";
import { getBookingForGuest } from "@/lib/booking/service";
import { getPropertyById } from "@/lib/properties";
import { renderReceiptPdf } from "@/lib/receipt";
import { rateLimit } from "@/lib/api";

/**
 * GET /api/stays/[booking_code]/receipt?t=ACCESS_TOKEN
 * インボイス制度対応の領収書PDF（決済済みの予約のみ）
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/stays/[code]/receipt">) {
  const limited = rateLimit(request, "receipt", 30, 60_000);
  if (limited) return limited;
  const { code } = await ctx.params;
  const booking = await getBookingForGuest(code, request.nextUrl.searchParams.get("t"));
  if (!booking) return new Response("Not found", { status: 404 });
  if (!booking.paidAt || booking.grandTotal - booking.refundAmount <= 0) {
    return new Response("Receipt is not available for this reservation", { status: 409 });
  }
  const property = await getPropertyById(booking.propertyId);
  if (!property) return new Response("Not found", { status: 404 });
  const pdf = await renderReceiptPdf(booking, property);
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="receipt-${booking.bookingCode}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
