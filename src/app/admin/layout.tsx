import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/app/fonts";
import { FullJapaneseFonts } from "@/components/site/full-japanese-fonts";
import "../globals.css";

export const metadata: Metadata = {
  title: { default: "管理画面 | LUMINA FUJI", template: "%s | LUMINA FUJI 管理画面" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0a0a0a", colorScheme: "dark" };

export const dynamic = "force-dynamic";

export default function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  return (
    <html lang="ja" className={fontVariables}>
      <body>
        {children}
        <FullJapaneseFonts />
      </body>
    </html>
  );
}
