/** カレンダーUI用の日付ユーティリティ（クライアント・サーバー共用） */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function nightsBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function addMonthsISO(iso: string, months: number): string {
  const d = new Date(`${monthStart(iso)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function monthEnd(iso: string): string {
  return addDaysISO(addMonthsISO(iso, 1), -1);
}

/** 月のカレンダーグリッド（日曜始まり、前月分は null） */
export function monthGrid(iso: string): (string | null)[] {
  const start = monthStart(iso);
  const first = new Date(`${start}T00:00:00Z`).getUTCDay();
  const days = nightsBetween(start, addMonthsISO(start, 1));
  const cells: (string | null)[] = Array.from({ length: first }, () => null);
  for (let i = 0; i < days; i++) cells.push(addDaysISO(start, i));
  return cells;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function format(iso: string, locale: string, name: string, options: Intl.DateTimeFormatOptions): string {
  const key = `${locale}:${name}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", { ...options, timeZone: "UTC" });
    formatters.set(key, f);
  }
  return f.format(new Date(`${iso}T00:00:00Z`));
}

export function formatMonthTitle(iso: string, locale: string): string {
  return format(iso, locale, "month", { year: "numeric", month: "long" });
}

export function formatShortDate(iso: string, locale: string): string {
  return format(iso, locale, "short", { month: "short", day: "numeric", weekday: "short" });
}

/** 読み上げ・期限表示用（年月日と曜日） */
export function formatLongDate(iso: string, locale: string): string {
  return format(iso, locale, "long", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
}

/** 読み上げ用の日付を、画面に見えている「日」の数字の前後に分ける（例："Saturday, December " / ", 2026"） */
export function longDateAround(iso: string, locale: string): [before: string, after: string] {
  const day = String(Number(iso.slice(8)));
  const text = formatLongDate(iso, locale);
  // 日本語は「2027年1月12日」のように月や年にも同じ数字が出るため、「日」の直前にあるものを探す
  const at = locale === "ja" ? text.indexOf(`${day}日`, text.indexOf("月")) : text.search(new RegExp(`\\b${day},`));
  return [text.slice(0, at), text.slice(at + day.length)];
}

/** 期限表示用（年月日のみ） */
export function formatPlainDate(iso: string, locale: string): string {
  return format(iso, locale, "plain", { year: "numeric", month: "long", day: "numeric" });
}

export function compactYen(amount: number, locale: string): string {
  if (locale === "ja") {
    if (amount >= 10_000) {
      const man = amount / 10_000;
      return `¥${man >= 100 ? Math.round(man) : (Math.round(man * 10) / 10).toString()}万`;
    }
    return `¥${amount.toLocaleString("ja-JP")}`;
  }
  if (amount >= 1000) return `¥${Math.round(amount / 1000)}k`;
  return `¥${amount}`;
}
