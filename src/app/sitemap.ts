import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getSiteUrl } from "@/lib/env";
import { LEGAL_DOCS } from "@/lib/legal-content";
import { localizedPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = getSiteUrl();
  const entry = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${site}${localizedPath(path, routing.defaultLocale)}`,
    priority,
    alternates: { languages: Object.fromEntries(routing.locales.map((l) => [l, `${site}${localizedPath(path, l)}`])) },
  });
  return [
    entry("/", 1),
    ...["/house", "/gallery", "/location", "/guide"].map((path) => entry(path, 0.8)),
    entry("/contact", 0.5),
    ...LEGAL_DOCS.map((d) => entry(`/legal/${d}`, 0.2)),
  ];
}
