import type { Metadata } from "next";
import { Emblem } from "@/components/site/brand";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Page not found | LUMINA FUJI",
};

export default function GlobalNotFound() {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <main className="tone-dark flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <Emblem className="h-20 w-20 text-gold" strokeWidth={2} />
          <h1 className="h-section mt-9">Page not found</h1>
          <p lang="ja" className="mt-3 text-base text-soft">
            ページが見つかりません
          </p>
          <a
            href="/"
            className="mt-10 inline-flex h-12 items-center border border-rule-strong px-6 text-[0.95rem] font-medium transition-colors hover:border-accent hover:text-accent"
          >
            Back to home
          </a>
        </main>
      </body>
    </html>
  );
}
