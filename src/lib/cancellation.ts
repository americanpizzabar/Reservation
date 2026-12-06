/**
 * キャンセル規定（物件ごとにJSONで保持）と返金額の自動算出
 */
import { diffDays, type ISODate } from "./dates";

export type CancellationRule = {
  /** チェックイン日の何日前（当日=0）まで */
  daysBefore: number;
  /** 宿泊料・オプションに対する返金率（%） */
  refundPercent: number;
};

export type CancellationPolicy = {
  rules: CancellationRule[];
  /** 清掃費を全額返金するか（false の場合は返金率を適用） */
  refundCleaningFee: boolean;
  /** 宿泊税等（宿泊が発生しないため通常は全額返金） */
  refundLodgingTax: boolean;
};

export const DEFAULT_CANCELLATION_POLICY: CancellationPolicy = {
  rules: [
    { daysBefore: 30, refundPercent: 100 },
    { daysBefore: 14, refundPercent: 50 },
    { daysBefore: 0, refundPercent: 0 },
  ],
  refundCleaningFee: true,
  refundLodgingTax: true,
};

export function normalizePolicy(policy: Partial<CancellationPolicy> | null | undefined): CancellationPolicy {
  const rules = (policy?.rules ?? DEFAULT_CANCELLATION_POLICY.rules)
    .filter((r) => Number.isFinite(r.daysBefore) && Number.isFinite(r.refundPercent))
    .map((r) => ({
      daysBefore: Math.max(0, Math.floor(r.daysBefore)),
      refundPercent: Math.min(100, Math.max(0, Math.floor(r.refundPercent))),
    }))
    .sort((a, b) => b.daysBefore - a.daysBefore);
  return {
    rules,
    refundCleaningFee: policy?.refundCleaningFee ?? true,
    refundLodgingTax: policy?.refundLodgingTax ?? true,
  };
}

export function refundPercentFor(policy: CancellationPolicy, daysBefore: number): number {
  const rules = normalizePolicy(policy).rules;
  for (const rule of rules) {
    if (daysBefore >= rule.daysBefore) return rule.refundPercent;
  }
  return 0;
}

export type RefundableBooking = {
  checkIn: ISODate;
  accommodationTotal: number;
  cleaningFee: number;
  addonsTotal: number;
  grandTotal: number;
  refundAmount: number;
  lodgingTax: number;
  consumptionTaxExclusive: number;
};

export type RefundCalculation = {
  daysBefore: number;
  refundPercent: number;
  refundAmount: number;
  maxRefundable: number;
};

export function calculateRefund(booking: RefundableBooking, policy: CancellationPolicy, today: ISODate): RefundCalculation {
  const normalized = normalizePolicy(policy);
  const daysBefore = diffDays(today, booking.checkIn);
  const percent = daysBefore < 0 ? 0 : refundPercentFor(normalized, daysBefore);
  const rate = percent / 100;
  const stayPart = Math.floor((booking.accommodationTotal + booking.addonsTotal) * rate);
  const cleaningPart = normalized.refundCleaningFee && daysBefore >= 0 ? booking.cleaningFee : Math.floor(booking.cleaningFee * rate);
  const lodgingTaxPart = normalized.refundLodgingTax && daysBefore >= 0 ? booking.lodgingTax : Math.floor(booking.lodgingTax * rate);
  const taxableBase = booking.accommodationTotal + booking.addonsTotal + booking.cleaningFee;
  const consumptionPart =
    taxableBase > 0 ? Math.floor((booking.consumptionTaxExclusive * (stayPart + cleaningPart)) / taxableBase) : 0;
  const maxRefundable = Math.max(0, booking.grandTotal - booking.refundAmount);
  const refundAmount = Math.min(maxRefundable, stayPart + cleaningPart + lodgingTaxPart + consumptionPart);
  return { daysBefore, refundPercent: percent, refundAmount, maxRefundable };
}

export function describePolicy(policy: CancellationPolicy, locale: string): string[] {
  const rules = normalizePolicy(policy).rules;
  const lines: string[] = [];
  rules.forEach((rule, i) => {
    const prev = rules[i - 1];
    if (locale === "ja") {
      const range =
        i === 0
          ? `チェックイン${rule.daysBefore}日前まで`
          : rule.daysBefore === 0
            ? `チェックイン${prev.daysBefore - 1}日前〜当日`
            : `チェックイン${prev.daysBefore - 1}〜${rule.daysBefore}日前`;
      lines.push(`${range}：宿泊料金の${rule.refundPercent}%を返金`);
    } else {
      const range =
        i === 0
          ? `Up to ${rule.daysBefore} days before check-in`
          : rule.daysBefore === 0
            ? `${prev.daysBefore - 1} days before to the day of check-in`
            : `${prev.daysBefore - 1}–${rule.daysBefore} days before check-in`;
      lines.push(`${range}: ${rule.refundPercent}% refund of the stay`);
    }
  });
  const p = normalizePolicy(policy);
  const ja = locale === "ja";
  if (p.refundCleaningFee && p.refundLodgingTax) {
    lines.push(ja ? "清掃費・宿泊税等はキャンセル時に全額返金" : "Cleaning fee and lodging taxes are refunded in full");
  } else if (p.refundCleaningFee) {
    lines.push(ja ? "清掃費はキャンセル時に全額返金（宿泊税等は返金率を適用）" : "The cleaning fee is refunded in full (lodging taxes follow the refund rate)");
  } else if (p.refundLodgingTax) {
    lines.push(ja ? "宿泊税等はキャンセル時に全額返金（清掃費は返金率を適用）" : "Lodging taxes are refunded in full (the cleaning fee follows the refund rate)");
  } else {
    lines.push(ja ? "清掃費・宿泊税等にも返金率を適用" : "The refund rate also applies to the cleaning fee and lodging taxes");
  }
  return lines;
}
