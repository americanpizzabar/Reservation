/**
 * Beds24 の値とサイトの値の変換（通信も DB も使わない純粋関数）
 */
import type { ChannelBookingKey, ChannelBookingPayload, ChannelDailyRate } from "@/lib/channel-sync/types";
import { addDays, eachDay, type ISODate } from "@/lib/dates";
import { MAX_STAY_NIGHTS } from "@/lib/pricing";
import type {
  Beds24Availability,
  Beds24Booking,
  Beds24CalendarRange,
  Beds24Message,
  Beds24PriceRule,
  Beds24Room,
  Beds24Settings,
  Beds24Status,
  Beds24WriteResult,
} from "./types";

/** この連携に必要な操作の許可（招待コードを作るときに選ぶ） */
export const REQUIRED_SCOPES = [
  "read:bookings",
  "write:bookings",
  "write:bookings-personal",
  "write:bookings-financial",
  "read:inventory",
  "write:inventory",
  "read:properties",
] as const;

/** Beds24 の予約に付ける印（予約番号で照合するため） */
export const BOOKING_INFO_CODE = "WEBSITE";
export const BOOKING_REFERER = "LUMINA FUJI website";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** 不足している許可（"all:bookings" のような包括的な許可も認める） */
export function missingScopes(scopes: string[]): string[] {
  const granted = new Set(scopes.map((s) => s.trim().toLowerCase()));
  return REQUIRED_SCOPES.filter((scope) => {
    const [action, target] = scope.split(":");
    return !granted.has(scope) && !granted.has(`all:${target}`) && !granted.has("all") && !granted.has(`${action}:all`);
  });
}

/* ------------------------------ 物件・部屋 ------------------------------ */
type RawProperty = {
  id?: number;
  name?: string;
  currency?: string;
  roomTypes?: {
    id?: number;
    name?: string;
    qty?: number;
    maxPeople?: number;
    restrictionStrategy?: string;
    cleaningFee?: number | string;
    priceRules?: { id?: number; name?: string; minimumStay?: number; extraPerson?: number | string; extraChild?: number | string }[];
  }[];
};

export function parseRooms(data: unknown): Beds24Room[] {
  const rooms: Beds24Room[] = [];
  for (const property of (Array.isArray(data) ? data : []) as RawProperty[]) {
    if (property?.id == null) continue;
    for (const room of property.roomTypes ?? []) {
      if (room?.id == null) continue;
      const priceRules: Beds24PriceRule[] = (room.priceRules ?? [])
        .filter((r) => num(r?.id) != null)
        .map((r) => ({
          id: num(r.id)!,
          name: String(r.name ?? "").trim(),
          minStay: num(r.minimumStay),
          extraPerson: num(r.extraPerson) ?? 0,
          extraChild: num(r.extraChild) ?? 0,
        }))
        .filter((r) => r.id >= 1 && r.id <= 16)
        .sort((a, b) => a.id - b.id);
      rooms.push({
        propertyId: property.id,
        propertyName: String(property.name ?? "").trim() || `物件 ${property.id}`,
        currency: property.currency?.trim().toUpperCase() || null,
        roomId: room.id,
        roomName: String(room.name ?? "").trim() || `部屋 ${room.id}`,
        qty: num(room.qty) ?? 1,
        maxPeople: num(room.maxPeople),
        restrictionStrategy: room.restrictionStrategy === "firstNight" ? "firstNight" : "stayThrough",
        cleaningFee: num(room.cleaningFee),
        priceRules,
      });
    }
  }
  return rooms;
}

/* ------------------------------ 日別の在庫・料金 ------------------------------ */
/** 日別料金 × その日の倍率（円未満は四捨五入）。0 や空欄は「料金なし」 */
export function nightlyPrice(range: Beds24CalendarRange, column: number): number | null {
  if (column < 1) return null;
  const base = num(range[`price${column}`]) ?? num(range[`linkedPrice${column}`]);
  if (base == null || base <= 0) return null;
  const multiplier = num(range.multiplier) ?? 1;
  const price = Math.round(base * (multiplier > 0 ? multiplier : 1));
  return price > 0 ? price : null;
}

/**
 * 最低泊数をチェックイン日ごとの値に直す。
 * 「滞在する全日の条件を満たす」方式では、含まれる日の最低泊数の最大値以上になる最短の泊数。
 */
export function minStayFrom(date: ISODate, minStay: ReadonlyMap<ISODate, number>, strategy: Beds24Room["restrictionStrategy"]): number {
  let need = Math.max(1, minStay.get(date) ?? 1);
  if (strategy === "firstNight") return need;
  for (let n = 1; n < need && n < 366; n++) need = Math.max(need, minStay.get(addDays(date, n)) ?? 1);
  return need;
}

/** 最長泊数をチェックイン日ごとの値に直す（サイトの上限以上なら制限なし = null） */
export function maxStayFrom(date: ISODate, maxStay: ReadonlyMap<ISODate, number>, strategy: Beds24Room["restrictionStrategy"]): number | null {
  let limit = maxStay.get(date) ?? Infinity;
  if (strategy === "firstNight") return limit < MAX_STAY_NIGHTS ? limit : null;
  let nights = 1;
  while (nights < MAX_STAY_NIGHTS) {
    limit = Math.min(limit, maxStay.get(addDays(date, nights)) ?? Infinity);
    if (nights + 1 > limit) break;
    nights++;
  }
  return nights < MAX_STAY_NIGHTS ? nights : null;
}

/** 日付の一覧を、連続した期間にまとめる */
export function toRanges(dates: ISODate[]): { from: ISODate; to: ISODate }[] {
  const ranges: { from: ISODate; to: ISODate }[] = [];
  for (const date of [...new Set(dates)].sort()) {
    const last = ranges[ranges.length - 1];
    if (last && addDays(last.to, 1) === date) last.to = date;
    else ranges.push({ from: date, to: date });
  }
  return ranges;
}

export type Beds24Days = { days: ChannelDailyRate[]; summary: Omit<Beds24Status, "syncedAt" | "room" | "roomCheckedAt"> };

/**
 * カレンダーと空室の応答を、日ごとの値にまとめる。
 *  - 空室は「予約できる」と確認できた日だけ（情報がない日・料金がない日は受け付けない）
 *  - 空室の応答の false は「その日にチェックインできない」という意味のため、チェックイン不可の日は残室数で判断する
 *  - from〜to の全日を必ず返す（Beds24 側で消えた料金や条件が、サイトに残らないように）
 */
export function toDailyRates(input: {
  ranges: Beds24CalendarRange[];
  availability: Beds24Availability;
  from: ISODate;
  to: ISODate;
  settings: Pick<Beds24Settings, "priceColumn" | "applyMinStay">;
  room: Pick<Beds24Room, "restrictionStrategy" | "priceRules"> | null;
}): Beds24Days {
  const { from, to, settings, availability } = input;
  const strategy = input.room?.restrictionStrategy ?? "stayThrough";
  const byDate = new Map<ISODate, Beds24CalendarRange>();
  for (const range of input.ranges) {
    if (!range?.from) continue;
    const last = range.to && range.to >= range.from ? range.to : range.from;
    for (const date of eachDay(range.from < from ? from : range.from, last > to ? to : last)) byDate.set(date, range);
  }
  const ruleMinStay = input.room?.priceRules.find((r) => r.id === settings.priceColumn)?.minStay ?? 1;
  const minStay = new Map<ISODate, number>();
  const maxStay = new Map<ISODate, number>();
  for (const [date, range] of byDate) {
    minStay.set(date, Math.max(1, num(range.minStay) ?? 1, ruleMinStay));
    const max = num(range.maxStay);
    if (max != null && max >= 1) maxStay.set(date, max);
  }

  const summary = { days: 0, priced: 0, closed: 0, blackout: 0, minStayDays: 0, noCheckIn: 0, noCheckOut: 0 };
  const days = eachDay(from, to).map((date): ChannelDailyRate => {
    const range = byDate.get(date);
    const price = range ? nightlyPrice(range, settings.priceColumn) : null;
    const blackout = range?.override === "blackout";
    const left = num(range?.numAvail);
    const noCheckIn = range?.override === "noCheckIn" || range?.override === "noCheckInOrCheckOut";
    const noCheckOut = range?.override === "noCheckOut" || range?.override === "noCheckInOrCheckOut";
    const vacant = (left == null || left > 0) && (availability[date] === true || (noCheckIn && left != null));
    const hasPrice = settings.priceColumn < 1 || price != null;
    const available = vacant && !blackout && hasPrice;
    const min = minStayFrom(date, minStay, strategy);
    summary.days++;
    if (price != null) summary.priced++;
    if (!available) summary.closed++;
    if (blackout) summary.blackout++;
    if (min > 1) summary.minStayDays++;
    if (noCheckIn) summary.noCheckIn++;
    if (noCheckOut) summary.noCheckOut++;
    return {
      date,
      price,
      available,
      minNights: settings.applyMinStay ? min : null,
      maxNights: maxStayFrom(date, maxStay, strategy),
      noCheckIn,
      noCheckOut,
      blackout,
    };
  });
  return { days, summary };
}

/* ------------------------------ 予約 ------------------------------ */
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

/** 氏名を名・姓に分ける（漢字・かなは「姓 名」、それ以外は「名 姓」の順とみなす） */
export function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: "", lastName: parts[0] ?? "" };
  if (CJK.test(fullName)) return { lastName: parts[0], firstName: parts.slice(1).join(" ") };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

const yen = (n: number) => `¥${n.toLocaleString("en-US")}`;

/**
 * Beds24 に登録する予約の内容。
 * 旅券番号・住所・職業などの宿泊者名簿の情報は送らない。
 */
export function toBeds24Booking(b: ChannelBookingPayload): Record<string, unknown> {
  const { firstName, lastName } = splitName(b.guestName);
  const lines = [
    `サイト予約 ${b.bookingCode}（${b.test ? "テスト予約・請求なし" : "サイトで支払い済み"}）`,
    `合計 ${yen(b.grandTotal)}${b.priceLines?.length ? `（${b.priceLines.map((l) => `${l.label} ${yen(l.amount)}`).join("、")}）` : ""}`,
    ...(b.times ? [`チェックイン ${b.times.checkIn}から・チェックアウト ${b.times.checkOut}まで`] : []),
    ...(b.adminUrl ? [b.adminUrl] : []),
  ];
  return {
    roomId: Number(b.externalPropertyId),
    status: "confirmed",
    arrival: b.checkIn,
    departure: b.checkOut,
    numAdult: b.adults,
    numChild: b.children,
    ...(firstName ? { firstName } : {}),
    lastName,
    email: b.guestEmail,
    ...(b.guestPhone ? { phone: b.guestPhone } : {}),
    lang: b.locale,
    // Beds24 は API からの予約の料金を計算しないため、サイトの総額をそのまま渡す
    price: b.grandTotal,
    refererEditable: BOOKING_REFERER,
    ...(b.comments ? { comments: b.comments } : {}),
    notes: lines.join("\n"),
    infoItems: [{ code: BOOKING_INFO_CODE, text: b.bookingCode }],
    // 満室なら保存しない（他サイトの予約と重なったときの最後の砦）
    actions: { checkAvailability: true, notifyGuest: false, notifyHost: false },
  };
}

/** このサイトの、この予約番号の予約か */
export function isOurBooking(booking: Beds24Booking, own: Pick<ChannelBookingKey, "bookingCode" | "checkIn" | "checkOut">): boolean {
  if (booking.status === "cancelled") return false;
  if ((booking.infoItems ?? []).some((i) => i?.text?.trim() === own.bookingCode) || booking.notes?.includes(own.bookingCode)) return true;
  // 付けた印もメモも応答に含まれない場合は、紹介元と日程で判断する（一棟貸しのため、同じ日程の予約は1件しか入らない）
  const unmarked = booking.infoItems == null && booking.notes == null;
  return unmarked && booking.refererEditable === BOOKING_REFERER && booking.arrival === own.checkIn && booking.departure === own.checkOut;
}

export function writtenId(result: Beds24WriteResult | undefined): string | null {
  const id = num(result?.new?.id) ?? num(result?.modified?.id);
  return id != null && id > 0 ? String(id) : null;
}

export function messagesOf(list: Beds24Message[] | null | undefined): string {
  return (list ?? [])
    .map((m) => [m?.field, m?.message].filter(Boolean).join(": "))
    .filter(Boolean)
    .join(" / ")
    .slice(0, 300);
}

/** Beds24 側の予約と自社予約の食い違い（null = 一致） */
export function describeMismatch(
  own: { checkIn: ISODate; checkOut: ISODate; roomId: string | null },
  remote: Beds24Booking | undefined,
): string | null {
  if (!remote) return "Beds24側に、この予約が見つかりません";
  if (remote.status === "cancelled") return "Beds24側で、この予約が取り消されています";
  if (remote.arrival !== own.checkIn || remote.departure !== own.checkOut) {
    return `Beds24側で、日程が ${remote.arrival}〜${remote.departure} に変更されています`;
  }
  if (own.roomId && String(remote.roomId) !== own.roomId) return "Beds24側で、別の部屋に移されています";
  return null;
}
