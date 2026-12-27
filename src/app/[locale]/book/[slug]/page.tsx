import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookFlow, type AddonView, type TimeOfferView } from "@/components/booking/book-flow";
import { describePolicy, normalizePolicy } from "@/lib/cancellation";
import { diffDays, firstCheckIn, isISODate, todayInTokyo } from "@/lib/dates";
import { env, isR2Enabled, isStripeEnabled } from "@/lib/env";
import { photoUrl } from "@/content/photos";
import { BOOKING_WINDOW_DAYS } from "@/lib/pricing";
import { getActiveAddons, getMedia, getPropertyBySlug, heroMedia, localized } from "@/lib/properties";
import { bookingState } from "@/lib/site-stage";
import { STAY_TIME_KINDS, stayTimeChoices } from "@/lib/stay-times";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[locale]/book/[slug]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return {
    title: t("booking.title"),
    robots: { index: false, follow: false },
  };
}

function num(v: string | string[] | undefined, fallback: number, min: number, max: number) {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isFinite(n) && n >= min ? Math.min(max, Math.floor(n)) : fallback;
}

export default async function BookPage({ params, searchParams }: PageProps<"/[locale]/book/[slug]">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const property = await getPropertyBySlug(slug);
  if (!property) notFound();

  const [addonRows, media] = await Promise.all([getActiveAddons(property.id), getMedia(property.id)]);
  const hero = heroMedia(media);
  const today = todayInTokyo();
  const t = await getTranslations();

  const checkIn = typeof sp.checkIn === "string" && isISODate(sp.checkIn) && sp.checkIn >= firstCheckIn(today) ? sp.checkIn : null;
  const checkOut =
    checkIn && typeof sp.checkOut === "string" && isISODate(sp.checkOut) && diffDays(checkIn, sp.checkOut) > 0 ? sp.checkOut : null;
  // 予約が重なって選び直すとき（日程は選ばず、希望していた月を開く）
  const month = `${typeof sp.month === "string" ? sp.month : ""}-01`;
  const initialMonth = isISODate(month) && diffDays(today, month) <= BOOKING_WINDOW_DAYS ? month : null;
  const adults = num(sp.adults, 2, 1, property.maxGuests);
  const children = num(sp.children, 0, 0, Math.max(0, property.maxGuests - adults));
  const purpose = sp.purpose === "studio" || sp.purpose === "showroom" ? sp.purpose : "stay";

  const times = { checkIn: property.checkInTime, checkOut: property.checkOutTime };
  const timeOffers: TimeOfferView[] = STAY_TIME_KINDS.flatMap((kind) => {
    const a = addonRows.find((row) => row.kind === kind);
    const choices = a ? stayTimeChoices({ kind, maxMinutes: a.maxMinutes ?? 0, price: a.price, pricingType: a.pricingType }, times) : [];
    return a && choices.length ? [{ id: a.id, kind, purposes: a.purposes, choices }] : [];
  });
  const addons: AddonView[] = addonRows.filter((a) => a.kind === "extra").map((a) => ({
    id: a.id,
    name: locale === "en" ? a.nameEn : a.nameJa,
    description: (locale === "en" ? a.descriptionEn : a.descriptionJa) ?? "",
    price: a.price,
    pricingType: a.pricingType,
    maxQuantity: a.maxQuantity,
    purposes: a.purposes,
    unitLabel: (locale === "en" ? a.unitLabelEn : a.unitLabelJa) ?? "",
  }));

  // 予約内容の写真は、家の中からの眺めを優先する
  const image = media.find((m) => m.url === photoUrl("living-fuji")) ?? hero.day ?? hero.night;

  return (
    <BookFlow
      slug={property.slug}
      propertyName={property.name}
      location={localized(property, "location", locale)}
      image={image ? { url: image.url, alt: localized(image, "alt", locale) || property.name } : undefined}
      maxGuests={property.maxGuests}
      minNightsDefault={property.minNightsDefault}
      today={today}
      addons={addons}
      times={times}
      timeOffers={timeOffers}
      initial={{ checkIn, checkOut, adults, children, purpose }}
      initialMonth={initialMonth}
      state={bookingState(property)}
      stripeKey={isStripeEnabled() ? (env.stripePublishableKey ?? null) : null}
      uploadEnabled={isR2Enabled()}
      policyLines={describePolicy(normalizePolicy(property.cancellationPolicy), locale, property.lodgingTaxPerPersonNight)}
      houseRules={[
        t("guide.checkInOut", times),
        ...localized(property, "houseRules", locale)
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
      ]}
    />
  );
}
