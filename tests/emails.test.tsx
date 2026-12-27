import { createElement } from "react";
import { render } from "react-email";
import { describe, expect, it } from "vitest";
import type { Booking, Property } from "@/db/schema";
import { BookingConfirmationEmail } from "@/emails/booking-confirmation";
import { CancellationEmail } from "@/emails/cancellation";
import { NotCompletedEmail } from "@/emails/not-completed";

const JAPANESE = /[ぁ-んァ-ヶ一-龠〜]/;
const property = {
  name: "LUMINA FUJI",
  checkInTime: "15:00",
  checkOutTime: "10:00",
  licenseType: "minpaku",
  licenseNumber: "M190059704",
} as Property;
const booking = (locale: "en" | "ja") =>
  ({
    locale,
    bookingCode: "LMN-TEST01",
    guestName: "Alex Morgan",
    checkIn: "2027-01-12",
    checkOut: "2027-01-13",
    nights: 1,
    adults: 2,
    children: 0,
    accommodationTotal: 45_695,
    cleaningFee: 22_000,
    addonsTotal: 0,
    selectedAddons: [] as Booking["selectedAddons"],
    taxTotal: 400,
    grandTotal: 68_095,
  }) as Booking;
const portalUrl = "https://example.com/stays/LMN-TEST01?t=abc";
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/style="[^"]*"/g, "").replace(/<!--[\s\S]*?-->/g, "");

describe("booking confirmation email", () => {
  it("is entirely in English for English bookings", async () => {
    const html = text(await render(createElement(BookingConfirmationEmail, { booking: booking("en"), property, portalUrl })));
    expect(html).not.toMatch(JAPANESE);
    expect(html).toContain("LUMINA FUJI");
    expect(html).toContain("Stay (1 night)");
    expect(html).toContain("2 adults");
    expect(html).not.toContain("0 children");
    expect(html).toContain("¥68,095");
    expect(html).toContain("M190059704");
  });
  it("uses Japanese for Japanese bookings", async () => {
    const html = text(await render(createElement(BookingConfirmationEmail, { booking: booking("ja"), property, portalUrl })));
    expect(html).toContain("ご予約が確定しました");
    expect(html).toContain("宿泊料金（1泊）");
    expect(html).toContain("大人2名");
  });
  it("shows the times agreed for this booking, not the current standard times", async () => {
    const early = { addonId: "a", kind: "early_check_in", time: "13:00", nameJa: "アーリーチェックイン（13:00から）", nameEn: "Early check-in (from 13:00)", pricingType: "per_hour", unitPrice: 10_000, quantity: 1, total: 10_000 } as const;
    const b = { ...booking("en"), checkInTime: "13:00", checkOutTime: "09:30", selectedAddons: [early] };
    const html = text(await render(createElement(BookingConfirmationEmail, { booking: b, property, portalUrl })));
    expect(html).not.toMatch(JAPANESE);
    expect(html).toContain("from 13:00");
    expect(html).toContain("by 09:30");
    expect(html).toContain("Early check-in (from 13:00)");
    expect(html).toContain("¥10,000");
    expect(html).not.toContain("15:00");
  });
});

describe("cancellation email", () => {
  it("shows the refund and hides the card note when nothing is refunded", async () => {
    const some = text(await render(createElement(CancellationEmail, { booking: booking("en"), property, refundAmount: 68_095 })));
    expect(some).not.toMatch(JAPANESE);
    expect(some).toContain("¥68,095");
    expect(some).toContain("5 to 10 business days");
    const none = text(await render(createElement(CancellationEmail, { booking: booking("en"), property, refundAmount: 0 })));
    expect(none).not.toContain("5 to 10 business days");
  });
});

describe("reservation not completed email", () => {
  const url = "https://example.com/book/lumina-fuji";
  const html = async (locale: "en" | "ja", over: Partial<Booking>, reason: "conflict" | "not_completed") =>
    text(await render(createElement(NotCompletedEmail, { booking: { ...booking(locale), ...over }, property, reason, bookingUrl: url })));

  it("says the card was not charged when the authorisation was released", async () => {
    const en = await html("en", { paymentStatus: "unpaid", refundAmount: 0 }, "conflict");
    expect(en).not.toMatch(JAPANESE);
    expect(en).toContain("Your card has not been charged");
    expect(en).toContain("Choose other dates");
    const ja = await html("ja", { paymentStatus: "unpaid", refundAmount: 0 }, "not_completed");
    expect(ja).toContain("カードへのご請求はありません");
    expect(ja).toContain("もう一度予約する");
  });
  it("shows the refund when the payment had already gone through", async () => {
    const en = await html("en", { paymentStatus: "refunded", refundAmount: 68_095 }, "conflict");
    expect(en).toContain("¥68,095");
    expect(en).toContain("refunded in full");
    expect(en).not.toContain("has not been charged");
  });
});
