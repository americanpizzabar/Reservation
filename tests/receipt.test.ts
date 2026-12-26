import { PDFDocument, PDFPage } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Booking, Property } from "@/db/schema";
import { isReceiptAvailable } from "@/lib/booking/service";
import { renderReceiptPdf } from "@/lib/receipt";

const property = {
  name: "LUMINA FUJI",
  entityName: "合同会社サンプル",
  entityAddress: null,
  issueQualifiedInvoice: true,
  invoiceRegistrationNumber: "T1234567890123",
  licenseType: "ryokan",
  licenseNumber: null,
} as Property;

const booking = {
  bookingCode: "LMN-AAA111",
  guestName: "Alex Morgan",
  purpose: "stay",
  checkIn: "2027-01-10",
  checkOut: "2027-01-12",
  nights: 2,
  accommodationTotal: 100_000,
  cleaningFee: 15_000,
  selectedAddons: [],
  priceBreakdown: { lodgingTax: 1_600, consumptionTaxExclusive: 0 },
  grandTotal: 116_600,
  refundAmount: 0,
  refundPendingSince: null,
  consumptionTaxIncluded: 10_454,
  paidAt: new Date("2026-12-01T03:00:00Z"),
  status: "confirmed",
  paymentMethod: "stripe",
} as unknown as Booking;

/** 領収書に書かれた文字を、書いた順に集める */
async function linesOf(overrides: Partial<Booking>) {
  const draw = vi.spyOn(PDFPage.prototype, "drawText");
  const bytes = await renderReceiptPdf({ ...booking, ...overrides }, property);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  const calls = draw.mock.calls;
  draw.mockRestore();
  return { lines: calls.map(([text]) => text), calls };
}
/** 見出しの右側に書かれた金額 */
const amountAfter = (lines: string[], label: string) => lines[lines.findIndex((l) => l.includes(label)) + 1];

afterEach(() => vi.restoreAllMocks());

describe("receipt", () => {
  it("shows the tax for the amount received", async () => {
    const { lines } = await linesOf({});
    expect(amountAfter(lines, "Amount")).toContain("¥116,600");
    expect(amountAfter(lines, "Taxable at 10%")).toBe("¥115,000");
    expect(amountAfter(lines, "Consumption tax")).toBe("¥10,454");
    expect(amountAfter(lines, "不課税（宿泊税等）")).toBe("¥1,600");
  });

  it("works out the tax again after part of the money was returned", async () => {
    const { lines } = await linesOf({ refundAmount: 50_000 });
    expect(amountAfter(lines, "Amount")).toContain("¥66,600");
    expect(amountAfter(lines, "Taxable at 10%")).toBe("¥65,000");
    expect(amountAfter(lines, "　うち消費税額")).toBe("¥5,909");
    const small = await linesOf({ refundAmount: 115_600 });
    expect(amountAfter(small.lines, "Taxable at 10%")).toBe("¥0");
    expect(amountAfter(small.lines, "不課税（宿泊税等）")).toBe("¥1,000");
  });

  it.each([["emoji and rare characters", "山田 😀 𠮷野 \u{1F468}\u200D\u{1F469}"], ["a very long name", "寿限無".repeat(33)], ["right-to-left text", "محمد علي"]])("copes with %s", async (_, guestName) => {
    const { calls } = await linesOf({ guestName });
    const name = calls.find(([, options]) => options?.y === 690 && options.x === 56)!;
    const width = (name[1]!.font as unknown as { widthOfTextAtSize(t: string, s: number): number }).widthOfTextAtSize(name[0], name[1]!.size!);
    expect(width).toBeLessThanOrEqual(300.1);
  });

  it("is offered only for money that was kept", () => {
    const available = (values: Partial<Booking>) => isReceiptAvailable({ ...booking, ...values });
    expect(available({})).toBe(true);
    expect(available({ refundAmount: 50_000 })).toBe(true);
    expect(available({ paidAt: null })).toBe(false);
    expect(available({ refundAmount: 116_600 })).toBe(false);
    // 成立しなかった予約：返金が終わっていないあいだも、領収書は出さない
    expect(available({ status: "cancelled", refundPendingSince: new Date() })).toBe(false);
  });
});
