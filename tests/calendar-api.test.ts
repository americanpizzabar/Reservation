import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, todayInTokyo } from "@/lib/dates";
import type { CalendarDay } from "@/lib/properties";
import { openTestSite, type TestSite } from "./helpers/site";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));

let site: TestSite;
beforeAll(async () => {
  site = await openTestSite();
});
afterAll(() => site.close());

const today = todayInTokyo();

async function calendar(query: string, ip = "203.0.113.1") {
  const { GET } = await import("@/app/api/villas/[slug]/calendar/route");
  const request = new NextRequest(`http://localhost/api/villas/lumina-fuji/calendar?${query}`, { headers: { "x-real-ip": ip } });
  const res = await GET(request, { params: Promise.resolve({ slug: "lumina-fuji" }) });
  return { status: res.status, days: ((await res.json()) as { days?: CalendarDay[] }).days ?? [] };
}

describe("calendar API", () => {
  it("returns the requested days", async () => {
    const { status, days } = await calendar(`from=${addDays(today, 3)}&to=${addDays(today, 9)}`);
    expect(status).toBe(200);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ date: addDays(today, 3), status: "available", minNights: 1 });
  });

  it.each([
    "from=9999-12-31&to=9999-12-31",
    "from=0001-01-01&to=9999-12-31",
    "from=2027-02-31&to=2027-13-01",
    "from=&to=",
    "from=%00&to='; drop table bookings; --",
  ])("answers odd ranges with a limited number of real days (%s)", async (query) => {
    const { status, days } = await calendar(query);
    expect(status).toBe(200);
    expect(days.length).toBeGreaterThan(0);
    expect(days.length).toBeLessThanOrEqual(401);
    expect(days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))).toBe(true);
  });

  it("slows down a visitor who keeps asking", async () => {
    const statuses = await Promise.all(Array.from({ length: 260 }, () => calendar(`from=${today}&to=${today}`, "203.0.113.9").then((r) => r.status)));
    expect(statuses.filter((s) => s === 200)).toHaveLength(240);
    expect(statuses.filter((s) => s === 429)).toHaveLength(20);
    expect((await calendar(`from=${today}&to=${today}`, "203.0.113.10")).status).toBe(200);
  });
});
