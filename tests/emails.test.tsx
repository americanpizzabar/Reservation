import { createElement } from "react";
import { render } from "react-email";
import { describe, expect, it } from "vitest";
import type { Booking, Property } from "@/db/schema";
import { BookingConfirmationEmail } from "@/emails/booking-confirmation";
import { CancellationEmail } from "@/emails/cancellation";

const JAPANESE = /[ぁ-んァ-ヶ一-龠〜]/;
const property = {
  name: "LUMINA FUJI",
  checkInTime: "15:00",
  checkOutTime: "11:00",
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
