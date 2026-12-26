import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finalizePayment } from "@/lib/booking/payment";
import { quoteStay } from "@/lib/booking/service";
import * as channels from "@/lib/channel-sync";
import * as sync from "@/lib/channel-sync/service";
import { addDays, firstCheckIn, todayInTokyo } from "@/lib/dates";
import { type CalendarDay, lowestNightlyPrice } from "@/lib/properties";
import { checkout, nightsOf, readBooking } from "./helpers/booking";
import { openTestSite, type TestSite } from "./helpers/site";
import { fakeStripe, type FakeStripe } from "./helpers/stripe";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mails = vi.hoisted(() => [] as { to: string | string[]; subject: string }[]);
vi.mock("@/lib/email/send", () => ({
  sendEmail: async (mail: { to: string | string[]; subject: string }) => {
    mails.push(mail);
    return true;
  },
}));

/** 予約の締め切り：宿泊日（チェックイン日）の前日 23:59（日本時間） */
let site: TestSite;
let pay: FakeStripe;
/** 日本時間で時計を合わせる */
const at = (time: string) => vi.setSystemTime(new Date(`${time}+09:00`));
const quote = async (checkIn: string, checkOut: string) =>
  (await quoteStay({ property: site.property, checkIn, checkOut, adults: 2, children: 0, purpose: "stay", addons: [] })).error;
const intentOf = async (id: string) => (await readBooking(site, id)).stripePaymentIntentId!;

async function calendar(from: string, to: string): Promise<CalendarDay[]> {
  const { GET } = await import("@/app/api/villas/[slug]/calendar/route");
  const res = await GET(new NextRequest(`http://localhost/api/villas/lumina-fuji/calendar?from=${from}&to=${to}`), { params: Promise.resolve({ slug: "lumina-fuji" }) });
  return ((await res.json()) as { days: CalendarDay[] }).days;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-30T12:00:00");
  mails.length = 0;
  site = await openTestSite();
  pay = fakeStripe();
  site.useStripe(pay.stripe);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  site.close();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("bookings close at the end of the day before check-in (Japan time)", () => {
  it("takes one night from tomorrow, but nothing for today", async () => {
    expect(await quote("2027-01-30", "2027-01-31")).toEqual({ code: "too_late" });
    expect(await quote("2027-01-30", "2027-02-02")).toEqual({ code: "too_late" });
    expect(await quote("2027-01-31", "2027-02-01")).toBeNull();
    expect(await quote("2027-02-01", "2027-02-02")).toBeNull();
    expect(await quote("2027-01-29", "2027-01-31")).toEqual({ code: "past_date" });
  });

  it("switches at midnight in Japan, whatever the date is elsewhere", async () => {
    at("2027-01-30T23:59:59");
    expect(await quote("2027-01-31", "2027-02-01")).toBeNull();
    // 世界標準時では、まだ1月30日の午後3時
    at("2027-01-31T00:00:00");
    expect(new Date().toISOString()).toBe("2027-01-30T15:00:00.000Z");
    expect(await quote("2027-01-31", "2027-02-01")).toEqual({ code: "too_late" });
    expect(await quote("2027-02-01", "2027-02-02")).toBeNull();
  });

  it("refuses a checkout for today without asking other sites, holding nights or preparing a payment", async () => {
    const verify = vi.spyOn(sync, "verifyBeforeCheckout");
    await expect(checkout(site, "2027-01-30", "2027-01-31")).rejects.toMatchObject({ code: "too_late", status: 400 });
    expect(verify).not.toHaveBeenCalled();
    expect(pay.calls).toEqual([]);
    expect(await checkout(site, "2027-01-31", "2027-02-01")).toMatchObject({ paymentMode: "stripe" });
  });

  it("refuses it when midnight passes while the other booking site is being asked", async () => {
    at("2027-01-30T23:59:58");
    vi.spyOn(sync, "verifyBeforeCheckout").mockImplementation(async () => {
      at("2027-01-31T00:00:03");
      return { verified: false, available: true, accommodationTotal: null, cleaningFee: null, minNights: null, icalChecked: false };
    });
    await expect(checkout(site, "2027-01-31", "2027-02-01")).rejects.toMatchObject({ code: "too_late" });
    expect(pay.calls).toEqual([]);
  });
});

describe("the public calendar", () => {
  it("does not offer today, and offers tomorrow as usual", async () => {
    const days = await calendar("2027-01-29", "2027-02-01");
    expect(days.map((d) => [d.date, d.status, d.price != null])).toEqual([
      ["2027-01-29", "past", false],
      ["2027-01-30", "past", false],
      ["2027-01-31", "available", true],
      ["2027-02-01", "available", true],
    ]);
    expect(days[2].minNights).toBe(1);
  });

  it("does not advertise a price that can no longer be booked", async () => {
    const usual = await lowestNightlyPrice(site.property);
    await site.setDays({ "2027-01-30": { overridePrice: 1_000 } });
    expect(await lowestNightlyPrice(site.property)).toBe(usual);
    await site.setDays({ "2027-01-31": { overridePrice: 2_000 } });
    expect(await lowestNightlyPrice(site.property)).toBe(2_000);
  });
});

describe("payments around the deadline", () => {
  it("lets a guest who started in time finish after midnight", async () => {
    at("2027-01-30T23:55:00");
    const { bookingId } = await checkout(site, "2027-01-31", "2027-02-01");
    at("2027-01-31T00:03:00");
    pay.pay(await intentOf(bookingId));
    expect((await finalizePayment(bookingId))?.state).toBe("confirmed");
    expect(await nightsOf(site, "2027-01-31", "2027-02-01")).toEqual([bookingId]);
    expect(pay.refunds).toEqual([]);
  });

  it("accepts the news of such a payment for three hours, and returns the money after that", async () => {
    at("2027-01-30T23:55:00");
    const first = await checkout(site, "2027-01-31", "2027-02-01");
    at("2027-01-31T02:59:59");
    pay.pay(await intentOf(first.bookingId));
    expect((await finalizePayment(first.bookingId))?.state).toBe("confirmed");

    at("2027-02-04T23:55:00");
    const second = await checkout(site, "2027-02-05", "2027-02-07");
    at("2027-02-05T03:00:00");
    pay.pay(await intentOf(second.bookingId));
    expect((await finalizePayment(second.bookingId))?.state).toBe("not_completed");
    expect(await readBooking(site, second.bookingId)).toMatchObject({
      status: "cancelled",
      paymentStatus: "refunded",
      refundAmount: second.breakdown.grandTotal,
    });
    expect(await nightsOf(site, "2027-02-05", "2027-02-07")).toEqual([null, null]);
    expect(mails.filter((m) => m.to === "guest@example.com")).toHaveLength(1);
  });

  it("applies the same limit before registering with Beds24, and charges nothing", async () => {
    const pushBooking = vi.fn(async () => ({ status: "registered" as const, externalBookingId: "777" }));
    const adapter: channels.ChannelSyncAdapter = {
      provider: "beds24",
      registersBeforeConfirm: true,
      configurationIssue: async () => null,
      fetchDailyRatesAndAvailability: async () => ({ currency: "JPY", cleaningFee: null, days: [], warnings: [] }),
      verifyRealTimeQuote: async () => ({ verified: true, available: true, accommodationTotal: null, cleaningFee: null, minNights: null }),
      pushBooking,
      cancelBooking: async () => ({ ok: true }),
    };
    vi.spyOn(channels, "getChannelAdapter").mockReturnValue(adapter);
    await site.configure({ syncProvider: "beds24" });
    at("2027-01-30T23:55:00");
    const late = await checkout(site, "2027-01-31", "2027-02-01");
    at("2027-01-31T03:00:00");
    pay.pay(await intentOf(late.bookingId));
    expect((await finalizePayment(late.bookingId))?.state).toBe("not_completed");
    expect(pushBooking).not.toHaveBeenCalled();
    expect(await readBooking(site, late.bookingId)).toMatchObject({ status: "cancelled", paymentStatus: "unpaid" });

    at("2027-02-04T23:55:00");
    const inTime = await checkout(site, "2027-02-05", "2027-02-06");
    at("2027-02-05T00:04:00");
    pay.pay(await intentOf(inTime.bookingId));
    expect((await finalizePayment(inTime.bookingId))?.state).toBe("confirmed");
    expect(pushBooking).toHaveBeenCalledTimes(1);
    expect(await readBooking(site, inTime.bookingId)).toMatchObject({ status: "confirmed", paymentStatus: "paid", externalBookingId: "777" });
  });
});

describe("firstCheckIn", () => {
  it.each([
    ["2026-12-27", "2026-12-28"],
    ["2026-12-31", "2027-01-01"],
    ["2028-02-28", "2028-02-29"],
  ])("on %s, the earliest check-in is %s", (today, earliest) => {
    expect(firstCheckIn(today)).toBe(earliest);
    expect(addDays(todayInTokyo(), 1)).toBe(firstCheckIn(todayInTokyo()));
  });
});
