import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getSiteUrl, isDemoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

const otherLocales = routing.locales.filter((l) => l !== routing.defaultLocale).map((l) => `/${l}`);

export default function robots(): MetadataRoute.Robots {
  // デモ環境（サンプルデータ）は検索エンジンにインデックスさせない
  if (isDemoMode()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", ...["", ...otherLocales].flatMap((prefix) => [`${prefix}/book/`, `${prefix}/stays/`])],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
