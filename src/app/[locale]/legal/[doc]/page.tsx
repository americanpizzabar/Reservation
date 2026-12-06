import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatDate } from "@/lib/dates";
import { LEGAL_DOCS, LEGAL_UPDATED, legalContent, type LegalDoc } from "@/lib/legal-content";
import { listPublishedProperties } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";

const TITLE_KEYS = { terms: "termsTitle", privacy: "privacyTitle", commerce: "commerceTitle" } as const;

function isDoc(v: string): v is LegalDoc {
  return (LEGAL_DOCS as string[]).includes(v);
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
  const [flagship] = await listPublishedProperties();
  const content = legalContent(doc, locale, {
    name: flagship?.entityName ?? "LUMINA",
    address: flagship ? (locale === "en" && flagship.addressEn ? flagship.addressEn : flagship.address) : "",
    email: flagship?.contactEmail ?? null,
  });

  return (
    <article className="mx-auto max-w-3xl px-5 pb-28 pt-32 md:px-10 md:pt-40">
      <p className="eyebrow">Legal</p>
      <h1 className="display jp-phrase mt-4 text-3xl md:text-5xl">{t(TITLE_KEYS[doc])}</h1>
      <p className="mt-4 text-xs text-fog">{t("updated", { date: formatDate(LEGAL_UPDATED, locale, { weekday: undefined, month: "long" }) })}</p>
      {content.intro ? <p className="mt-10 text-sm leading-8 text-mist">{content.intro}</p> : null}
      {content.table ? (
        <dl className="mt-10 divide-y divide-line border-y border-line">
          {content.table.map(([k, v]) => (
            <div key={k} className="grid gap-2 py-5 sm:grid-cols-[200px_1fr] sm:gap-8">
              <dt className="text-xs tracking-[0.12em] text-fog">{k}</dt>
              <dd className="text-sm leading-7 text-paper">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {content.sections.map((s) => (
        <section key={s.heading} className="mt-10">
          <h2 className="text-base text-paper">{s.heading}</h2>
          {s.body.map((p) => (
            <p key={p.slice(0, 24)} className="mt-3 text-sm leading-8 text-mist">
              {p}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
