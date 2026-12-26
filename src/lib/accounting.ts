/**
 * 会計用CSV（標準形式 / freee 取引インポート形式）
 * 純粋関数として実装し、API ルートからは取得済みの予約・物件を渡す。
 */
import type { Booking, Property } from "@/db/schema";
import { toCsv, type CsvValue } from "./csv";
import { todayInTokyo } from "./dates";

export const STATUS_LABELS: Record<Booking["status"], string> = {
  pending_payment: "決済待ち",
  confirmed: "確定",
  cancelled: "キャンセル",
  expired: "期限切れ",
};

export const PAYMENT_STATUS_LABELS: Record<Booking["paymentStatus"], string> = {
  unpaid: "未決済",
  paid: "決済済",
  partially_refunded: "一部返金",
  refunded: "全額返金",
};

function paidDate(b: Booking): string {
  return b.paidAt ? todayInTokyo(b.paidAt) : "";
}

/** 受領額（返金控除後）。成立しなかった予約の支払いは、全額を返すため受領額に数えない */
export function receivedAmount(b: Booking): number {
  return b.paidAt && !b.refundPendingSince ? b.grandTotal - b.refundAmount : 0;
}

export function netAmount(b: Booking): number | null {
  if (!b.paidAt) return null;
  if (b.stripeFee == null) return null;
  return b.grandTotal - b.refundAmount - b.stripeFee;
}

export const STANDARD_HEADER = [
  "予約番号",
  "物件名",
  "運営主体（個人／法人）",
  "運営事業者名",
  "チェックイン",
  "チェックアウト",
  "泊数",
  "宿泊費",
  "清掃費",
  "オプション",
  "税金",
  "合計（税込）",
  "返金額",
  "Stripe手数料",
  "純入金額",
  "決済日",
  "ステータス",
  "決済状況",
  "決済方法",
];

export function standardCsv(rows: { booking: Booking; property: Property | undefined }[]): string {
  const data: CsvValue[][] = rows.map(({ booking: b, property: p }) => [
    b.bookingCode,
    p?.name ?? "",
    p ? (p.entityType === "corporation" ? "法人" : "個人") : "",
    p?.entityName ?? "",
    b.checkIn,
    b.checkOut,
    b.nights,
    b.accommodationTotal,
    b.cleaningFee,
    b.addonsTotal,
    b.taxTotal,
    b.grandTotal,
    b.refundAmount,
    b.stripeFee ?? "",
    netAmount(b) ?? "",
    paidDate(b),
    STATUS_LABELS[b.status],
    PAYMENT_STATUS_LABELS[b.paymentStatus],
    b.paymentMethod === "stripe" ? "Stripe" : "デモ",
  ]);
  return toCsv(STANDARD_HEADER, data);
}

/**
 * freee「取引のインポート」形式
 *  - 宿泊売上（課税売上10%・内税）、宿泊税（預り金・対象外）、キャンセル料（不課税）、Stripe手数料（支払手数料）
 *  - 部門＝物件名。税区分は一般的な設定例です。顧問税理士の指示に合わせて調整してください。
 */
export const FREEE_HEADER = [
  "収支区分",
  "管理番号",
  "発生日",
  "決済期日",
  "取引先",
  "勘定科目",
  "税区分",
  "金額",
  "税計算区分",
  "税額",
  "備考",
  "品目",
  "部門",
  "メモタグ（複数指定可、カンマ区切り）",
  "決済日",
  "決済口座",
  "決済金額",
];

export function freeeCsv(
  rows: { booking: Booking; property: Property | undefined }[],
  opts: { settlementAccount?: string; partnerName?: string } = {},
): string {
  const account = opts.settlementAccount ?? "Stripe";
  const partner = opts.partnerName ?? "宿泊者（直接予約）";
  const data: CsvValue[][] = [];
  for (const { booking: b, property: p } of rows) {
    if (!b.paidAt) continue;
    const date = paidDate(b);
    const dept = p?.name ?? "";
    const memo = `${b.checkIn}〜${b.checkOut} ${b.nights}泊`;
    const lodgingTax = b.priceBreakdown?.lodgingTax ?? 0;
    const received = receivedAmount(b);
    const line = (kind: "収入" | "支出", subject: string, taxCategory: string, amount: number, item: string, taxMode = "内税") => {
      if (amount <= 0) return;
      data.push([kind, b.bookingCode, date, "", partner, subject, taxCategory, amount, taxMode, "", memo, item, dept, "直接予約", date, account, amount]);
    };

    if (b.status === "cancelled") {
      // キャンセル料（返金控除後の受領額）は資産の譲渡等の対価に該当しないため不課税
      line("収入", "雑収入", "対象外", received, "キャンセル料", "");
    } else {
      const lodgingKept = Math.min(lodgingTax, received);
      line("収入", "売上高", "課税売上10%", received - lodgingKept, "宿泊料");
      line("収入", "預り金", "対象外", lodgingKept, "宿泊税", "");
    }
    if (b.stripeFee && b.stripeFee > 0) {
      line("支出", "支払手数料", "非課仕入", b.stripeFee, "Stripe決済手数料", "");
    }
  }
  return toCsv(FREEE_HEADER, data);
}
