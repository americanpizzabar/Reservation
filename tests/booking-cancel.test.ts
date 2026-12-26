import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancelBooking, refundPreview } from "@/lib/booking/cancel";
import { finalizePayment } from "@/lib/booking/payment";
import { applyExternalRefund } from "@/lib/booking/refund";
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

let site: TestSite;
let pay: FakeStripe;
const day = (n: number) => addDays(todayInTokyo(), n);
const forward = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** 確定済みの予約（2泊） */
async function confirmed(from = 40): Promise<{ id: string; intent: string; total: number; fee: number }> {
  const { bookingId, breakdown } = await checkout(site, day(from), day(from + 2));
  const intent = (await readBooking(site, bookingId)).stripePaymentIntentId!;
  pay.pay(intent);
  expect((await finalizePayment(bookingId))?.state).toBe("confirmed");
  return { id: bookingId, intent, total: breakdown.grandTotal, fee: Math.round(breakdown.grandTotal * 0.036) };
}
const cancel = (id: string, refundAmount: number, refunded = 0, paid = true) =>
  cancelBooking(id, { refundAmount, seen: { paid, refunded }, reason: "test", notifyGuest: true });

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

describe("cancelling a reservation", () => {
  it("refunds the chosen amount once, frees the nights and tells the guest", async () => {
    const b = await confirmed();
    const updated = await cancel(b.id, 50_000);
    expect(updated).toMatchObject({ status: "cancelled", paymentStatus: "partially_refunded", refundAmount: 50_000, netAmount: b.total - b.fee - 50_000 });
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
    expect(await nightsOf(site, day(40), day(42))).toEqual([null, null]);
    expect(mails.map((m) => m.to)).toEqual(["guest@example.com"]);
    await expect(cancel(b.id, 50_000)).rejects.toThrow("既にキャンセル済み");
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
  });

  it.each(["before", "after"] as const)("never refunds twice, whichever step the database fails at (%s writing)", async (when) => {
    let interrupted = 0;
    for (let step = 1; step <= 6; step++) {
      const from = 40 + step * 3;
      const b = await confirmed(from);
      site.failAt(step, when);
      await cancel(b.id, 50_000).catch(() => null);
      if (site.failAt(null)) interrupted++;
      // 担当者が、時間をおいて同じ操作をもう一度行う
      forward(120_000);
      await cancel(b.id, 50_000).catch(() => null);
      expect([step, pay.refundedTotal(b.intent)]).toEqual([step, 50_000]);
      expect([step, await readBooking(site, b.id)]).toMatchObject([step, { status: "cancelled", refundAmount: 50_000, netAmount: b.total - b.fee - 50_000 }]);
      expect([step, await nightsOf(site, day(from), day(from + 2))]).toEqual([step, [null, null]]);
    }
    expect(interrupted).toBeGreaterThanOrEqual(4);
  }, 30_000);

  it("does not refund again when the answer from Stripe was lost", async () => {
    const b = await confirmed();
    pay.failNext("refund", 1, "after");
    expect(await cancel(b.id, 50_000)).toMatchObject({ status: "cancelled", refundAmount: 50_000 });
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
  });

  it("waits before trying again when it is unclear whether the refund went through", async () => {
    const b = await confirmed();
    pay.failNext("refund");
    await expect(cancel(b.id, 50_000)).rejects.toMatchObject({ code: "refund_unknown" });
    expect(await readBooking(site, b.id)).toMatchObject({ status: "confirmed", refundAmount: 0 });
    // すぐに押し直しても返金しない
    await expect(cancel(b.id, 50_000)).rejects.toMatchObject({ code: "in_progress" });
    expect(pay.refunds).toEqual([]);
    forward(120_000);
    await cancel(b.id, 50_000);
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
  });

  it("counts a refund only once when Stripe reports it before the cancellation is saved", async () => {
    const b = await confirmed();
    const create = pay.stripe.refunds.create.bind(pay.stripe.refunds);
    vi.spyOn(pay.stripe.refunds, "create").mockImplementation((async (params: Parameters<typeof create>[0]) => {
      const refund = await create(params);
      await applyExternalRefund(b.intent, 50_000);
      return refund;
    }) as never);
    expect(await cancel(b.id, 50_000)).toMatchObject({ status: "cancelled", paymentStatus: "partially_refunded", refundAmount: 50_000, netAmount: b.total - b.fee - 50_000 });
  });

  it("refuses an old form when money was returned in the meantime", async () => {
    const b = await confirmed();
    pay.refundOutside(b.intent, 30_000);
    await applyExternalRefund(b.intent, 30_000);
    await expect(cancel(b.id, 50_000, 0)).rejects.toMatchObject({ code: "changed" });
    expect(pay.refundedTotal(b.intent)).toBe(30_000);
    // 画面を更新すれば、そのまま続けられる
    expect(await cancel(b.id, 20_000, 30_000)).toMatchObject({ status: "cancelled", refundAmount: 50_000 });
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
  });

  it("refuses a form opened before the guest paid, so the payment is not kept by mistake", async () => {
    const b = await confirmed();
    await expect(cancel(b.id, 0, 0, false)).rejects.toMatchObject({ code: "changed" });
    expect(await readBooking(site, b.id)).toMatchObject({ status: "confirmed", refundAmount: 0, finalizeLeaseUntil: null });
    expect(await nightsOf(site, day(40), day(42))).toEqual([b.id, b.id]);
    expect(await cancel(b.id, b.total)).toMatchObject({ status: "cancelled", paymentStatus: "refunded" });
  });

  it("takes refunds made in the Stripe dashboard into account even when no notice arrived", async () => {
    const b = await confirmed();
    pay.refundOutside(b.intent, 30_000);
    expect(await cancel(b.id, 50_000)).toMatchObject({ refundAmount: 50_000 });
    expect(pay.refundedTotal(b.intent)).toBe(50_000);
  });

  it("cannot refund more than was paid", async () => {
    const b = await confirmed();
    expect(await cancel(b.id, 99_000_000)).toMatchObject({ paymentStatus: "refunded", refundAmount: b.total, netAmount: -b.fee });
    expect(pay.refundedTotal(b.intent)).toBe(b.total);
  });

  it("cancels an unpaid checkout without charging", async () => {
    const { bookingId } = await checkout(site, day(40), day(42));
    const intent = (await readBooking(site, bookingId)).stripePaymentIntentId!;
    expect(await cancel(bookingId, 0, 0, false)).toMatchObject({ status: "cancelled", paymentStatus: "unpaid", refundAmount: 0 });
    expect(pay.intents.get(intent)?.status).toBe("canceled");
    expect(await nightsOf(site, day(40), day(42))).toEqual([null, null]);
  });
});

describe("refunds reported by Stripe", () => {
  it("adjusts the refunded and the expected amounts, once per refund", async () => {
    const b = await confirmed();
    await applyExternalRefund(b.intent, 30_000);
    await applyExternalRefund(b.intent, 30_000);
    expect(await readBooking(site, b.id)).toMatchObject({ status: "confirmed", paymentStatus: "partially_refunded", refundAmount: 30_000, netAmount: b.total - b.fee - 30_000 });
    // 古い通知が後から届いても、合計は減らない
    await applyExternalRefund(b.intent, 80_000);
    await applyExternalRefund(b.intent, 30_000);
    expect(await readBooking(site, b.id)).toMatchObject({ refundAmount: 80_000, netAmount: b.total - b.fee - 80_000 });
    await applyExternalRefund(b.intent, b.total);
    expect(await readBooking(site, b.id)).toMatchObject({ paymentStatus: "refunded", netAmount: -b.fee });
  });
});

describe("suggested refund", () => {
  it("uses the terms from the day of booking", async () => {
    const b = await confirmed(40);
    await site.configure({ cancellationPolicy: { rules: [{ daysBefore: 60, refundPercent: 100 }, { daysBefore: 0, refundPercent: 0 }], refundCleaningFee: false, refundLodgingTax: true } });
    const booking = await readBooking(site, b.id);
    // 予約時の規定：30日前まで全額返金
    expect(refundPreview(booking, site.property)).toMatchObject({ refundPercent: 100, refundAmount: b.total });
    // 控えのない予約は、いまの規定を使う
    expect(refundPreview({ ...booking, cancellationPolicy: null }, site.property)).toMatchObject({ refundPercent: 0, refundAmount: 0 });
  });

  it("leaves out what was already returned", async () => {
    const b = await confirmed(20);
    const before = refundPreview(await readBooking(site, b.id), site.property);
    expect(before.refundPercent).toBe(50);
    await applyExternalRefund(b.intent, 10_000);
    expect(refundPreview(await readBooking(site, b.id), site.property).refundAmount).toBe(before.refundAmount - 10_000);
    await applyExternalRefund(b.intent, before.refundAmount + 1);
    expect(refundPreview(await readBooking(site, b.id), site.property).refundAmount).toBe(0);
  });
});

it("ignores a cancelled reservation's nights once they belong to somebody else", async () => {
  const a = await confirmed(40);
  await cancel(a.id, a.total);
  const b = await confirmed(40);
  await expect(cancel(a.id, 0)).rejects.toThrow();
  expect(await nightsOf(site, day(40), day(42))).toEqual([b.id, b.id]);
});
