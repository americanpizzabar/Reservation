import { describe, expect, it } from "vitest";
import { addDaysISO, formatLongDate, longDateAround } from "@/lib/calendar-utils";

describe("longDateAround", () => {
  it("splits the spoken date around the visible day number", () => {
    expect(longDateAround("2026-12-26", "en")).toEqual(["Saturday, December ", ", 2026"]);
    expect(longDateAround("2026-12-26", "ja")).toEqual(["2026年12月", "日土曜日"]);
    expect(longDateAround("2027-01-01", "ja")).toEqual(["2027年1月", "日金曜日"]);
  });

  it("joins back to the full date for every day of two years", () => {
    for (const locale of ["en", "ja"]) {
      for (let i = 0; i < 730; i++) {
        const date = addDaysISO("2026-12-26", i);
        const [before, after] = longDateAround(date, locale);
        expect(`${before}${Number(date.slice(8))}${after}`).toBe(formatLongDate(date, locale));
        expect(before).not.toBe("");
      }
    }
  });
});
