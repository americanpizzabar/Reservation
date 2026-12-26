import { Cormorant_Garamond, Inter } from "next/font/google";
import localFont from "next/font/local";

/** ロゴ文字（欧文の基本文字だけを収めた Cinzel） */
const cinzel = localFont({
  src: "../fonts/cinzel-400.woff2",
  weight: "400",
  variable: "--font-cinzel",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
/** 見出し */
const cormorant = Cormorant_Garamond({ subsets: ["latin"], variable: "--font-cormorant", display: "swap" });
/** 本文・操作部品 */
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/**
 * 和文。サイトの文章で使う文字だけを収めた軽量版（`npm run fonts:build` で作成）で、日本語のページでだけ読み込まれる。
 * ここにない文字は、全文字版（fonts-ja.ts）で表示する。
 */
const sansJp = localFont({
  src: [
    { path: "../fonts/noto-sans-jp-400.woff2", weight: "400" },
    { path: "../fonts/noto-sans-jp-500.woff2", weight: "500" },
  ],
  variable: "--font-sans-jp",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
const serifJp = localFont({
  src: "../fonts/noto-serif-jp-400.woff2",
  weight: "400",
  variable: "--font-serif-jp",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const fontVariables = [cinzel, cormorant, inter, sansJp, serifJp].map((font) => font.variable).join(" ");
