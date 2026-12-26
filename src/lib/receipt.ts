import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { BRAND, PUBLIC_ADDRESS } from "@/content/site";
import type { Booking, Property } from "@/db/schema";
import { formatDate, todayInTokyo } from "@/lib/dates";
import { pdfFontkit } from "@/lib/pdf-fontkit";
import { taxIncludedIn } from "@/lib/pricing";

/**
 * インボイス制度（適格請求書）対応の領収書PDF
 *  記載事項: 発行事業者の氏名・名称／登録番号、取引年月日、取引内容、税率ごとの対価の額（税込）と適用税率、
 *            税率ごとの消費税額、書類の交付を受ける事業者の氏名
 */
const FONT_PATH = path.join(
  process.cwd(),
  "node_modules/@expo-google-fonts/noto-sans-jp/400Regular/NotoSansJP_400Regular.ttf",
);

let fontCache: Promise<Buffer> | null = null;
function loadFont(): Promise<Buffer> {
  fontCache ??= fs.readFile(FONT_PATH);
  return fontCache;
}

const INK = rgb(0.04, 0.04, 0.04);
const MUTE = rgb(0.42, 0.42, 0.45);
const GOLD = rgb(0.94, 0.86, 0.71);
const LINE = rgb(0.85, 0.85, 0.87);

function yen(n: number): string {
  return `¥${n.toLocaleString("ja-JP")}`;
}

class Writer {
  constructor(
    private page: PDFPage,
    private font: PDFFont,
  ) {}
  text(value: string, x: number, y: number, size = 10, color = INK) {
    this.page.drawText(value, { x, y, size, font: this.font, color });
  }
  /** 幅に収まるよう文字を小さくする（それでも長ければ、末尾を「…」にする） */
  fit(value: string, x: number, y: number, maxWidth: number, size: number, minSize: number) {
    const width = this.font.widthOfTextAtSize(value, size);
    const fitted = Math.max(minSize, Math.min(size, (size * maxWidth) / width));
    let shown = value;
    while (shown && this.font.widthOfTextAtSize(shown === value ? value : `${shown}…`, fitted) > maxWidth + 0.01) shown = [...shown].slice(0, -1).join("");
    this.text(shown === value ? value : `${shown}…`, x, y, fitted);
  }
  right(value: string, xRight: number, y: number, size = 10, color = INK) {
    const w = this.font.widthOfTextAtSize(value, size);
    this.text(value, xRight - w, y, size, color);
  }
  center(value: string, xCenter: number, y: number, size = 10, color = INK) {
    const w = this.font.widthOfTextAtSize(value, size);
    this.text(value, xCenter - w / 2, y, size, color);
  }
  line(x1: number, y1: number, x2: number, y2: number, color = LINE, thickness = 0.8) {
    this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
  }
}

export async function renderReceiptPdf(booking: Booking, property: Property): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(pdfFontkit);
  const font = await pdf.embedFont(await loadFont(), { subset: true });
  const page = pdf.addPage([595.28, 841.89]);
  const w = new Writer(page, font);
  const left = 56;
  const right = 539;
  const isCancelled = booking.status === "cancelled";
  const received = booking.grandTotal - booking.refundAmount;
  const issueDate = todayInTokyo();
  const paidDate = booking.paidAt ? todayInTokyo(booking.paidAt) : issueDate;

  pdf.setTitle(`領収書 ${booking.bookingCode}`);
  pdf.setAuthor(property.entityName);

  // Header
  page.drawRectangle({ x: 0, y: 801, width: 595.28, height: 40.89, color: rgb(0.04, 0.04, 0.04) });
  w.text(property.name, left, 816, 12, GOLD);
  w.right(BRAND.place, right, 817, 8, GOLD);

  w.center(isCancelled ? "領収書（キャンセル料）" : "領 収 書", 297.6, 750, 22);
  w.center("RECEIPT", 297.6, 730, 9, MUTE);

  w.right(`発行日 Issued: ${issueDate}`, right, 700, 9, MUTE);
  w.right(`領収書番号 No.: ${booking.bookingCode}-R`, right, 686, 9, MUTE);

  w.fit(`${booking.guestName} 様`, left, 690, 300, 15, 8);
  w.line(left, 684, left + 300, 684, INK, 1);

  // Amount box
  page.drawRectangle({ x: left, y: 610, width: right - left, height: 52, borderColor: INK, borderWidth: 1 });
  w.text("領収金額 Amount", left + 16, 630, 10, MUTE);
  w.right(`${yen(received)} -（税込）`, right - 16, 628, 22);

  const purpose = booking.purpose === "studio" ? "ご宿泊・撮影利用代金" : "ご宿泊代金";
  w.text(
    isCancelled
      ? `但し　${property.name} ご予約（${booking.checkIn}〜${booking.checkOut}）のキャンセル料として`
      : `但し　${property.name} ${purpose}として（${booking.checkIn}〜${booking.checkOut}・${booking.nights}泊）`,
    left,
    588,
    10,
  );
  w.text("上記正に領収いたしました。 Received with thanks.", left, 570, 9, MUTE);

  // Breakdown
  let y = 532;
  w.text("内訳 Details", left, y, 11);
  y -= 10;
  w.line(left, y, right, y);
  const rows: [string, number][] = [];
  if (isCancelled) {
    rows.push(["ご予約金額 Original total", booking.grandTotal]);
    rows.push(["返金額 Refunded", -booking.refundAmount]);
    rows.push(["キャンセル料（不課税）Cancellation fee", received]);
  } else {
    rows.push([`宿泊料金 Accommodation（${booking.nights}泊）`, booking.accommodationTotal]);
    rows.push(["清掃費 Cleaning fee", booking.cleaningFee]);
    for (const a of booking.selectedAddons) {
      rows.push([`オプション ${a.nameJa}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`, a.total]);
    }
    const lodgingTax = booking.priceBreakdown?.lodgingTax ?? 0;
    const exclusiveTax = booking.priceBreakdown?.consumptionTaxExclusive ?? 0;
    if (exclusiveTax > 0) rows.push(["消費税 Consumption tax (10%)", exclusiveTax]);
    if (lodgingTax > 0) rows.push(["宿泊税等（不課税） Lodging tax", lodgingTax]);
    if (booking.refundAmount > 0) rows.push(["返金 Refund", -booking.refundAmount]);
  }
  for (const [label, amount] of rows) {
    y -= 20;
    w.text(label, left + 4, y, 10);
    w.right(amount < 0 ? `-${yen(-amount)}` : yen(amount), right - 4, y, 10);
    w.line(left, y - 7, right, y - 7);
  }
  y -= 22;
  w.text("合計 Total", left + 4, y, 11);
  w.right(yen(received), right - 4, y, 12);

  // Tax summary (invoice requirements)
  y -= 36;
  w.text("税率別内訳 Tax summary", left, y, 11);
  y -= 8;
  w.line(left, y, right, y);
  if (isCancelled) {
    y -= 18;
    w.text("不課税（キャンセル料）", left + 4, y, 10);
    w.right(yen(received), right - 4, y, 10);
  } else {
    // 一部を返金したあとは、実際に受け取った金額から税額を求める
    const lodgingTax = Math.min(booking.priceBreakdown?.lodgingTax ?? 0, received);
    const taxableTotal = received - lodgingTax;
    const consumption = taxIncludedIn(taxableTotal);
    y -= 18;
    w.text("10%対象（税込） Taxable at 10%", left + 4, y, 10);
    w.right(yen(taxableTotal), right - 4, y, 10);
    y -= 18;
    w.text("　うち消費税額 Consumption tax", left + 4, y, 10);
    w.right(yen(consumption), right - 4, y, 10);
    if (lodgingTax > 0) {
      y -= 18;
      w.text("不課税（宿泊税等）", left + 4, y, 10);
      w.right(yen(lodgingTax), right - 4, y, 10);
    }
  }

  // Payment & issuer
  y -= 40;
  w.text(`取引年月日 Transaction date: ${paidDate}`, left, y, 9, MUTE);
  y -= 14;
  w.text(`お支払方法 Payment: ${booking.paymentMethod === "stripe" ? "クレジットカード（Stripe）" : "デモ決済"}`, left, y, 9, MUTE);
  y -= 14;
  w.text(`宿泊日 Stay: ${formatDate(booking.checkIn, "ja")} 〜 ${formatDate(booking.checkOut, "ja")}`, left, y, 9, MUTE);

  const issuerTop = 170;
  page.drawRectangle({ x: 320, y: issuerTop - 92, width: right - 320, height: 104, color: rgb(0.97, 0.97, 0.97) });
  w.text("発行者 Issuer", 334, issuerTop - 6, 9, MUTE);
  w.text(property.entityName, 334, issuerTop - 24, 11);
  const issuerAddress = property.entityAddress ?? PUBLIC_ADDRESS.ja;
  const addressLines = issuerAddress.match(/.{1,26}/g) ?? [issuerAddress];
  addressLines.slice(0, 2).forEach((line, i) => w.text(line, 334, issuerTop - 42 - i * 13, 8, MUTE));
  if (property.issueQualifiedInvoice && property.invoiceRegistrationNumber) {
    w.text(`登録番号 ${property.invoiceRegistrationNumber}`, 334, issuerTop - 78, 10);
  } else {
    w.text("（適格請求書発行事業者の登録番号の記載なし）", 334, issuerTop - 78, 8, MUTE);
  }

  w.text("※本領収書は電子的に発行されたものであり、収入印紙は不要です。", left, 60, 8, MUTE);
  w.text(`${property.licenseType === "ryokan" ? "旅館業許可" : "住宅宿泊事業届出番号"}: ${property.licenseNumber ?? "-"}`, left, 46, 8, MUTE);

  return pdf.save();
}
