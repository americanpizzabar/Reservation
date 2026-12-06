import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Price } from "@/components/site/currency";
import type { Property, PropertyMedia } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { localized } from "@/lib/properties";

export type CardAvailability =
  | { kind: "available"; total: number; nights: number }
  | { kind: "unavailable" }
  | { kind: "min_nights"; count: number }
  | { kind: "max_guests"; count: number };

export async function VillaCard({
  property,
  image,
  lowestPrice,
  locale,
  availability,
  query,
  index,
}: {
  property: Property;
  image?: PropertyMedia;
  lowestPrice: number | null;
  locale: string;
  availability?: CardAvailability;
  query?: string;
  index: number;
}) {
  const t = await getTranslations();
  const tags = locale === "ja" ? property.featureTagsJa : property.featureTagsEn;
  const href = `/villas/${property.slug}${query ? `?${query}` : ""}`;
  return (
    <article className="group relative">
      <Link href={href} className="block" aria-label={property.name}>
        <div className="relative aspect-[4/5] overflow-hidden bg-ink-850 sm:aspect-[5/6]">
          {image ? (
            <Image
              src={image.url}
              alt={localized(image, "alt", locale) || property.name}
              fill
              sizes="(min-width: 1024px) 45vw, 100vw"
              preload={index === 0}
              className="object-cover transition-transform duration-[2.2s] ease-[var(--ease-luxe)] group-hover:scale-[1.05]"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/10 to-transparent" />
          <div className="absolute left-5 top-5 flex flex-wrap gap-2">
            {tags.slice(0, 3).map((tag) => (
              <span key={tag} className="glass border border-line px-3 py-1.5 text-[0.62rem] tracking-[0.18em] text-paper/90">
                {tag}
              </span>
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-0 p-6 md:p-8">
            <p className="eyebrow">{localized(property, "location", locale)}</p>
            <h3 className="mt-3 font-caps text-3xl tracking-[0.22em] text-paper md:text-4xl">{property.name}</h3>
            <p className="mt-3 max-w-md font-display text-lg italic text-paper/75">{localized(property, "tagline", locale)}</p>
          </div>
        </div>
        <div className="flex items-end justify-between gap-4 border-b border-line py-5">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs tracking-wider text-mist">
            <span>{t("common.maxGuests", { count: property.maxGuests })}</span>
            <span>{t("common.bedrooms", { count: property.bedrooms })}</span>
            <span>{t("common.bathrooms", { count: property.bathrooms })}</span>
          </div>
          {lowestPrice != null ? (
            <p className="text-right text-sm text-mist">
              {t("common.fromPrefix")}
              <Price amount={lowestPrice} locale={locale} className="text-lg text-paper" inline />
              {t("common.from")} <span className="text-xs">{t("common.perNight")}</span>
            </p>
          ) : null}
        </div>
        {availability ? (
          <p
            className={
              availability.kind === "available" ? "mt-3 text-sm text-success" : "mt-3 text-sm text-danger"
            }
          >
            {availability.kind === "available" ? (
              <>
                {t("home.totalForDates", { nights: availability.nights, amount: "" })}
                <Price amount={availability.total} locale={locale} inline />
              </>
            ) : availability.kind === "min_nights" ? (
              t("home.minNightsForDates", { count: availability.count })
            ) : availability.kind === "max_guests" ? (
              t("home.tooManyGuests", { count: availability.count })
            ) : (
              t("home.unavailableForDates")
            )}
          </p>
        ) : null}
      </Link>
    </article>
  );
}
