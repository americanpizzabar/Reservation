import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { isJapaneseHoliday, isPeakNight } from "@/lib/holidays";

/** 内閣府「国民の祝日」の一覧（振替休日・国民の休日を含む） */
const OFFICIAL: Record<number, string> = {
  2025: "01-01 01-13 02-11 02-23 02-24 03-20 04-29 05-03 05-04 05-05 05-06 07-21 08-11 09-15 09-23 10-13 11-03 11-23 11-24",
  2026: "01-01 01-12 02-11 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23",
  2027: "01-01 01-11 02-11 02-23 03-21 03-22 04-29 05-03 05-04 05-05 07-19 08-11 09-20 09-23 10-11 11-03 11-23",
  2028: "01-01 01-10 02-11 02-23 03-20 04-29 05-03 05-04 05-05 07-17 08-11 09-18 09-22 10-09 11-03 11-23",
};

describe("Japanese holidays", () => {
  it.each(Object.keys(OFFICIAL).map(Number))("matches the calendar of %i", (year) => {
    const found: string[] = [];
    for (let d = `${year}-01-01`; d <= `${year}-12-31`; d = addDays(d, 1)) if (isJapaneseHoliday(d)) found.push(d.slice(5));
    expect(found.join(" ")).toBe(OFFICIAL[year]);
  });

  it("keeps working for the years ahead without an update", () => {
    for (let year = 2029; year <= 2060; year++) {
      let count = 0;
      for (let d = `${year}-01-01`; d <= `${year}-12-31`; d = addDays(d, 1)) if (isJapaneseHoliday(d)) count++;
      expect(count, String(year)).toBeGreaterThanOrEqual(16);
      // 祝日は16日。日曜と重なる年は振替休日の分だけ増える（2052年は5日増えて21日）
      expect(count, String(year)).toBeLessThanOrEqual(22);
      expect(isPeakNight(`${year - 1}-12-31`)).toBe(true);
    }
  });
});
