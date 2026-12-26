import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AreaMap } from "@/components/site/area-map";
import { NotReady } from "@/components/site/not-ready";
import { PageTitle } from "@/components/site/page-title";
import { Photo } from "@/components/site/photo";
import { PLACES, SEASONS } from "@/content/area";
import { PARKING_SPACES, pick } from "@/content/site";
import { getSiteProperty } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/location">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "location" });
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: localeAlternates("/location", locale) };
}

export default async function LocationPage({ params }: PageProps<"/[locale]/location">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  const t = await getTranslations("location");
  const ways = ["car", "bus", "parking", "winter"] as const;

  return (
    <main>
      <section className="tone-dark">
        <PageTitle title={t("title")} lead={t("lead")} />
        <Photo name="cap-cloud-fuji" locale={locale} sizes="100vw" quality={85} light={false} preload className="mt-12 h-[19rem] w-full sm:h-[24rem] lg:mt-16 lg:h-[min(36vw,60svh)]" imageClassName="object-bottom" />
      </section>

      <section className="tone-light">
        <div className="section wrap grid gap-14 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5">
            <h2 className="h-section">{t("accessTitle")}</h2>
            <dl className="mt-9 border-t border-rule">
              {ways.map((w) => (
                <div key={w} className="border-b border-rule py-5">
                  <dt className="text-base font-medium text-fg">{t(`way_${w}`)}</dt>
                  <dd className="body mt-1.5">{t(`way_${w}_body`, { count: PARKING_SPACES })}</dd>
                </div>
              ))}
            </dl>
          </div>
          <AreaMap property={property} locale={locale} className="aspect-[4/5] sm:aspect-[4/3] lg:col-span-6 lg:col-start-7 lg:aspect-auto lg:min-h-[36rem]" />
        </div>
      </section>

      <section className="tone-light border-t border-rule">
        <div className="section wrap">
          <h2 className="h-section">{t("placesTitle")}</h2>
          <ul className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:mt-16 lg:grid-cols-3">
            {PLACES.map((p) => (
              <li key={p.name.en} className="border-t border-rule-strong pt-5">
                <h3 className="h-sub">{pick(p.name, locale)}</h3>
                <p className="body mt-2">{pick(p.text, locale)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section tone-dark">
        <div className="wrap">
          <h2 className="h-section max-w-[14em]">{t("seasonsTitle")}</h2>
          <dl className="mt-12 border-t border-rule lg:mt-16">
            {SEASONS.map((s) => (
              <div key={s.name.en} className="grid gap-x-8 gap-y-3 border-b border-rule py-8 lg:grid-cols-12 lg:py-10">
                <dt className="flex items-baseline gap-4 lg:col-span-5">
                  <span className="font-display text-[2rem] font-medium leading-none md:text-[2.4rem]">{pick(s.name, locale)}</span>
                  <span className="label">{pick(s.months, locale)}</span>
                </dt>
                <dd className="body lg:col-span-7">{pick(s.text, locale)}</dd>
              </div>
            ))}
          </dl>
          <p className="label mt-6">{t("seasonsNote")}</p>
        </div>
      </section>
    </main>
  );
}
