import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatDate } from "@/lib/dates";
import { LEGAL_DOCS, LEGAL_UPDATED, legalContent, type LegalDoc } from "@/lib/legal-content";
import { getSiteProperty, operatorName } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";

const TITLE_KEYS = { terms: "termsTitle", privacy: "privacyTitle", commerce: "commerceTitle" } as const;

function isDoc(v: string): v is LegalDoc {
  return (LEGAL_DOCS as string[]).includes(v);
}

export function generateStaticParams() {
  return LEGAL_DOCS.map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/legal/[doc]">): Promise<Metadata> {
  const { locale, doc } = await params;
  if (!isDoc(doc)) return {};
  const t = await getTranslations({ locale, namespace: "legal" });
  return { title: t(TITLE_KEYS[doc]), alternates: localeAlternates(`/legal/${doc}`, locale) };
}

export default async function LegalPage({ params }: PageProps<"/[locale]/legal/[doc]">) {
  const { locale, doc } = await params;
  if (!isDoc(doc)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("legal");
  const property = await getSiteProperty();
  const operator = {
    name: property ? operatorName(property, locale) : "LUMINA FUJI",
    address: (locale === "en" ? property?.entityAddressEn : null) || property?.entityAddress || null,
    phone: property?.entityPhone ?? null,
    representative: property?.entityRepresentative ?? null,
    email: property?.contactEmail ?? null,
  };
  const content = legalContent(doc, locale, operator, { channelManager: property?.syncProvider === "beds24" });

  return (
    <main className="tone-light">
      <article className="mx-auto max-w-3xl px-5 pb-28 pt-[calc(var(--banner-h,0px)+8rem)] md:px-10 md:pt-[calc(var(--banner-h,0px)+11rem)]">
        <h1 className="h-section">{t(TITLE_KEYS[doc])}</h1>
        <p className="label mt-4">{t("updated", { date: formatDate(LEGAL_UPDATED, locale, { weekday: undefined, month: "long" }) })}</p>
        {content.intro ? <p className="lead mt-10">{content.intro}</p> : null}
        {content.table ? (
          <dl className="mt-10 border-t border-rule">
            {content.table.map(([k, v]) => (
              <div key={k} className="grid gap-1 border-b border-rule py-5 sm:grid-cols-[13rem_1fr] sm:gap-8">
                <dt className="label leading-7!">{k}</dt>
                <dd className="text-base leading-7 text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {content.sections.map((s) => (
          <section key={s.heading} className="mt-11">
            <h2 className="text-lg font-medium text-fg">{s.heading}</h2>
            {s.body.map((p) => (
              <p key={p.slice(0, 24)} className="body mt-2">
                {p}
              </p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
