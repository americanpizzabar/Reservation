import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReserveButton } from "@/components/reserve/reserve-button";
import { InquiryForm, type InquiryPurpose } from "@/components/site/inquiry-form";
import { NotReady } from "@/components/site/not-ready";
import { PageTitle } from "@/components/site/page-title";
import { getSiteProperty, localized } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/contact">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact" });
  return { title: t("title"), description: t("metaDescription"), alternates: localeAlternates("/contact", locale) };
}

export default async function ContactPage({ params, searchParams }: PageProps<"/[locale]/contact">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  const t = await getTranslations("contact");
  const purpose: InquiryPurpose = sp.purpose === "studio" || sp.purpose === "showroom" ? sp.purpose : "stay";
  const uses = (["studio", "showroom"] as const)
    .map((key) => ({ key, body: localized(property, `${key}Info`, locale) }))
    .filter((u) => u.body.trim());

  return (
    <main>
      <section className="tone-dark pb-16 lg:pb-24">
        <PageTitle title={t("title")} lead={t("lead")} />
      </section>
      <div className="tone-light">
        <div className="wrap grid gap-16 py-16 lg:grid-cols-12 lg:gap-8 lg:py-24">
          <div className="lg:col-span-7">
            <InquiryForm slug={property.slug} defaultPurpose={purpose} />
          </div>
          <aside className="space-y-10 lg:col-span-4 lg:col-start-9">
            <div className="border-t border-rule-strong pt-5">
              <h2 className="h-sub">{t("bookTitle")}</h2>
              <p className="body mt-2">{t("bookBody")}</p>
              <ReserveButton variant="outline" className="mt-5">
                {t("bookCta")}
              </ReserveButton>
            </div>
            {uses.map((u) => (
              <div key={u.key} className="border-t border-rule-strong pt-5">
                <h2 className="h-sub">{t(u.key)}</h2>
                <p className="body mt-2">{u.body}</p>
              </div>
            ))}
          </aside>
        </div>
      </div>
    </main>
  );
}
