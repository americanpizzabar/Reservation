import { describe, expect, it } from "vitest";
import { MockChannelAdapter, mockAirbnbBookedNights } from "@/lib/channel-sync/mock";
import { addDays, eachDay } from "@/lib/dates";

const ID = "mock:52000:22000";

describe("mock channel (demo data)", () => {
  it("returns the same booked nights regardless of the queried range", () => {
    const wide = mockAirbnbBookedNights(ID, "2026-11-01", "2027-12-31");
    for (const from of ["2026-12-09", "2027-01-03", "2027-03-17", "2027-08-11"]) {
      const to = addDays(from, 45);
      const narrow = mockAirbnbBookedNights(ID, from, to);
      const expected = eachDay(from, to).filter((d) => wide.has(d));
      expect([...narrow].sort()).toEqual(expected);
    }
  });

  it("agrees with the live verification for every one-night stay", async () => {
    const adapter = new MockChannelAdapter();
    const from = "2027-01-01";
    const to = "2027-04-30";
    const calendar = await adapter.fetchDailyRatesAndAvailability(ID, from, to);
    for (const day of calendar.days) {
      const quote = await adapter.verifyRealTimeQuote(ID, day.date, addDays(day.date, 1));
      expect(quote.available).toBe(day.available);
    }
  });

  it("does not invent minimum-night rules", async () => {
    const adapter = new MockChannelAdapter();
    const calendar = await adapter.fetchDailyRatesAndAvailability(ID, "2026-12-26", "2027-01-05");
    expect(calendar.days.every((d) => d.minNights === null)).toBe(true);
  });
});
