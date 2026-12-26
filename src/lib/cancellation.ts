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

/** 全額返金でキャンセルできるのは何日前までか（全額返金の規定がなければ null） */
export function fullRefundDays(policy: Partial<CancellationPolicy> | null | undefined): number | null {
  let days: number | null = null;
  for (const rule of normalizePolicy(policy).rules) {
    if (rule.refundPercent < 100) break;
    days = rule.daysBefore;
  }
  return days;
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
  /** これから返す額（規定で返す合計 − 返金済みの額） */
  refundAmount: number;
  maxRefundable: number;
};

export function calculateRefund(booking: RefundableBooking, policy: CancellationPolicy, today: ISODate): RefundCalculation {
  const normalized = normalizePolicy(policy);
  const daysBefore = diffDays(today, booking.checkIn);
  const percent = daysBefore < 0 ? 0 : refundPercentFor(normalized, daysBefore);
  // 小数の誤差で1円少なくならないよう、整数のまま掛けてから割る
  const share = (amount: number) => Math.floor((amount * percent) / 100);
  const stayPart = share(booking.accommodationTotal + booking.addonsTotal);
  const cleaningPart = normalized.refundCleaningFee && daysBefore >= 0 ? booking.cleaningFee : share(booking.cleaningFee);
  const lodgingTaxPart = normalized.refundLodgingTax && daysBefore >= 0 ? booking.lodgingTax : share(booking.lodgingTax);
  const taxableBase = booking.accommodationTotal + booking.addonsTotal + booking.cleaningFee;
  const consumptionPart =
    taxableBase > 0 ? Math.floor((booking.consumptionTaxExclusive * (stayPart + cleaningPart)) / taxableBase) : 0;
  const maxRefundable = Math.max(0, booking.grandTotal - booking.refundAmount);
  // 規定で返す合計から、すでに返金した分を差し引く
  const refundAmount = Math.max(0, Math.min(maxRefundable, stayPart + cleaningPart + lodgingTaxPart + consumptionPart - booking.refundAmount));
  return { daysBefore, refundPercent: percent, refundAmount, maxRefundable };
}

/** 規定の1行ごとの期間（「チェックイン30日前まで」など）。rules は日数の多い順 */
function policyRange(rules: CancellationRule[], i: number, locale: string): string {
  const rule = rules[i];
  const prev = rules[i - 1];
  if (locale === "ja") {
    return i === 0
      ? rule.daysBefore === 0
        ? "チェックイン当日まで"
        : `チェックイン${rule.daysBefore}日前まで`
      : rule.daysBefore === 0
        ? `チェックイン${prev.daysBefore - 1}日前〜当日`
        : `チェックイン${prev.daysBefore - 1}〜${rule.daysBefore}日前`;
  }
  return i === 0
    ? rule.daysBefore === 0
      ? "Up to the day of check-in"
      : `Up to ${rule.daysBefore} days before check-in`
    : rule.daysBefore === 0
      ? `Less than ${prev.daysBefore} days before check-in`
      : `${rule.daysBefore} to ${prev.daysBefore - 1} days before check-in`;
}

/** 清掃費・宿泊税の扱い（宿泊税のかからない予約では、宿泊税に触れない） */
function policyFeeNote(policy: CancellationPolicy, locale: string, lodgingTax: number): string {
  const ja = locale === "ja";
  if (lodgingTax <= 0) {
    return policy.refundCleaningFee
      ? ja
        ? "清掃費はキャンセル時に全額返金"
        : "The cleaning fee is refunded in full"
      : ja
        ? "清掃費にも返金率を適用"
        : "The refund rate also applies to the cleaning fee";
  }
  if (policy.refundCleaningFee && policy.refundLodgingTax) {
    return ja ? "清掃費・宿泊税等はキャンセル時に全額返金" : "Cleaning fee and lodging taxes are refunded in full";
  }
  if (policy.refundCleaningFee) {
    return ja ? "清掃費はキャンセル時に全額返金（宿泊税等は返金率を適用）" : "The cleaning fee is refunded in full (lodging taxes follow the refund rate)";
  }
  if (policy.refundLodgingTax) {
    return ja ? "宿泊税等はキャンセル時に全額返金（清掃費は返金率を適用）" : "Lodging taxes are refunded in full (the cleaning fee follows the refund rate)";
  }
  return ja ? "清掃費・宿泊税等にも返金率を適用" : "The refund rate also applies to the cleaning fee and lodging taxes";
}

/** 規定を表にするための行（期間と返金率）と、清掃費・宿泊税の扱い。lodgingTax は宿泊税の額（0なら記載しない） */
export function policyTable(policy: Partial<CancellationPolicy> | null | undefined, locale: string, lodgingTax: number) {
  const p = normalizePolicy(policy);
  // 最後の規定より直前のキャンセルは返金なし（refundPercentFor と同じ扱い）なので、その行も示す
  const last = p.rules.at(-1);
  const rules = last && last.daysBefore > 0 ? [...p.rules, { daysBefore: 0, refundPercent: 0 }] : p.rules;
  return {
    rows: rules.map((rule, i) => ({ range: policyRange(rules, i, locale), refundPercent: rule.refundPercent })),
    feeNote: policyFeeNote(p, locale, lodgingTax),
  };
}

export function describePolicy(policy: CancellationPolicy, locale: string, lodgingTax: number): string[] {
  const { rows, feeNote } = policyTable(policy, locale, lodgingTax);
  return [
    ...rows.map(({ range, refundPercent: p }) =>
      locale === "ja"
        ? `${range}：${p === 0 ? "返金なし" : p === 100 ? "宿泊料金を全額返金" : `宿泊料金の${p}%を返金`}`
        : `${range}: ${p === 0 ? "no refund" : p === 100 ? "full refund" : `${p}% refund`} of the stay`,
    ),
    feeNote,
  ];
}
