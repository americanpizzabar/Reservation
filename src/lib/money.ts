export type DisplayCurrency = "JPY" | "USD" | "EUR" | "AUD" | "TWD" | "KRW" | "CNY";

export const DISPLAY_CURRENCIES: DisplayCurrency[] = ["JPY", "USD", "EUR", "AUD", "TWD", "KRW", "CNY"];

/** 参考表示用の概算レート（1 JPY あたり）。決済は常に JPY。 */
export const APPROX_RATES_PER_JPY: Record<DisplayCurrency, number> = {
  JPY: 1,
  USD: 0.0066,
  EUR: 0.0061,
  AUD: 0.0101,
  TWD: 0.212,
  KRW: 9.3,
  CNY: 0.048,
};

export function formatJPY(amount: number, locale: string = "ja"): string {
  return new Intl.NumberFormat(locale === "ja" ? "ja-JP" : "en-US", {
    style: "currency",
    currency: "JPY",
    maximumFractionDigits: 0,
  })
    .format(amount)
    .replace("￥", "¥"); // 日本語では全角の円記号になるため、サイト全体で半角にそろえる
}

export function formatApprox(amountJpy: number, currency: DisplayCurrency, locale: string = "en"): string {
  const rate = APPROX_RATES_PER_JPY[currency] ?? 1;
  const value = amountJpy * rate;
  return new Intl.NumberFormat(locale === "ja" ? "ja-JP" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "KRW" || currency === "JPY" ? 0 : value < 100 ? 2 : 0,
  }).format(value);
}
