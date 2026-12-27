/**
 * チェックイン・チェックアウトの時刻と、アーリーチェックイン・レイトチェックアウト（純粋関数）。
 * 早める・延ばす幅は「通常の時刻から何分か」で持つため、通常の時刻を変えると、選べる時刻も一緒に動く。
 */
export const STAY_TIME_KINDS = ["early_check_in", "late_check_out"] as const;
export type StayTimeKind = (typeof STAY_TIME_KINDS)[number];
export type StayTimes = { checkIn: string; checkOut: string };

/** 設定できる幅（30分きざみ・最大12時間） */
export const WIDTH_STEP = 30;
export const MAX_WIDTH = 12 * 60;
/** 前のお客様の出発から次のお客様の到着までに、少なくとも空ける時間 */
export const MIN_TURNOVER = 60;

export const isTime = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const toMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** 通常の時刻から minutes だけ早めた（延ばした）時刻。その日のうちに収まらなければ null */
export function movedTime(kind: StayTimeKind, times: StayTimes, minutes: number): string | null {
  const at = kind === "early_check_in" ? toMinutes(times.checkIn) - minutes : toMinutes(times.checkOut) + minutes;
  return at >= 0 && at < 24 * 60 ? toTime(at) : null;
}

export type StayTimeOffer = {
  kind: StayTimeKind;
  /** 早める・延ばす幅の上限（分） */
  maxMinutes: number;
  price: number;
  /** per_hour：1時間ごとの料金 / それ以外：幅によらず同じ料金 */
  pricingType: string;
};
export type StayTimeChoice = { minutes: number; time: string; price: number };

/** お客様が選べる時刻。料金が一律なら上限の時刻だけ、1時間ごとなら1時間きざみ（上限が半端なら、上限の時刻も） */
export function stayTimeChoices(offer: StayTimeOffer, times: StayTimes): StayTimeChoice[] {
  const { kind, maxMinutes, price, pricingType } = offer;
  const widths: number[] = [];
  if (pricingType === "per_hour") for (let m = 60; m < maxMinutes; m += 60) widths.push(m);
  if (maxMinutes > 0) widths.push(maxMinutes);
  return widths.flatMap((minutes) => {
    const time = movedTime(kind, times, minutes);
    return time ? [{ minutes, time, price: pricingType === "per_hour" ? Math.round((price * minutes) / 60) : price }] : [];
  });
}

/** 明細・領収書・メールに載せる名称 */
export function stayTimeName(kind: StayTimeKind, time: string): { nameJa: string; nameEn: string } {
  return kind === "early_check_in"
    ? { nameJa: `アーリーチェックイン（${time}から）`, nameEn: `Early check-in (from ${time})` }
    : { nameJa: `レイトチェックアウト（${time}まで）`, nameEn: `Late check-out (until ${time})` };
}

/** 選んだオプションを反映した、この予約のチェックイン・チェックアウト時刻 */
export function agreedTimes(times: StayTimes, addons: { kind?: string; time?: string }[]): StayTimes {
  const at = (kind: StayTimeKind) => addons.find((a) => a.kind === kind)?.time;
  return { checkIn: at("early_check_in") ?? times.checkIn, checkOut: at("late_check_out") ?? times.checkOut };
}

/** 予約したときの時刻（あとで物件の時刻を変えても、入っている予約の時刻は変わらない） */
export function bookingTimes(
  booking: { checkInTime: string | null; checkOutTime: string | null },
  property: { checkInTime: string; checkOutTime: string },
): StayTimes {
  return { checkIn: booking.checkInTime ?? property.checkInTime, checkOut: booking.checkOutTime ?? property.checkOutTime };
}

/** 続けて宿泊が入った日に、清掃に使える時間（分）。幅は提供しないなら 0 */
export function turnover(times: StayTimes, earlyMinutes: number, lateMinutes: number) {
  const usual = toMinutes(times.checkIn) - toMinutes(times.checkOut);
  // アーリーとレイトが同じ日に重なることはない（前後に宿泊がある日は、どちらも受け付けないため）
  return { usual, shortest: usual - Math.max(earlyMinutes, lateMinutes) };
}

/** 時刻と幅の組み合わせが成り立たない理由（管理画面用。問題なければ null） */
export function stayTimesProblem(times: StayTimes, earlyMinutes: number, lateMinutes: number): string | null {
  if (!isTime(times.checkIn)) return "チェックイン時刻を入力してください";
  if (!isTime(times.checkOut)) return "チェックアウト時刻を入力してください";
  const { usual } = turnover(times, 0, 0);
  if (usual < MIN_TURNOVER) return "チェックアウトは、チェックインの1時間以上前の時刻にしてください（同じ日に次のお客様が到着するため）";
  if (usual - earlyMinutes < MIN_TURNOVER)
    return `アーリーチェックインの幅が広すぎます。前のお客様のチェックアウト（${times.checkOut}）から1時間以上空くようにしてください`;
  if (usual - lateMinutes < MIN_TURNOVER)
    return `レイトチェックアウトの幅が広すぎます。次のお客様のチェックイン（${times.checkIn}）まで1時間以上空くようにしてください`;
  return null;
}

/** 「2時間」「1時間30分」 */
export function widthLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h ? `${h}時間` : ""}${m ? `${m}分` : ""}`;
}
