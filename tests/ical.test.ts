import { describe, expect, it } from "vitest";
import { blockedNightsFromEvents, buildIcal, nightsToRanges, parseIcal } from "@/lib/ical";

const AIRBNB = [
  "BEGIN:VCALENDAR",
  "PRODID;X-RICAL-TZSOURCE=TZINFO:-//Airbnb Inc//Hosting Calendar 1.0//EN",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20270113",
  "DTSTART;VALUE=DATE:20270110",
  "UID:1418fb94e984-reserved@airbnb.com",
  "DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/details/HMXXXX\\nPhone Number (Last 4 Digits): 1234",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20270120",
  "DTEND;VALUE=DATE:20270122",
  "UID:blocked-1@airbnb.com",
  "SUMMARY:Airbnb (Not available)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20270201",
  "DTEND;VALUE=DATE:20270203",
  "UID:cancelled-1",
  "STATUS:CANCELLED",
  "SUMMARY:Cancelled",
  "END:VEVENT",
  "BEGIN:VEVENT",
  // 15:00 UTC = 00:00 JST next day
  "DTSTART:20270304T150000Z",
  "UID:datetime-1",
  "SUMMARY:Folded summ",
  " ary line",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcal", () => {
  const events = parseIcal(AIRBNB);
  it("parses all-day events, folded lines and UTC date-times (converted to JST)", () => {
    expect(events).toHaveLength(4);
    expect(events[0]).toMatchObject({ start: "2027-01-10", end: "2027-01-13", summary: "Reserved" });
    expect(events[2].status).toBe("CANCELLED");
    expect(events[3]).toMatchObject({ start: "2027-03-05", end: "2027-03-06", summary: "Folded summary line" });
  });
  it("blocks nights of non-cancelled events only (checkout day stays open)", () => {
    expect([...blockedNightsFromEvents(events)].sort()).toEqual([
      "2027-01-10",
      "2027-01-11",
      "2027-01-12",
      "2027-01-20",
      "2027-01-21",
      "2027-03-05",
    ]);
  });
});

describe("nightsToRanges", () => {
  it("merges consecutive nights into [start, end) ranges", () => {
    expect(nightsToRanges(["2027-01-12", "2027-01-10", "2027-01-11", "2027-01-11", "2027-01-20"])).toEqual([
      { start: "2027-01-10", end: "2027-01-13" },
      { start: "2027-01-20", end: "2027-01-21" },
    ]);
  });
});

describe("buildIcal", () => {
  const text = buildIcal({
    calendarName: "LUMINA FUJI; direct",
    now: new Date("2027-01-01T00:00:00Z"),
    events: [
      {
        uid: "b1@lumina",
        start: "2027-01-10",
        end: "2027-01-12",
        summary: "Reserved, direct",
        description: "予約番号 LMN-ABC123 — 自社サイトからの直接予約です。".repeat(3),
      },
    ],
  });
  it("uses CRLF, escapes text and folds lines at 75 octets", () => {
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text).toContain("X-WR-CALNAME:LUMINA FUJI\\; direct");
    expect(text).toContain("DTSTART;VALUE=DATE:20270110");
    expect(text).toContain("SUMMARY:Reserved\\, direct");
    for (const line of text.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
  });
  it("round-trips through the parser", () => {
    const [ev] = parseIcal(text);
    expect(ev).toMatchObject({ uid: "b1@lumina", start: "2027-01-10", end: "2027-01-12", summary: "Reserved, direct" });
  });
});
