import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAddonAction, saveStayTimesAction } from "@/app/admin/_actions/properties";
import { runMigrations } from "@/db/migrate-runtime";
import { addons, bookings, dailyInventoryRates } from "@/db/schema";
import { confirmBookingPayment, createCheckout, quoteStay } from "@/lib/booking/service";
import { addDays, todayInTokyo } from "@/lib/dates";
import type { AddonSelection } from "@/lib/pricing";
import { bookingTimes, stayTimeChoices, stayTimesProblem, turnover } from "@/lib/stay-times";
import { checkout, checkoutInput, readBooking } from "./helpers/booking";
import { databaseBefore } from "./helpers/old-site";
import { openTestSite, type TestSite } from "./helpers/site";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, refresh: () => undefined }));
vi.mock("@/lib/email/send", () => ({ sendEmail: async () => true }));
vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ user: { id: "u1", email: "owner@example.com" } }) }));

const TIMES = { checkIn: "15:00", checkOut: "10:00" };

describe("時刻の計算", () => {
  it("一律の料金は上限の時刻だけ、1時間ごとの料金は1時間きざみで選べる", () => {
    const early = { kind: "early_check_in" as const, maxMinutes: 150, price: 5000 };
    expect(stayTimeChoices({ ...early, pricingType: "per_stay" }, TIMES)).toEqual([{ minutes: 150, time: "12:30", price: 5000 }]);
    expect(stayTimeChoices({ ...early, pricingType: "per_hour" }, TIMES)).toEqual([
      { minutes: 60, time: "14:00", price: 5000 },
      { minutes: 120, time: "13:00", price: 10_000 },
      { minutes: 150, time: "12:30", price: 12_500 },
    ]);
    expect(stayTimeChoices({ kind: "late_check_out", maxMinutes: 30, price: 0, pricingType: "per_hour" }, TIMES)).toEqual([{ minutes: 30, time: "10:30", price: 0 }]);
    // 日付をまたぐ時刻は出さない
    expect(stayTimeChoices({ kind: "late_check_out", maxMinutes: 120, price: 0, pricingType: "per_stay" }, { ...TIMES, checkOut: "23:00" })).toEqual([]);
  });

  it("前後のお客様が重なる設定を断る", () => {
    expect(stayTimesProblem(TIMES, 120, 180)).toBeNull();
    expect(stayTimesProblem(TIMES, 240, 240)).toBeNull();
    expect(stayTimesProblem(TIMES, 270, 0)).toContain("アーリーチェックイン");
    expect(stayTimesProblem(TIMES, 0, 270)).toContain("レイトチェックアウト");
    expect(stayTimesProblem({ checkIn: "10:00", checkOut: "10:00" }, 0, 0)).toContain("チェックアウト");
    expect(stayTimesProblem({ checkIn: "", checkOut: "10:00" }, 0, 0)).toContain("チェックイン");
    expect(turnover(TIMES, 120, 180)).toEqual({ usual: 300, shortest: 120 });
  });
});

describe("登録済みのデータの移行", () => {
  const insertAddon = (id: string, name: string) =>
    `INSERT INTO addons (id, property_id, name_ja, name_en, description_ja, price, purposes, is_active, created_at) VALUES ('${id}', 'p1', '${name}', 'x', 'x', 7700, '["stay"]', 0, 0)`;

  it("既存のオプションを、料金と販売状況を変えずに引き継ぎ、入っている予約には当時の時刻を残す", async () => {
    const client = await databaseBefore("0006_stay_times", { checkOutTime: "10:00" });
    await client.execute(insertAddon("addon_lumina-fuji_early", "アーリーチェックイン（13:00〜）"));
    await client.execute(insertAddon("addon_lumina-fuji_late", "ゆっくりプラン"));
    await client.execute(`INSERT INTO bookings (id, booking_code, access_token, property_id, check_in, check_out, nights, adults, accommodation_total, cleaning_fee, grand_total, selected_addons, guest_name, guest_email, created_at, updated_at)
      VALUES ('b1', 'C1', 't', 'p1', '2027-01-01', '2027-01-02', 1, 2, 1, 1, 2, '[]', 'x', 'x', 0, 0)`);
    expect(await runMigrations(client)).toBe(1);
    const rows = (await client.execute("SELECT id, kind, max_minutes, name_ja, price, is_active FROM addons ORDER BY id")).rows;
    expect(rows.map((r) => [r.kind, r.max_minutes, r.name_ja, r.price, r.is_active])).toEqual([
      ["early_check_in", 120, "アーリーチェックイン", 7700, 0],
      // 名称を変えてあるものは、オーナーが使っている一般のオプションとして残す
      ["extra", null, "ゆっくりプラン", 7700, 0],
    ]);
    const [b] = (await client.execute("SELECT check_in_time, check_out_time FROM bookings")).rows;
    expect([b.check_in_time, b.check_out_time]).toEqual(["15:00", "10:00"]);
    const [p] = (await client.execute("SELECT checkin_guide_ja, checkin_guide_en FROM properties")).rows;
    expect(`${p.checkin_guide_ja}${p.checkin_guide_en}`).not.toContain("15:00");
    client.close();
  });
});

describe("管理画面での設定と予約", () => {
  let site: TestSite;
  const day = (n: number) => addDays(todayInTokyo(), n);
  const EARLY = "addon_lumina-fuji_early";
  const LATE = "addon_lumina-fuji_late";
  const early = (minutes: number): AddonSelection => ({ addonId: EARLY, quantity: 1, minutes });
  const late = (minutes: number): AddonSelection => ({ addonId: LATE, quantity: 1, minutes });

  async function save(values: Record<string, string | string[] | undefined>) {
    const form = new FormData();
    const all = {
      id: site.property.id,
      checkInTime: "15:00",
      checkOutTime: "10:00",
      "early_check_in.enabled": "on",
      "early_check_in.maxMinutes": "120",
      "early_check_in.price": "5000",
      "early_check_in.pricingType": "per_hour",
      "early_check_in.purposes": ["stay"],
      "late_check_out.enabled": "on",
      "late_check_out.maxMinutes": "180",
      "late_check_out.price": "8000",
      "late_check_out.pricingType": "per_stay",
      "late_check_out.purposes": ["stay"],
      ...values,
    };
    for (const [k, v] of Object.entries(all)) for (const x of [v ?? []].flat()) form.append(k, x);
    const result = await saveStayTimesAction(null, form);
    await site.configure({});
    return result;
  }
  const quote = (from: number, to: number, selections: AddonSelection[]) =>
    quoteStay({ property: site.property, checkIn: day(from), checkOut: day(to), adults: 2, children: 0, purpose: "stay", addons: selections });
  const book = (from: number, to: number, selections: AddonSelection[]) =>
    createCheckout({ ...checkoutInput(site, day(from), day(to)), addons: selections });
  const offers = async () => (await site.db.select().from(addons)).filter((a) => a.kind !== "extra");

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("STRICT_LIVE_VERIFY", "false");
    site = await openTestSite();
    // 決済はデモ扱いにせず、確定の処理だけを直接呼ぶ
    const { fakeStripe } = await import("./helpers/stripe");
    site.useStripe(fakeStripe().stripe);
    await site.configure({ syncProvider: "manual" });
  });
  afterEach(() => {
    site.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("保存した時刻・幅・料金が、見積りと予約に使われる", async () => {
    expect(await save({ checkInTime: "16:00" })).toMatchObject({ ok: true });
    const { breakdown, stayTimes } = await quote(10, 12, [early(60), late(180)]);
    expect(stayTimes).toEqual({ early_check_in: true, late_check_out: true });
    expect(breakdown.addons.map((a) => [a.nameEn, a.time, a.total])).toEqual([
      ["Early check-in (from 15:00)", "15:00", 5000],
      ["Late check-out (until 13:00)", "13:00", 8000],
    ]);
    const { bookingId } = await book(10, 12, [early(120), late(180)]);
    const row = await readBooking(site, bookingId);
    expect([row.checkInTime, row.checkOutTime, row.addonsTotal]).toEqual(["14:00", "13:00", 18_000]);
    // あとで物件の時刻を変えても、この予約の時刻は変わらない
    await save({ checkInTime: "17:00" });
    expect(bookingTimes(await readBooking(site, bookingId), site.property)).toEqual({ checkIn: "14:00", checkOut: "13:00" });
  });

  it("提供しないものと、設定にない時刻は、黙って通常の時刻にせずに断る", async () => {
    await save({ "early_check_in.enabled": undefined });
    for (const wrong of [early(60), late(60), late(240)]) {
      expect((await quote(10, 12, [wrong])).breakdown.addonsTotal).toBe(0);
      await expect(book(10, 12, [wrong])).rejects.toMatchObject({ code: "stay_time_unavailable" });
    }
    // 断った手続きが日程を押さえたままにならない
    expect((await quote(10, 12, [])).error).toBeNull();
    // 提供をやめても、幅と料金は残る
    expect((await offers()).find((a) => a.kind === "early_check_in")).toMatchObject({ isActive: false, maxMinutes: 120 });
  });

  it("前日に宿泊があればアーリー、出発日に宿泊があればレイトを受けない", async () => {
    await save({});
    await site.setDays({ [day(9)]: { icalBlocked: true }, [day(22)]: { ownerBlocked: true } });
    expect((await quote(10, 12, [])).stayTimes).toEqual({ early_check_in: false, late_check_out: true });
    expect((await quote(20, 22, [])).stayTimes).toEqual({ early_check_in: true, late_check_out: false });
    await expect(book(10, 12, [early(60)])).rejects.toMatchObject({ code: "stay_time_unavailable" });
    await expect(book(20, 22, [late(180)])).rejects.toMatchObject({ code: "stay_time_unavailable" });
    await expect(book(10, 12, [late(180)])).resolves.toMatchObject({ bookingCode: expect.any(String) });
  });

  it("続きの日程でレイトとアーリーが同時に手続きされても、両方は受けない", async () => {
    await save({});
    const results = await Promise.allSettled([book(10, 12, [late(180)]), book(12, 14, [early(120)])]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(1);
  });

  it("仮押さえが切れたあとに前の日程がレイトで確定していたら、重なるアーリーの予約は成立させない", async () => {
    await save({ "early_check_in.maxMinutes": "180" });
    const first = await book(12, 14, [early(180)]); // 12:00 から
    vi.setSystemTime(Date.now() + 20 * 60_000);
    const before = await book(10, 12, [late(180)]); // 13:00 まで
    expect((await confirmBookingPayment(before.bookingId, { method: "stripe" })).status).toBe("confirmed");
    expect((await confirmBookingPayment(first.bookingId, { method: "stripe" })).status).toBe("conflict");
    const left = await site.db.select().from(dailyInventoryRates).where(eq(dailyInventoryRates.bookingId, first.bookingId));
    expect(left).toHaveLength(0);
  });

  it("アーリーの予約の前の日に、あとから通常の予約が入っても確定できる", async () => {
    await save({});
    const a = await book(12, 14, [early(120)]);
    expect((await confirmBookingPayment(a.bookingId, { method: "stripe" })).status).toBe("confirmed");
    const b = await checkout(site, day(10), day(12));
    expect((await confirmBookingPayment(b.bookingId, { method: "stripe" })).status).toBe("confirmed");
  });

  it("入っている予約と時間が重なる時刻への変更を断る", async () => {
    await save({});
    const a = await book(12, 14, [early(120)]); // 13:00 から
    await confirmBookingPayment(a.bookingId, { method: "stripe" });
    const refused = await save({ checkInTime: "18:00", checkOutTime: "13:00" });
    expect(refused).toMatchObject({ ok: false, message: expect.stringContaining(a.bookingCode) });
    expect(site.property.checkOutTime).toBe("10:00");
    expect(await save({ checkInTime: "18:00", checkOutTime: "12:00" })).toMatchObject({ ok: true });
    // 終わった予約は関係ない
    await site.db.update(bookings).set({ checkIn: day(-5), checkOut: day(-3) });
    expect(await save({ checkInTime: "18:00", checkOutTime: "13:00" })).toMatchObject({ ok: true });
  });

  it("誤った入力は保存しない", async () => {
    const before = await offers();
    for (const [values, message] of [
      [{ checkInTime: "25:00" }, "チェックイン時刻"],
      [{ "early_check_in.price": "" }, "料金"],
      [{ "early_check_in.price": "-1" }, "料金"],
      [{ "early_check_in.maxMinutes": "45" }, "時間幅"],
      [{ "late_check_out.maxMinutes": "300" }, "幅が広すぎます"],
      [{ "late_check_out.purposes": [] }, "対象の利用目的"],
      [{ checkOutTime: "15:00" }, "チェックアウトは"],
    ] as const) {
      expect(await save(values as unknown as Record<string, string>)).toMatchObject({ ok: false, message: expect.stringContaining(message) });
    }
    expect(await offers()).toEqual(before);
    expect(site.property).toMatchObject({ checkInTime: "15:00", checkOutTime: "10:00" });
  });

  it("文章に変更前の時刻が残っていれば知らせ、オプションの欄からは消せない", async () => {
    await site.configure({ houseRulesJa: "チェックアウトは10:00までです" });
    expect((await save({ checkOutTime: "09:30" }))?.message).toContain("ハウスルール（日本語）");
    const form = new FormData();
    form.set("id", EARLY);
    await deleteAddonAction(null, form);
    expect(await offers()).toHaveLength(2);
  });
});
