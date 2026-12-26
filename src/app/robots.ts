import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getSiteUrl } from "@/lib/env";
import { getSiteStage } from "@/lib/site-stage";

export const dynamic = "force-dynamic";

const otherLocales = routing.locales.filter((l) => l !== routing.defaultLocale).map((l) => `/${l}`);

export default async function robots(): Promise<MetadataRoute.Robots> {
  // 予約の受付を始めるまでは（デモを含む）、検索エンジンに載せない
  if ((await getSiteStage()) !== "open") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", ...["", ...otherLocales].flatMap((prefix) => [`${prefix}/book/`, `${prefix}/stays/`])],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
