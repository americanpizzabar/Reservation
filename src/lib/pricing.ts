/**
 * 料金計算エンジン（純粋関数）
 *
 * 自社提示総額 = Σ Round(BasePrice(d) × RateMultiplier) + 清掃費 + オプション料金 + 諸税
 *   - override_price（手動上書き）が設定された日は最優先でその金額を採用（掛け率は適用しない）
 *   - Airbnb等から同期した synced_price があれば BasePrice として採用
 *   - キャッシュが無い／期限切れの日は曜日別デフォルト単価（平日・週末/祝前日）を BasePrice とする
 */
import { diffDays, eachNight, firstCheckIn, isISODate, type ISODate } from "./dates";
import { isPeakNight } from "./holidays";
import { stayTimeChoices, stayTimeName, type StayTimeKind, type StayTimes } from "./stay-times";

/** 消費税10%（円未満は切り捨て）。小数の誤差で1円ずれないよう、整数の割り算で求める */
export const taxOn = (net: number): number => Math.floor(net / 10);
export const taxIncludedIn = (gross: number): number => Math.floor(gross / 11);

export type PriceSource = "override" | "synced" | "fallback";

export type PricingSettings = {
  directRateMultiplier: number;
  fallbackWeekdayPrice: number;
  fallbackWeekendPrice: number;
  baseCleaningFee: number;
  syncedCleaningFee: number | null;
  lodgingTaxPerPersonNight: number;
  consumptionTaxMode: "inclusive" | "exclusive";
};

export type NightRateInput = {
  date: ISODate;
  syncedPrice: number | null;
  overridePrice: number | null;
};

export type NightPrice = {
  date: ISODate;
  /** 掛け率適用前の基準単価（Airbnb価格・上書き価格・デフォルト単価） */
  basePrice: number;
  /** 自社サイトでの販売単価 */
  price: number;
  source: PriceSource;
};

export type AddonDefinition = {
  id: string;
  nameJa: string;
  nameEn: string;
  price: number;
  pricingType: "per_stay" | "per_night" | "per_guest" | "per_unit" | "per_hour";
  maxQuantity: number;
  isActive: boolean;
  kind?: "extra" | StayTimeKind;
  maxMinutes?: number | null;
};

/** minutes：アーリーチェックイン・レイトチェックアウトで、通常の時刻から動かす幅 */
export type AddonSelection = { addonId: string; quantity: number; minutes?: number };

export type PricedAddon = {
  addonId: string;
  nameJa: string;
  nameEn: string;
  pricingType: AddonDefinition["pricingType"];
  unitPrice: number;
  quantity: number;
  total: number;
  kind?: StayTimeKind;
  time?: string;
};

export type PriceBreakdown = {
  nights: NightPrice[];
  nightsCount: number;
  accommodationTotal: number;
  /** 掛け率適用前（Airbnb同額）の宿泊費合計：直接予約の割引額表示に使用 */
  accommodationBaseTotal: number;
  cleaningFee: number;
  addons: PricedAddon[];
  addonsTotal: number;
  lodgingTax: number;
  consumptionTaxExclusive: number;
  taxTotal: number;
  grandTotal: number;
  consumptionTaxIncluded: number;
  multiplier: number;
  guests: number;
};

/** 掛け率は小数誤差を避けるため万分率（basis points）で整数計算する */
export function applyMultiplier(base: number, multiplier: number): number {
  const bp = Math.round(multiplier * 10_000);
  return Math.round((base * bp) / 10_000);
}

export function fallbackBasePrice(settings: PricingSettings, date: ISODate): number {
  return isPeakNight(date) ? settings.fallbackWeekendPrice : settings.fallbackWeekdayPrice;
}

export function priceForNight(settings: PricingSettings, date: ISODate, row?: NightRateInput | null): NightPrice {
  if (row?.overridePrice != null) {
    return { date, basePrice: row.overridePrice, price: row.overridePrice, source: "override" };
  }
  if (row?.syncedPrice != null) {
    return {
      date,
      basePrice: row.syncedPrice,
      price: applyMultiplier(row.syncedPrice, settings.directRateMultiplier),
      source: "synced",
    };
  }
  const base = fallbackBasePrice(settings, date);
  return { date, basePrice: base, price: applyMultiplier(base, settings.directRateMultiplier), source: "fallback" };
}

/**
 * 決済の直前に確かめた宿泊費の合計（掛け率の適用前）を、1泊ごとの金額に分ける。
 * 分かっている日別の料金の比で配るため、合計が変わっていなければ、日別の金額も変わらない。
 */
export function spreadLiveTotal(settings: PricingSettings, rows: NightRateInput[], total: number): NightRateInput[] {
  const weights = rows.map((r) => r.syncedPrice ?? fallbackBasePrice(settings, r.date));
  const sum = weights.reduce((s, w) => s + w, 0);
  if (!(sum > 0) || !(total > 0)) return rows;
  const shares = weights.map((w) => Math.floor((total * w) / sum));
  // 割り切れない分は、初めの日から1円ずつ足す
  let rest = Math.round(total) - shares.reduce((s, v) => s + v, 0);
  return rows.map((row, i) => ({ ...row, syncedPrice: shares[i] + (rest-- > 0 ? 1 : 0) }));
}

export function effectiveCleaningFee(settings: PricingSettings): number {
  return settings.syncedCleaningFee ?? settings.baseCleaningFee;
}

export function priceAddons(
  definitions: AddonDefinition[],
  selections: AddonSelection[],
  context: { nights: number; guests: number; times?: StayTimes },
): PricedAddon[] {
  const byId = new Map(definitions.map((d) => [d.id, d]));
  // 同じオプションが分けて送られてきても、合わせた数で上限を確かめる
  const wanted = new Map<string, number>();
  for (const sel of selections) wanted.set(sel.addonId, (wanted.get(sel.addonId) ?? 0) + Math.max(1, Math.floor(sel.quantity || 1)));
  const result: PricedAddon[] = [];
  for (const [addonId, count] of wanted) {
    const def = byId.get(addonId);
    if (!def || !def.isActive) continue;
    if (def.kind && def.kind !== "extra") {
      // いまの設定で選べる時刻だけを受け付ける
      const minutes = selections.find((s) => s.addonId === addonId)?.minutes;
      const offer = { kind: def.kind, maxMinutes: def.maxMinutes ?? 0, price: def.price, pricingType: def.pricingType };
      const choice = context.times && stayTimeChoices(offer, context.times).find((c) => c.minutes === minutes);
      if (!choice) continue;
      result.push({
        addonId: def.id,
        ...stayTimeName(def.kind, choice.time),
        pricingType: def.pricingType,
        unitPrice: choice.price,
        quantity: 1,
        total: choice.price,
        kind: def.kind,
        time: choice.time,
      });
      continue;
    }
    const quantity = Math.max(1, Math.min(def.maxQuantity, count));
    let total: number;
    switch (def.pricingType) {
      case "per_night":
        total = def.price * context.nights * quantity;
        break;
      case "per_guest":
        total = def.price * context.guests * quantity;
        break;
      case "per_unit":
      case "per_stay":
      default:
        total = def.price * quantity;
    }
    result.push({
      addonId: def.id,
      nameJa: def.nameJa,
      nameEn: def.nameEn,
      pricingType: def.pricingType,
      unitPrice: def.price,
      quantity,
      total,
    });
  }
  return result;
}

export function computeBreakdown(input: {
  settings: PricingSettings;
  checkIn: ISODate;
  checkOut: ISODate;
  adults: number;
  children: number;
  rows: Map<ISODate, NightRateInput> | NightRateInput[];
  addonDefinitions?: AddonDefinition[];
  addonSelections?: AddonSelection[];
  /** 通常のチェックイン・チェックアウト時刻（アーリーチェックインなどの時刻を求めるため） */
  times?: StayTimes;
}): PriceBreakdown {
  const { settings, checkIn, checkOut } = input;
  const rowMap =
    input.rows instanceof Map ? input.rows : new Map(input.rows.map((r) => [r.date, r] as [ISODate, NightRateInput]));
  const nightDates = eachNight(checkIn, checkOut);
  const nights = nightDates.map((d) => priceForNight(settings, d, rowMap.get(d)));
  const guests = input.adults + input.children;

  const accommodationTotal = nights.reduce((s, n) => s + n.price, 0);
  const accommodationBaseTotal = nights.reduce(
    (s, n) => s + (n.source === "override" ? n.price : n.basePrice),
    0,
  );
  const cleaningFee = nightDates.length > 0 ? effectiveCleaningFee(settings) : 0;
  const addons = priceAddons(input.addonDefinitions ?? [], input.addonSelections ?? [], {
    nights: nightDates.length,
    guests,
    times: input.times,
  });
  const addonsTotal = addons.reduce((s, a) => s + a.total, 0);

  const taxable = accommodationTotal + cleaningFee + addonsTotal;
  const lodgingTax = settings.lodgingTaxPerPersonNight * guests * nightDates.length;
  const consumptionTaxExclusive = settings.consumptionTaxMode === "exclusive" ? taxOn(taxable) : 0;
  const taxTotal = lodgingTax + consumptionTaxExclusive;
  const grandTotal = taxable + taxTotal;
  const consumptionTaxIncluded = settings.consumptionTaxMode === "exclusive" ? consumptionTaxExclusive : taxIncludedIn(taxable);

  return {
    nights,
    nightsCount: nightDates.length,
    accommodationTotal,
    accommodationBaseTotal,
    cleaningFee,
    addons,
    addonsTotal,
    lodgingTax,
    consumptionTaxExclusive,
    taxTotal,
    grandTotal,
    consumptionTaxIncluded,
    multiplier: settings.directRateMultiplier,
    guests,
  };
}

/* -------------------------------------------------------------------------- */
/* 予約可否判定                                                                */
/* -------------------------------------------------------------------------- */
export type NightStatus = "available" | "booked" | "blocked" | "held";

export type InventoryRowLike = {
  date: ISODate;
  isAvailable: boolean;
  icalBlocked: boolean;
  ownerBlocked: boolean;
  bookingId: string | null;
  holdBookingId: string | null;
  holdExpiresAt: Date | null;
  /** チャネル同期で取り込んだ最低泊数 */
  minNights: number | null;
  /** 管理画面で設定した最低泊数（同期値より優先） */
  minNightsOverride?: number | null;
  /** 以下はチャネル同期（Beds24）で取り込んだ条件 */
  maxNights?: number | null;
  noCheckIn?: boolean;
  noCheckOut?: boolean;
};

/** チェックイン日に適用される最低泊数：管理画面の設定 ＞ チャネル同期値 ＞ 物件の既定値 */
export function effectiveMinNights(
  row: Pick<InventoryRowLike, "minNights" | "minNightsOverride"> | undefined,
  fallback: number,
): number {
  const value = row?.minNightsOverride ?? row?.minNights ?? fallback;
  return Number.isInteger(value) && value >= 1 ? value : 1;
}

export function nightStatus(row: InventoryRowLike | undefined, now: Date, ignoreHoldFor?: string): NightStatus {
  if (!row) return "available";
  if (row.bookingId) return "booked";
  if (!row.isAvailable || row.icalBlocked) return "booked";
  if (row.ownerBlocked) return "blocked";
  if (
    row.holdBookingId &&
    row.holdBookingId !== ignoreHoldFor &&
    row.holdExpiresAt &&
    row.holdExpiresAt.getTime() > now.getTime()
  ) {
    return "held";
  }
  return "available";
}

export type StayValidationError =
  | { code: "invalid_dates" }
  | { code: "past_date" }
  /** 宿泊日の前日までの締め切りを過ぎている */
  | { code: "too_late" }
  | { code: "too_far"; maxDays: number }
  | { code: "too_long"; maxNights: number }
  | { code: "min_nights"; minNights: number }
  | { code: "max_nights"; maxNights: number }
  | { code: "no_check_in" }
  | { code: "no_check_out" }
  | { code: "max_guests"; maxGuests: number }
  | { code: "unavailable"; dates: ISODate[] };

export const MAX_STAY_NIGHTS = 30;
export const BOOKING_WINDOW_DAYS = 365;

type StayRequest = {
  checkIn: ISODate;
  checkOut: ISODate;
  adults: number;
  children: number;
  maxGuests: number;
  today: ISODate;
};

/** 日付と人数だけで分かる条件。空室や料金を調べる前に確かめ、対象にならない期間の計算や照会をしない */
export function validateRequest(input: StayRequest): StayValidationError | null {
  if (!isISODate(input.checkIn) || !isISODate(input.checkOut)) return { code: "invalid_dates" };
  const nights = diffDays(input.checkIn, input.checkOut);
  if (!(nights > 0)) return { code: "invalid_dates" };
  if (input.checkIn < input.today) return { code: "past_date" };
  if (input.checkIn < firstCheckIn(input.today)) return { code: "too_late" };
  if (diffDays(input.today, input.checkIn) > BOOKING_WINDOW_DAYS) return { code: "too_far", maxDays: BOOKING_WINDOW_DAYS };
  if (nights > MAX_STAY_NIGHTS) return { code: "too_long", maxNights: MAX_STAY_NIGHTS };
  if (input.adults < 1 || input.adults + input.children > input.maxGuests) {
    return { code: "max_guests", maxGuests: input.maxGuests };
  }
  return null;
}

export function validateStay(input: StayRequest & {
  minNightsDefault: number;
  /** チェックイン日からチェックアウト日まで（チェックアウト不可の日を見るため、当日も含める） */
  rows: Map<ISODate, InventoryRowLike>;
  now: Date;
  ignoreHoldFor?: string;
}): StayValidationError | null {
  const invalid = validateRequest(input);
  if (invalid) return invalid;
  const nights = diffDays(input.checkIn, input.checkOut);
  const arrival = input.rows.get(input.checkIn);
  if (arrival?.noCheckIn) return { code: "no_check_in" };
  const minNights = effectiveMinNights(arrival, input.minNightsDefault);
  if (nights < minNights) return { code: "min_nights", minNights };
  if (arrival?.maxNights != null && nights > arrival.maxNights) return { code: "max_nights", maxNights: arrival.maxNights };
  if (input.rows.get(input.checkOut)?.noCheckOut) return { code: "no_check_out" };
  const unavailable = eachNight(input.checkIn, input.checkOut).filter(
    (d) => nightStatus(input.rows.get(d), input.now, input.ignoreHoldFor) !== "available",
  );
  if (unavailable.length > 0) return { code: "unavailable", dates: unavailable };
  return null;
}
