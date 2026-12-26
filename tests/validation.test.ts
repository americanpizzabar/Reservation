import { afterEach, describe, expect, it } from "vitest";
import { isAllowedMediaUrl, isSafeExternalUrl, parsePolicyJson, splitTags } from "@/lib/admin/validation";
import { isPeakNight } from "@/lib/holidays";
import { eachNight, isISODate, todayInTokyo } from "@/lib/dates";

describe("isSafeExternalUrl (SSRF guard for iCal import)", () => {
  it.each([
    ["https://www.airbnb.com/calendar/ical/123.ics?s=abc", true],
    ["http://www.airbnb.com/calendar/ical/123.ics", false],
    ["https://localhost/a.ics", false],
    ["https://127.0.0.1/a.ics", false],
    ["https://2130706433/a.ics", false],
    ["https://[::1]/a.ics", false],
    ["https://metadata.google.internal/", false],
    ["https://printer.local/", false],
    ["https://intranet/", false],
    ["not a url", false],
  ])("%s → %s", (url, expected) => {
    expect(isSafeExternalUrl(url)).toBe(expected);
  });
});

describe("isAllowedMediaUrl", () => {
  afterEach(() => {
    delete process.env.R2_PUBLIC_BASE_URL;
  });
  it("allows site paths and the configured R2 host only", () => {
    expect(isAllowedMediaUrl("/images/fuji/view.jpg")).toBe(true);
    expect(isAllowedMediaUrl("//evil.example.com/x.jpg")).toBe(false);
    expect(isAllowedMediaUrl("/\\evil.example.com/x.jpg")).toBe(false);
    expect(isAllowedMediaUrl("https://pub-123.r2.dev/a.jpg")).toBe(false);
    process.env.R2_PUBLIC_BASE_URL = "https://media.lumina.example";
    expect(isAllowedMediaUrl("https://media.lumina.example/p/a.jpg")).toBe(true);
    expect(isAllowedMediaUrl("http://media.lumina.example/p/a.jpg")).toBe(false);
    expect(isAllowedMediaUrl("https://media.lumina.example.evil.com/a.jpg")).toBe(false);
    expect(isAllowedMediaUrl("https://pub-123.r2.dev/a.jpg")).toBe(false);
  });
});

describe("parsePolicyJson / splitTags", () => {
  it("accepts a valid policy and rejects malformed input", () => {
    expect(parsePolicyJson('{"rules":[{"daysBefore":7,"refundPercent":50}],"refundCleaningFee":true}')).toEqual({
      rules: [{ daysBefore: 7, refundPercent: 50 }],
      refundCleaningFee: true,
      refundLodgingTax: true,
    });
    expect(parsePolicyJson('{"rules":[]}')).toBeNull();
    expect(parsePolicyJson("{oops")).toBeNull();
  });
  it("splits tags on commas, Japanese commas and newlines", () => {
    expect(splitTags("サウナ, 富士山ビュー、 焚き火\n\n BBQ ")).toEqual(["サウナ", "富士山ビュー", "焚き火", "BBQ"]);
  });
});

describe("dates & holidays", () => {
  it("computes the Tokyo calendar day", () => {
    expect(todayInTokyo(new Date("2026-12-06T14:59:59Z"))).toBe("2026-12-06");
    expect(todayInTokyo(new Date("2026-12-06T15:00:00Z"))).toBe("2026-12-07");
  });
  it("validates ISO dates and lists nights", () => {
    expect(isISODate("2027-02-29")).toBe(false);
    expect(isISODate("2028-02-29")).toBe(true);
    expect(eachNight("2027-12-30", "2028-01-02")).toEqual(["2027-12-30", "2027-12-31", "2028-01-01"]);
  });
  it("treats Fri, Sat and holiday eves as peak nights", () => {
    expect(isPeakNight("2027-01-15")).toBe(true); // Fri
    expect(isPeakNight("2027-01-16")).toBe(true); // Sat
    expect(isPeakNight("2027-01-17")).toBe(false); // Sun
    expect(isPeakNight("2027-05-02")).toBe(true); // eve of Constitution Day
    expect(isPeakNight("2027-01-13")).toBe(false); // Wed
  });
});
