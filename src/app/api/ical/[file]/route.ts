import { and, eq, gte } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates } from "@/db/schema";
import { addDays, todayInTokyo } from "@/lib/dates";
import { buildIcal, nightsToRanges } from "@/lib/ical";
import { safeEqual } from "@/lib/ids";
import { getPropertyById } from "@/lib/properties";

/**
 * GET /api/ical/[property_id].ics?token=...
 * 自社サイト → Airbnb（iCal エクスポート）：自社予約とオーナーブロックを出力
 * Airbnb 由来の予約（iCal 取込分）は循環を防ぐため出力しない
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/ical/[file]">) {
  const { file } = await ctx.params;
  const propertyId = file.replace(/\.ics$/i, "");
  const token = request.nextUrl.searchParams.get("token");
  const property = await getPropertyById(propertyId);
  if (!property || !safeEqual(property.icalExportToken, token)) {
    return new Response("Not found", { status: 404 });
  }

  const db = await getDb();
  const from = addDays(todayInTokyo(), -30);
  const confirmed = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.propertyId, property.id), eq(bookings.status, "confirmed"), gte(bookings.checkOut, from)));
  const ownerBlocked = await db
    .select({ date: dailyInventoryRates.date })
    .from(dailyInventoryRates)
    .where(
      and(
        eq(dailyInventoryRates.propertyId, property.id),
        eq(dailyInventoryRates.ownerBlocked, true),
        gte(dailyInventoryRates.date, from),
      ),
    );

  const events = [
    ...confirmed.map((b) => ({
      uid: `${b.id}@lumina-direct`,
      start: b.checkIn,
      end: b.checkOut,
      summary: `Reserved (Direct ${b.bookingCode})`,
    })),
    ...nightsToRanges(ownerBlocked.map((r) => r.date)).map((r) => ({
      uid: `owner-${property.id}-${r.start}@lumina-direct`,
      start: r.start,
      end: r.end,
      summary: "Not available (Owner block)",
    })),
  ];

  const body = buildIcal({ calendarName: `${property.name} — Direct bookings`, events });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${property.slug}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
