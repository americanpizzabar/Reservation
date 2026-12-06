import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/env";
import { LEGAL_DOCS } from "@/lib/legal-content";
import { listPublishedProperties } from "@/lib/properties";
import { localizedPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = getSiteUrl();
  const villas = await listPublishedProperties();
  const entry = (path: string, priority: number, lastModified?: Date): MetadataRoute.Sitemap[number] => ({
    url: `${site}${localizedPath(path, "ja")}`,
    lastModified,
    priority,
    alternates: { languages: { ja: `${site}${localizedPath(path, "ja")}`, en: `${site}${localizedPath(path, "en")}` } },
  });
  return [
    entry("/", 1),
    ...villas.map((v) => entry(`/villas/${v.slug}`, 0.9, v.updatedAt ?? undefined)),
    ...LEGAL_DOCS.map((d) => entry(`/legal/${d}`, 0.2)),
  ];
}
