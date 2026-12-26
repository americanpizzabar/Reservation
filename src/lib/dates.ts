/**
 * 日付ユーティリティ。宿泊日はすべて日本時間の暦日 "YYYY-MM-DD" 文字列で扱う。
 * タイムゾーン事故を防ぐため、内部計算は UTC の 0 時として行う。
 */
export type ISODate = string;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function parseISODate(value: ISODate): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISODate(date: Date): ISODate {
  return date.toISOString().slice(0, 10);
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  return toISODate(parseISODate(value)) === value;
}

export function addDays(value: ISODate, days: number): ISODate {
  return toISODate(new Date(parseISODate(value).getTime() + days * DAY_MS));
}

/** b - a（日数） */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / DAY_MS);
}

/** チェックイン日〜チェックアウト前日までの「泊」の配列 */
export function eachNight(checkIn: ISODate, checkOut: ISODate): ISODate[] {
  const n = diffDays(checkIn, checkOut);
  return Array.from({ length: Math.max(0, n) }, (_, i) => addDays(checkIn, i));
}

export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  return eachNight(from, addDays(to, 1));
}

/** 0=Sun ... 6=Sat */
export function dayOfWeek(value: ISODate): number {
  return parseISODate(value).getUTCDay();
}

const tokyoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayInTokyo(now: Date = new Date()): ISODate {
  return tokyoFormatter.format(now);
}

/**
 * 予約できるいちばん早いチェックイン日。予約の締め切りは、宿泊日の前日 23:59（日本時間）。
 * 変えるときは、サイトの文章（messages の deadline・too_late、src/content/faq.ts、src/lib/legal-content.ts）も合わせる
 */
export function firstCheckIn(today: ISODate): ISODate {
  return addDays(today, 1);
}

export function monthKey(value: ISODate): string {
  return value.slice(0, 7);
}

export function firstOfMonth(value: ISODate): ISODate {
  return `${value.slice(0, 7)}-01`;
}

export function addMonths(value: ISODate, months: number): ISODate {
  const d = parseISODate(firstOfMonth(value));
  d.setUTCMonth(d.getUTCMonth() + months);
  return toISODate(d);
}

export function lastOfMonth(value: ISODate): ISODate {
  return addDays(addMonths(value, 1), -1);
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a < b ? a : b;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a > b ? a : b;
}

export function formatDate(value: ISODate, locale: string, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
    weekday: "short",
    ...options,
  }).format(parseISODate(value));
}

export function formatDateTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
