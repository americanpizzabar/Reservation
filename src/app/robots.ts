import type { MetadataRoute } from "next";
import { getSiteUrl, isDemoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  // デモ環境（サンプルデータ）は検索エンジンにインデックスさせない
  if (isDemoMode()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/book/", "/en/book/", "/stays/", "/en/stays/"],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
