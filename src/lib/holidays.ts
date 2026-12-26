import { addDays, dayOfWeek, type ISODate } from "./dates";

/**
 * 日本の祝日（祝前日料金の判定に使用）。現行の祝日法の規則から計算するため、毎年の追記はいらない。
 * 春分の日・秋分の日は、広く使われている近似式で求める（2099年まで。正式には前年2月の官報で決まる）。
 * 法律が変わったときや、臨時の祝日ができたときだけ、ここを直す。
 */
function computeHolidays(year: number): Set<ISODate> {
  const on = (month: number, day: number): ISODate => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const nthMonday = (month: number, nth: number) => on(month, 1 + ((8 - dayOfWeek(on(month, 1))) % 7) + (nth - 1) * 7);
  const equinox = (base: number) => Math.floor(base + 0.242194 * (year - 1980)) - Math.floor((year - 1980) / 4);
  const named = new Set([
    on(1, 1), // 元日
    nthMonday(1, 2), // 成人の日
    on(2, 11), // 建国記念の日
    on(2, 23), // 天皇誕生日
    on(3, equinox(20.8431)), // 春分の日
    on(4, 29), // 昭和の日
    on(5, 3), // 憲法記念日
    on(5, 4), // みどりの日
    on(5, 5), // こどもの日
    nthMonday(7, 3), // 海の日
    on(8, 11), // 山の日
    nthMonday(9, 3), // 敬老の日
    on(9, equinox(23.2488)), // 秋分の日
    nthMonday(10, 2), // スポーツの日
    on(11, 3), // 文化の日
    on(11, 23), // 勤労感謝の日
  ]);
  const days = new Set(named);
  for (const day of named) {
    // 振替休日：日曜日に当たるときは、その後の最も近い「祝日でない日」
    if (dayOfWeek(day) === 0) {
      let substitute = addDays(day, 1);
      while (named.has(substitute)) substitute = addDays(substitute, 1);
      days.add(substitute);
    }
    // 国民の休日：前日と翌日がどちらも祝日の日
    if (named.has(addDays(day, 2))) days.add(addDays(day, 1));
  }
  return days;
}

const byYear = new Map<number, Set<ISODate>>();

export function isJapaneseHoliday(date: ISODate): boolean {
  const year = Number(date.slice(0, 4));
  let days = byYear.get(year);
  if (!days) byYear.set(year, (days = computeHolidays(year)));
  return days.has(date);
}

/** 週末料金を適用する泊（金曜・土曜・祝前日） */
export function isPeakNight(date: ISODate): boolean {
  const dow = dayOfWeek(date);
  if (dow === 5 || dow === 6) return true;
  return isJapaneseHoliday(addDays(date, 1));
}
