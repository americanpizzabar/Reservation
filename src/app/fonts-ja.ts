import { Noto_Sans_JP, Noto_Serif_JP } from "next/font/google";

/**
 * 和文の全文字版。軽量版（fonts.ts）にない文字、たとえばお客様のお名前や管理画面で編集した文に使う。
 * 定義だけで大きいため、ページの表示が終わってから読み込む（components/site/full-japanese-fonts.tsx）。
 */
const sansJpFull = Noto_Sans_JP({ variable: "--font-sans-jp-full", display: "swap", preload: false });
const serifJpFull = Noto_Serif_JP({ variable: "--font-serif-jp-full", display: "swap", preload: false });

export const fullJapaneseFonts = [sansJpFull.variable, serifJpFull.variable];
