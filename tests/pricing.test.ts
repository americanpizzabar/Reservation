import { describe, expect, it } from "vitest";
import {
  applyMultiplier,
  computeBreakdown,
  effectiveMinNights,
  nightStatus,
  priceAddons,
  priceForNight,
  spreadLiveTotal,
  taxIncludedIn,
  taxOn,
  validateStay,
  type InventoryRowLike,
  type PricingSettings,
} from "@/lib/pricing";

const settings: PricingSettings = {
  directRateMultiplier: 0.95,
  fallbackWeekdayPrice: 50_000,
  fallbackWeekendPrice: 65_000,
  baseCleaningFee: 15_000,
  syncedCleaningFee: null,
  lodgingTaxPerPersonNight: 200,
  consumptionTaxMode: "inclusive",
};

const row = (over: Partial<InventoryRowLike> & { date: string }): InventoryRowLike => ({
  isAvailable: true,
  icalBlocked: false,
  ownerBlocked: false,
  bookingId: null,
  holdBookingId: null,
  holdExpiresAt: null,
  minNights: null,
  ...over,
});

describe("applyMultiplier", () => {
  it("avoids floating point drift by using basis points", () => {
    expect(applyMultiplier(45_000, 0.95)).toBe(42_750);
    expect(applyMultiplier(33_333, 0.9)).toBe(30_000);
    expect(applyMultiplier(10_000, 1.07)).toBe(10_700);
  });
});

describe("priceForNight priority: override > synced × multiplier > fallback", () => {
  it("uses the override as-is (no multiplier)", () => {
    expect(priceForNight(settings, "2027-01-13", { date: "2027-01-13", syncedPrice: 40_000, overridePrice: 88_000 })).toEqual({
      date: "2027-01-13",
      basePrice: 88_000,
      price: 88_000,
      source: "override",
    });
  });
  it("applies the multiplier to the synced Airbnb price", () => {
    const n = priceForNight(settings, "2027-01-13", { date: "2027-01-13", syncedPrice: 40_000, overridePrice: null });
    expect(n).toMatchObject({ basePrice: 40_000, price: 38_000, source: "synced" });
  });
  it("falls back to weekday / weekend default prices", () => {
    // 2027-01-13 is a Wednesday, 2027-01-15 a Friday
    expect(priceForNight(settings, "2027-01-13")).toMatchObject({ basePrice: 50_000, price: 47_500, source: "fallback" });
    expect(priceForNight(settings, "2027-01-15")).toMatchObject({ basePrice: 65_000, source: "fallback" });
    // 2027-01-10 (Sun) is the eve of Coming-of-Age Day (2027-01-11) → weekend price
    expect(priceForNight(settings, "2027-01-10").basePrice).toBe(65_000);
  });
});

describe("computeBreakdown", () => {
  it("sums nights, cleaning fee, add-ons and lodging tax (tax-inclusive)", () => {
    const b = computeBreakdown({
      settings,
      checkIn: "2027-01-13",
      checkOut: "2027-01-15",
      adults: 2,
      children: 1,
      rows: [{ date: "2027-01-13", syncedPrice: 40_000, overridePrice: null }],
      addonDefinitions: [
        { id: "a1", nameJa: "朝食", nameEn: "Breakfast", price: 3_000, pricingType: "per_guest", maxQuantity: 5, isActive: true },
        { id: "a2", nameJa: "BBQ", nameEn: "BBQ", price: 10_000, pricingType: "per_stay", maxQuantity: 1, isActive: true },
        { id: "a3", nameJa: "停止中", nameEn: "Inactive", price: 999, pricingType: "per_stay", maxQuantity: 1, isActive: false },
      ],
      addonSelections: [
        { addonId: "a1", quantity: 2 },
        { addonId: "a2", quantity: 9 },
        { addonId: "a3", quantity: 1 },
      ],
    });
    expect(b.nightsCount).toBe(2);
    expect(b.nights.map((n) => n.price)).toEqual([38_000, 47_500]);
    expect(b.accommodationTotal).toBe(85_500);
    expect(b.accommodationBaseTotal).toBe(90_000);
    expect(b.cleaningFee).toBe(15_000);
    // per_guest: 3,000 × 3 guests × qty 2; per_stay clamped to maxQuantity 1; inactive ignored
    expect(b.addons.map((a) => [a.addonId, a.quantity, a.total])).toEqual([
      ["a1", 2, 18_000],
      ["a2", 1, 10_000],
    ]);
    expect(b.lodgingTax).toBe(200 * 3 * 2);
    expect(b.consumptionTaxExclusive).toBe(0);
    expect(b.grandTotal).toBe(85_500 + 15_000 + 28_000 + 1_200);
    expect(b.consumptionTaxIncluded).toBe(11_681); // 128,500 ÷ 11
  });

  it("works out the consumption tax to the yen for every amount", () => {
    let wrong = 0;
    for (let net = 0; net <= 1_000_000; net++) {
      const gross = net + taxOn(net);
      if (taxOn(net) !== (net - (net % 10)) / 10) wrong++;
      // 税抜き・税込みのどちらから求めても同じ税額になる
      if (taxIncludedIn(gross) !== taxOn(net)) wrong++;
      if (taxIncludedIn(net) !== (net - (net % 11)) / 11) wrong++;
    }
    expect(wrong).toBe(0);
    expect(taxIncludedIn(330)).toBe(30);
  });

  it("applies the limit of an option to the sum of repeated entries", () => {
    const addon = { id: "a1", nameJa: "朝食", nameEn: "Breakfast", price: 3_000, pricingType: "per_unit" as const, maxQuantity: 5, isActive: true };
    const select = (...quantities: number[]) =>
      priceAddons([addon], quantities.map((quantity) => ({ addonId: "a1", quantity })), { nights: 1, guests: 2 }).map((a) => [a.quantity, a.total]);
    expect(select(2, 2)).toEqual([[4, 12_000]]);
    expect(select(5, 5, 5)).toEqual([[5, 15_000]]);
  });

  it("splits a live total over the nights without changing the sum", () => {
    const rates = [
      { date: "2027-01-13", syncedPrice: 40_000, overridePrice: null },
      { date: "2027-01-14", syncedPrice: 40_000, overridePrice: null },
      { date: "2027-01-15", syncedPrice: 70_001, overridePrice: null },
      { date: "2027-01-16", syncedPrice: null, overridePrice: 99_000 },
    ];
    const split = (total: number) => spreadLiveTotal(settings, rates, total);
    // 合計が変わっていなければ、日別の料金も変わらない（料金のない日は、曜日別の単価を目安に配る）
    expect(split(150_001 + 65_000).map((r) => r.syncedPrice)).toEqual([40_000, 40_000, 70_001, 65_000]);
    for (const total of [1, 7, 199_999, 300_000]) {
      expect(split(total).reduce((sum, r) => sum + r.syncedPrice!, 0)).toBe(total);
    }
    // 手動で決めた料金は、いつも優先する
    expect(priceForNight(settings, "2027-01-16", split(300_000)[3]).price).toBe(99_000);
    expect(spreadLiveTotal(settings, rates, 0)).toBe(rates);
  });

  it("adds 10% consumption tax in exclusive mode and prefers the synced cleaning fee", () => {
    const b = computeBreakdown({
      settings: { ...settings, consumptionTaxMode: "exclusive", syncedCleaningFee: 12_000, lodgingTaxPerPersonNight: 0 },
      checkIn: "2027-01-13",
      checkOut: "2027-01-14",
      adults: 2,
      children: 0,
      rows: new Map(),
    });
    expect(b.cleaningFee).toBe(12_000);
    expect(b.consumptionTaxExclusive).toBe(Math.floor((47_500 + 12_000) * 0.1));
    expect(b.grandTotal).toBe(47_500 + 12_000 + 5_950);
  });
});

describe("nightStatus / validateStay", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  it("classifies inventory rows", () => {
    expect(nightStatus(undefined, now)).toBe("available");
    expect(nightStatus(row({ date: "2027-01-10", bookingId: "b1" }), now)).toBe("booked");
    expect(nightStatus(row({ date: "2027-01-10", icalBlocked: true }), now)).toBe("booked");
    expect(nightStatus(row({ date: "2027-01-10", ownerBlocked: true }), now)).toBe("blocked");
    const held = row({ date: "2027-01-10", holdBookingId: "h1", holdExpiresAt: new Date("2027-01-01T00:10:00Z") });
    expect(nightStatus(held, now)).toBe("held");
    expect(nightStatus(held, now, "h1")).toBe("available");
    expect(nightStatus(held, new Date("2027-01-01T00:11:00Z"))).toBe("available");
  });

  const base = {
    adults: 2,
    children: 0,
    maxGuests: 6,
    minNightsDefault: 2,
    today: "2027-01-01",
    rows: new Map<string, InventoryRowLike>(),
    now,
  };
  it("validates dates, guests, minimum nights and availability", () => {
    expect(validateStay({ ...base, checkIn: "2027-01-10", checkOut: "2027-01-10" })).toEqual({ code: "invalid_dates" });
    expect(validateStay({ ...base, checkIn: "2026-12-31", checkOut: "2027-01-02" })).toEqual({ code: "past_date" });
    expect(validateStay({ ...base, checkIn: "2027-01-01", checkOut: "2027-01-03" })).toEqual({ code: "too_late" });
    expect(validateStay({ ...base, checkIn: "2027-01-02", checkOut: "2027-01-04" })).toBeNull();
    expect(validateStay({ ...base, checkIn: "2028-01-10", checkOut: "2028-01-12" })).toMatchObject({ code: "too_far" });
    expect(validateStay({ ...base, checkIn: "2027-01-10", checkOut: "2027-02-20" })).toMatchObject({ code: "too_long" });
    expect(validateStay({ ...base, adults: 5, children: 2, checkIn: "2027-01-10", checkOut: "2027-01-12" })).toEqual({
      code: "max_guests",
      maxGuests: 6,
    });
    expect(validateStay({ ...base, checkIn: "2027-01-10", checkOut: "2027-01-11" })).toEqual({ code: "min_nights", minNights: 2 });
    const rows = new Map([
      ["2027-01-10", row({ date: "2027-01-10", minNights: 1 })],
      ["2027-01-11", row({ date: "2027-01-11", ownerBlocked: true })],
    ]);
    expect(validateStay({ ...base, rows, checkIn: "2027-01-10", checkOut: "2027-01-11" })).toBeNull();
    expect(validateStay({ ...base, rows, checkIn: "2027-01-10", checkOut: "2027-01-13" })).toEqual({
      code: "unavailable",
      dates: ["2027-01-11"],
    });
  });

  it("applies the arrival and departure rules synced from Beds24", () => {
    const rows = new Map([
      ["2027-01-10", row({ date: "2027-01-10", minNights: 1, maxNights: 2 })],
      ["2027-01-12", row({ date: "2027-01-12", minNights: 1, noCheckIn: true })],
      ["2027-01-14", row({ date: "2027-01-14", minNights: 1, noCheckOut: true })],
    ]);
    const stay = (checkIn: string, checkOut: string) => validateStay({ ...base, minNightsDefault: 1, rows, checkIn, checkOut });
    expect(stay("2027-01-10", "2027-01-11")).toBeNull();
    expect(stay("2027-01-10", "2027-01-13")).toEqual({ code: "max_nights", maxNights: 2 });
    expect(stay("2027-01-12", "2027-01-13")).toEqual({ code: "no_check_in" });
    // チェックイン不可の日も、滞在の途中なら泊まれる
    expect(stay("2027-01-11", "2027-01-13")).toBeNull();
    expect(stay("2027-01-13", "2027-01-14")).toEqual({ code: "no_check_out" });
    expect(stay("2027-01-13", "2027-01-15")).toBeNull();
  });
});

describe("effectiveMinNights", () => {
  it("prefers the admin override, then the synced value, then the property default", () => {
    expect(effectiveMinNights(undefined, 1)).toBe(1);
    expect(effectiveMinNights(row({ date: "2027-01-10" }), 2)).toBe(2);
    expect(effectiveMinNights(row({ date: "2027-01-10", minNights: 3 }), 1)).toBe(3);
    // Airbnb 側が2泊以上でも、管理画面で1泊を設定すれば1泊から予約できる
    expect(effectiveMinNights(row({ date: "2027-01-10", minNights: 2, minNightsOverride: 1 }), 1)).toBe(1);
    expect(effectiveMinNights(row({ date: "2027-01-10", minNights: 1, minNightsOverride: 4 }), 1)).toBe(4);
  });

  it("never returns less than one night", () => {
    expect(effectiveMinNights(row({ date: "2027-01-10", minNights: 0 }), 1)).toBe(1);
  });

  it("is used by validateStay", () => {
    const base = {
      adults: 2,
      children: 0,
      maxGuests: 6,
      minNightsDefault: 1,
      today: "2027-01-01",
      now: new Date("2027-01-01T00:00:00Z"),
    };
    const synced2 = new Map([["2027-01-16", row({ date: "2027-01-16", minNights: 2 })]]);
    expect(validateStay({ ...base, rows: synced2, checkIn: "2027-01-16", checkOut: "2027-01-17" })).toEqual({ code: "min_nights", minNights: 2 });
    const overridden = new Map([["2027-01-16", row({ date: "2027-01-16", minNights: 2, minNightsOverride: 1 })]]);
    expect(validateStay({ ...base, rows: overridden, checkIn: "2027-01-16", checkOut: "2027-01-17" })).toBeNull();
  });
});
