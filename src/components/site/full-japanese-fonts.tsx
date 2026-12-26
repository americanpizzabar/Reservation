"use client";

import { useEffect } from "react";

/**
 * 和文の全文字版フォントを、ページの表示が落ち着いてから用意する。
 * 用意されるのは定義だけで、フォント本体は軽量版にない文字が出たときに、その分だけダウンロードされる。
 */
export function FullJapaneseFonts() {
  useEffect(() => {
    const load = () =>
      void import("@/app/fonts-ja").then(({ fullJapaneseFonts }) => document.documentElement.classList.add(...fullJapaneseFonts));
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(load, 1500);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(load, { timeout: 4000 });
    return () => window.cancelIdleCallback(idle);
  }, []);
  return null;
}
