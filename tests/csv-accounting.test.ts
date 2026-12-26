import { describe, expect, it } from "vitest";
import type { Booking, Property } from "@/db/schema";
import { freeeCsv, netAmount, receivedAmount, standardCsv } from "@/lib/accounting";
import { csvCell, toCsv } from "@/lib/csv";

describe("csv", () => {
  it("guards against formula injection and quotes special characters", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+81 90")).toBe("'+81 90");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("＝SUM(A1)")).toBe("'＝SUM(A1)");
    expect(csvCell("\n=1+1")).toBe(`"'\n=1+1"`);
    expect(csvCell(-1)).toBe("-1");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
  });
  it("prefixes a UTF-8 BOM and uses CRLF", () => {
    expect(toCsv(["a", "b"], [[1, "x"]])).toBe("﻿a,b\r\n1,x\r\n");
  });
});

const property = { id: "p1", name: "LUMINA FUJI", entityType: "corporation", entityName: "合同会社ルミナ" } as Property;
const baseBooking = {
  id: "b1",
  bookingCode: "LMN-AAA111",
  propertyId: "p1",
  checkIn: "2027-01-10",
  checkOut: "2027-01-12",
  nights: 2,
  accommodationTotal: 100_000,
  cleaningFee: 15_000,
  addonsTotal: 0,
  taxTotal: 1_600,
  grandTotal: 116_600,
  refundAmount: 0,
  stripeFee: 4_198,
  paidAt: new Date("2026-12-01T03:00:00Z"),
  status: "confirmed",
  paymentStatus: "paid",
  paymentMethod: "stripe",
  priceBreakdown: { lodgingTax: 1_600 },
} as unknown as Booking;

const parse = (csv: string) =>
  csv
    .replace(/^﻿/, "")
    .trim()
    .split("\r\n")
    .map((l) => l.split(","));

describe("accounting", () => {
  it("computes received and net amounts", () => {
    expect(receivedAmount(baseBooking)).toBe(116_600);
    expect(netAmount(baseBooking)).toBe(116_600 - 4_198);
    expect(netAmount({ ...baseBooking, stripeFee: null } as Booking)).toBeNull();
    expect(receivedAmount({ ...baseBooking, paidAt: null } as Booking)).toBe(0);
  });

  it("standard CSV contains one row per booking", () => {
    const rows = parse(standardCsv([{ booking: baseBooking, property }]));
    expect(rows).toHaveLength(2);
    expect(rows[1].slice(0, 4)).toEqual(["LMN-AAA111", "LUMINA FUJI", "法人", "合同会社ルミナ"]);
  });

  it("freee CSV splits sales, lodging tax (deposit) and Stripe fees; skips unpaid", () => {
    const rows = parse(
      freeeCsv([
        { booking: baseBooking, property },
        { booking: { ...baseBooking, id: "b2", bookingCode: "LMN-UNPAID", paidAt: null } as Booking, property },
      ]),
    ).slice(1);
    expect(rows.map((r) => [r[0], r[5], r[6], r[7], r[8]])).toEqual([
      ["収入", "売上高", "課税売上10%", "115000", "内税"],
      ["収入", "預り金", "対象外", "1600", ""],
      ["支出", "支払手数料", "非課仕入", "4198", ""],
    ]);
    expect(rows.every((r) => r[1] === "LMN-AAA111" && r[2] === "2026-12-01" && r[12] === "LUMINA FUJI")).toBe(true);
  });

  it("books the retained amount of a cancelled booking as non-taxable cancellation fee", () => {
    const cancelled = { ...baseBooking, status: "cancelled", paymentStatus: "partially_refunded", refundAmount: 58_300 } as Booking;
    const rows = parse(freeeCsv([{ booking: cancelled, property }])).slice(1);
    expect(rows[0].slice(5, 8)).toEqual(["雑収入", "対象外", "58300"]);
    expect(rows[0][11]).toBe("キャンセル料");
  });
});
