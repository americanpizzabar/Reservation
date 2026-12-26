import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Gallery, type GalleryItem } from "@/components/site/gallery";
import { NotReady } from "@/components/site/not-ready";
import { PageTitle } from "@/components/site/page-title";
import { photoSize } from "@/content/photos";
import type { MediaCategory } from "@/db/schema";
import { getMedia, getSiteProperty, localized } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";

/** 絞り込みの並び順（写真のない分類は表示しない） */
const ORDER: MediaCategory[] = ["view", "living", "lighting", "dining", "bedroom", "bath", "exterior", "bbq"];

export async function generateMetadata({ params }: PageProps<"/[locale]/gallery">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "gallery" });
  return { title: t("title"), description: t("metaDescription"), alternates: localeAlternates("/gallery", locale) };
}

export default async function GalleryPage({ params }: PageProps<"/[locale]/gallery">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  const t = await getTranslations("gallery");
  const media = await getMedia(property.id);
  const items: GalleryItem[] = media.map((m) => ({
    id: m.id,
    url: m.url,
    alt: localized(m, "alt", locale) || property.name,
    category: m.category,
    mediaType: m.mediaType,
    ...(photoSize(m.url) ?? { width: 1500, height: 1000 }),
  }));
  const categories = ORDER.filter((c) => items.some((i) => i.category === c)).map((key) => ({ key, label: t(`cat_${key}`) }));

  return (
    <main className="tone-dark pb-24 lg:pb-32">
      <PageTitle title={t("title")} />
      <div className="wrap mt-10 lg:mt-14">
        <Gallery items={items} categories={categories} />
      </div>
    </main>
  );
}
