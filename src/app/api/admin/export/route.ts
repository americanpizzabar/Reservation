import { and, asc, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { bookings, properties } from "@/db/schema";
import { freeeCsv, standardCsv } from "@/lib/accounting";
import { requireAdminApi } from "@/lib/auth";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { addDays, firstOfMonth, isISODate, lastOfMonth, todayInTokyo } from "@/lib/dates";
import { getPaymentFinancials } from "@/lib/stripe";

export const maxDuration = 60;

/**
 * GET /api/admin/export?from=YYYY-MM-DD&to=YYYY-MM-DD&basis=checkin|paid&format=standard|freee&property=ID
 * 会計用CSV（UTF-8 BOM付き）
 */
export async function GET(request: NextRequest) {
  const unauthorized = await requireAdminApi();
  if (unauthorized) return unauthorized;

  const sp = request.nextUrl.searchParams;
  const today = todayInTokyo();
  const from = isISODate(sp.get("from")) ? sp.get("from")! : firstOfMonth(today);
  const to = isISODate(sp.get("to")) ? sp.get("to")! : lastOfMonth(today);
  const basis = sp.get("basis") === "paid" ? "paid" : "checkin";
  const format = sp.get("format") === "freee" ? "freee" : "standard";
  const propertyId = sp.get("property");
  const includeUnpaid = sp.get("includeUnpaid") === "1";

  const db = await getDb();
  const conditions = [
    includeUnpaid ? inArray(bookings.status, ["confirmed", "cancelled", "pending_payment"]) : isNotNull(bookings.paidAt),
    basis === "paid"
      ? and(gte(bookings.paidAt, new Date(`${from}T00:00:00+09:00`)), lte(bookings.paidAt, new Date(`${addDays(to, 1)}T00:00:00+09:00`)))
      : and(gte(bookings.checkIn, from), lte(bookings.checkIn, to)),
    ...(propertyId ? [eq(bookings.propertyId, propertyId)] : []),
  ];
  const list = await db.select().from(bookings).where(and(...conditions)).orderBy(asc(bookings.checkIn), asc(bookings.bookingCode));

  // 手数料が未取得の Stripe 決済を補完（最大20件）
  const missing = list.filter((b) => b.paymentMethod === "stripe" && b.paidAt && b.stripeFee == null && b.stripePaymentIntentId).slice(0, 20);
  for (const b of missing) {
    try {
      const f = await getPaymentFinancials(b.stripePaymentIntentId!);
      if (f.fee != null) {
        b.stripeFee = f.fee;
        b.netAmount = (f.net ?? b.grandTotal - f.fee) - b.refundAmount;
        await db
          .update(bookings)
          .set({ stripeFee: b.stripeFee, netAmount: b.netAmount })
          .where(and(eq(bookings.id, b.id), isNull(bookings.stripeFee)));
      }
    } catch (error) {
      console.warn("[export] fee lookup failed", b.bookingCode, (error as Error).message);
    }
  }

  const props = await db.select().from(properties);
  const byId = new Map(props.map((p) => [p.id, p]));
  const rows = list.map((booking) => ({ booking, property: byId.get(booking.propertyId) }));
  const csv = format === "freee" ? freeeCsv(rows) : standardCsv(rows);

  await writeSyncLog({
    propertyId: propertyId ?? null,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `会計CSVを出力（${format} / ${basis} ${from}〜${to} / ${rows.length}件）`,
  });

  const filename = `lumina-${format}-${basis}-${from}_${to}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
