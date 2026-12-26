/** 日英の文言の組（管理画面で編集しない固定の案内文に使う） */
export type L10n = { en: string; ja: string };

export function pick(value: L10n, locale: string): string {
  return locale === "ja" ? value.ja : value.en;
}

/** ブランド表記（玄関サインに合わせる）。メール・領収書・管理画面で使う */
export const BRAND = { name: "LUMINA FUJI", place: "RESIDENCE YAMANAKAKO" } as const;

/** 公開ページに出す所在地。番地は、予約が確定したお客様のページでだけ案内する */
export const PUBLIC_ADDRESS: L10n = {
  en: "Hirano, Yamanakako, Minamitsuru-gun, Yamanashi, Japan",
  ja: "山梨県南都留郡山中湖村平野",
};

/** 掲載情報で確認した、物件データ（DB）に項目のない数値 */
export const PLOT_SQM = 2000;
export const PARKING_SPACES = 5;

/**
 * Airbnb 掲載ページの評価（2026年12月7日に確認）。
 * 数値が変わったらここを更新する。表示しない場合は null にする。
 */
export const AIRBNB_RATING: { score: number; reviews: number; asOf: string } | null = { score: 4.94, reviews: 18, asOf: "2026-12-07" };
