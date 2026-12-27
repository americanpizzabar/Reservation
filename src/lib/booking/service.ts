import "server-only";
import { and, count, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, runBatch, type Database } from "@/db/client";
import {
  bookingGuests,
  bookings,
  dailyInventoryRates,
  type Booking,
  type BookingPurpose,
  type Property,
} from "@/db/schema";
import { normalizePolicy } from "@/lib/cancellation";
import { getChannelAdapter } from "@/lib/channel-sync";
import { knowsAvailability, releaseExpiredHolds, verifyBeforeCheckout } from "@/lib/channel-sync/service";
import { addDays, eachNight, firstCheckIn, todayInTokyo, type ISODate } from "@/lib/dates";
import { env, isStripeEnabled } from "@/lib/env";
import { newAccessToken, newBookingCode, newCheckinPin, newId, safeEqual } from "@/lib/ids";
import {
  computeBreakdown,
  nightStatus,
  spreadLiveTotal,
  validateRequest,
  validateStay,
  type AddonSelection,
  type InventoryRowLike,
  type PriceBreakdown,
  type StayValidationError,
} from "@/lib/pricing";
import { getActiveAddons, getInventoryRows, pricingSettings, toNightRateInput } from "@/lib/properties";
import { bookingState } from "@/lib/site-stage";
import { agreedTimes, type StayTimeKind } from "@/lib/stay-times";
import { getStripe } from "@/lib/stripe";
import { mayExistInChannel } from "./channel";

export class BookingError extends Error {
  constructor(
    readonly code: string,
    message?: string,
    readonly details?: unknown,
    readonly status = 400,
  ) {
    super(message ?? code);
    this.name = "BookingError";
  }
}

export type QuoteInput = {
  property: Property;
  checkIn: ISODate;
  checkOut: ISODate;
  adults: number;
  children: number;
  purpose: BookingPurpose;
  addons: AddonSelection[];
};

export type QuoteResult = {
  breakdown: PriceBreakdown;
  error: StayValidationError | null;
  /** この日程で、アーリーチェックイン・レイトチェックアウトを受けられるか */
  stayTimes: Record<StayTimeKind, boolean>;
  /** 選ばれたアーリーチェックイン・レイトチェックアウトのうち、受けられないものがある（見積りには含めていない） */
  stayTimeRefused: boolean;
};

/**
 * アーリーチェックインは前日の夜、レイトチェックアウトは出発日の夜が空いているときだけ受ける。
 * 前後のお客様と時間が重ならないようにするため（あとから前後に予約が入っても、清掃の時間は残る）。
 */
function stayTimesFor(rows: Map<ISODate, InventoryRowLike>, checkIn: ISODate, checkOut: ISODate, now: Date): Record<StayTimeKind, boolean> {
  const free = (d: ISODate) => nightStatus(rows.get(d), now) === "available";
  return { early_check_in: free(addDays(checkIn, -1)), late_check_out: free(checkOut) };
}

const requestOf = ({ property, checkIn, checkOut, adults, children }: QuoteInput) => ({
  checkIn,
  checkOut,
  adults,
  children,
  maxGuests: property.maxGuests,
  today: todayInTokyo(),
});

/** 受け付けられない日付・人数のときの見積り（0泊・0円） */
function emptyBreakdown({ property, checkIn, adults, children }: QuoteInput): PriceBreakdown {
  return computeBreakdown({ settings: pricingSettings(property), checkIn, checkOut: checkIn, adults, children, rows: [] });
}

/**
 * 見積り計算（取り込み済みの空室と料金から求める。何も書き換えない）
 * liveTotal: 決済の直前に連携先で確かめた宿泊費の合計。日別の内訳が分からないため、この見積りだけに使う
 */
export async function quoteStay(input: QuoteInput, opts: { ignoreHoldFor?: string; liveTotal?: number | null } = {}): Promise<QuoteResult> {
  const { property } = input;
  const invalid = validateRequest(requestOf(input));
  if (invalid) {
    return { breakdown: emptyBreakdown(input), error: invalid, stayTimes: { early_check_in: true, late_check_out: true }, stayTimeRefused: false };
  }
  // 前後に宿泊があるかと、チェックアウト日の条件（チェックアウト不可の日）も見るため、前の日から最後の泊の翌日まで読む
  const rows = await getInventoryRows(property.id, addDays(input.checkIn, -1), input.checkOut);
  const allAddons = await getActiveAddons(property.id);
  const now = new Date();
  const stayTimes = stayTimesFor(rows, input.checkIn, input.checkOut, now);
  const addonDefs = allAddons.filter((a) => a.purposes.includes(input.purpose) && (a.kind === "extra" || stayTimes[a.kind]));
  const error = validateStay({
    ...requestOf(input),
    minNightsDefault: property.minNightsDefault,
    rows,
    now,
    ignoreHoldFor: opts.ignoreHoldFor,
  });
  const settings = pricingSettings(property);
  const rates = eachNight(input.checkIn, input.checkOut).map((d) => toNightRateInput(property, rows.get(d), d, now));
  const breakdown = computeBreakdown({
    settings,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    adults: input.adults,
    children: input.children,
    rows: opts.liveTotal != null ? spreadLiveTotal(settings, rates, opts.liveTotal) : rates,
    addonDefinitions: addonDefs,
    addonSelections: input.addons,
    times: { checkIn: property.checkInTime, checkOut: property.checkOutTime },
  });
  // 時刻の指定（minutes）があるのに明細にないものは、受けられなかったもの
  const stayTimeRefused = input.addons.some((s) => s.minutes != null && !breakdown.addons.some((a) => a.addonId === s.addonId));
  return { breakdown, error, stayTimes, stayTimeRefused };
}

export type GuestInput = {
  fullName: string;
  email?: string;
  phone?: string;
  address: string;
  occupation: string;
  nationality: string;
  hasJapaneseAddress: boolean;
  passportNumber?: string;
  passportImageKey?: string;
};

export type CheckoutInput = QuoteInput & {
  locale: "ja" | "en";
  specialRequests?: string;
  guests: GuestInput[];
  /** 手続きをしている端末の目印（1人が同時に押さえられる日程の数を限るため） */
  clientKey?: string;
};

export type CheckoutResult = {
  bookingId: string;
  bookingCode: string;
  accessToken: string;
  holdExpiresAt: string;
  breakdown: PriceBreakdown;
  paymentMode: "stripe" | "demo";
  clientSecret: string | null;
  liveVerified: boolean;
};

export function requiresPassport(guest: Pick<GuestInput, "nationality" | "hasJapaneseAddress">): boolean {
  return guest.nationality.toUpperCase() !== "JP" && !guest.hasJapaneseAddress;
}

export async function ensureInventoryRows(propertyId: string, nights: ISODate[]) {
  const db = await getDb();
  if (nights.length === 0) return;
  await db
    .insert(dailyInventoryRates)
    .values(nights.map((date) => ({ propertyId, date })))
    .onConflictDoNothing();
}

/** 同じ端末が同時に押さえられる手続きの数（支払わずに多くの日程を押さえ続けるのを防ぐ） */
const MAX_OPEN_HOLDS = 3;

const countOpenHolds = (db: Database, clientKey: string, now: Date) =>
  db
    .select({ n: count() })
    .from(bookings)
    .where(and(eq(bookings.clientKey, clientKey), eq(bookings.status, "pending_payment"), gt(bookings.holdExpiresAt, now)));

const stayTimeUnavailable = () =>
  new BookingError("stay_time_unavailable", "お選びのチェックイン・チェックアウト時刻は、この日程ではご利用いただけなくなりました。内容をご確認ください", undefined, 409);

const tooManyHolds = () =>
  new BookingError("too_many_holds", "お手続き中のご予約が複数あります。いずれかを完了するか、しばらくたってからもう一度お試しください", undefined, 429);

/** 決済画面遷移時：日程を10分間仮ロックし、PaymentIntent を生成 */
export async function createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const { property } = input;
  if (bookingState(property) === "closed") throw new BookingError("booking_closed", "オンライン予約の受付はまだ始まっていません", undefined, 503);
  const paymentMode: "stripe" | "demo" = isStripeEnabled() ? "stripe" : "demo";

  const invalid = validateRequest(requestOf(input));
  if (invalid) throw new BookingError(invalid.code, undefined, invalid);
  const guestsTotal = input.adults + input.children;
  if (input.guests.length !== guestsTotal) throw new BookingError("guest_info", "宿泊者全員の情報が必要です");
  const primary = input.guests[0];
  if (!primary?.email || !primary.phone) throw new BookingError("guest_info", "代表者のメールアドレスと電話番号は必須です");
  for (const g of input.guests) {
    if (requiresPassport(g) && !g.passportNumber) throw new BookingError("guest_info", "旅券番号が必要な宿泊者がいます");
  }

  const db = await getDb();
  await releaseExpiredHolds();
  if (input.clientKey) {
    const [open] = await countOpenHolds(db, input.clientKey, new Date());
    if (open.n >= MAX_OPEN_HOLDS) throw tooManyHolds();
  }

  // 決済直前チェック：Airbnb/SC の最新の空き状況・価格をライブ検証
  const live = await verifyBeforeCheckout(property, input.checkIn, input.checkOut, guestsTotal);
  if (live.verified && !live.available) {
    throw new BookingError("unavailable", "他のチャネルで予約が入りました。別の日程をお選びください");
  }
  // 他の予約サイトの空室を確かめられないときは、重複予約を避けるため受け付けない（STRICT_LIVE_VERIFY で変えられる）
  //  - Beds24：いま確認できたときだけ受け付ける
  //  - カレンダーの取り込み：いま取り込めなくても、数時間以内に取り込めていれば受け付ける
  const registersFirst = getChannelAdapter(property).registersBeforeConfirm;
  const confirmed = live.verified || (property.syncProvider === "manual" && (live.icalChecked || !property.airbnbIcalUrl));
  const strict = env.strictLiveVerify ?? registersFirst;
  const outdated = env.strictLiveVerify !== false && !live.icalChecked && !knowsAvailability(property);
  if (!confirmed && (strict || outdated)) {
    throw new BookingError("verification_failed", "空室状況を確認できませんでした。時間をおいて再度お試しください", undefined, 503);
  }

  // 日別の料金が分かる連携先（Beds24）では、取り込み済みの料金がすでに最新になっている
  const quote = await quoteStay(input, { liveTotal: live.days ? null : live.accommodationTotal });
  if (quote.error) throw new BookingError(quote.error.code, undefined, quote.error);
  // 選んだ時刻を受けられないまま、黙って通常の時刻で予約を取らない
  if (quote.stayTimeRefused) throw stayTimeUnavailable();
  const { breakdown } = quote;
  const times = agreedTimes({ checkIn: property.checkInTime, checkOut: property.checkOutTime }, breakdown.addons);

  const now = new Date();
  const bookingId = newId("bk");
  const holdExpiresAt = new Date(now.getTime() + env.holdMinutes * 60_000);
  const nights = eachNight(input.checkIn, input.checkOut);

  // 排他制御：条件付き UPDATE で全泊を一括確保（SQLiteの単一文はアトミック）
  await ensureInventoryRows(property.id, nights);
  const hold = await db
    .update(dailyInventoryRates)
    .set({ holdBookingId: bookingId, holdExpiresAt })
    .where(
      and(
        eq(dailyInventoryRates.propertyId, property.id),
        inArray(dailyInventoryRates.date, nights),
        isNull(dailyInventoryRates.bookingId),
        eq(dailyInventoryRates.ownerBlocked, false),
        eq(dailyInventoryRates.isAvailable, true),
        eq(dailyInventoryRates.icalBlocked, false),
        or(isNull(dailyInventoryRates.holdBookingId), lt(dailyInventoryRates.holdExpiresAt, now)),
      ),
    );
  const letGo = () =>
    db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId));
  if (hold.rowsAffected !== nights.length) {
    await letGo();
    throw new BookingError("unavailable", "ただいま他のお客様が手続き中、または予約済みの日程です");
  }
  const moved = breakdown.addons.filter((a) => a.kind);
  if (moved.length) {
    // 前後の日程の手続きが同時に進んでいると、上の確認をどちらも通り抜けるため、押さえた後にもう一度確かめる
    const around = await getInventoryRows(property.id, addDays(input.checkIn, -1), input.checkOut);
    const still = stayTimesFor(around, input.checkIn, input.checkOut, new Date());
    if (moved.some((a) => !still[a.kind!])) {
      await letGo();
      throw stayTimeUnavailable();
    }
  }

  let bookingCode = newBookingCode();
  const accessToken = newAccessToken();
  const bookingValues = {
    id: bookingId,
    accessToken,
    propertyId: property.id,
    purpose: input.purpose,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    checkInTime: times.checkIn,
    checkOutTime: times.checkOut,
    nights: nights.length,
    adults: input.adults,
    children: input.children,
    accommodationTotal: breakdown.accommodationTotal,
    cleaningFee: breakdown.cleaningFee,
    addonsTotal: breakdown.addonsTotal,
    taxTotal: breakdown.taxTotal,
    grandTotal: breakdown.grandTotal,
    consumptionTaxIncluded: breakdown.consumptionTaxIncluded,
    currency: "JPY",
    selectedAddons: breakdown.addons,
    priceBreakdown: breakdown,
    paymentMethod: paymentMode,
    status: "pending_payment" as const,
    paymentStatus: "unpaid" as const,
    holdExpiresAt,
    channelPushStatus: "pending" as const,
    cancellationPolicy: normalizePolicy(property.cancellationPolicy),
    clientKey: input.clientKey ?? null,
    locale: input.locale,
    guestName: primary.fullName,
    guestEmail: primary.email.toLowerCase(),
    guestPhone: primary.phone,
    specialRequests: input.specialRequests || null,
  };

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const [, , [open]] = await db.batch([
          db.insert(bookings).values({ ...bookingValues, bookingCode }),
          db.insert(bookingGuests).values(
            input.guests.map((g, i) => ({
              id: newId("gst"),
              bookingId,
              isPrimary: i === 0,
              fullName: g.fullName,
              email: g.email?.toLowerCase() || null,
              phone: g.phone || null,
              address: g.address,
              occupation: g.occupation,
              nationality: g.nationality.toUpperCase(),
              hasJapaneseAddress: g.hasJapaneseAddress,
              passportNumber: requiresPassport(g) ? g.passportNumber || null : null,
              passportImageR2Key: requiresPassport(g) ? g.passportImageKey || null : null,
            })),
          ),
          // 同時に送られてきた手続きは、上の確認をどれも通り抜けるため、記録した後の件数でもう一度確かめる
          countOpenHolds(db, input.clientKey ?? "", now),
        ]);
        if (open.n > MAX_OPEN_HOLDS) throw tooManyHolds();
        break;
      } catch (error) {
        if (attempt < 3 && String(error).includes("booking_code")) {
          bookingCode = newBookingCode();
          continue;
        }
        throw error;
      }
    }

    let clientSecret: string | null = null;
    if (paymentMode === "stripe") {
      const stripe = getStripe()!;
      const intent = await stripe.paymentIntents.create(
        {
          amount: breakdown.grandTotal,
          currency: "jpy",
          // カード（Apple Pay / Google Pay を含む）
          allowed_payment_method_types: ["card"],
          // Beds24 では、登録できると確かめてから請求するため、先に利用枠だけを押さえる（finalizePayment で請求）
          ...(registersFirst ? { capture_method: "manual" as const } : {}),
          description: `${property.name} ${input.checkIn}→${input.checkOut} (${bookingCode})`,
          receipt_email: primary.email,
          metadata: {
            booking_id: bookingId,
            booking_code: bookingCode,
            property_id: property.id,
            check_in: input.checkIn,
            check_out: input.checkOut,
          },
        },
        { idempotencyKey: `checkout-${bookingId}` },
      );
      clientSecret = intent.client_secret;
      await db.update(bookings).set({ stripePaymentIntentId: intent.id }).where(eq(bookings.id, bookingId));
    }

    return {
      bookingId,
      bookingCode,
      accessToken,
      holdExpiresAt: holdExpiresAt.toISOString(),
      breakdown,
      paymentMode,
      clientSecret,
      liveVerified: live.verified || live.icalChecked,
    };
  } catch (error) {
    await db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId));
    await db.update(bookings).set({ status: "expired", clientKey: null }).where(eq(bookings.id, bookingId));
    if (error instanceof BookingError) throw error;
    console.error("[checkout] failed", error);
    throw new BookingError("checkout_failed", "決済の準備に失敗しました。時間をおいて再度お試しください", undefined, 500);
  }
}

/** 支払いの手続きの後に成立しなかった予約の取消理由（完了画面の表示判定にも使用） */
export const CONFLICT_CANCELLATION_REASON = "在庫競合による自動キャンセル（全額返金）";
export const CONFLICT_RELEASED_REASON = "他の予約と重なったため不成立（請求なし）";
export const NOT_COMPLETED_REASON = "予約システムに登録できなかったため不成立";

export type ConfirmOutcome = {
  status:
    | "confirmed"
    | "already_confirmed"
    /** 他の予約と重なって不成立。支払いは返金待ち */
    | "conflict"
    /** 予約の締め切りを過ぎてから支払われたため不成立。支払いは返金待ち */
    | "not_completed"
    /** 先に取り消されていた */
    | "not_confirmable";
  booking: Booking;
};

/** 締め切り（宿泊日の前日）までに始まった手続きを待つ時間。日付が変わってからの支払いと、支払いの通知の遅れに備える */
const DEADLINE_GRACE_MS = 3 * 3600_000;

/** 支払いが締め切りに間に合わず、もう予約として受けられないか（宿泊日の午前3時から） */
export function deadlinePassed(booking: Pick<Booking, "checkIn">, now = new Date()): boolean {
  return booking.checkIn < firstCheckIn(todayInTokyo(new Date(now.getTime() - DEADLINE_GRACE_MS)));
}

/**
 * 成立しなかった予約に、届いていた支払いを記録するときの値。
 * 返金が済むまでは「支払い済み」のままにし、返金待ちの印を付ける（settleRefund が返金して印を消す）。
 * 返すお金がないとき（デモ決済・すでに返金済み）は、返金済みとする。
 */
export function unwantedPayment(
  booking: Pick<Booking, "grandTotal">,
  payment: { fee: number | null; net: number | null; nothingToReturn: boolean },
  now: Date,
) {
  const net = payment.net ?? (payment.fee != null ? booking.grandTotal - payment.fee : null);
  return {
    paidAt: now,
    stripeFee: payment.fee,
    ...(payment.nothingToReturn
      ? { paymentStatus: "refunded" as const, refundAmount: booking.grandTotal, netAmount: net != null ? net - booking.grandTotal : null }
      : { paymentStatus: "paid" as const, netAmount: net, refundPendingSince: now }),
  };
}

/**
 * 決済成功 → 予約確定・在庫本ロック（Webhook と戻りURLの両方から呼ばれても冪等）。
 * 「全泊を押さえる → 確定する（そろわなければ、手放して不成立として閉じる）」を1つのトランザクションで行うため、
 * 途中で通信が切れても、確定したのに日程が空いている・日程だけが埋まっている、という状態にはならない。
 */
export async function confirmBookingPayment(
  bookingId: string,
  payment: { method: "stripe" | "demo"; paymentIntentId?: string; fee?: number | null; net?: number | null },
): Promise<ConfirmOutcome> {
  const db = await getDb();
  const booking = await getBookingById(bookingId);
  if (!booking) throw new BookingError("not_found", "予約が見つかりません", undefined, 404);
  if (booking.status === "confirmed") return { status: "already_confirmed", booking };
  if (booking.status === "cancelled") return { status: "not_confirmable", booking };

  const now = new Date();
  const demo = payment.method === "demo";
  const fee = payment.fee ?? (demo ? Math.round(booking.grandTotal * 0.036) : null);
  const net = payment.net ?? (fee != null ? booking.grandTotal - fee : null);
  const nights = eachNight(booking.checkIn, booking.checkOut);
  // 連携先（Beds24）に登録済みなら、連携先の空室は自分の予約で埋まっているため、条件に入れない
  const registered = booking.externalBookingId != null;
  const late = !registered && deadlinePassed(booking, now);
  const inChannel = mayExistInChannel(booking);
  // 連携先の取消が済むまでは、サイトでも閉じておく
  const closed = inChannel ? { isAvailable: false } : {};

  const open = and(eq(bookings.id, bookingId), inArray(bookings.status, ["pending_payment", "expired"]));
  const openElsewhere = registered ? undefined : and(eq(dailyInventoryRates.isAvailable, true), eq(dailyInventoryRates.icalBlocked, false));
  const received = {
    paymentMethod: payment.method,
    stripePaymentIntentId: payment.paymentIntentId ?? booking.stripePaymentIntentId,
    holdExpiresAt: null,
    finalizeLeaseUntil: null,
  };

  const results = await runBatch(db, [
    db
      .insert(dailyInventoryRates)
      .values(nights.map((date) => ({ propertyId: booking.propertyId, date })))
      .onConflictDoNothing(),
    // 全泊をこの予約のものにする（手続き中に他の予約サイトで埋まった日は、仮押さえがあっても取らない）
    db
      .update(dailyInventoryRates)
      .set({ bookingId, holdBookingId: null, holdExpiresAt: null })
      .where(
        and(
          eq(dailyInventoryRates.propertyId, booking.propertyId),
          inArray(dailyInventoryRates.date, late ? [] : nights),
          isNull(dailyInventoryRates.bookingId),
          eq(dailyInventoryRates.ownerBlocked, false),
          openElsewhere,
          or(
            eq(dailyInventoryRates.holdBookingId, bookingId),
            isNull(dailyInventoryRates.holdBookingId),
            lt(dailyInventoryRates.holdExpiresAt, now),
          ),
        ),
      ),
    // 全泊がそろったときだけ確定する
    db
      .update(bookings)
      .set({
        ...received,
        status: "confirmed",
        paymentStatus: "paid",
        paidAt: now,
        stripeFee: fee,
        netAmount: net,
        checkinPin: booking.checkinPin ?? newCheckinPin(),
        clientKey: null,
      })
      .where(
        and(
          open,
          sql`(select count(*) from ${dailyInventoryRates} where ${dailyInventoryRates.bookingId} = ${bookingId}) = ${nights.length}`,
          // 仮押さえが切れているあいだに入った前後の予約と、同じ日の出発・到着の時刻が重ならないこと
          sql`not exists (select 1 from ${bookings} as other where other.property_id = ${booking.propertyId} and other.status = 'confirmed' and other.id <> ${bookingId} and ((other.check_out = ${booking.checkIn} and other.check_out_time >= ${booking.checkInTime}) or (other.check_in = ${booking.checkOut} and other.check_in_time <= ${booking.checkOutTime})))`,
        ),
      ),
    // そろわなかったとき：押さえた日を手放し、不成立として閉じる
    db
      .update(dailyInventoryRates)
      .set({ bookingId: null, ...closed })
      .where(
        and(
          eq(dailyInventoryRates.bookingId, bookingId),
          sql`not exists (select 1 from ${bookings} where ${bookings.id} = ${bookingId} and ${bookings.status} = 'confirmed')`,
        ),
      ),
    db
      .update(bookings)
      .set({
        ...received,
        ...unwantedPayment(booking, { fee, net, nothingToReturn: demo }, now),
        status: "cancelled",
        cancelledAt: now,
        cancellationReason: late ? NOT_COMPLETED_REASON : CONFLICT_CANCELLATION_REASON,
        ...(inChannel ? { channelPushStatus: "cancel_pending" as const } : {}),
      })
      .where(open),
    db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null, ...closed })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId)),
    db.select().from(bookings).where(eq(bookings.id, bookingId)),
  ]);

  const [current] = results[6] as unknown as Booking[];
  if (results[2].rowsAffected > 0) return { status: "confirmed", booking: current };
  if (results[4].rowsAffected > 0) return { status: late ? "not_completed" : "conflict", booking: current };
  return { status: current.status === "confirmed" ? "already_confirmed" : "not_confirmable", booking: current };
}

export async function getBookingById(id: string) {
  const db = await getDb();
  const [b] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  return b ?? null;
}

export async function getBookingByCode(code: string) {
  const db = await getDb();
  const [b] = await db.select().from(bookings).where(eq(bookings.bookingCode, code.toUpperCase())).limit(1);
  return b ?? null;
}

/** ゲストポータル：予約番号＋アクセストークンで認証 */
export async function getBookingForGuest(code: string, token: string | null | undefined) {
  const booking = await getBookingByCode(code);
  if (!booking || !safeEqual(booking.accessToken, token)) return null;
  return booking;
}

export async function getBookingGuests(bookingId: string) {
  const db = await getDb();
  return db.select().from(bookingGuests).where(eq(bookingGuests.bookingId, bookingId));
}

export function isPinVisible(booking: Pick<Booking, "checkIn" | "checkOut" | "status">, today = todayInTokyo()): boolean {
  return booking.status === "confirmed" && today >= booking.checkIn && today <= booking.checkOut;
}

/** 領収書を出せるか：受け取った金額が残っていて、返金の途中ではない */
export function isReceiptAvailable(booking: Pick<Booking, "paidAt" | "grandTotal" | "refundAmount" | "refundPendingSince">): boolean {
  return booking.paidAt != null && booking.refundPendingSince == null && booking.grandTotal > booking.refundAmount;
}

/**
 * 決済前に入力内容を修正する場合など、同じゲストの未決済予約（仮ロック）を破棄する。
 * Stripe 側で支払いが進行中・完了済みの場合は破棄しない。
 */
export async function abandonPendingBooking(bookingId: string, accessToken: string): Promise<boolean> {
  const db = await getDb();
  const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!b || !safeEqual(b.accessToken, accessToken) || b.status !== "pending_payment") return false;
  // 支払いが済み、Beds24 への登録を始めている予約は手放さない
  if (b.channelPushAttemptedAt) return false;
  if (b.paymentMethod === "stripe" && b.stripePaymentIntentId) {
    const stripe = getStripe();
    if (!stripe) return false;
    try {
      const pi = await stripe.paymentIntents.retrieve(b.stripePaymentIntentId);
      if (!["requires_payment_method", "requires_confirmation", "requires_action", "canceled"].includes(pi.status)) return false;
      if (pi.status !== "canceled") await stripe.paymentIntents.cancel(b.stripePaymentIntentId);
    } catch {
      return false;
    }
  }
  const claim = await db
    .update(bookings)
    .set({ status: "expired", holdExpiresAt: null, clientKey: null })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "pending_payment")));
  if (claim.rowsAffected > 0) {
    await db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId));
  }
  return claim.rowsAffected > 0;
}
