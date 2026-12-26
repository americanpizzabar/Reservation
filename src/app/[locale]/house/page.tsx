import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FactsTable } from "@/components/home/sections";
import { PlanNav } from "@/components/house/plan-nav";
import { ReserveButton } from "@/components/reserve/reserve-button";
import { NotReady } from "@/components/site/not-ready";
import { PageTitle } from "@/components/site/page-title";
import { Photo } from "@/components/site/photo";
import { ROOMS, type Room } from "@/content/house";
import { PHOTOS } from "@/content/photos";
import { pick } from "@/content/site";
import { amenityLabel, groupAmenities } from "@/lib/amenities";
import { getSiteProperty } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/house">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "house" });
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: localeAlternates("/house", locale) };
}

const isPortrait = (key: Room["photos"][number]) => PHOTOS[key].h > PHOTOS[key].w;

export default async function HousePage({ params }: PageProps<"/[locale]/house">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  const t = await getTranslations("house");

  return (
    <main>
      <section className="tone-dark pb-16 lg:pb-24">
        <PageTitle title={t("title")} lead={t("lead")} />
      </section>

      <section className="tone-light">
        <div className="wrap grid gap-16 py-16 lg:grid-cols-12 lg:gap-8 lg:py-24">
          <div className="lg:col-span-5 lg:pr-6">
            <div className="lg:sticky lg:top-[calc(var(--banner-h,0px)+6.5rem)]">
              <PlanNav />
            </div>
          </div>
          <div className="space-y-20 lg:col-span-7 lg:space-y-28">
            {ROOMS.map((room) => (
              <RoomSection key={room.id} room={room} locale={locale} floorLabel={t(`floor${room.floor}`)} />
            ))}
          </div>
        </div>
      </section>

      <section className="tone-light border-t border-rule">
        <div className="section wrap">
          <h2 className="h-section">{t("amenitiesTitle")}</h2>
          <div className="mt-12 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
            {groupAmenities(property.amenities).map((g) => (
              <div key={g.group} className="border-t border-rule-strong pt-5">
                <h3 className="text-base font-medium text-fg">{t(`group_${g.group}`)}</h3>
                <ul className="mt-3 space-y-1.5 text-[0.95rem] leading-7 text-soft">
                  {g.keys.map((k) => (
                    <li key={k}>{amenityLabel(k, locale)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section tone-dark">
        <div className="wrap grid gap-14 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-6">
            <h2 className="h-section">{t("factsTitle")}</h2>
            <p className="lead mt-6">{t("factsBody")}</p>
            <ReserveButton size="lg" className="mt-9">
              {t("cta")}
            </ReserveButton>
          </div>
          <FactsTable property={property} className="lg:col-span-5 lg:col-start-8" />
        </div>
      </section>
    </main>
  );
}

function RoomSection({ room, locale, floorLabel }: { room: Room; locale: string; floorLabel: string }) {
  const [main, ...rest] = room.photos;
  const portrait = isPortrait(main);
  const mixed = rest.some(isPortrait);
  /** 写真が2枚の部屋は左右に並べる */
  const pair = !portrait && rest.length === 1;
  const text = (
    <div className={portrait ? undefined : "mt-7"}>
      <p className="label">{floorLabel}</p>
      <h2 className="mt-1 font-display text-[2rem] font-medium leading-tight md:text-[2.4rem]">{pick(room.name, locale)}</h2>
      <p className="body mt-4 max-w-[36em]">{pick(room.text, locale)}</p>
      {room.facts.length ? (
        <ul className="mt-5 space-y-1.5 text-[0.95rem] leading-7 text-soft">
          {room.facts.map((f) => (
            <li key={f.en} className="flex gap-3">
              <span className="lamp mt-[0.62rem] h-1.5! w-1.5!" aria-hidden />
              {pick(f, locale)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
  return (
    <section id={room.id} data-room={room.id} className="scroll-mt-28">
      {portrait ? (
        <div className="grid gap-7 sm:grid-cols-2 sm:items-end sm:gap-8">
          <Photo name={main} locale={locale} sizes="(min-width: 1024px) 28vw, 100vw" className="aspect-[4/5]" />
          {text}
        </div>
      ) : pair ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {room.photos.map((name) => (
              <Photo key={name} name={name} locale={locale} sizes="(min-width: 1024px) 28vw, (min-width: 640px) 50vw, 100vw" className="aspect-[3/2] sm:aspect-[4/5]" />
            ))}
          </div>
          {text}
        </>
      ) : (
        <>
          <Photo name={main} locale={locale} sizes="(min-width: 1024px) 56vw, 100vw" className="aspect-[3/2]" />
          {rest.length ? (
            <div className={cn("mt-3 grid gap-3", rest.length > 1 && "grid-cols-2")}>
              {rest.map((name) => (
                <Photo key={name} name={name} locale={locale} sizes="(min-width: 1024px) 28vw, 50vw" className={mixed ? "aspect-[4/5]" : "aspect-[3/2]"} />
              ))}
            </div>
          ) : null}
          {text}
        </>
      )}
    </section>
  );
}
