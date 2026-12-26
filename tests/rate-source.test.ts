import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateCalendarAction } from "@/app/admin/_actions/calendar";
import { updatePropertyAction } from "@/app/admin/_actions/properties";
import { bookings, dailyInventoryRates, syncLogs, type Property } from "@/db/schema";
import { adminCalendarMonth } from "@/lib/admin/queries";
import { quoteStay } from "@/lib/booking/service";
import { importIcal, refreshIfStale, syncRates } from "@/lib/channel-sync/service";
import { addDays, eachNight, firstOfMonth, todayInTokyo } from "@/lib/dates";
import { buildPublicCalendar } from "@/lib/properties";
import { checkout } from "./helpers/booking";
import { openTestSite, type TestSite } from "./helpers/site";
import { fakeStripe } from "./helpers/stripe";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, refresh: () => undefined }));
const mails = vi.hoisted(() => [] as { subject: string }[]);
vi.mock("@/lib/email/send", () => ({ sendEmail: async (mail: { subject: string }) => (mails.push(mail), true) }));
vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ user: { id: "u1", email: "owner@example.com" } }) }));

const ICAL = "https://www.example.com/calendar.ics";
const FEED = "https://feed.example.com/rates";
const HOUR = 3600_000;
const day = (n: number) => addDays(todayInTokyo(), n);

let site: TestSite;
/** 外部サイトの代役：URL ごとに応答を決める */
let web: Record<string, () => Response>;
let requests: string[];
let feedDays: { date: string; price: number; available?: boolean; minNights?: number }[];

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
  vi.stubEnv("AIRBNB_PRICE_STRATEGY", "feed");
  vi.stubEnv("AIRBNB_PRICE_FEED_URL", FEED);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await site.configure({ directRateMultiplier: 1, minNightsDefault: 1, fallbackWeekdayPrice: 70_000, fallbackWeekendPrice: 70_000, baseCleaningFee: 20_000 });
});
afterEach(() => {
  site.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);
const quote = async (from: number, to: number) => {
  const { breakdown, error } = await quoteStay({ property: await site.configure({}), checkIn: day(from), checkOut: day(to), adults: 2, children: 0, purpose: "stay", addons: [] });
  return { price: breakdown.accommodationTotal, cleaning: breakdown.cleaningFee, error: error?.code ?? null };
};

const calendar = (...stays: [number, number][]) =>
  new Response(
    ["BEGIN:VCALENDAR", ...stays.flatMap(([a, b]) => ["BEGIN:VEVENT", `DTSTART;VALUE=DATE:${day(a).replaceAll("-", "")}`, `DTEND;VALUE=DATE:${day(b).replaceAll("-", "")}`, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n"),
  );
const down = () => new Response("busy", { status: 503 });

/** 管理画面の「物件」のフォームと同じ内容を送る */
async function save(changes: Partial<Record<keyof Property, string>>) {
  const property = await site.configure({});
  const form = new FormData();
  for (const [key, value] of Object.entries(property)) {
    if (value == null || typeof value === "object") continue;
    if (typeof value === "boolean") {
      if (value) form.set(key, "on");
    } else form.set(key, String(value));
  }
  form.set("cancellationPolicy", JSON.stringify(property.cancellationPolicy));
  for (const amenity of property.amenities) form.append("amenities", amenity);
  for (const [key, value] of Object.entries(changes)) form.set(key, value);
  const result = await updatePropertyAction(null, form);
  await site.configure({});
  return result;
}

const calendarAction = (op: string, from: number, to = from) => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ propertyId: site.property.id, from: day(from), to: day(to), op })) form.set(k, v);
  return updateCalendarAction(null, form);
};

/** 掲載サイトの料金と空室を取り込んだ状態にする（40日先まで1泊5万円・最低2泊・清掃費1.2万円、10日後と11日後は予約済み） */
async function mirror() {
  await site.configure({ syncProvider: "airbnb_mirror", externalPropertyId: "123" });
  feedDays = eachNight(day(0), day(40)).map((date, i) => ({ date, price: 50_000, minNights: 2, available: i !== 10 && i !== 11 }));
  web[FEED] = () => Response.json({ cleaningFee: 12_000, days: feedDays });
  expect((await syncRates(site.property)).ok).toBe(true);
  await site.configure({});
}

describe("prices that are no longer refreshed", () => {
  it("are used for three days, then the registered prices apply", async () => {
    await mirror();
    expect(await quote(20, 22)).toEqual({ price: 100_000, cleaning: 12_000, error: null });
    web[FEED] = down;
    pass(71 * HOUR);
    expect((await syncRates(site.property)).ok).toBe(false);
    // ほかの操作で行が書き換わっても、料金を取り込んだ時刻は新しくならない
    await calendarAction("minNights", 20).catch(() => undefined);
    expect((await quote(20, 22)).price).toBe(100_000);
    pass(2 * HOUR);
    expect((await quote(20, 22)).price).toBe(140_000);
    const shown = await buildPublicCalendar(site.property, day(20), day(20));
    expect(shown[0].price).toBe(70_000);
    const admin = (await adminCalendarMonth(site.property, firstOfMonth(day(20)))).find((d) => d.date === day(20))!;
    expect(admin).toMatchObject({ source: "fallback", syncedPrice: null, price: 70_000 });
    // 取り込みが戻れば、また取り込んだ料金になる
    web[FEED] = () => Response.json({ days: feedDays });
    expect((await syncRates(site.property)).ok).toBe(true);
    expect((await quote(20, 22)).price).toBe(100_000);
  });
});

describe("changing where rates and availability come from", () => {
  it("applies the registered prices and conditions after switching to manual, and keeps taken nights closed until the owner opens them", async () => {
    await mirror();
    await site.setDays({ [day(15)]: { bookingId: "bk_own", isAvailable: false } });
    expect((await quote(20, 21)).error).toBe("min_nights");
    const result = await save({ syncProvider: "manual" });
    expect(result).toMatchObject({ ok: true });
    expect(result!.message).toContain("2日");
    expect(await quote(20, 21)).toEqual({ price: 70_000, cleaning: 20_000, error: null });
    expect((await quote(10, 12)).error).toBe("unavailable");

    expect(await calendarAction("unblock", 10, 15)).toMatchObject({ ok: true });
    expect((await quote(10, 12)).error).toBeNull();
    // 自社の予約の日は、だれも開けられない
    expect((await quote(15, 16)).error).toBe("unavailable");
  });

  it("keeps the nights of a removed calendar closed, and lets the owner open them", async () => {
    await site.configure({ syncProvider: "manual", airbnbIcalUrl: ICAL });
    web[ICAL] = () => calendar([10, 12]);
    await importIcal(site.property);
    expect((await quote(10, 12)).error).toBe("unavailable");
    const result = await save({ airbnbIcalUrl: "" });
    expect(result!.message).toContain("2日");
    expect((await quote(10, 12)).error).toBe("unavailable");
    await calendarAction("unblock", 10, 11);
    expect((await quote(10, 12)).error).toBeNull();
  });

  it("reads a newly registered calendar right away and says so if it cannot", async () => {
    await site.configure({ syncProvider: "manual" });
    web[ICAL] = () => calendar([10, 12]);
    expect(await save({ airbnbIcalUrl: ICAL })).toMatchObject({ ok: true });
    expect((await quote(10, 12)).error).toBe("unavailable");
    const other = "https://www.example.org/wrong.ics";
    web[other] = () => new Response("<html>not found</html>", { status: 404 });
    const result = await save({ airbnbIcalUrl: other });
    expect(result).toMatchObject({ ok: false });
    expect(site.property.airbnbIcalUrl).toBe(other);
    // 新しいカレンダーを一度も読めていない間は、受け付けない
    await expect(checkout(site, day(20), day(21))).rejects.toMatchObject({ code: "verification_failed" });
  });

  it("does not read anything again when the source stays the same", async () => {
    await mirror();
    const reads = requests.length;
    expect(await save({ name: "LUMINA FUJI II" })).toMatchObject({ ok: true, message: "保存しました" });
    expect(requests).toHaveLength(reads);
    expect((await quote(20, 22)).price).toBe(100_000);
  });

  it("never offers invented rates on the real site", async () => {
    await site.configure({ syncProvider: "manual" });
    expect(await save({ syncProvider: "mock" })).toMatchObject({ ok: false });
    expect(site.property.syncProvider).toBe("manual");
  });

  it("does not use an answer that arrives after the source was changed", async () => {
    await mirror();
    const before = site.property;
    web[FEED] = () => Response.json({ days: feedDays.map((d) => ({ ...d, available: false })) });
    const original = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string) => {
      const answer = await original(input);
      await save({ syncProvider: "manual" });
      return answer;
    });
    expect((await syncRates(before)).ok).toBe(true);
    expect((await quote(20, 21)).error).toBeNull();
  });
});

describe("when other sites' reservations cannot be read", () => {
  beforeEach(async () => {
    await site.configure({ syncProvider: "manual", airbnbIcalUrl: ICAL });
    web[ICAL] = () => calendar([10, 12]);
    await importIcal(site.property);
    await site.configure({});
    web[ICAL] = down;
  });

  it("still accepts bookings for a few hours, then stops until the calendar is readable again", async () => {
    pass(5 * HOUR);
    await expect(checkout(site, day(20), day(21))).resolves.toMatchObject({ paymentMode: "stripe" });
    pass(2 * HOUR);
    await expect(checkout(site, day(22), day(23))).rejects.toMatchObject({ code: "verification_failed", status: 503 });
    expect(await site.db.select().from(bookings)).toHaveLength(1);
    expect(await site.db.select().from(dailyInventoryRates).where(eq(dailyInventoryRates.date, day(22)))).toHaveLength(0);
    const logs = await site.db.select().from(syncLogs).where(and(eq(syncLogs.syncType, "ical_import"), eq(syncLogs.status, "error")));
    expect(logs.at(-1)!.message).toContain("予約の受付を止めています");

    web[ICAL] = () => calendar([10, 12], [24, 25]);
    await expect(checkout(site, day(22), day(23))).resolves.toMatchObject({ paymentMode: "stripe" });
    await expect(checkout(site, day(24), day(25))).rejects.toMatchObject({ code: "unavailable" });
  });

  it("applies the same rule to a mirrored listing, but allows a trial booking before any source is registered", async () => {
    await site.configure({ syncProvider: "airbnb_mirror", externalPropertyId: "123", airbnbIcalUrl: null, lastRatesSyncAt: new Date() });
    web[FEED] = down;
    await expect(checkout(site, day(20), day(21))).resolves.toMatchObject({ paymentMode: "stripe" });
    pass(7 * HOUR);
    await site.configure({});
    await expect(checkout(site, day(22), day(23))).rejects.toMatchObject({ code: "verification_failed" });
    await site.configure({ externalPropertyId: null, lastRatesSyncAt: null });
    await expect(checkout(site, day(22), day(23))).resolves.toMatchObject({ paymentMode: "stripe" });
  });

  it("does not count an answer without availability as a check", async () => {
    await mirror();
    pass(7 * HOUR);
    const open = feedDays.map((d) => ({ ...d, available: true, minNights: 1 }));
    // 応答はあるが、空・一部の日だけ・料金だけ
    for (const days of [[], open.slice(0, 20), open.map(({ date, price }) => ({ date, price }))]) {
      web[FEED] = () => Response.json({ days });
      await expect(checkout(site, day(20), day(22))).rejects.toMatchObject({ code: "verification_failed", status: 503 });
    }
    // 1泊でも埋まっていると分かれば、ほかの日が不明でも満室として断る
    web[FEED] = () => Response.json({ days: [{ date: day(21), available: false }] });
    await expect(checkout(site, day(20), day(22))).rejects.toMatchObject({ code: "unavailable" });
    web[FEED] = () => Response.json({ days: open });
    await expect(checkout(site, day(20), day(22))).resolves.toMatchObject({ liveVerified: true });
  });

  it("asks for a calendar when the rate source has prices only", async () => {
    await site.configure({ syncProvider: "airbnb_mirror", externalPropertyId: "123", airbnbIcalUrl: null });
    web[FEED] = () => Response.json({ days: eachNight(day(0), day(40)).map((date) => ({ date, price: 50_000 })) });
    const result = await syncRates(site.property);
    expect(result.message).toContain("iCal");
    await site.configure({});
    expect((await quote(20, 22)).price).toBe(100_000);
    await expect(checkout(site, day(20), day(22))).rejects.toMatchObject({ code: "verification_failed" });
    web[ICAL] = () => calendar([10, 12]);
    await site.configure({ airbnbIcalUrl: ICAL });
    await expect(checkout(site, day(20), day(22))).resolves.toMatchObject({ paymentMode: "stripe" });
  });

  it("can be told to accept only what was checked right now", async () => {
    vi.stubEnv("STRICT_LIVE_VERIFY", "true");
    await expect(checkout(site, day(20), day(21))).rejects.toMatchObject({ code: "verification_failed" });
    web[ICAL] = () => calendar([10, 12]);
    await expect(checkout(site, day(20), day(21))).resolves.toMatchObject({ paymentMode: "stripe" });
    // 手動運用で取り込み元がなければ、確かめる相手がいない
    await site.configure({ airbnbIcalUrl: null });
    await expect(checkout(site, day(22), day(23))).resolves.toMatchObject({ paymentMode: "stripe" });
  });

  it("never accepts a booking before the calendar was read once", async () => {
    await site.configure({ lastIcalSyncAt: null });
    await expect(checkout(site, day(20), day(21))).rejects.toMatchObject({ code: "verification_failed" });
    vi.stubEnv("STRICT_LIVE_VERIFY", "false");
    await expect(checkout(site, day(20), day(21))).resolves.toMatchObject({ paymentMode: "stripe" });
  });

  it("shows when the calendar was last read, not when it was last tried, and tries again every 15 minutes", async () => {
    const read = site.property.lastIcalSyncAt!;
    pass(16 * 60_000);
    requests.length = 0;
    const results = await Promise.all(Array.from({ length: 5 }, () => refreshIfStale(site.property)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await site.configure({})).lastIcalSyncAt).toEqual(read);
    expect(await refreshIfStale(site.property)).toBe(false);
    expect(requests).toHaveLength(1);
    pass(16 * 60_000);
    expect(await refreshIfStale(site.property)).toBe(true);
    expect(requests).toHaveLength(2);
    expect(mails).toHaveLength(1);
  });
});
