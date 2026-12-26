import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookings, syncLogs } from "@/db/schema";
import { finalizePayment } from "@/lib/booking/payment";
import { addDays, todayInTokyo } from "@/lib/dates";
import { checkout, nightsOf, readBooking } from "./helpers/booking";
import { openTestSite, type TestSite } from "./helpers/site";
import { fakeStripe, type FakeStripe } from "./helpers/stripe";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const mails = vi.hoisted(() => [] as { to: string | string[]; subject: string }[]);
vi.mock("@/lib/email/send", () => ({
  sendEmail: async (mail: { to: string | string[]; subject: string }) => {
    mails.push(mail);
    return true;
  },
}));

const DAY = 86_400_000;
let site: TestSite;
let pay: FakeStripe;
const day = (n: number) => addDays(todayInTokyo(), n);
const intentOf = async (id: string) => (await readBooking(site, id)).stripePaymentIntentId!;
/** 時計を進める（確定処理は間隔をあけて呼び直されるため） */
const forward = (ms: number) => vi.setSystemTime(Date.now() + ms);
const logs = async () => (await site.db.select().from(syncLogs)).map((l) => l.message ?? "");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  mails.length = 0;
  site = await openTestSite();
  pay = fakeStripe();
  site.useStripe(pay.stripe);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  site.close();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("confirming a paid reservation", () => {
  it("confirms once and keeps the nights", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    pay.pay(await intentOf(bookingId));
    const results = await Promise.all([finalizePayment(bookingId), finalizePayment(bookingId), finalizePayment(bookingId)]);
    expect(results.map((r) => r?.state)).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(results.filter((r) => r?.newlyConfirmed)).toHaveLength(1);
    expect(await nightsOf(site, day(10), day(12))).toEqual([bookingId, bookingId]);
    const booking = await readBooking(site, bookingId);
    const fee = Math.round(breakdown.grandTotal * 0.036);
    expect(booking).toMatchObject({ status: "confirmed", paymentStatus: "paid", stripeFee: fee, netAmount: breakdown.grandTotal - fee });
    expect(pay.refunds).toEqual([]);
  });

  it.each(["before", "after"] as const)("ends up confirmed with its nights, whichever step the database fails at (%s writing)", async (when) => {
    let interrupted = 0;
    for (let step = 1; step <= 8; step++) {
      const [from, to] = [day(10 + step * 3), day(12 + step * 3)];
      const { bookingId } = await checkout(site, from, to);
      pay.pay(await intentOf(bookingId));
      site.failAt(step, when);
      await finalizePayment(bookingId).catch(() => null);
      if (site.failAt(null)) interrupted++;
      // 途中で止まった時点でも「確定しているのに日程が空いている」状態にはならない
      const halfway = await readBooking(site, bookingId);
      const held = await nightsOf(site, from, to);
      expect([step, halfway.status === "confirmed", held.every((id) => id === bookingId)]).toEqual([step, held[0] === bookingId, held[0] === bookingId]);
      forward(60_000);
      expect([step, (await finalizePayment(bookingId))?.state]).toEqual([step, "confirmed"]);
      expect([step, await nightsOf(site, from, to)]).toEqual([step, [bookingId, bookingId]]);
    }
    expect(interrupted).toBeGreaterThanOrEqual(4);
    expect(pay.refunds).toEqual([]);
  });

  it("returns the money when another site sold a night during the payment", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    await site.setDays({ [day(11)]: { icalBlocked: true } });
    pay.pay(await intentOf(bookingId));
    expect((await finalizePayment(bookingId))?.state).toBe("conflict");
    expect(await nightsOf(site, day(10), day(12))).toEqual([null, null]);
    const booking = await readBooking(site, bookingId);
    expect(booking).toMatchObject({ status: "cancelled", paymentStatus: "refunded", refundAmount: breakdown.grandTotal, netAmount: -Math.round(breakdown.grandTotal * 0.036) });
    expect(pay.refundedTotal(booking.stripePaymentIntentId!)).toBe(breakdown.grandTotal);
    expect(mails.filter((m) => m.to === "guest@example.com")).toHaveLength(1);
  });

  it("returns the money when another guest has the nights after the hold ran out", async () => {
    const late = await checkout(site, day(10), day(12));
    forward(11 * 60_000);
    const first = await checkout(site, day(11), day(12));
    pay.pay(await intentOf(first.bookingId));
    expect((await finalizePayment(first.bookingId))?.state).toBe("confirmed");
    pay.pay(await intentOf(late.bookingId));
    expect((await finalizePayment(late.bookingId))?.state).toBe("conflict");
    expect(await nightsOf(site, day(10), day(12))).toEqual([null, first.bookingId]);
    expect(pay.refunds).toHaveLength(1);
  });

  it("confirms a late payment while the nights are still free", async () => {
    const { bookingId } = await checkout(site, day(10), day(12));
    forward(3 * 3600_000);
    pay.pay(await intentOf(bookingId));
    expect((await finalizePayment(bookingId))?.state).toBe("confirmed");
  });

  it("returns the money when the payment only arrives after the arrival day", async () => {
    const { bookingId, breakdown } = await checkout(site, day(1), day(3));
    forward(3 * DAY);
    pay.pay(await intentOf(bookingId));
    expect((await finalizePayment(bookingId))?.state).toBe("not_completed");
    expect(await readBooking(site, bookingId)).toMatchObject({ status: "cancelled", paymentStatus: "refunded", refundAmount: breakdown.grandTotal });
  });

  it("does not confirm a payment that was already returned elsewhere", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    const intent = await intentOf(bookingId);
    pay.pay(intent);
    pay.refundOutside(intent, breakdown.grandTotal);
    expect((await finalizePayment(bookingId))?.state).toBe("not_completed");
    expect(await readBooking(site, bookingId)).toMatchObject({ status: "cancelled", paymentStatus: "refunded", refundAmount: breakdown.grandTotal });
    expect(await nightsOf(site, day(10), day(12))).toEqual([null, null]);
    expect(pay.refunds).toHaveLength(1);
  });

  it("does not use the payment of another reservation", async () => {
    const a = await checkout(site, day(10), day(12));
    const b = await checkout(site, day(20), day(22));
    pay.pay(await intentOf(a.bookingId));
    await site.db.update(bookings).set({ stripePaymentIntentId: null }).where(eq(bookings.id, b.bookingId));
    expect((await finalizePayment(b.bookingId, { paymentIntentId: await intentOf(a.bookingId) }))?.state).toBe("requires_payment");
  });
});

describe("automatic refunds that fail at first", () => {
  it("tells the truth, keeps trying and refunds exactly once", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    await site.setDays({ [day(11)]: { icalBlocked: true } });
    const intent = await intentOf(bookingId);
    pay.pay(intent);
    pay.failNext("refund", 2);
    const first = await finalizePayment(bookingId);
    expect(first).toMatchObject({ state: "conflict", resumable: true });
    expect(await readBooking(site, bookingId)).toMatchObject({ status: "cancelled", paymentStatus: "paid", refundAmount: 0 });
    expect((await logs()).join("\n")).not.toMatch(/返金しました/);
    forward(60_000);
    expect(await finalizePayment(bookingId)).toMatchObject({ state: "conflict", resumable: true });
    forward(60_000);
    const last = await finalizePayment(bookingId);
    expect(last?.state).toBe("conflict");
    expect(last?.resumable).toBeFalsy();
    expect(await readBooking(site, bookingId)).toMatchObject({ paymentStatus: "refunded", refundAmount: breakdown.grandTotal });
    expect(pay.refundedTotal(intent)).toBe(breakdown.grandTotal);
    // 済んだあとは何度呼ばれても返金しない
    forward(60_000);
    await finalizePayment(bookingId);
    expect(pay.refunds).toHaveLength(1);
  });

  it("notices a refund that went through although the answer was lost", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    await site.setDays({ [day(11)]: { icalBlocked: true } });
    const intent = await intentOf(bookingId);
    pay.pay(intent);
    pay.failNext("refund", 1, "after");
    await finalizePayment(bookingId);
    forward(60_000);
    await finalizePayment(bookingId);
    expect(await readBooking(site, bookingId)).toMatchObject({ paymentStatus: "refunded", refundAmount: breakdown.grandTotal });
    expect(pay.refundedTotal(intent)).toBe(breakdown.grandTotal);
  });

  it("refunds a payment that arrives after the owner cancelled", async () => {
    const { bookingId, breakdown } = await checkout(site, day(10), day(12));
    const intent = await intentOf(bookingId);
    await site.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, bookingId));
    pay.pay(intent);
    pay.failNext("refund");
    expect(await finalizePayment(bookingId)).toMatchObject({ state: "cancelled", resumable: true });
    forward(60_000);
    await finalizePayment(bookingId);
    expect(await readBooking(site, bookingId)).toMatchObject({ status: "cancelled", paymentStatus: "refunded", refundAmount: breakdown.grandTotal });
    expect(pay.refundedTotal(intent)).toBe(breakdown.grandTotal);
  });
});
