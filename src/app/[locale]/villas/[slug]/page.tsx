import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/reveal";
import { LICENSE_LABEL_KEYS } from "@/components/site/license";
import { AmenityIcon } from "@/components/villa/amenity-icon";
import { BookingCard, MobileBookingBar } from "@/components/villa/booking-card";
import { VillaBookingProvider } from "@/components/villa/booking-state";
import { CalendarSection } from "@/components/villa/calendar-section";
import { Gallery, type GalleryItem } from "@/components/villa/gallery";
import { InquiryForm } from "@/components/villa/inquiry-form";
import { SceneTabs, type SceneContent } from "@/components/villa/scene-tabs";
import { MEDIA_CATEGORIES } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { amenityLabel } from "@/lib/amenities";
import { describePolicy, normalizePolicy } from "@/lib/cancellation";
import { refreshIfStale } from "@/lib/channel-sync/service";
import { diffDays, isISODate, todayInTokyo } from "@/lib/dates";
import { getSiteUrl } from "@/lib/env";
import { createImagePicker, getMedia, getPropertyBySlug, heroMedia, isIllustration, localized, lowestNightlyPrice } from "@/lib/properties";
import { jsonLd, localeAlternates, localizedPath } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/villas/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const property = await getPropertyBySlug(slug);
  if (!property) return {};
  const media = await getMedia(property.id);
  const hero = heroMedia(media);
  const description = localized(property, "tagline", locale) + " " + localized(property, "description", locale).slice(0, 110);
  return {
    title: `${property.name} — ${localized(property, "location", locale)}`,
    description,
    alternates: localeAlternates(`/villas/${slug}`, locale),
    openGraph: { title: property.name, description, images: hero.day ? [{ url: hero.day.url }] : undefined },
  };
}

function num(v: string | string[] | undefined, fallback: number, min: number, max: number) {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isFinite(n) && n >= min ? Math.min(max, Math.floor(n)) : fallback;
}

export default async function VillaPage({ params, searchParams }: PageProps<"/[locale]/villas/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const property = await getPropertyBySlug(slug);
  if (!property) notFound();
  after(() => refreshIfStale(property).catch((e) => console.error("[villa] refresh failed", e)));

  const t = await getTranslations();
  const [media, lowestPrice] = await Promise.all([getMedia(property.id), lowestNightlyPrice(property)]);
  const hero = heroMedia(media);
  const today = todayInTokyo();

  const qCheckIn = typeof sp.checkIn === "string" && isISODate(sp.checkIn) && sp.checkIn >= today ? sp.checkIn : null;
  const qCheckOut =
    qCheckIn && typeof sp.checkOut === "string" && isISODate(sp.checkOut) && diffDays(qCheckIn, sp.checkOut) > 0 ? sp.checkOut : null;
  const adults = num(sp.adults, 2, 1, property.maxGuests);
  const children = num(sp.children, 0, 0, Math.max(0, property.maxGuests - adults));

  const galleryItems: GalleryItem[] = media.map((m) => ({
    id: m.id,
    url: m.url,
    alt: localized(m, "alt", locale) || property.name,
    category: m.category,
    mediaType: m.mediaType,
  }));
  const categories = MEDIA_CATEGORIES.map((key) => ({ key, label: t(`villa.cat_${key}`) }));
  const pickImage = createImagePicker(media);

  const scenes: SceneContent[] = [
    {
      key: "stay",
      label: t("scenes.stay"),
      lead: t("scenes.stayLead"),
      body: localized(property, "description", locale),
      image: hero.night?.url ?? pickImage("view", "exterior"),
      cta: { label: t("villa.bookStayCta"), href: `/villas/${slug}#booking`, kind: "book" },
    },
    {
      key: "studio",
      label: t("scenes.studio"),
      lead: t("scenes.studioLead"),
      body: localized(property, "studioInfo", locale),
      image: pickImage("living", "dining", "exterior"),
      cta: { label: t("villa.inquireCta"), href: `/villas/${slug}?scene=studio#inquiry`, kind: "inquire" },
    },
    {
      key: "showroom",
      label: t("scenes.showroom"),
      lead: t("scenes.showroomLead"),
      body: localized(property, "showroomInfo", locale),
      image: pickImage("lighting", "living", "bedroom"),
      cta: { label: t("villa.inquireCta"), href: `/villas/${slug}?scene=showroom#inquiry`, kind: "inquire" },
    },
  ].filter((s) => s.body.trim().length > 0) as SceneContent[];

  const houseRules = localized(property, "houseRules", locale)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const policyLines = describePolicy(normalizePolicy(property.cancellationPolicy), locale);
  const tags = locale === "ja" ? property.featureTagsJa : property.featureTagsEn;
  const initialScene = typeof sp.scene === "string" ? sp.scene : undefined;
  const siteUrl = getSiteUrl();

  const structured = {
    "@context": "https://schema.org",
    "@type": "VacationRental",
    name: property.name,
    identifier: property.id,
    description: localized(property, "description", locale),
    url: `${siteUrl}${localizedPath(`/villas/${slug}`, locale)}`,
    image: media.filter((m) => m.mediaType === "image").map((m) => (m.url.startsWith("http") ? m.url : `${siteUrl}${m.url}`)),
    address: {
      "@type": "PostalAddress",
      addressCountry: "JP",
      addressRegion: localized(property, "location", locale),
      streetAddress: locale === "ja" ? property.address : property.addressEn ?? property.address,
    },
    ...(property.latitude && property.longitude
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
    brand: { "@type": "Brand", name: "LUMINA" },
  };

  return (
    <VillaBookingProvider
      slug={slug}
      maxGuests={property.maxGuests}
      initial={{ checkIn: qCheckIn, checkOut: qCheckOut, adults, children }}
    >
      <main className="pb-28 lg:pb-0">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />

        {/* HERO */}
        <section className="relative h-[78svh] min-h-[560px] overflow-hidden">
          {hero.day ? (
            <Image src={hero.day.url} alt={localized(hero.day, "alt", locale)} fill preload sizes="100vw" quality={85} className="object-cover" />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/5 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-ink-950 via-ink-950/60 to-transparent" />
          <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-5 pb-14 [text-shadow:0_1px_16px_rgba(0,0,0,0.6)] md:px-10 md:pb-20">
            <nav aria-label="Breadcrumb" className="mb-6 hidden text-[0.7rem] tracking-[0.2em] text-mist md:block">
              <Link href="/#villas" className="hover:text-paper">
                {t("villa.breadcrumb")}
              </Link>
              <span className="mx-3 text-ink-600">/</span>
              <span className="text-paper">{property.name}</span>
            </nav>
            <p className="eyebrow">{localized(property, "location", locale)}</p>
            <h1 className="mt-4 font-caps text-5xl tracking-[0.2em] text-paper md:text-7xl">{property.name}</h1>
            <p className="mt-5 max-w-2xl font-display text-xl italic text-paper/80 md:text-2xl">{localized(property, "tagline", locale)}</p>
            <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-2 text-xs tracking-[0.18em] text-mist">
              <div>{t("common.maxGuests", { count: property.maxGuests })}</div>
              <div>{t("common.bedrooms", { count: property.bedrooms })}</div>
              <div>{t("common.beds", { count: property.beds })}</div>
              <div>{t("common.bathrooms", { count: property.bathrooms })}</div>
            </dl>
          </div>
        </section>

        <div className="mx-auto grid max-w-7xl gap-16 px-5 md:px-10 lg:grid-cols-12 lg:gap-14">
          <div className="min-w-0 lg:col-span-8">
            {/* ABOUT */}
            <Reveal as="section" className="pt-16">
              <p className="eyebrow">{t("villa.aboutEyebrow")}</p>
              <p className="mt-6 font-serif-jp text-lg font-light leading-9 text-paper/90 md:text-xl md:leading-10">
                {localized(property, "description", locale)}
              </p>
              <ul className="mt-8 flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <li key={tag} className="border border-line px-3 py-1.5 text-[0.7rem] tracking-[0.15em] text-mist">
                    {tag}
                  </li>
                ))}
              </ul>
            </Reveal>

            {/* GALLERY */}
            <section className="pt-20" aria-labelledby="gallery-title">
              <p id="gallery-title" className="eyebrow mb-4">
                {t("villa.galleryEyebrow")}
              </p>
              <Gallery
                items={galleryItems}
                categories={categories}
                labels={{ all: t("villa.galleryAll"), close: t("common.close"), prev: t("calendar.prev"), next: t("calendar.next") }}
              />
              {media.some((m) => isIllustration(m.url)) ? <p className="mt-3 text-right text-[0.7rem] text-fog">※ {t("demo.imageNote")}</p> : null}
            </section>

            {/* SCENES */}
            {scenes.length > 1 ? (
              <section id="scenes" className="scroll-mt-28 pt-24">
                <p className="eyebrow mb-6">{t("villa.scenesEyebrow")}</p>
                <SceneTabs scenes={scenes} initial={initialScene} />
              </section>
            ) : null}

            {/* CALENDAR */}
            <section id="booking" className="scroll-mt-28 pt-24">
              <p className="eyebrow">{t("villa.calendarEyebrow")}</p>
              <h2 className="display mt-4 text-3xl md:text-4xl">{t("villa.calendarTitle")}</h2>
              <p className="mt-3 text-xs leading-6 text-fog">{t("villa.calendarNote")}</p>
              <div className="mt-8 border border-line bg-ink-900 p-4 md:p-8">
                <CalendarSection today={today} minNightsDefault={property.minNightsDefault} />
              </div>
            </section>

            {/* AMENITIES */}
            <Reveal as="section" className="pt-24">
              <h2 className="eyebrow">{t("villa.amenities")}</h2>
              <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                {property.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-4 text-sm text-paper/90">
                    <AmenityIcon name={a} className="h-5 w-5 shrink-0 text-amber" />
                    {amenityLabel(a, locale)}
                  </li>
                ))}
              </ul>
            </Reveal>

            {/* RULES & ACCESS */}
            <Reveal as="section" className="grid gap-14 pt-24 md:grid-cols-2">
              <div>
                <h2 className="eyebrow">{t("villa.houseRules")}</h2>
                <p className="mt-6 text-sm text-paper">
                  {t("villa.checkInOut", { checkIn: property.checkInTime, checkOut: property.checkOutTime })}
                </p>
                <ul className="mt-4 space-y-3 text-sm leading-7 text-mist">
                  {houseRules.map((r) => (
                    <li key={r} className="flex gap-3">
                      <span className="mt-3 h-px w-3 shrink-0 bg-amber/60" />
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h2 className="eyebrow">{t("villa.access")}</h2>
                <p className="mt-6 text-sm leading-7 text-mist">{localized(property, "access", locale)}</p>
                {property.latitude && property.longitude ? (
                  <>
                    <div className="mt-6 aspect-[4/3] overflow-hidden border border-line">
                      <iframe
                        title={t("villa.access")}
                        src={`https://www.google.com/maps?q=${property.latitude},${property.longitude}&z=11&hl=${locale}&output=embed`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full [filter:invert(0.9)_hue-rotate(180deg)_grayscale(0.6)_contrast(0.9)]"
                      />
                    </div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${property.latitude},${property.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-xs text-amber underline-offset-4 hover:underline"
                    >
                      {t("villa.mapLink")} ↗
                    </a>
                  </>
                ) : null}
              </div>
            </Reveal>

            {/* POLICY & LICENSE */}
            <Reveal as="section" className="grid gap-14 pt-24 md:grid-cols-2">
              <div>
                <h2 className="eyebrow">{t("villa.cancellationPolicy")}</h2>
                <ul className="mt-6 space-y-2 text-sm leading-7 text-mist">
                  {policyLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h2 className="eyebrow">{t("villa.license")}</h2>
                <dl className="mt-6 space-y-3 text-sm text-mist">
                  <div>
                    <dt className="text-xs text-fog">{t(`villa.${LICENSE_LABEL_KEYS[property.licenseType]}`)}</dt>
                    <dd className="text-paper">{property.licenseNumber ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-fog">{t("villa.operator")}</dt>
                    <dd className="text-paper">{property.entityName}</dd>
                  </div>
                  {property.issueQualifiedInvoice && property.invoiceRegistrationNumber ? (
                    <div>
                      <dt className="text-xs text-fog">{t("villa.invoiceNumber")}</dt>
                      <dd className="text-paper tabular-nums">{property.invoiceRegistrationNumber}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </Reveal>

            {/* INQUIRY */}
            <section id="inquiry" className="scroll-mt-28 py-24">
              <div className="border border-line bg-ink-900 p-6 md:p-10">
                <h2 className="display text-3xl">{t("villa.inquiryTitle")}</h2>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-mist">{t("villa.inquiryLead")}</p>
                <div className="mt-8">
                  <InquiryForm
                    slug={slug}
                    defaultPurpose={initialScene === "showroom" ? "showroom" : "studio"}
                  />
                </div>
              </div>
            </section>
          </div>

          <aside className="hidden lg:col-span-4 lg:block">
            <div className="sticky top-28 pt-16">
              <BookingCard lowestPrice={lowestPrice} />
            </div>
          </aside>
        </div>
        <MobileBookingBar lowestPrice={lowestPrice} />
      </main>
    </VillaBookingProvider>
  );
}
