import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Hero } from "@/components/home/hero";
import { ParallaxImage } from "@/components/home/parallax-image";
import { QuickSearch } from "@/components/home/quick-search";
import { VillaCard, type CardAvailability } from "@/components/home/villa-card";
import { Reveal } from "@/components/site/reveal";
import { Link } from "@/i18n/navigation";
import { quoteStay } from "@/lib/booking/service";
import { diffDays, isISODate, todayInTokyo } from "@/lib/dates";
import { createImagePicker, getMediaForProperties, heroMedia, isIllustration, listPublishedProperties, localized, lowestNightlyPrice } from "@/lib/properties";
import { jsonLd, localeAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localeAlternates("/", locale) };
}

export default async function HomePage({ params, searchParams }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations();

  const villas = await listPublishedProperties();
  const mediaMap = await getMediaForProperties(villas.map((v) => v.id));
  const flagship = villas[0];
  const flagshipHero = flagship ? heroMedia(mediaMap.get(flagship.id) ?? []) : {};
  const today = todayInTokyo();

  const checkIn = typeof sp.checkIn === "string" && isISODate(sp.checkIn) ? sp.checkIn : undefined;
  const checkOut = typeof sp.checkOut === "string" && isISODate(sp.checkOut) ? sp.checkOut : undefined;
  const guests = Math.min(30, Math.max(1, Number(sp.guests) || 2));
  const searching = Boolean(checkIn && checkOut && diffDays(checkIn, checkOut) > 0);

  const cards = await Promise.all(
    villas.map(async (property) => {
      const media = mediaMap.get(property.id) ?? [];
      const hero = heroMedia(media);
      const lowestPrice = await lowestNightlyPrice(property);
      let availability: CardAvailability | undefined;
      if (searching) {
        const { breakdown, error } = await quoteStay({
          property,
          checkIn: checkIn!,
          checkOut: checkOut!,
          adults: guests,
          children: 0,
          purpose: "stay",
          addons: [],
        });
        availability = !error
          ? { kind: "available", total: breakdown.grandTotal, nights: breakdown.nightsCount }
          : error.code === "min_nights"
            ? { kind: "min_nights", count: error.minNights }
            : error.code === "max_guests"
              ? { kind: "max_guests", count: guests }
              : { kind: "unavailable" };
      }
      return { property, image: hero.day ?? media[0], lowestPrice, availability };
    }),
  );

  const illustrated = cards.filter((c) => isIllustration(c.image?.url)).map((c) => c.property.name);
  const query = searching ? new URLSearchParams({ checkIn: checkIn!, checkOut: checkOut!, adults: String(guests) }).toString() : undefined;
  // 旗艦ヴィラの写真から、ヒーローと重ならないものを各セクションに割り当てる
  const pickImage = createImagePicker(flagship ? (mediaMap.get(flagship.id) ?? []) : []);
  const philosophyImage = pickImage("lighting", "view", "living");
  const sceneImages = {
    stay: pickImage("dining", "view", "living"),
    studio: pickImage("living", "exterior"),
    showroom: pickImage("lighting", "living"),
  };

  const structured = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "LUMINA",
    description: t("meta.description"),
    brand: "LUMINA",
    subOrganization: villas.map((v) => ({
      "@type": "LodgingBusiness",
      name: v.name,
      address: { "@type": "PostalAddress", streetAddress: locale === "ja" ? v.address : v.addressEn ?? v.address, addressCountry: "JP" },
    })),
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <Hero
        day={flagshipHero.day ? { url: flagshipHero.day.url, alt: localized(flagshipHero.day, "alt", locale) } : undefined}
        night={flagshipHero.night ? { url: flagshipHero.night.url, alt: localized(flagshipHero.night, "alt", locale) } : undefined}
        eyebrow={t("home.eyebrow")}
        title={t("home.title")}
        lead={t("home.lead")}
        scrollLabel={t("home.scroll")}
      >
        <QuickSearch
          villas={villas.map((v) => ({ slug: v.slug, name: v.name, maxGuests: v.maxGuests }))}
          today={today}
          initial={{ checkIn, checkOut, guests }}
        />
      </Hero>

      {/* OUR VILLAS */}
      <section id="villas" className="scroll-mt-24 px-5 py-28 md:px-10 md:py-40">
        <div className="mx-auto max-w-7xl">
          <Reveal className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow">{t("home.villasEyebrow")}</p>
              <h2 className="display mt-5 text-4xl md:text-6xl">{t("home.villasTitle")}</h2>
            </div>
            <p className="max-w-md text-sm leading-7 text-mist">{t("home.villasLead")}</p>
          </Reveal>
          {searching ? (
            <p className="mt-8 text-sm text-amber">
              {t("home.availableForDates", { checkIn: checkIn!, checkOut: checkOut! })} · {t("common.guestsCount", { count: guests })}
            </p>
          ) : null}
          <div className="mt-16 grid gap-x-10 gap-y-20 md:grid-cols-2">
            {cards.map((c, i) => (
              <Reveal key={c.property.id} delay={i * 0.12}>
                <VillaCard
                  property={c.property}
                  image={c.image}
                  lowestPrice={c.lowestPrice}
                  locale={locale}
                  availability={c.availability}
                  query={query}
                  index={i}
                />
              </Reveal>
            ))}
          </div>
          {illustrated.length ? (
            <p className="mt-10 text-right text-[0.7rem] text-fog">※ {t("demo.imageNoteFor", { names: illustrated.join(" / ") })}</p>
          ) : null}
        </div>
      </section>

      {/* PHILOSOPHY */}
      <section id="philosophy" className="relative scroll-mt-24 overflow-hidden border-y border-line bg-ink-900 py-28 md:py-40">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-5 md:grid-cols-12 md:px-10">
          <Reveal className="md:col-span-5">
            <p className="eyebrow">{t("home.philosophyEyebrow")}</p>
            <h2 className="jp-phrase mt-6 font-serif-jp text-3xl font-light leading-[1.6] tracking-wider md:text-[2.4rem]">
              {t("home.philosophyTitle")}
            </h2>
            <div className="gold-rule my-10 w-24" />
            <div className="prose-luxe">
              <p>{t("home.philosophyBody1")}</p>
              <p>{t("home.philosophyBody2")}</p>
            </div>
            <dl className="mt-12 grid grid-cols-3 gap-4 border-t border-line pt-8">
              {(["philosophyStat1", "philosophyStat2", "philosophyStat3"] as const).map((k, i) => (
                <div key={k}>
                  <dt className="font-caps text-2xl text-amber">0{i + 1}</dt>
                  <dd className="mt-2 text-xs leading-5 tracking-wider text-mist">{t(`home.${k}`)}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
          <Reveal className="md:col-span-7" delay={0.15}>
            <ParallaxImage
              src={philosophyImage}
              alt={t("home.philosophyTitle")}
              className="aspect-[4/3] w-full"
            />
          </Reveal>
        </div>
      </section>

      {/* SCENES */}
      <section id="scenes" className="scroll-mt-24 px-5 py-28 md:px-10 md:py-40">
        <div className="mx-auto max-w-7xl">
          <Reveal>
            <p className="eyebrow">{t("home.scenesEyebrow")}</p>
            <h2 className="display mt-5 text-4xl md:text-6xl">{t("home.scenesTitle")}</h2>
          </Reveal>
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {(["stay", "studio", "showroom"] as const).map((scene, i) => (
              <Reveal key={scene} delay={i * 0.12}>
                <Link
                  href={flagship ? `/villas/${flagship.slug}?scene=${scene}#scenes` : "/"}
                  className="group relative block aspect-[3/4] overflow-hidden"
                >
                  <ParallaxImage src={sceneImages[scene]} alt={t(`scenes.${scene}`)} className="absolute inset-0" strength={8} />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/30 to-transparent transition-opacity duration-700 group-hover:opacity-90" />
                  <div className="absolute inset-x-0 bottom-0 p-7">
                    <p className="font-caps text-[0.62rem] tracking-[0.4em] text-amber">0{i + 1}</p>
                    <h3 className="display mt-3 text-3xl text-paper">{t(`scenes.${scene}`)}</h3>
                    <p className="mt-3 text-sm leading-6 text-mist">{t(`scenes.${scene}Lead`)}</p>
                    <span className="mt-6 inline-block h-px w-10 bg-amber transition-all duration-700 group-hover:w-20" />
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* BOOK DIRECT */}
      <section className="border-t border-line bg-ink-900 px-5 py-24 md:px-10 md:py-32">
        <Reveal className="mx-auto grid max-w-7xl gap-12 md:grid-cols-2">
          <div>
            <p className="eyebrow">{t("home.directEyebrow")}</p>
            <h2 className="jp-phrase mt-6 font-serif-jp text-2xl font-light leading-relaxed tracking-wider md:text-[2.1rem]">{t("home.directTitle")}</h2>
            <p className="mt-8 max-w-lg text-sm leading-7 text-mist">{t("home.directBody")}</p>
          </div>
          <ul className="space-y-0 self-end border-t border-line">
            {(["directPoint1", "directPoint2", "directPoint3"] as const).map((k, i) => (
              <li key={k} className="flex items-baseline gap-6 border-b border-line py-6">
                <span className="font-caps text-sm text-amber">0{i + 1}</span>
                <span className="text-[0.95rem] tracking-wide text-paper">{t(`home.${k}`)}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>
    </main>
  );
}
