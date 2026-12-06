import type { Metadata } from "next";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "404 — LUMINA",
};

export default function GlobalNotFound() {
  return (
    <html lang="ja" className={fontVariables}>
      <body>
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <p className="font-caps text-2xl tracking-[0.5em]">LUMINA</p>
          <p className="eyebrow mt-10">404 — Page not found</p>
          <p className="mt-6 text-mist">ページが見つかりません</p>
          <a href="/" className="mt-12 border border-line-strong px-6 py-3 font-caps text-xs tracking-[0.28em] hover:border-amber hover:text-amber">
            HOME
          </a>
        </main>
      </body>
    </html>
  );
}
