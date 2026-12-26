import type { Metadata } from "next";
import { after } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Hero } from "@/components/home/hero";
import { Closing, Intro, Light, Occasions, Place, PlanTeaser, Questions, Rates, Rooms, Views } from "@/components/home/sections";
import { NotReady } from "@/components/site/not-ready";
import { photo } from "@/content/photos";
import { pick, PUBLIC_ADDRESS } from "@/content/site";
import { amenityLabel } from "@/lib/amenities";
import { fullRefundDays } from "@/lib/cancellation";
import { refreshIfStale } from "@/lib/channel-sync/service";
import { getSiteUrl } from "@/lib/env";
import { getMedia, getSiteProperty, heroMedia, localized, lowestNightlyPrice } from "@/lib/properties";
import { jsonLd, localeAlternates, localizedPath } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return { title: { absolute: t("title") }, description: t("description"), alternates: localeAlternates("/", locale) };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  // 表示は待たせず、古くなった空室・料金を裏で取り直す
  after(() => refreshIfStale(property).catch((e) => console.error("[home] refresh failed", e)));

  const [media, lowestPrice] = await Promise.all([getMedia(property.id), lowestNightlyPrice(property)]);
  const hero = heroMedia(media).day;
  const fallback = photo("diamond-fuji", locale);
  const image = hero ? { url: hero.url, alt: localized(hero, "alt", locale) || property.name } : { url: fallback.src, alt: fallback.alt };

  const site = getSiteUrl();
  const structured = {
    "@context": "https://schema.org",
    "@type": "VacationRental",
    name: property.name,
    identifier: property.id,
    description: localized(property, "description", locale),
    url: `${site}${localizedPath("/", locale)}`,
    image: media.filter((m) => m.mediaType === "image").map((m) => (m.url.startsWith("http") ? m.url : `${site}${m.url}`)),
    address: {
      "@type": "PostalAddress",
      addressCountry: "JP",
      addressRegion: localized(property, "location", locale),
      addressLocality: pick(PUBLIC_ADDRESS, locale),
    },
    ...(property.latitude != null && property.longitude != null
      ? { geo: { "@type": "GeoCoordinates", latitude: property.latitude, longitude: property.longitude } }
      : {}),
    checkinTime: property.checkInTime,
    checkoutTime: property.checkOutTime,
    containsPlace: {
      "@type": "Accommodation",
      additionalType: "EntirePlace",
      occupancy: { "@type": "QuantitativeValue", value: property.maxGuests },
      numberOfBedrooms: property.bedrooms,
      numberOfBathroomsTotal: property.bathrooms,
      bed: { "@type": "BedDetails", numberOfBeds: property.beds },
      amenityFeature: property.amenities.map((a) => ({ "@type": "LocationFeatureSpecification", name: amenityLabel(a, locale), value: true })),
    },
    ...(lowestPrice ? { priceRange: `JPY ${lowestPrice}~` } : {}),
    brand: { "@type": "Brand", name: property.name },
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <Hero image={image} locale={locale} lowestPrice={lowestPrice} freeDays={fullRefundDays(property.cancellationPolicy)} />
      <Intro property={property} locale={locale} />
      <Views locale={locale} />
      <Light locale={locale} />
      <Rooms locale={locale} />
      <PlanTeaser locale={locale} />
      <Rates />
      <Occasions property={property} locale={locale} />
      <Place property={property} locale={locale} />
      <Questions property={property} locale={locale} />
      <Closing property={property} locale={locale} />
    </main>
  );
}
