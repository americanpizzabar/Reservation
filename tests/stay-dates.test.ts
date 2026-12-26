import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isoDateSchema, stayRequestSchema } from "@/lib/api";
import { createCheckout, quoteStay, type CheckoutInput } from "@/lib/booking/service";
import * as channel from "@/lib/channel-sync/service";
import { addDays, todayInTokyo } from "@/lib/dates";
import { MAX_STAY_NIGHTS } from "@/lib/pricing";
import { openTestSite, type TestSite } from "./helpers/site";

let site: TestSite;
beforeAll(async () => {
  site = await openTestSite();
});
afterAll(() => site.close());

const today = todayInTokyo();
const day = (n: number) => addDays(today, n);
const quote = (checkIn: string, checkOut: string, adults = 2) =>
  quoteStay({ property: site.property, checkIn, checkOut, adults, children: 0, purpose: "stay", addons: [] });

describe("dates sent to the booking API", () => {
  it.each(["2027-01-00", "2026-12-32", "2027-02-29", "2027-02-31", "2027-13-01", "2027-00-10", "0050-01-01", "2027-1-5", "", "tomorrow"])(
    "refuses %s because no such day exists",
    (value) => {
      expect(isoDateSchema.safeParse(value).success).toBe(false);
      expect(stayRequestSchema.safeParse({ slug: "lumina-fuji", checkIn: value, checkOut: "2027-03-02", adults: 2 }).success).toBe(false);
    },
  );

  it.each(["2027-01-01", "2028-02-29", "2026-12-31"])("accepts %s", (value) => {
    expect(isoDateSchema.safeParse(value).success).toBe(true);
  });
});

describe("quotes", () => {
  it("still prices a one-night stay", async () => {
    const { breakdown, error } = await quote(day(20), day(21));
    expect(error).toBeNull();
    expect(breakdown.nightsCount).toBe(1);
    expect(breakdown.grandTotal).toBeGreaterThan(0);
  });

  it("answers an absurdly long stay without working out every night", async () => {
    const started = Date.now();
    const { breakdown, error } = await quote(day(20), "9999-12-31");
    expect(error).toEqual({ code: "too_long", maxNights: MAX_STAY_NIGHTS });
    expect(breakdown.nights).toHaveLength(0);
    expect(breakdown.grandTotal).toBe(0);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("never prices days that do not exist, even if a caller passes them on", async () => {
    await site.setDays({ [day(30)]: { overridePrice: 300_000 } });
    for (const checkIn of ["2027-01-00", "2027-02-31"]) {
      const { breakdown, error } = await quote(checkIn, day(31));
      expect(error).toEqual({ code: "invalid_dates" });
      expect(breakdown.grandTotal).toBe(0);
    }
  });
});

describe("checkout", () => {
  const guest = { fullName: "Test Guest", email: "guest@example.com", phone: "09000000000", address: "Tokyo", occupation: "Office", nationality: "JP", hasJapaneseAddress: true };
  const input = (over: Partial<CheckoutInput>): CheckoutInput => ({
    property: site.property,
    checkIn: day(20),
    checkOut: day(21),
    adults: 1,
    children: 0,
    purpose: "stay",
    addons: [],
    locale: "en",
    guests: [guest],
    ...over,
  });

  it("refuses impossible requests before asking other booking sites or touching the calendar", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_x";
    const verify = vi.spyOn(channel, "verifyBeforeCheckout");
    try {
      await expect(createCheckout(input({ checkOut: "9999-12-31" }))).rejects.toMatchObject({ code: "too_long" });
      await expect(createCheckout(input({ checkIn: day(-1) }))).rejects.toMatchObject({ code: "past_date" });
      await expect(createCheckout(input({ checkIn: day(400), checkOut: day(401) }))).rejects.toMatchObject({ code: "too_far" });
      await expect(createCheckout(input({ checkOut: day(20) }))).rejects.toMatchObject({ code: "invalid_dates" });
      const many = site.property.maxGuests + 1;
      await expect(createCheckout(input({ adults: many, guests: Array.from({ length: many }, () => guest) }))).rejects.toMatchObject({ code: "max_guests" });
      expect(verify).not.toHaveBeenCalled();
    } finally {
      verify.mockRestore();
      delete process.env.STRIPE_SECRET_KEY;
      delete process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    }
  });
});
