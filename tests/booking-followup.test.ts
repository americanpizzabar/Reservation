import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingGuests, bookings, dailyInventoryRates, rateLimits, syncLogs } from "@/db/schema";
import { cancelBooking } from "@/lib/booking/cancel";
import { runMaintenance } from "@/lib/booking/maintenance";
import { finalizePayment } from "@/lib/booking/payment";
import { needsPostConfirmation, runPostConfirmation } from "@/lib/booking/post-confirm";
import { closeAbandonedPayments, resumePendingPayments, runUpkeep } from "@/lib/booking/upkeep";
import { addDays, todayInTokyo } from "@/lib/dates";
import { claimInterval, countUse } from "@/lib/limits";
import { checkout, checkoutInput, nightsOf, readBooking } from "./helpers/booking";
import { openTestSite, type TestSite } from "./helpers/site";
import { fakeStripe, type FakeStripe } from "./helpers/stripe";
import { createCheckout } from "@/lib/booking/service";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Mail = { to: string | string[]; subject: string; idempotencyKey?: string };
/** メール送信の代役：fail に宛先を入れると、その宛先への送信が指定回数だけ失敗する */
const post = vi.hoisted(() => ({ sent: [] as Mail[], fail: new Map<string, number>() }));
vi.mock("@/lib/email/send", () => ({
  sendEmail: async (mail: Mail) => {
    const to = [mail.to].flat()[0];
    const left = post.fail.get(to) ?? 0;
    if (left > 0) {
      post.fail.set(to, left - 1);
      throw new Error("mail server is down (test)");
    }
    post.sent.push(mail);
    return true;
  },
}));
/** 非公開の画像置き場の代役 */
const files = vi.hoisted(() => ({ keys: new Set<string>(), failMoves: 0 }));
vi.mock("@/lib/storage", () => ({
  PENDING_PASSPORT_PREFIX: "passports/pending/",
  listObjects: async (_: string, prefix: string) => [...files.keys].filter((k) => k.startsWith(prefix)),
  deleteObject: async (_: string, key: string) => void files.keys.delete(key),
  moveObject: async (_: string, from: string, to: string) => {
    if (files.failMoves-- > 0) throw new Error("storage is down (test)");
    if (!files.keys.delete(from)) throw new Error("NoSuchKey");
    files.keys.add(to);
  },
}));

const GUEST = "guest@example.com";
const OWNER = "owner@example.com";
const DAY = 86_400_000;
let site: TestSite;
let pay: FakeStripe;
const day = (n: number) => addDays(todayInTokyo(), n);
const forward = (ms: number) => vi.setSystemTime(Date.now() + ms);
const sentTo = (address: string) => post.sent.filter((m) => [m.to].flat().includes(address)).length;
const intentOf = async (id: string) => (await readBooking(site, id)).stripePaymentIntentId!;

async function paid(from = 10) {
  const { bookingId } = await checkout(site, day(from), day(from + 2));
  pay.pay(await intentOf(bookingId));
  return bookingId;
}
async function confirmed(from = 10) {
  const id = await paid(from);
  expect((await finalizePayment(id))?.state).toBe("confirmed");
  return id;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 送り直すまでの待ち時間は飛ばす
  const setTimer = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => setTimer(fn, Math.min(ms ?? 0, 1))) as typeof setTimeout);
  post.sent.length = 0;
  post.fail.clear();
  files.keys.clear();
  files.failMoves = 0;
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("OWNER_NOTIFICATION_EMAIL", OWNER);
  for (const name of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PRIVATE_BUCKET"]) vi.stubEnv(name, "test");
  site = await openTestSite();
  pay = fakeStripe();
  site.useStripe(pay.stripe);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  site.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("mails after the confirmation", () => {
  it("sends each mail once, however often the step is repeated", async () => {
    const id = await confirmed();
    await Promise.all([runPostConfirmation(id), runPostConfirmation(id), runPostConfirmation(id)]);
    await runPostConfirmation(id);
    expect([sentTo(GUEST), sentTo(OWNER)]).toEqual([1, 1]);
    const booking = await readBooking(site, id);
    expect(needsPostConfirmation({ booking, newlyConfirmed: false })).toBe(false);
    expect(booking.finalizeLeaseUntil).toBeNull();
  });

  it("tries again after a short failure, and does not repeat the mail that went out", async () => {
    const id = await confirmed();
    post.fail.set(OWNER, 2);
    await runPostConfirmation(id);
    expect([sentTo(GUEST), sentTo(OWNER)]).toEqual([1, 1]);
  });

  it("catches up later when the mail service was down for a while", async () => {
    const id = await confirmed();
    post.fail.set(GUEST, 3);
    await runPostConfirmation(id);
    expect([sentTo(GUEST), sentTo(OWNER)]).toEqual([0, 1]);
    // 次の閲覧のときに送り直す。続けて見られても、間隔をあける
    post.fail.set(GUEST, 3);
    await resumePendingPayments();
    post.fail.delete(GUEST);
    await resumePendingPayments();
    expect(sentTo(GUEST)).toBe(0);
    forward(60_000);
    await resumePendingPayments();
    forward(60_000);
    await resumePendingPayments();
    expect([sentTo(GUEST), sentTo(OWNER)]).toEqual([1, 1]);
    expect(post.sent.every((m) => m.idempotencyKey)).toBe(true);
  });

  it("finishes a confirmation whose process stopped before the mails", async () => {
    const id = await confirmed();
    // 確定した直後に止まった場合：画面の更新や次の閲覧で、続きを行う
    const again = await finalizePayment(id);
    expect(again?.newlyConfirmed).toBe(false);
    expect(needsPostConfirmation(again!)).toBe(true);
    await resumePendingPayments();
    expect([sentTo(GUEST), sentTo(OWNER)]).toEqual([1, 1]);
    // 2日を過ぎた予約に、後から突然メールを送らない
    await site.db.update(bookings).set({ confirmationEmailSentAt: null }).where(eq(bookings.id, id));
    forward(3 * DAY);
    await resumePendingPayments();
    expect(sentTo(GUEST)).toBe(1);
  });

  it("tells the guest once when the reservation did not go through", async () => {
    const id = await paid();
    await site.setDays({ [day(11)]: { icalBlocked: true } });
    post.fail.set(GUEST, 1);
    expect((await finalizePayment(id))?.state).toBe("conflict");
    expect(sentTo(GUEST)).toBe(0);
    forward(60_000);
    await Promise.all([resumePendingPayments(), finalizePayment(id)]);
    await finalizePayment(id);
    expect(sentTo(GUEST)).toBe(1);
  });
});

describe("work that continues without the guest", () => {
  it("retries a failed refund at growing intervals", async () => {
    const id = await paid();
    await site.setDays({ [day(11)]: { icalBlocked: true } });
    pay.failNext("refund", 100);
    await finalizePayment(id);
    const attempts = () => pay.calls.filter((c) => c === "refund").length;
    // 1分ごとにカレンダーが見られるまま、丸1日失敗し続けても、試す回数は限られる
    for (let minute = 0; minute < 24 * 60; minute += 5) {
      forward(5 * 60_000);
      await resumePendingPayments();
    }
    expect(attempts()).toBeGreaterThan(15);
    expect(attempts()).toBeLessThan(45);
    const messages = (await site.db.select().from(syncLogs)).map((l) => l.message ?? "");
    expect(messages.filter((m) => m.includes("[refund]")).length).toBeLessThanOrEqual(5);
    // 「メンテナンス実行」は、間隔を待たずにすぐ試す
    forward(60_000);
    const stop = pay.calls.length;
    expect((await runMaintenance()).pendingRefunds).toBe(1);
    expect(pay.calls.slice(stop)).toContain("refund");
  });

  it("confirms a reservation that was paid although no notice arrived", async () => {
    const id = await paid();
    forward(30 * 60_000);
    await checkout(site, day(30), day(31));
    expect((await readBooking(site, id)).status).toBe("expired");
    await runUpkeep(site.property);
    expect((await readBooking(site, id)).status).toBe("expired");
    forward(15 * 60_000);
    await runUpkeep(site.property);
    expect((await readBooking(site, id)).status).toBe("confirmed");
    expect(await nightsOf(site, day(10), day(12))).toEqual([id, id]);
    await resumePendingPayments();
    expect(sentTo(GUEST)).toBe(1);
  });

  it("closes payments nobody finished, so they cannot be paid weeks later", async () => {
    const { bookingId } = await checkout(site, day(10), day(12));
    const intent = await intentOf(bookingId);
    forward(45 * 60_000);
    await runMaintenance();
    expect(pay.intents.get(intent)?.status).toBe("canceled");
    const calls = pay.calls.length;
    expect(await closeAbandonedPayments(10)).toBe(0);
    expect(pay.calls.length).toBe(calls);
  });

  it("closes the payment later when Stripe was down while the owner cancelled", async () => {
    const { bookingId } = await checkout(site, day(10), day(12));
    const intent = await intentOf(bookingId);
    pay.failNext("cancel");
    await cancelBooking(bookingId, { refundAmount: 0, reason: "", notifyGuest: false });
    expect(pay.intents.get(intent)?.status).toBe("requires_payment_method");
    forward(45 * 60_000);
    expect(await closeAbandonedPayments(10)).toBe(1);
    expect(pay.intents.get(intent)?.status).toBe("canceled");
  });
});

describe("personal data", () => {
  const passport = "passports/pending/2026-01-01/photo.jpg";
  const setPassport = (bookingId: string, key: string) => site.db.update(bookingGuests).set({ passportImageR2Key: key }).where(eq(bookingGuests.bookingId, bookingId));
  const guestsOf = (bookingId: string) => site.db.select().from(bookingGuests).where(eq(bookingGuests.bookingId, bookingId));

  it("forgets checkouts that never became a reservation, and keeps real ones", async () => {
    const real = await confirmed(100);
    const { bookingId: left } = await checkout(site, day(110), day(112));
    forward(3 * DAY);
    await runMaintenance();
    expect(await guestsOf(left)).toHaveLength(2);
    forward(30 * DAY);
    expect((await runMaintenance()).forgotten).toBe(1);
    expect(await guestsOf(left)).toEqual([]);
    expect(await readBooking(site, left)).toMatchObject({ status: "expired", guestEmail: "", guestPhone: null, clientKey: null });
    expect(JSON.stringify(await readBooking(site, left))).not.toMatch(/Morgan|guest@/);
    expect(await guestsOf(real)).toHaveLength(2);
    expect((await readBooking(site, real)).guestName).toBe("Alex Morgan");
    // 2回目は数えない
    expect((await runMaintenance()).forgotten).toBe(0);
  });

  it("does not delete a passport photo that a real reservation uses as well", async () => {
    files.keys.add(passport);
    const { bookingId: first } = await checkout(site, day(10), day(12));
    forward(11 * 60_000);
    const second = await confirmed(10);
    await setPassport(first, passport);
    await setPassport(second, passport);
    files.failMoves = 100;
    forward(3 * DAY);
    await runMaintenance();
    expect([...files.keys]).toEqual([passport]);
    files.failMoves = 0;
    await runMaintenance();
    const [key] = [...files.keys];
    expect(key).toMatch(/^passports\/LMN-/);
    expect((await guestsOf(second))[0].passportImageR2Key).toBe(key);
  });

  it("deletes photos of people who never booked", async () => {
    const recent = `passports/pending/${day(0)}/new.jpg`;
    files.keys.add(passport);
    files.keys.add(recent);
    expect((await runMaintenance()).deletedImages).toBe(1);
    expect([...files.keys]).toEqual([recent]);
  });

  it("deletes the registry three years after the stay", async () => {
    const id = await confirmed(10);
    await site.db.update(bookings).set({ channelPushStatus: "skipped" }).where(eq(bookings.id, id));
    forward(1000 * DAY);
    expect((await runMaintenance()).anonymizedGuests).toBe(0);
    forward(110 * DAY);
    expect((await runMaintenance()).anonymizedGuests).toBe(2);
    expect(await guestsOf(id)).toMatchObject([{ address: expect.stringContaining("削除"), passportNumber: null }, {}]);
  });
});

describe("limits shared by all servers", () => {
  it("counts exactly, even for simultaneous calls", async () => {
    const counts = await Promise.all(Array.from({ length: 20 }, () => countUse("test", 60_000)));
    expect(counts.map((c) => c.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    forward(60_001);
    expect((await countUse("test", 60_000)).count).toBe(1);
  });

  it("lets only one caller through per interval", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => claimInterval("job", 60_000)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await claimInterval("job", 60_000)).toBe(false);
    forward(60_000);
    expect(await claimInterval("job", 60_000)).toBe(true);
    forward(3 * DAY);
    await runMaintenance();
    expect(await site.db.select().from(rateLimits)).toEqual([]);
  });

  it("does not let one visitor hold many dates at once", async () => {
    const hold = (n: number, clientKey: string) => createCheckout({ ...checkoutInput(site, day(n), day(n + 1)), clientKey });
    for (const n of [10, 12, 14]) await hold(n, "a");
    await expect(hold(16, "a")).rejects.toMatchObject({ code: "too_many_holds", status: 429 });
    await hold(16, "b");
    // 期限が切れれば、また手続きできる
    forward(11 * 60_000);
    await hold(18, "a");
  });

  it("keeps to the same limit when the requests arrive at the same moment", async () => {
    const starts = Array.from({ length: 8 }, (_, i) => 10 + i * 3);
    const results = await Promise.allSettled(starts.map((n) => createCheckout({ ...checkoutInput(site, day(n), day(n + 2)), clientKey: "a" })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ code: "too_many_holds", status: 429 });
    // 断った分は、日程も支払いの窓口も残さない
    const held = (await site.db.select().from(dailyInventoryRates)).filter((r) => r.holdBookingId);
    expect(held).toHaveLength(6);
    expect((await site.db.select().from(bookings)).filter((b) => b.status === "pending_payment")).toHaveLength(3);
    expect(pay.intents.size).toBe(3);
  });
});
