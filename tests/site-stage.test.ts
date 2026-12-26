import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoMode } from "@/lib/env";
import { bookingState, remainingSteps } from "@/lib/site-stage";

const NOT_LINKED = { syncProvider: "airbnb_mirror", externalPropertyId: null, airbnbIcalUrl: null } as const;

function setEnv(values: Record<string, string>) {
  const keys = ["VERCEL_ENV", "TURSO_DATABASE_URL", "STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "ALLOW_DEMO_PAYMENTS"];
  for (const key of keys) vi.stubEnv(key, values[key] ?? "");
}
const LIVE_DB = { VERCEL_ENV: "production", TURSO_DATABASE_URL: "libsql://example.turso.io" };
const LIVE_STRIPE = { STRIPE_SECRET_KEY: "sk_live_x", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_live_x" };
const TEST_STRIPE = { STRIPE_SECRET_KEY: "sk_test_x", NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_x" };

afterEach(() => vi.unstubAllEnvs());

describe("database selection", () => {
  it("uses the real database in production only, never in previews", () => {
    setEnv(LIVE_DB);
    expect(isDemoMode()).toBe(false);
    setEnv({ ...LIVE_DB, VERCEL_ENV: "preview" });
    expect(isDemoMode()).toBe(true);
    setEnv({});
    expect(isDemoMode()).toBe(true);
  });
});

describe("booking state", () => {
  it("takes trial bookings in demo mode, and never real ones", () => {
    setEnv({});
    expect(bookingState(NOT_LINKED)).toBe("trial");
    setEnv(LIVE_STRIPE);
    expect(bookingState(NOT_LINKED)).toBe("trial");
  });
  it("stays closed on the real database until payments are set up", () => {
    setEnv(LIVE_DB);
    expect(bookingState({ ...NOT_LINKED, syncProvider: "beds24" })).toBe("closed");
    expect(remainingSteps(NOT_LINKED)).toEqual(["payments", "availability"]);
    expect(remainingSteps(null)).toEqual(["property", "payments", "availability"]);
  });
  it("takes trial bookings with test payments on the real database", () => {
    setEnv({ ...LIVE_DB, ...TEST_STRIPE });
    expect(bookingState(NOT_LINKED)).toBe("trial");
    expect(remainingSteps({ ...NOT_LINKED, syncProvider: "beds24" })).toEqual(["payments"]);
    setEnv({ ...LIVE_DB, ALLOW_DEMO_PAYMENTS: "true" });
    expect(bookingState(NOT_LINKED)).toBe("trial");
  });
  it("opens only when nights sold elsewhere can be known", () => {
    setEnv({ ...LIVE_DB, ...LIVE_STRIPE });
    expect(bookingState(NOT_LINKED)).toBe("closed");
    expect(remainingSteps(NOT_LINKED)).toEqual(["availability"]);
    expect(bookingState({ ...NOT_LINKED, syncProvider: "mock" })).toBe("closed");
    expect(bookingState({ ...NOT_LINKED, syncProvider: "beds24" })).toBe("open");
    expect(bookingState({ ...NOT_LINKED, syncProvider: "manual" })).toBe("open");
    expect(bookingState({ ...NOT_LINKED, externalPropertyId: "123" })).toBe("open");
    expect(bookingState({ ...NOT_LINKED, airbnbIcalUrl: "https://www.airbnb.jp/calendar/ical/1.ics" })).toBe("open");
  });
});
