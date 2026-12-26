import { describe, expect, it } from "vitest";
import {
  calculateRefund,
  DEFAULT_CANCELLATION_POLICY,
  describePolicy,
  fullRefundDays,
  normalizePolicy,
  policyTable,
  refundPercentFor,
  type RefundableBooking,
} from "@/lib/cancellation";

const booking: RefundableBooking = {
  checkIn: "2027-02-01",
  accommodationTotal: 100_000,
  cleaningFee: 15_000,
  addonsTotal: 10_000,
  lodgingTax: 2_000,
  consumptionTaxExclusive: 0,
  grandTotal: 127_000,
  refundAmount: 0,
};

describe("refundPercentFor (default: 30d 100% / 14d 50% / 0d 0%)", () => {
  it.each([
    [45, 100],
    [30, 100],
    [29, 50],
    [14, 50],
    [13, 0],
    [0, 0],
  ])("%i days before → %i%%", (days, percent) => {
    expect(refundPercentFor(DEFAULT_CANCELLATION_POLICY, days)).toBe(percent);
  });
});

describe("calculateRefund", () => {
  it("refunds everything 30+ days before", () => {
    expect(calculateRefund(booking, DEFAULT_CANCELLATION_POLICY, "2027-01-01")).toEqual({
      daysBefore: 31,
      refundPercent: 100,
      refundAmount: 127_000,
      maxRefundable: 127_000,
    });
  });
  it("applies 50% to stay + add-ons, cleaning fee and lodging tax in full", () => {
    const r = calculateRefund(booking, DEFAULT_CANCELLATION_POLICY, "2027-01-15");
    expect(r.refundPercent).toBe(50);
    expect(r.refundAmount).toBe(55_000 + 15_000 + 2_000);
  });
  it("applies the rate to the cleaning fee when the policy says so", () => {
    const policy = { ...DEFAULT_CANCELLATION_POLICY, refundCleaningFee: false, refundLodgingTax: false };
    expect(calculateRefund(booking, policy, "2027-01-15").refundAmount).toBe(55_000 + 7_500 + 1_000);
  });
  it("refunds nothing after check-in and never exceeds the remaining paid amount", () => {
    expect(calculateRefund(booking, DEFAULT_CANCELLATION_POLICY, "2027-02-02").refundAmount).toBe(0);
    const partly = calculateRefund({ ...booking, refundAmount: 120_000 }, DEFAULT_CANCELLATION_POLICY, "2027-01-01");
    expect(partly).toMatchObject({ refundAmount: 7_000, maxRefundable: 7_000 });
  });
  it("refunds exclusive consumption tax proportionally", () => {
    const ex = { ...booking, consumptionTaxExclusive: 12_500, grandTotal: 139_500 };
    const r = calculateRefund(ex, DEFAULT_CANCELLATION_POLICY, "2027-01-15");
    expect(r.refundAmount).toBe(55_000 + 15_000 + 2_000 + Math.floor((12_500 * 70_000) / 125_000));
  });
});

describe("normalizePolicy / describePolicy", () => {
  it("clamps and sorts rules", () => {
    expect(
      normalizePolicy({ rules: [{ daysBefore: 7.9, refundPercent: 150 }, { daysBefore: 60, refundPercent: -5 }] }).rules,
    ).toEqual([
      { daysBefore: 60, refundPercent: 0 },
      { daysBefore: 7, refundPercent: 100 },
    ]);
  });
  it("describes the default policy in Japanese and English", () => {
    expect(describePolicy(DEFAULT_CANCELLATION_POLICY, "ja", 200)).toEqual([
      "チェックイン30日前まで：宿泊料金を全額返金",
      "チェックイン29〜14日前：宿泊料金の50%を返金",
      "チェックイン13日前〜当日：返金なし",
      "清掃費・宿泊税等はキャンセル時に全額返金",
    ]);
    expect(describePolicy(DEFAULT_CANCELLATION_POLICY, "en", 200)[0]).toBe("Up to 30 days before check-in: full refund of the stay");
    expect(describePolicy({ ...DEFAULT_CANCELLATION_POLICY, refundLodgingTax: false }, "ja", 200).at(-1)).toBe(
      "清掃費はキャンセル時に全額返金（宿泊税等は返金率を適用）",
    );
  });
  it("does not mention lodging tax where none is charged", () => {
    const partial = { ...DEFAULT_CANCELLATION_POLICY, refundCleaningFee: false };
    expect(describePolicy(DEFAULT_CANCELLATION_POLICY, "ja", 0).at(-1)).toBe("清掃費はキャンセル時に全額返金");
    expect(describePolicy(DEFAULT_CANCELLATION_POLICY, "en", 0).at(-1)).toBe("The cleaning fee is refunded in full");
    expect(describePolicy(partial, "ja", 0).at(-1)).toBe("清掃費にも返金率を適用");
    expect(describePolicy(partial, "en", 0).join(" ")).not.toMatch(/tax/i);
  });
});

describe("fullRefundDays", () => {
  it("returns the last day a guest can cancel for a full refund", () => {
    expect(fullRefundDays(DEFAULT_CANCELLATION_POLICY)).toBe(30);
    expect(fullRefundDays({ rules: [{ daysBefore: 30, refundPercent: 100 }, { daysBefore: 7, refundPercent: 100 }, { daysBefore: 0, refundPercent: 0 }] })).toBe(7);
  });
  it("is null when no rule refunds in full", () => {
    expect(fullRefundDays({ rules: [{ daysBefore: 14, refundPercent: 50 }] })).toBeNull();
    expect(fullRefundDays({ rules: [] })).toBeNull();
  });
});

describe("policyTable", () => {
  it("lists every period in both languages", () => {
    expect(policyTable(DEFAULT_CANCELLATION_POLICY, "en", 0).rows).toEqual([
      { range: "Up to 30 days before check-in", refundPercent: 100 },
      { range: "14 to 29 days before check-in", refundPercent: 50 },
      { range: "Less than 14 days before check-in", refundPercent: 0 },
    ]);
    expect(policyTable(DEFAULT_CANCELLATION_POLICY, "ja", 0).rows.map((r) => r.range)).toEqual([
      "チェックイン30日前まで",
      "チェックイン29〜14日前",
      "チェックイン13日前〜当日",
    ]);
  });
  it("adds a no-refund row when the last rule ends before check-in day, matching refundPercentFor", () => {
    const policy = { rules: [{ daysBefore: 7, refundPercent: 100 }], refundCleaningFee: true, refundLodgingTax: true };
    expect(policyTable(policy, "en", 0).rows).toEqual([
      { range: "Up to 7 days before check-in", refundPercent: 100 },
      { range: "Less than 7 days before check-in", refundPercent: 0 },
    ]);
    expect(refundPercentFor(policy, 6)).toBe(0);
  });
  it("handles a policy that refunds up to the day of check-in", () => {
    expect(policyTable({ rules: [{ daysBefore: 0, refundPercent: 100 }] }, "en", 0).rows).toEqual([{ range: "Up to the day of check-in", refundPercent: 100 }]);
  });
});
