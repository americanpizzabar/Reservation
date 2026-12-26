import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PlanDrawing } from "@/components/house/plan-drawing";
import { RatesPanel } from "@/components/reserve/rates-panel";
import { ReserveButton } from "@/components/reserve/reserve-button";
import { Faq } from "@/components/site/faq";
import { AreaMap } from "@/components/site/area-map";
import { Photo } from "@/components/site/photo";
import { PLACES } from "@/content/area";
import { faqItems } from "@/content/faq";
import { photo } from "@/content/photos";
import { AIRBNB_RATING, PARKING_SPACES, pick, PLOT_SQM } from "@/content/site";
import type { Property } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { formatMonthTitle } from "@/lib/calendar-utils";
import { localized } from "@/lib/properties";
import { cn } from "@/lib/utils";
import { ViewRooms, type ViewRoom } from "./view-rooms";

type SectionProps = { property: Property; locale: string };

/** 数字で見る家（トップとハウスのページで共用） */
export async function FactsTable({ property, className }: { property: Property; className?: string }) {
  const t = await getTranslations("facts");
  const rows: [string, string][] = [
    [t("guests"), t("guestsValue", { count: property.maxGuests })],
    [t("bedrooms"), t("bedroomsValue", { rooms: property.bedrooms, beds: property.beds })],
    [t("bathrooms"), t("bathroomsValue", { count: property.bathrooms })],
    [t("grounds"), t("groundsValue", { area: PLOT_SQM })],
    [t("parking"), t("parkingValue", { count: PARKING_SPACES })],
    [t("times"), t("timesValue", { checkIn: property.checkInTime, checkOut: property.checkOutTime })],
  ];
  return (
    <dl className={cn("border-t border-rule", className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-6 border-b border-rule py-4">
          <dt className="label">{label}</dt>
          <dd className="text-right text-base text-fg">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export async function Intro({ property, locale }: SectionProps) {
  const t = await getTranslations("home");
  return (
    <section className="section tone-dark">
      <div className="wrap grid gap-14 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-7">
          <h2 className="h-display max-w-[11em]">{t("introTitle")}</h2>
          <p className="lead mt-8 lg:mt-10">{t("introBody")}</p>
          <p className="lead mt-5">{t("introBody2")}</p>
          {AIRBNB_RATING ? (
            <p className="mt-9 flex items-start gap-3 text-[0.95rem] leading-7 text-soft">
              <span className="lamp mt-[0.65rem]" aria-hidden />
              {t("rating", {
                score: AIRBNB_RATING.score.toFixed(2),
                count: AIRBNB_RATING.reviews,
                month: formatMonthTitle(AIRBNB_RATING.asOf, locale),
              })}
            </p>
          ) : null}
        </div>
        <FactsTable property={property} className="self-end lg:col-span-4 lg:col-start-9" />
      </div>
    </section>
  );
}

const VIEWS = [
  { key: "living", photo: "living-fuji", summit: [0.5247, 0.314] },
  { key: "dining", photo: "dining-table-fuji", summit: [0.5593, 0.311] },
  { key: "bedroom1", photo: "bedroom-1-fuji", summit: [0.5382, 0.247] },
  { key: "bedroom2", photo: "bedroom-2", summit: [0.2501, 0.352] },
  { key: "hall", photo: "entrance-fuji", summit: [0.5311, 0.413] },
  { key: "balcony", photo: "balcony-fuji", summit: [0.2966, 0.37] },
] as const;

export async function Views({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  const rooms: ViewRoom[] = VIEWS.map((v) => {
    const p = photo(v.photo, locale);
    return { key: v.key, name: t(`view_${v.key}`), caption: t(`view_${v.key}_note`), src: p.src, alt: p.alt, summit: [...v.summit] };
  });
  return (
    <section className="section tone-dark border-t border-rule">
      <div className="wrap">
        <ViewRooms rooms={rooms} title={t("viewTitle")} body={t("viewBody")} />
      </div>
    </section>
  );
}

export async function Light({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  return (
    <section className="tone-dark">
      <Photo name="oled-triangle" locale={locale} sizes="100vw" quality={85} className="h-[72svh] min-h-[24rem] w-full lg:h-[92svh]" />
      <div className="wrap grid gap-12 pb-[clamp(5rem,11vw,9.5rem)] pt-14 lg:grid-cols-12 lg:gap-8 lg:pt-20">
        <h2 className="h-display lg:col-span-6">{t("lightTitle")}</h2>
        <div className="lg:col-span-5 lg:col-start-8">
          <p className="lead">{t("lightBody")}</p>
          <p className="lead mt-5">{t("lightBody2")}</p>
        </div>
        <Photo name="oled-ceiling" locale={locale} sizes="(min-width: 1024px) 58vw, 100vw" className="aspect-[3/2] lg:col-span-7 lg:mt-8" />
        <Photo name="oled-diamond" locale={locale} sizes="(min-width: 1024px) 34vw, 100vw" className="aspect-[3/2] self-end lg:col-span-4 lg:col-start-9 lg:aspect-[4/5]" />
      </div>
    </section>
  );
}

function Caption({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <h3 className="h-sub">{title}</h3>
      <p className="body mt-2 max-w-[34em]">{children}</p>
    </div>
  );
}

export async function Rooms({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  return (
    <section className="tone-light">
      <div className="section wrap">
        {/* 食卓とキッチン */}
        <div className="grid gap-y-12 lg:grid-cols-12 lg:gap-x-8">
          <Photo
            name="dining-room"
            locale={locale}
            sizes="(min-width: 1024px) 66vw, 100vw"
            className="-mx-5 aspect-[3/2] md:-mx-10 lg:col-span-8 lg:mx-0 xl:-ml-14"
          />
          <div className="self-end lg:col-span-4 lg:pb-2 lg:pl-4">
            <h2 className="h-section">{t("tableTitle")}</h2>
            <p className="body mt-6">{t("tableBody")}</p>
          </div>
          <Photo name="table-setting-portrait" locale={locale} sizes="(min-width: 1024px) 30vw, 100vw" className="aspect-[4/5] lg:col-span-4" />
          <Photo name="kitchen" locale={locale} sizes="(min-width: 1024px) 62vw, 100vw" className="aspect-[3/2] self-end lg:col-span-8" />
        </div>

        {/* 寝室と浴室 */}
        <div className="mt-[clamp(5rem,11vw,9.5rem)]">
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-8">
            <h2 className="h-section lg:col-span-6">{t("sleepTitle")}</h2>
            <p className="body lg:col-span-5 lg:col-start-8">{t("sleepBody")}</p>
          </div>
          <div className="mt-12 grid gap-x-8 gap-y-14 lg:mt-16 lg:grid-cols-2">
            <div>
              <Photo name="bedroom-1-wide" locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[3/2]" />
              <Caption title={t("bed1Title")}>{t("bed1Body")}</Caption>
            </div>
            <div>
              <Photo name="bedroom-2-wide" locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[3/2]" />
              <Caption title={t("bed2Title")}>{t("bed2Body")}</Caption>
            </div>
          </div>
          <div className="mt-16 grid gap-x-8 gap-y-10 lg:mt-24 lg:grid-cols-12">
            <Photo name="powder-room" locale={locale} sizes="(min-width: 1024px) 34vw, 100vw" className="aspect-[4/5] lg:col-span-4" />
            <div className="lg:col-span-8">
              <Photo name="bath-tub" locale={locale} sizes="(min-width: 1024px) 62vw, 100vw" className="aspect-[3/2] lg:aspect-[16/10]" />
              <Caption title={t("bathTitle")}>{t("bathBody")}</Caption>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export async function PlanTeaser({ locale }: { locale: string }) {
  const t = await getTranslations("home");
  const th = await getTranslations("house");
  return (
    <section className="tone-light border-t border-rule">
      <div className="section wrap">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-8">
          <h2 className="h-section lg:col-span-6">{t("planTitle")}</h2>
          <div className="lg:col-span-5 lg:col-start-8">
            <p className="body">{t("planBody")}</p>
            <p className="mt-5">
              <Link href="/house" className="text-link text-base">
                {t("planLink")}
              </Link>
            </p>
          </div>
        </div>
        <Link href="/house" className="mt-14 grid gap-14 lg:mt-20 lg:grid-cols-2 lg:gap-12">
          <span className="sr-only">{t("planLink")}</span>
          {([2, 1] as const).map((floor) => (
            <span key={floor} className="block">
              <PlanDrawing floor={floor} locale={locale} fujiLabel={th("fujiSide")} />
              <span className="mt-4 block text-center text-base text-soft">{th(`floor${floor}`)}</span>
            </span>
          ))}
        </Link>
      </div>
    </section>
  );
}

export async function Rates({ property }: { property: Property }) {
  const t = await getTranslations("home");
  const points = ["fee", "live", "pay", "receipt"] as const;
  return (
    <section id="rates" className="section tone-dark">
      <div className="wrap">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-8">
          <h2 className="h-section lg:col-span-6">{t("ratesTitle")}</h2>
          <p className="body lg:col-span-5 lg:col-start-8">{t(property.lodgingTaxPerPersonNight > 0 ? "ratesBodyWithTax" : "ratesBody")}</p>
        </div>
        <div className="-mx-5 mt-12 sm:mx-0 lg:mt-14">
          <RatesPanel />
        </div>
        <ul className="mt-16 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
          {points.map((p) => (
            <li key={p} className="border-t border-rule pt-5">
              <h3 className="text-base font-medium text-fg">{t(`direct_${p}`)}</h3>
              <p className="mt-2 text-[0.95rem] leading-7 text-soft">{t(`direct_${p}_body`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export async function Occasions({ property, locale }: SectionProps) {
  const t = await getTranslations("home");
  const items = [
    { key: "studio", photo: "living-wide", body: localized(property, "studioInfo", locale) },
    { key: "showroom", photo: "oled-wall-light", body: localized(property, "showroomInfo", locale) },
  ] as const;
  const shown = items.filter((i) => i.body.trim());
  if (shown.length === 0) return null;
  return (
    <section className="section tone-dark border-t border-rule">
      <div className="wrap">
        <h2 className="h-section max-w-[16em]">{t("occasionsTitle")}</h2>
        <div className="mt-12 grid gap-x-8 gap-y-16 lg:mt-16 lg:grid-cols-2">
          {shown.map((i) => (
            <div key={i.key}>
              <Photo name={i.photo} locale={locale} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[3/2]" />
              <h3 className="h-sub mt-6">{t(`occasion_${i.key}`)}</h3>
              <p className="body mt-3 max-w-[38em]">{i.body}</p>
              <p className="mt-5">
                <Link href={`/contact?purpose=${i.key}`} className="text-link text-base">
                  {t(`occasion_${i.key}_link`)}
                </Link>
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export async function Place({ property, locale }: SectionProps) {
  const t = await getTranslations("home");
  return (
    <section className="tone-light">
      <div className="section wrap grid gap-14 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-5">
          <h2 className="h-section">{t("placeTitle")}</h2>
          <p className="body mt-6">{localized(property, "access", locale)}</p>
          <ul className="mt-9 border-t border-rule">
            {PLACES.slice(0, 5).map((p) => (
              <li key={p.name.en} className="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-rule py-3.5">
                <span className="text-base text-fg">{pick(p.name, locale)}</span>
                <span className="text-[0.95rem] text-soft">{pick(p.note, locale)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-8">
            <Link href="/location" className="text-link text-base">
              {t("placeLink")}
            </Link>
          </p>
        </div>
        <AreaMap property={property} locale={locale} className="aspect-[4/5] sm:aspect-[4/3] lg:col-span-6 lg:col-start-7 lg:aspect-auto lg:min-h-[34rem]" />
      </div>
    </section>
  );
}

export async function Questions({ property, locale }: SectionProps) {
  const t = await getTranslations("home");
  const shown = ["guests", "arrival", "fuji", "car", "cancel"];
  return (
    <section className="tone-light border-t border-rule">
      <div className="section wrap grid gap-10 lg:grid-cols-12 lg:gap-8">
        <div className="lg:col-span-4">
          <h2 className="h-section">{t("faqTitle")}</h2>
          <p className="mt-7">
            <Link href="/guide" className="text-link text-base">
              {t("faqLink")}
            </Link>
          </p>
        </div>
        <Faq items={faqItems(property, locale).filter((i) => shown.includes(i.id))} className="lg:col-span-7 lg:col-start-6" />
      </div>
    </section>
  );
}

export async function Closing({ property, locale }: SectionProps) {
  const t = await getTranslations("home");
  return (
    <section className="tone-dark relative overflow-hidden">
      <Photo name="sunset-fuji" locale={locale} sizes="100vw" quality={85} className="h-[86svh] min-h-[32rem] w-full" imageClassName="object-[50%_70%]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_10_10/0.5),rgb(10_10_10/0.12)_55%,rgb(10_10_10/0.7))]" aria-hidden />
      <div className="absolute inset-0 flex items-start pt-[13svh]">
        <div className="wrap [text-shadow:0_1px_24px_rgb(0_0_0/0.45)]">
          <h2 className="h-display">{t("closingTitle")}</h2>
          <p className="mt-5 text-lg text-paper">{t("closingBody", { time: property.checkInTime })}</p>
          <ReserveButton size="lg" className="mt-9 [text-shadow:none]">
            {t("closingCta")}
          </ReserveButton>
        </div>
      </div>
    </section>
  );
}
