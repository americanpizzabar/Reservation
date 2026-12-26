import "server-only";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  bookingGuests,
  bookings,
  dailyInventoryRates,
  type Booking,
  type BookingPurpose,
  type Property,
} from "@/db/schema";
import { getChannelAdapter } from "@/lib/channel-sync";
import { releaseExpiredHolds, verifyBeforeCheckout, writeSyncLog } from "@/lib/channel-sync/service";
import { eachNight, todayInTokyo, type ISODate } from "@/lib/dates";
import { env, isStripeEnabled } from "@/lib/env";
import { newAccessToken, newBookingCode, newCheckinPin, newId, safeEqual } from "@/lib/ids";
import { computeBreakdown, validateRequest, validateStay, type AddonSelection, type PriceBreakdown, type StayValidationError } from "@/lib/pricing";
import { getActiveAddons, getInventoryRows, pricingSettings, toNightRateInput } from "@/lib/properties";
import { bookingState } from "@/lib/site-stage";
import { getStripe } from "@/lib/stripe";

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
};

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

/** 見積り計算（キャッシュ在庫ベース・副作用なし） */
export async function quoteStay(input: QuoteInput, opts: { ignoreHoldFor?: string } = {}): Promise<QuoteResult> {
  const { property } = input;
  const invalid = validateRequest(requestOf(input));
  if (invalid) return { breakdown: emptyBreakdown(input), error: invalid };
  // チェックアウト日の条件（チェックアウト不可の日）も見るため、最後の泊の翌日まで読む
  const rows = await getInventoryRows(property.id, input.checkIn, input.checkOut);
  const allAddons = await getActiveAddons(property.id);
  const addonDefs = allAddons.filter((a) => a.purposes.includes(input.purpose));
  const error = validateStay({
    ...requestOf(input),
    minNightsDefault: property.minNightsDefault,
    rows,
    now: new Date(),
    ignoreHoldFor: opts.ignoreHoldFor,
  });
  const breakdown = computeBreakdown({
    settings: pricingSettings(property),
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    adults: input.adults,
    children: input.children,
    rows: eachNight(input.checkIn, input.checkOut).map((d) => toNightRateInput(rows.get(d), d)),
    addonDefinitions: addonDefs,
    addonSelections: input.addons,
  });
  return { breakdown, error };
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

  await releaseExpiredHolds();

  // 決済直前チェック：Airbnb/SC の最新の空き状況・価格をライブ検証
  const live = await verifyBeforeCheckout(property, input.checkIn, input.checkOut, guestsTotal);
  if (live.verified && !live.available) {
    throw new BookingError("unavailable", "他のチャネルで予約が入りました。別の日程をお選びください");
  }
  // Beds24 は空室を確認できない限り受け付けない（他の予約サイトとの重複を避けるため。STRICT_LIVE_VERIFY=false で緩められる）
  const registersFirst = getChannelAdapter(property).registersBeforeConfirm;
  if (!live.verified && (env.strictLiveVerify ?? registersFirst) && property.syncProvider !== "manual") {
    throw new BookingError("verification_failed", "空室状況を確認できませんでした。時間をおいて再度お試しください", undefined, 503);
  }

  const quote = await quoteStay(input);
  if (quote.error) throw new BookingError(quote.error.code, undefined, quote.error);
  const { breakdown } = quote;

  const db = await getDb();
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
  if (hold.rowsAffected !== nights.length) {
    await db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId));
    throw new BookingError("unavailable", "ただいま他のお客様が手続き中、または予約済みの日程です");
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
    locale: input.locale,
    guestName: primary.fullName,
    guestEmail: primary.email.toLowerCase(),
    guestPhone: primary.phone,
    specialRequests: input.specialRequests || null,
  };

  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await db.batch([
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
        ]);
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
    await db.update(bookings).set({ status: "expired" }).where(eq(bookings.id, bookingId));
    if (error instanceof BookingError) throw error;
    console.error("[checkout] failed", error);
    throw new BookingError("checkout_failed", "決済の準備に失敗しました。時間をおいて再度お試しください", undefined, 500);
  }
}

/** 支払い後に成立しなかった予約の取消理由（完了画面の表示判定にも使用） */
export const CONFLICT_CANCELLATION_REASON = "在庫競合による自動キャンセル（全額返金）";
export const CONFLICT_RELEASED_REASON = "他の予約と重なったため不成立（請求なし）";
export const NOT_COMPLETED_REASON = "予約システムに登録できなかったため不成立";

export type ConfirmOutcome =
  | { status: "confirmed"; booking: Booking }
  | { status: "already_confirmed"; booking: Booking }
  | { status: "conflict"; booking: Booking }
  | { status: "not_confirmable"; booking: Booking };

/**
 * 決済成功 → 予約確定・在庫本ロック（Webhook と戻りURLの両方から呼ばれても冪等）
 */
export async function confirmBookingPayment(
  bookingId: string,
  payment: { method: "stripe" | "demo"; paymentIntentId?: string; fee?: number | null; net?: number | null },
): Promise<ConfirmOutcome> {
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) throw new BookingError("not_found", "予約が見つかりません", undefined, 404);
  if (booking.status === "confirmed") return { status: "already_confirmed", booking };
  if (booking.status === "cancelled") return { status: "not_confirmable", booking };

  const now = new Date();
  const fee = payment.fee ?? (payment.method === "demo" ? Math.round(booking.grandTotal * 0.036) : null);
  // 確定処理の所有権を取得（同時実行時は1つだけが進む）
  const claim = await db
    .update(bookings)
    .set({
      status: "confirmed",
      paymentStatus: "paid",
      paidAt: now,
      paymentMethod: payment.method,
      stripePaymentIntentId: payment.paymentIntentId ?? booking.stripePaymentIntentId,
      stripeFee: fee,
      netAmount: payment.net ?? (fee != null ? booking.grandTotal - fee : null),
      checkinPin: booking.checkinPin ?? newCheckinPin(),
      holdExpiresAt: null,
      finalizeLeaseUntil: null,
    })
    .where(and(eq(bookings.id, bookingId), inArray(bookings.status, ["pending_payment", "expired"])));
  if (claim.rowsAffected === 0) {
    const [current] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    return current.status === "confirmed"
      ? { status: "already_confirmed", booking: current }
      : { status: "not_confirmable", booking: current };
  }

  const nights = eachNight(booking.checkIn, booking.checkOut);
  await ensureInventoryRows(booking.propertyId, nights);
  const lock = await db
    .update(dailyInventoryRates)
    .set({ bookingId, holdBookingId: null, holdExpiresAt: null })
    .where(
      and(
        eq(dailyInventoryRates.propertyId, booking.propertyId),
        inArray(dailyInventoryRates.date, nights),
        or(
          eq(dailyInventoryRates.bookingId, bookingId),
          and(
            isNull(dailyInventoryRates.bookingId),
            eq(dailyInventoryRates.ownerBlocked, false),
            or(
              eq(dailyInventoryRates.holdBookingId, bookingId),
              and(
                eq(dailyInventoryRates.isAvailable, true),
                eq(dailyInventoryRates.icalBlocked, false),
                or(isNull(dailyInventoryRates.holdBookingId), lt(dailyInventoryRates.holdExpiresAt, now)),
              ),
            ),
          ),
        ),
      ),
    );

  if (lock.rowsAffected !== nights.length) {
    // 仮ロック期限切れ後に他チャネルで埋まった：自動全額返金して取消
    await db.update(dailyInventoryRates).set({ bookingId: null }).where(eq(dailyInventoryRates.bookingId, bookingId));
    let refunded = 0;
    if (payment.method === "stripe" && (payment.paymentIntentId ?? booking.stripePaymentIntentId)) {
      try {
        await getStripe()?.refunds.create(
          { payment_intent: (payment.paymentIntentId ?? booking.stripePaymentIntentId)!, reason: "requested_by_customer" },
          { idempotencyKey: `conflict-refund-${bookingId}` },
        );
        refunded = booking.grandTotal;
      } catch (error) {
        console.error("[confirm] auto refund failed", error);
      }
    } else {
      refunded = booking.grandTotal;
    }
    await db
      .update(bookings)
      .set({
        status: "cancelled",
        cancelledAt: now,
        cancellationReason: CONFLICT_CANCELLATION_REASON,
        refundAmount: refunded,
        paymentStatus: refunded >= booking.grandTotal ? "refunded" : "paid",
      })
      .where(eq(bookings.id, bookingId));
    await writeSyncLog({
      propertyId: booking.propertyId,
      provider: "system",
      syncType: "maintenance",
      status: "error",
      message: `在庫競合：${booking.bookingCode} を自動キャンセルし返金しました`,
    });
    const [current] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    return { status: "conflict", booking: current };
  }

  const [confirmed] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  return { status: "confirmed", booking: confirmed };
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
    .set({ status: "expired", holdExpiresAt: null })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "pending_payment")));
  if (claim.rowsAffected > 0) {
    await db
      .update(dailyInventoryRates)
      .set({ holdBookingId: null, holdExpiresAt: null })
      .where(eq(dailyInventoryRates.holdBookingId, bookingId));
  }
  return claim.rowsAffected > 0;
}
