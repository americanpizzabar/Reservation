import { eq } from "drizzle-orm";
import { bookings, dailyInventoryRates, type Booking } from "@/db/schema";
import { createCheckout, type CheckoutResult } from "@/lib/booking/service";
import { eachNight } from "@/lib/dates";
import type { TestSite } from "./site";

/** テスト用の予約の手続き（大人2名） */
export function checkoutInput(site: TestSite, checkIn: string, checkOut: string) {
  const guest = { address: "1-1 Marunouchi, Tokyo", occupation: "Architect", nationality: "JP", hasJapaneseAddress: true };
  return {
    property: site.property,
    checkIn,
    checkOut,
    adults: 2,
    children: 0,
    purpose: "stay" as const,
    addons: [],
    locale: "en" as const,
    guests: [
      { fullName: "Alex Morgan", email: "guest@example.com", phone: "090-0000-0000", ...guest },
      { fullName: "Sam Morgan", ...guest },
    ],
  };
}

export const checkout = (site: TestSite, checkIn: string, checkOut: string): Promise<CheckoutResult> =>
  createCheckout(checkoutInput(site, checkIn, checkOut));

export async function readBooking(site: TestSite, id: string): Promise<Booking> {
  const [row] = await site.db.select().from(bookings).where(eq(bookings.id, id));
  return row;
}

/** 日ごとの「どの予約のものか」（予約なしは null） */
export async function nightsOf(site: TestSite, checkIn: string, checkOut: string): Promise<(string | null)[]> {
  const rows = await site.db.select().from(dailyInventoryRates);
  const byDate = new Map(rows.map((r) => [r.date, r.bookingId]));
  return eachNight(checkIn, checkOut).map((d) => byDate.get(d) ?? null);
}
