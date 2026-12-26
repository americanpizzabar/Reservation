import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyInventoryRates, syncLogs } from "@/db/schema";
import { quoteStay } from "@/lib/booking/service";
import { importIcal, refreshIfStale, syncRates } from "@/lib/channel-sync/service";
import { fetchPublicText, parsePriceString } from "@/lib/channel-sync/types";
import { addDays, eachNight, todayInTokyo } from "@/lib/dates";
import { checkout } from "./helpers/booking";
import { openTestSite, type TestSite } from "./helpers/site";
import { fakeStripe } from "./helpers/stripe";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mails = vi.hoisted(() => [] as { subject: string }[]);
vi.mock("@/lib/email/send", () => ({ sendEmail: async (mail: { subject: string }) => (mails.push(mail), true) }));

let site: TestSite;
const day = (n: number) => addDays(todayInTokyo(), n);
/** 外部サイトの代役：URL ごとに応答を決める */
let web: Record<string, () => Response>;
let requests: string[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  mails.length = 0;
  requests = [];
  web = {};
  vi.stubGlobal("fetch", async (input: string) => {
    requests.push(input);
    const answer = web[new URL(input).origin + new URL(input).pathname];
    if (!answer) throw new Error(`unexpected request: ${input}`);
    return answer();
  });
  site = await openTestSite();
  site.useStripe(fakeStripe().stripe);
  vi.stubEnv("OWNER_NOTIFICATION_EMAIL", "owner@example.com");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  site.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("rates from another booking site", () => {
  const FEED = "https://feed.example.com/rates";
  type FeedDay = { date: string; price: unknown; available?: boolean };
  let feed: { currency?: string; days: FeedDay[] };

  beforeEach(async () => {
    vi.stubEnv("AIRBNB_PRICE_STRATEGY", "feed");
    vi.stubEnv("AIRBNB_PRICE_FEED_URL", FEED);
    await site.configure({ syncProvider: "airbnb_mirror", externalPropertyId: "123", directRateMultiplier: 1, minNightsDefault: 1 });
    feed = { days: eachNight(day(0), day(60)).map((date) => ({ date, price: 50_000, available: true })) };
    web[FEED] = () => Response.json(feed);
    expect((await syncRates(site.property)).ok).toBe(true);
    await site.configure({});
  });
  const rows = async () => new Map((await site.db.select().from(dailyInventoryRates)).map((r) => [r.date, r]));
  const quote = (from: number, to: number) =>
    quoteStay({ property: site.property, checkIn: day(from), checkOut: day(to), adults: 2, children: 0, purpose: "stay", addons: [] });

  it("uses the price checked at checkout for that guest only", async () => {
    feed.days[10].price = 40_000;
    feed.days[11].price = 81_000;
    const { breakdown } = await checkout(site, day(10), day(12));
    expect(breakdown.accommodationTotal).toBe(121_000);
    // ほかの人に見せる日別の料金は、次の取り込みまで変えない（平均の金額で上書きしない）
    expect((await quote(20, 21)).breakdown.accommodationTotal).toBe(50_000);
    const saved = await rows();
    expect([saved.get(day(10))?.syncedPrice, saved.get(day(11))?.syncedPrice]).toEqual([50_000, 50_000]);
  });

  it("does not close a whole month because one night in it was taken", async () => {
    feed.days[25].available = false;
    await expect(checkout(site, day(5), day(30))).rejects.toMatchObject({ code: "unavailable" });
    expect((await quote(5, 10)).error).toBeNull();
    // 少し前に取り込んだばかりなら、続けて試されても取り込み直さない
    await site.configure({});
    expect(await refreshIfStale(site.property)).toBe(false);
    vi.setSystemTime(Date.now() + 16 * 60_000);
    await expect(checkout(site, day(5), day(30))).rejects.toMatchObject({ code: "unavailable" });
    await site.configure({});
    expect(await refreshIfStale(site.property)).toBe(true);
    expect((await quote(5, 10)).error).toBeNull();
    expect((await quote(25, 26)).error).toMatchObject({ code: "unavailable" });
  });

  it("never sells a night for 0 yen or takes over another currency", async () => {
    feed.days[10].price = 0;
    feed.days[11].price = -5;
    feed.days[12].price = "¥61,000";
    await syncRates(site.property);
    const saved = await rows();
    expect([10, 11, 12].map((n) => saved.get(day(n))?.syncedPrice)).toEqual([50_000, 50_000, 61_000]);
    expect([0, -1, 0.2, Number.NaN, "0", ""].map(parsePriceString)).toEqual([null, null, null, null, null, null]);

    feed = { currency: "USD", days: feed.days.map((d) => ({ ...d, price: 300 })) };
    expect((await syncRates(site.property)).ok).toBe(false);
    expect((await quote(20, 21)).breakdown.accommodationTotal).toBe(50_000);
    expect(mails.length).toBe(1);
  });

  it("refreshes once when many people open the calendar at the same time", async () => {
    vi.setSystemTime(Date.now() + 7 * 3600_000);
    requests.length = 0;
    const results = await Promise.all(Array.from({ length: 8 }, () => refreshIfStale(site.property)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(requests).toHaveLength(1);
  });
});

describe("importing a calendar", () => {
  const ICAL = "https://www.example.com/calendar.ics";
  const calendar = (...lines: string[]) => ["BEGIN:VCALENDAR", ...lines, "END:VCALENDAR"].join("\r\n");
  const event = (from: string, to: string) => ["BEGIN:VEVENT", `DTSTART;VALUE=DATE:${from.replaceAll("-", "")}`, `DTEND;VALUE=DATE:${to.replaceAll("-", "")}`, "END:VEVENT"];
  const booked = async () =>
    (await site.db.select().from(dailyInventoryRates).where(eq(dailyInventoryRates.icalBlocked, true))).map((r) => r.date).sort();

  beforeEach(async () => {
    await site.configure({ syncProvider: "manual", airbnbIcalUrl: ICAL });
    web[ICAL] = () => new Response(calendar(...event(day(10), day(12))));
    expect((await importIcal(site.property)).ok).toBe(true);
    expect(await booked()).toEqual([day(10), day(11)]);
  });

  it.each([
    ["is cut off", () => new Response("BEGIN:VCALENDAR\r\nVERSION:2.0")],
    ["is an error page", () => new Response("<html>busy</html>")],
    ["fails", () => new Response("no", { status: 503 })],
    ["is far too large", () => new Response(calendar("X".repeat(3_000_000)))],
    ["points to a private address", () => new Response(null, { status: 302, headers: { location: "https://127.0.0.1/a.ics" } })],
    ["leaves https", () => new Response(null, { status: 302, headers: { location: "http://www.example.com/a.ics" } })],
    ["redirects forever", () => new Response(null, { status: 302, headers: { location: ICAL } })],
  ])("keeps the known reservations when the answer %s", async (_, answer) => {
    web[ICAL] = answer;
    expect((await importIcal(site.property)).ok).toBe(false);
    expect(await booked()).toEqual([day(10), day(11)]);
    expect(requests.every((r) => r.startsWith("https://www.example.com/"))).toBe(true);
  });

  it("follows a redirect to another public site", async () => {
    web[ICAL] = () => new Response(null, { status: 301, headers: { location: "https://www.example.jp/new.ics" } });
    web["https://www.example.jp/new.ics"] = () => new Response(calendar(...event(day(20), day(21))));
    expect((await importIcal(site.property)).ok).toBe(true);
    expect(await booked()).toEqual([day(20)]);
    await expect(fetchPublicText("https://localhost/", { accept: "*/*", timeoutMs: 1000, maxBytes: 10 })).rejects.toThrow();
  });

  it("tells the owner once a week about entries it cannot read", async () => {
    web[ICAL] = () => new Response(calendar(...event(day(10), day(12)), ...event("2027-02-30", "2027-02-31")));
    await importIcal(site.property);
    await importIcal(site.property);
    vi.setSystemTime(Date.now() + 86_400_000);
    await importIcal(site.property);
    expect(mails).toHaveLength(1);
    const logs = await site.db.select().from(syncLogs).where(eq(syncLogs.status, "warning"));
    expect(logs.filter((l) => l.message?.includes("読み取れない予定が 1件"))).toHaveLength(3);
    vi.setSystemTime(Date.now() + 7 * 86_400_000);
    await importIcal(site.property);
    expect(mails).toHaveLength(2);
  });
});
