import { defineRouting } from "next-intl/routing";

/**
 * 多言語ルーティング：英語が既定（/ = English、/ja = 日本語）。
 * ブラウザの言語設定では自動で切り替えず、ヘッダーの言語メニューで選んだ言語の URL に移動する。
 * 言語を追加する場合は locales と LOCALE_LABELS に追記し、messages/<locale>.json を用意する。
 */
export const routing = defineRouting({
  locales: ["en", "ja"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  localeDetection: false,
  // 言語ごとのURLは、各ページの <link rel="alternate">（lib/seo.ts）で案内する
  alternateLinks: false,
  localeCookie: { maxAge: 60 * 60 * 24 * 365 },
});

export type AppLocale = (typeof routing.locales)[number];

/** 言語メニューの表示名（各言語での自称） */
export const LOCALE_LABELS: Record<AppLocale, { native: string; short: string }> = {
  en: { native: "English", short: "EN" },
  ja: { native: "日本語", short: "JA" },
};

/** ロケールの URL プレフィックス（既定言語はプレフィックスなし） */
export function localePrefix(locale: string): string {
  return locale === routing.defaultLocale ? "" : `/${locale}`;
}
