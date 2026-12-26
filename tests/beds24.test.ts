import { describe, expect, it } from "vitest";
import {
  describeMismatch,
  isOurBooking,
  maxStayFrom,
  messagesOf,
  minStayFrom,
  missingScopes,
  nightlyPrice,
  parseRooms,
  REQUIRED_SCOPES,
  splitName,
  toBeds24Booking,
  toDailyRates,
  toRanges,
  writtenId,
} from "@/lib/beds24/mapping";
import type { Beds24Booking, Beds24CalendarRange } from "@/lib/beds24/types";
import type { ChannelBookingPayload } from "@/lib/channel-sync/types";
import { validateStay, type InventoryRowLike } from "@/lib/pricing";

describe("invite code scopes", () => {
  it("lists what is missing and accepts broader grants", () => {
    expect(missingScopes([...REQUIRED_SCOPES])).toEqual([]);
    expect(missingScopes(["read:bookings", "write:bookings", "read:inventory", "read:properties"])).toEqual([
      "write:bookings-personal",
      "write:bookings-financial",
      "write:inventory",
    ]);
    expect(missingScopes(["all:bookings", "all:bookings-personal", "all:bookings-financial", "all:inventory", "read:properties"])).toEqual([]);
  });
});

describe("rooms", () => {
  it("reads rooms and price rules from the property list", () => {
    const rooms = parseRooms([
      {
        id: 101,
        name: "LUMINA FUJI",
        currency: "jpy",
        roomTypes: [
          {
            id: 202,
            name: "Whole villa",
            qty: 1,
            maxPeople: 6,
            restrictionStrategy: "firstNight",
            cleaningFee: 22000,
            priceRules: [
              { id: 2, name: "Airbnb", minimumStay: 2, extraPerson: 3000 },
              { id: 1, name: "", minimumStay: 1 },
              { id: 40, name: "out of range" },
            ],
          },
          { name: "no id" },
        ],
      },
      { name: "no id" },
    ]);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ propertyId: 101, roomId: 202, currency: "JPY", qty: 1, restrictionStrategy: "firstNight", cleaningFee: 22000 });
    expect(rooms[0].priceRules.map((r) => r.id)).toEqual([1, 2]);
    expect(rooms[0].priceRules[1]).toMatchObject({ minStay: 2, extraPerson: 3000 });
    expect(parseRooms(null)).toEqual([]);
  });
});

describe("nightly price", () => {
  it("multiplies the chosen price by the day's multiplier and rounds to whole yen", () => {
    expect(nightlyPrice({ price1: 48100, multiplier: 1 }, 1)).toBe(48100);
    expect(nightlyPrice({ price1: 48100, multiplier: 1.15 }, 1)).toBe(55315);
    expect(nightlyPrice({ price1: "33333.4" }, 1)).toBe(33333);
    expect(nightlyPrice({ linkedPrice2: 40000 }, 2)).toBe(40000);
  });
  it("treats zero, blank and other columns as no price", () => {
    expect(nightlyPrice({ price1: 0 }, 1)).toBeNull();
    expect(nightlyPrice({ price1: null }, 1)).toBeNull();
    expect(nightlyPrice({ price2: 50000 }, 1)).toBeNull();
    expect(nightlyPrice({ price1: 50000 }, 0)).toBeNull();
  });
});

describe("stay length rules", () => {
  const min = new Map([
    ["2027-02-01", 1],
    ["2027-02-02", 2],
    ["2027-02-03", 4],
  ]);
  it("looks at the arrival day only, or at every night stayed", () => {
    expect(minStayFrom("2027-02-02", min, "firstNight")).toBe(2);
    // 2泊すると 2/3 も含まれ、その日は4泊以上が条件
    expect(minStayFrom("2027-02-02", min, "stayThrough")).toBe(4);
    // 1泊だけなら 2/2 は含まれない
    expect(minStayFrom("2027-02-01", min, "stayThrough")).toBe(1);
    expect(minStayFrom("2027-02-20", min, "stayThrough")).toBe(1);
  });
  it("turns maximum stays into a limit per arrival day", () => {
    const max = new Map([["2027-02-03", 2]]);
    expect(maxStayFrom("2027-02-03", max, "firstNight")).toBe(2);
    expect(maxStayFrom("2027-02-01", max, "firstNight")).toBeNull();
    // 2/1 から3泊すると 2/3 を含むが、2/3 を含む滞在は2泊まで
    expect(maxStayFrom("2027-02-01", max, "stayThrough")).toBe(2);
    expect(maxStayFrom("2027-02-04", max, "stayThrough")).toBeNull();
  });
});

describe("daily rates", () => {
  const settings = { priceColumn: 1, applyMinStay: false };
  const room = { restrictionStrategy: "stayThrough" as const, priceRules: [] };
  const ranges: Beds24CalendarRange[] = [
    { from: "2027-02-01", to: "2027-02-03", numAvail: 1, minStay: 2, price1: 50000 },
    { from: "2027-02-04", to: "2027-02-04", numAvail: 0, minStay: 1, price1: 50000 },
    { from: "2027-02-05", to: "2027-02-05", numAvail: 1, minStay: 1, price1: 50000, override: "blackout" },
    { from: "2027-02-06", to: "2027-02-06", numAvail: 1, minStay: 1, price1: 60000, override: "noCheckIn" },
    { from: "2027-02-07", to: "2027-02-07", numAvail: 1, minStay: 1, price1: 60000, override: "noCheckOut", maxStay: 3 },
    { from: "2027-02-08", to: "2027-02-08", numAvail: 1, minStay: 1 },
  ];
  const availability = Object.fromEntries(
    ["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((d) => [`2027-02-${d}`, !["04", "05", "06"].includes(d)]),
  );
  const convert = (over: Partial<typeof settings> = {}) =>
    toDailyRates({ ranges, availability, from: "2027-02-01", to: "2027-02-10", settings: { ...settings, ...over }, room });
  const day = (result: ReturnType<typeof convert>, date: string) => result.days.find((d) => d.date === date)!;

  it("returns every day and only opens days that are confirmed vacant and priced", () => {
    const result = convert();
    expect(result.days.map((d) => d.date)).toHaveLength(10);
    const open = result.days.filter((d) => d.available).map((d) => d.date);
    // 満室(4)・休止(5)・料金なし(8)・情報なし(9,10) は受け付けない。チェックイン不可(6)は滞在の途中なら泊まれる
    expect(open).toEqual(["2027-02-01", "2027-02-02", "2027-02-03", "2027-02-06", "2027-02-07"]);
    expect(day(result, "2027-02-05").blackout).toBe(true);
    expect(day(result, "2027-02-06")).toMatchObject({ noCheckIn: true, noCheckOut: false });
    expect(day(result, "2027-02-07")).toMatchObject({ noCheckOut: true, maxNights: 3 });
    expect(result.summary).toMatchObject({ days: 10, priced: 7, closed: 5, blackout: 1, minStayDays: 3, noCheckIn: 1, noCheckOut: 1 });
  });

  it("keeps one-night stays bookable unless the owner applies the Beds24 minimum", () => {
    expect(convert().days.every((d) => d.minNights === null)).toBe(true);
    expect(day(convert({ applyMinStay: true }), "2027-02-01").minNights).toBe(2);
    const oneNight = (minNights: number | null) =>
      validateStay({
        checkIn: "2027-02-01",
        checkOut: "2027-02-02",
        adults: 2,
        children: 0,
        maxGuests: 6,
        minNightsDefault: 1,
        today: "2027-01-01",
        now: new Date("2027-01-01T00:00:00Z"),
        rows: new Map<string, InventoryRowLike>([
          [
            "2027-02-01",
            { date: "2027-02-01", isAvailable: true, icalBlocked: false, ownerBlocked: false, bookingId: null, holdBookingId: null, holdExpiresAt: null, minNights },
          ],
        ]),
      });
    expect(oneNight(day(convert(), "2027-02-01").minNights)).toBeNull();
    expect(oneNight(day(convert({ applyMinStay: true }), "2027-02-01").minNights)).toEqual({ code: "min_nights", minNights: 2 });
  });

  it("uses the site's own prices when no Beds24 price is chosen", () => {
    const result = convert({ priceColumn: 0 });
    expect(day(result, "2027-02-08")).toMatchObject({ price: null, available: true });
    expect(day(result, "2027-02-04").available).toBe(false);
    expect(result.summary.priced).toBe(0);
  });

  it("clips ranges to the requested period", () => {
    const result = toDailyRates({
      ranges: [{ from: "2027-01-20", to: "2027-03-20", numAvail: 1, price1: 40000 }],
      availability: { "2027-02-01": true, "2027-02-02": true },
      from: "2027-02-01",
      to: "2027-02-02",
      settings,
      room: null,
    });
    expect(result.days.map((d) => [d.date, d.price, d.available])).toEqual([
      ["2027-02-01", 40000, true],
      ["2027-02-02", 40000, true],
    ]);
  });

  it("groups dates into ranges", () => {
    expect(toRanges(["2027-02-03", "2027-02-01", "2027-02-02", "2027-02-28", "2027-03-01", "2027-02-01"])).toEqual([
      { from: "2027-02-01", to: "2027-02-03" },
      { from: "2027-02-28", to: "2027-03-01" },
    ]);
    expect(toRanges([])).toEqual([]);
  });
});

describe("bookings", () => {
  const payload: ChannelBookingPayload = {
    externalPropertyId: "202",
    bookingCode: "LMN-AB12CD",
    checkIn: "2027-02-01",
    checkOut: "2027-02-02",
    adults: 2,
    children: 1,
    guestName: "Alex Morgan",
    guestEmail: "alex@example.com",
    guestPhone: null,
    grandTotal: 68095,
    currency: "JPY",
    locale: "en",
    comments: "Late arrival",
    priceLines: [{ label: "宿泊料", amount: 46095 }],
    adminUrl: "https://example.com/admin/bookings/b1",
  };

  it("splits names in both orders", () => {
    expect(splitName("Alex Morgan")).toEqual({ firstName: "Alex", lastName: "Morgan" });
    expect(splitName("Mary Ann Lee")).toEqual({ firstName: "Mary Ann", lastName: "Lee" });
    expect(splitName("山田　太郎")).toEqual({ firstName: "太郎", lastName: "山田" });
    expect(splitName("Cher")).toEqual({ firstName: "", lastName: "Cher" });
  });

  it("asks Beds24 to refuse the booking when the room is taken, and writes only allowed fields", () => {
    const booking = toBeds24Booking(payload);
    expect(booking).toMatchObject({
      roomId: 202,
      status: "confirmed",
      arrival: "2027-02-01",
      departure: "2027-02-02",
      numAdult: 2,
      numChild: 1,
      firstName: "Alex",
      lastName: "Morgan",
      price: 68095,
      actions: { checkAvailability: true, notifyGuest: false },
      infoItems: [{ code: "WEBSITE", text: "LMN-AB12CD" }],
    });
    // API で書き込めない項目を送らない
    for (const key of ["apiReference", "referer", "reference", "phone"]) expect(booking).not.toHaveProperty(key);
    expect(String(booking.notes)).toContain("LMN-AB12CD");
    expect(String(booking.notes)).toContain("支払い済み");
    expect(String(toBeds24Booking({ ...payload, test: true }).notes)).toContain("テスト予約");
  });

  it("recognises its own booking and ignores others", () => {
    const own = { bookingCode: "LMN-AB12CD", checkIn: "2027-02-01", checkOut: "2027-02-02" };
    const remote = (over: Partial<Beds24Booking>): Beds24Booking => ({ id: 9, roomId: 202, status: "confirmed", arrival: "2027-02-01", departure: "2027-02-02", ...over });
    expect(isOurBooking(remote({ infoItems: [{ code: "WEBSITE", text: "LMN-AB12CD" }] }), own)).toBe(true);
    expect(isOurBooking(remote({ notes: "サイト予約 LMN-AB12CD" }), own)).toBe(true);
    expect(isOurBooking(remote({ notes: "Airbnb", infoItems: [] }), own)).toBe(false);
    expect(isOurBooking(remote({ status: "cancelled", notes: "LMN-AB12CD" }), own)).toBe(false);
    // 印を読めない応答では、紹介元と日程で判断する
    expect(isOurBooking(remote({ refererEditable: "LUMINA FUJI website" }), own)).toBe(true);
    expect(isOurBooking(remote({ refererEditable: "Airbnb" }), own)).toBe(false);
    expect(isOurBooking(remote({ refererEditable: "LUMINA FUJI website", departure: "2027-02-04" }), own)).toBe(false);
  });

  it("reads ids and messages from write results", () => {
    expect(writtenId({ success: true, new: { id: 555 } })).toBe("555");
    // success が false でも、予約が作られていれば ID が入る
    expect(writtenId({ success: false, new: { id: "556" }, errors: [{ field: "invoiceItems", message: "invalid" }] })).toBe("556");
    expect(writtenId({ success: false, errors: [{ message: "no availability" }] })).toBeNull();
    expect(writtenId(undefined)).toBeNull();
    expect(messagesOf([{ field: "roomId", message: "no availability" }, {}])).toBe("roomId: no availability");
  });

  it("describes differences between the two sides", () => {
    const own = { checkIn: "2027-02-01", checkOut: "2027-02-02", roomId: "202" };
    const remote: Beds24Booking = { id: 9, roomId: 202, status: "confirmed", arrival: "2027-02-01", departure: "2027-02-02" };
    expect(describeMismatch(own, remote)).toBeNull();
    expect(describeMismatch(own, undefined)).toContain("見つかりません");
    expect(describeMismatch(own, { ...remote, status: "cancelled" })).toContain("取り消されています");
    expect(describeMismatch(own, { ...remote, departure: "2027-02-05" })).toContain("2027-02-05");
    expect(describeMismatch(own, { ...remote, roomId: 303 })).toContain("別の部屋");
  });
});
