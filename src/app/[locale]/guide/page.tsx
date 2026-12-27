import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { Faq } from "@/components/site/faq";
import { LICENSE_LABEL_KEYS } from "@/components/site/license";
import { NotReady } from "@/components/site/not-ready";
import { PageTitle } from "@/components/site/page-title";
import { faqItems } from "@/content/faq";
import { PARKING_SPACES, pick, PUBLIC_ADDRESS } from "@/content/site";
import { Link } from "@/i18n/navigation";
import { policyTable } from "@/lib/cancellation";
import { getActiveAddons, getSiteProperty, localized, operatorName } from "@/lib/properties";
import { localeAlternates } from "@/lib/seo";
import { movedTime, STAY_TIME_KINDS } from "@/lib/stay-times";

export async function generateMetadata({ params }: PageProps<"/[locale]/guide">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "guide" });
  return { title: t("title"), description: t("metaDescription"), alternates: localeAlternates("/guide", locale) };
}

const SECTIONS = ["arrival", "guests", "rules", "cancellation", "payment", "registry", "safety", "faq", "license"] as const;

export default async function GuidePage({ params }: PageProps<"/[locale]/guide">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const property = await getSiteProperty();
  if (!property) return <NotReady />;
  const t = await getTranslations();
  const times = { checkIn: property.checkInTime, checkOut: property.checkOutTime };
  const addons = await getActiveAddons(property.id);
  const offers = STAY_TIME_KINDS.flatMap((kind) => {
    const offer = addons.find((a) => a.kind === kind && a.purposes.includes("stay"));
    const time = offer?.maxMinutes ? movedTime(kind, times, offer.maxMinutes) : null;
    return time ? [{ kind, time }] : [];
  });
  const policy = policyTable(property.cancellationPolicy, locale, property.lodgingTaxPerPersonNight);
  const rules = localized(property, "houseRules", locale)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const safety = (["fire_alarm", "extinguisher", "cameras"] as const).filter((k) => property.amenities.includes(k));
  const sections = SECTIONS.filter((s) => (s === "safety" ? safety.length > 0 : s === "rules" ? rules.length > 0 : true));

  const content: Record<(typeof SECTIONS)[number], ReactNode> = {
    arrival: (
      <>
        <dl className="grid grid-cols-2 border border-rule">
          <div className="border-r border-rule p-5">
            <dt className="label">{t("common.checkIn")}</dt>
            <dd className="mt-1.5 whitespace-nowrap font-display text-[1.6rem] font-medium leading-none sm:text-[2rem]">{t("guide.from", { time: property.checkInTime })}</dd>
          </div>
          <div className="p-5">
            <dt className="label">{t("common.checkOut")}</dt>
            <dd className="mt-1.5 whitespace-nowrap font-display text-[1.6rem] font-medium leading-none sm:text-[2rem]">{t("guide.until", { time: property.checkOutTime })}</dd>
          </div>
        </dl>
        <p className="body mt-6">{t("guide.arrivalBody", { time: property.checkInTime })}</p>
        {offers.map(({ kind, time }) => (
          <p key={kind} className="body mt-4">
            {t(kind === "early_check_in" ? "guide.earlyOffer" : "guide.lateOffer", { time })}
          </p>
        ))}
        <p className="body mt-4">{t("guide.parkingBody", { count: PARKING_SPACES })}</p>
      </>
    ),
    guests: <p className="body">{t("guide.guestsBody", { count: property.maxGuests })}</p>,
    rules: (
      <ul className="border-t border-rule">
        {rules.map((r) => (
          <li key={r} className="body border-b border-rule py-4">
            {r}
          </li>
        ))}
      </ul>
    ),
    cancellation: (
      <>
        <table className="w-full border-t border-rule text-left">
          <thead>
            <tr className="border-b border-rule">
              <th scope="col" className="label py-3 pr-4 font-normal">
                {t("guide.cancelWhen")}
              </th>
              <th scope="col" className="label py-3 text-right font-normal">
                {t("guide.cancelRefund")}
              </th>
            </tr>
          </thead>
          <tbody>
            {policy.rows.map((r) => (
              <tr key={r.range} className="border-b border-rule">
                <td className="py-4 pr-4 text-base leading-7 text-fg">{r.range.replace("check-in", "check\u2011in")}</td>
                <td className="whitespace-nowrap py-4 text-right text-base text-fg">
                  {r.refundPercent > 0 ? t("guide.refundPercent", { percent: r.refundPercent }) : t("guide.noRefund")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="body mt-5">{t("guide.cancelNote", { feeNote: policy.feeNote })}</p>
        <p className="body mt-4">
          {t.rich("guide.cancelHow", {
            link: (chunks) => (
              <Link href="/contact" className="text-link">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </>
    ),
    payment: (
      <>
        <p className="body">{t("guide.paymentBody")}</p>
        <p className="body mt-4">{t("guide.paymentReceipt")}</p>
      </>
    ),
    registry: <p className="body">{t("booking.registryNote")}</p>,
    safety: (
      <ul className="border-t border-rule">
        {safety.map((k) => (
          <li key={k} className="body border-b border-rule py-4">
            {t(`guide.safety_${k}`)}
          </li>
        ))}
      </ul>
    ),
    faq: <Faq items={faqItems(property, locale)} />,
    license: (
      <dl className="border-t border-rule">
        {(
          [
            [t(`license.${LICENSE_LABEL_KEYS[property.licenseType]}`), property.licenseNumber ?? "—"],
            [t("license.operator"), operatorName(property, locale)],
            [t("license.address"), pick(PUBLIC_ADDRESS, locale)],
            ...(property.issueQualifiedInvoice && property.invoiceRegistrationNumber
              ? [[t("license.invoice"), property.invoiceRegistrationNumber]]
              : []),
          ] as [string, string][]
        ).map(([label, value]) => (
          <div key={label} className="grid gap-x-6 gap-y-1 border-b border-rule py-4 sm:grid-cols-[15rem_1fr]">
            <dt className="label leading-7!">{label}</dt>
            <dd className="text-base leading-7 text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    ),
  };

  return (
    <main>
      <section className="tone-dark pb-16 lg:pb-24">
        <PageTitle title={t("guide.title")} lead={t("guide.lead")} />
      </section>
      <div className="tone-light">
        <div className="wrap grid gap-14 py-16 lg:grid-cols-12 lg:gap-8 lg:py-24">
          <nav className="lg:col-span-4" aria-label={t("guide.contents")}>
            <ul className="border-t border-rule lg:sticky lg:top-[calc(var(--banner-h,0px)+6.5rem)]">
              {sections.map((s) => (
                <li key={s} className="border-b border-rule">
                  <a href={`#${s}`} className="block py-3 text-base text-soft transition-colors hover:text-accent">
                    {t(`guide.${s}`)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="space-y-20 lg:col-span-7 lg:col-start-6 lg:space-y-24">
            {sections.map((s) => (
              <section key={s} id={s} className="scroll-mt-28">
                <h2 className="mb-7 font-display text-[2rem] font-medium leading-tight md:text-[2.4rem]">{t(`guide.${s}`)}</h2>
                {content[s]}
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
