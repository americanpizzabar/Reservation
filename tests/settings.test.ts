import { afterEach, describe, expect, it } from "vitest";
import type { PropertyMedia } from "@/db/schema";
import { securityAdvice } from "@/lib/admin/advice";
import { env } from "@/lib/env";
import { withCurrentUrl } from "@/lib/properties";

const saved = { ...process.env };
afterEach(() => {
  for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
  Object.assign(process.env, saved);
});

describe("数値の環境変数", () => {
  it.each([
    [undefined, 10],
    ["20", 20],
    ["ten", 10],
    ["0", 5],
    ["-3", 5],
    ["100000", 60],
    ["7.4", 7],
  ])("HOLD_MINUTES=%s → %i分", (value, minutes) => {
    if (value !== undefined) process.env.HOLD_MINUTES = value;
    expect(env.holdMinutes).toBe(minutes);
  });
  it("同期する日数と、料金を取りに行く日数も、数字でなければ既定値にする", () => {
    process.env.SYNC_DAYS_AHEAD = "一年";
    process.env.AIRBNB_PRICE_SAMPLE_DAYS = "many";
    expect(env.syncDaysAhead).toBe(365);
    expect(env.airbnb.sampleDays).toBe(60);
    process.env.SYNC_DAYS_AHEAD = "9999";
    expect(env.syncDaysAhead).toBe(540);
  });
});

describe("STRICT_LIVE_VERIFY", () => {
  it.each([
    [undefined, undefined],
    ["true", true],
    ["TRUE", true],
    ["1", true],
    ["on", true],
    ["false", false],
    ["False", false],
    ["0", false],
    // 読み取れない値で、確認を省かない
    ["yes please", undefined],
  ])("%s → %s", (value, expected) => {
    if (value !== undefined) process.env.STRICT_LIVE_VERIFY = value;
    expect(env.strictLiveVerify).toBe(expected);
  });
});

describe("安全のためにすすめる設定", () => {
  const names = () => securityAdvice().map((a) => a.name);
  it("デモでは何も出さない", () => {
    expect(names()).toEqual([]);
  });
  it("足りないもの・短いものだけを挙げ、値は出さない", () => {
    process.env.TURSO_DATABASE_URL = "libsql://test.invalid";
    process.env.ADMIN_PASSWORD = "short-pw";
    expect(names()).toEqual(["BETTER_AUTH_SECRET", "ADMIN_PASSWORD", "CRON_SECRET"]);
    process.env.BETTER_AUTH_SECRET = "abc123";
    expect(JSON.stringify(securityAdvice())).not.toMatch(/short-pw|abc123/);
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_live_x";
    expect(names()).toContain("STRIPE_WEBHOOK_SECRET");
  });
  it("すべてそろえば、案内は消える", () => {
    Object.assign(process.env, {
      TURSO_DATABASE_URL: "libsql://test.invalid",
      ADMIN_PASSWORD: "a-long-enough-password",
      BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef",
      CRON_SECRET: "cron-secret-value",
    });
    expect(names()).toEqual([]);
  });
});

describe("R2 に置いた写真のURL", () => {
  const media = { url: "https://pub-old.r2.dev/properties/p/1.jpg", r2Key: "properties/p/1.jpg" } as PropertyMedia;
  it("公開URLを変えると、新しいURLで表示する", () => {
    process.env.R2_PUBLIC_BASE_URL = "https://media.example.com/";
    expect(withCurrentUrl(media).url).toBe("https://media.example.com/properties/p/1.jpg");
    expect(withCurrentUrl({ ...media, url: "/images/a.jpg", r2Key: null }).url).toBe("/images/a.jpg");
  });
});
