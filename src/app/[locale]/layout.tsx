import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { CSSProperties } from "react";
import { fontVariables } from "@/app/fonts";
import { MobileBar } from "@/components/reserve/mobile-bar";
import { ReserveSheet } from "@/components/reserve/reserve-sheet";
import { StayProvider } from "@/components/reserve/stay-context";
import { CurrencyProvider } from "@/components/site/currency";
import { DemoBanner } from "@/components/site/demo-banner";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { routing } from "@/i18n/routing";
import { fullRefundDays } from "@/lib/cancellation";
import { todayInTokyo } from "@/lib/dates";
import { getSiteUrl, isDemoMode } from "@/lib/env";
import { getSiteProperty, lowestNightlyPrice } from "@/lib/properties";
import "../globals.css";

const OG_LOCALES: Record<string, string> = { en: "en_US", ja: "ja_JP" };

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const demo = isDemoMode();
  return {
    metadataBase: new URL(getSiteUrl()),
    title: { default: t("title"), template: `%s | ${t("siteName")}` },
    description: t("description"),
    applicationName: t("siteName"),
    openGraph: {
      type: "website",
      siteName: t("siteName"),
      title: t("title"),
      description: t("description"),
      locale: OG_LOCALES[locale] ?? "en_US",
      alternateLocale: Object.entries(OG_LOCALES)
        .filter(([l]) => l !== locale)
        .map(([, og]) => og),
      images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "LUMINA FUJI, Lake Yamanaka" }],
    },
    twitter: { card: "summary_large_image", title: t("title"), description: t("description") },
    // デモ環境は検索エンジンにインデックスさせない
    robots: demo ? { index: false, follow: false } : { index: true, follow: true },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  colorScheme: "dark",
};

export const dynamic = "force-dynamic";

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const demo = isDemoMode();
  const t = await getTranslations("nav");
  const property = await getSiteProperty();
  const house = property
    ? {
        slug: property.slug,
        name: property.name,
        maxGuests: property.maxGuests,
        minNightsDefault: property.minNightsDefault,
        today: todayInTokyo(),
        lowestPrice: await lowestNightlyPrice(property),
        fullRefundDays: fullRefundDays(property.cancellationPolicy),
      }
    : null;

  const page = (
    <>
      <SiteHeader />
      <div id="content" className="min-h-[70vh]">
        {children}
      </div>
      <SiteFooter property={property} />
    </>
  );

  return (
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <body style={{ "--banner-h": demo ? "32px" : "0px" } as CSSProperties}>
        <a
          href="#content"
          className="sr-only z-[90] bg-action px-5 py-3 text-on-action focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          {t("skip")}
        </a>
        <NextIntlClientProvider>
          <CurrencyProvider>
            {demo ? <DemoBanner /> : null}
            {house ? (
              <StayProvider house={house}>
                {page}
                <ReserveSheet />
                <MobileBar />
              </StayProvider>
            ) : (
              page
            )}
          </CurrencyProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
