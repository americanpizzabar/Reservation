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
import { SiteFooter } from "@/components/site/footer";
import { FullJapaneseFonts } from "@/components/site/full-japanese-fonts";
import { SiteHeader } from "@/components/site/header";
import { StageBanner } from "@/components/site/stage-banner";
import { routing } from "@/i18n/routing";
import { fullRefundDays } from "@/lib/cancellation";
import { todayInTokyo } from "@/lib/dates";
import { getSiteUrl } from "@/lib/env";
import { getSiteProperty, lowestNightlyPrice } from "@/lib/properties";
import { getSiteStage } from "@/lib/site-stage";
import "../globals.css";

const OG_LOCALES: Record<string, string> = { en: "en_US", ja: "ja_JP" };

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const open = (await getSiteStage()) === "open";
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
    // 予約の受付を始めるまでは（デモを含む）、検索エンジンに載せない
    robots: { index: open, follow: open },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  colorScheme: "dark",
};

/**
 * 案内ページは作り置きしておき、開かれた瞬間に返す。
 * 管理画面での保存や料金の同期のたびに作り直し（lib/public-pages.ts）、何もなくても1時間ごとに更新する。
 */
export const revalidate = 3600;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const stage = await getSiteStage();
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
      <body style={{ "--banner-h": stage === "open" ? "0px" : "32px" } as CSSProperties}>
        <a
          href="#content"
          className="sr-only z-[90] bg-action px-5 py-3 text-on-action focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          {t("skip")}
        </a>
        <NextIntlClientProvider>
          <CurrencyProvider>
            {stage === "open" ? null : <StageBanner stage={stage} />}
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
        {locale === "ja" ? <FullJapaneseFonts /> : null}
      </body>
    </html>
  );
}
