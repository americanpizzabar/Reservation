import { getLocale, getTranslations } from "next-intl/server";
import { pick, PUBLIC_ADDRESS } from "@/content/site";
import type { Property } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { operatorName } from "@/lib/properties";
import { Emblem } from "./brand";
import { LICENSE_LABEL_KEYS } from "./license";

const HOUSE_LINKS = [
  { href: "/house", key: "house" },
  { href: "/gallery", key: "gallery" },
  { href: "/location", key: "location" },
  { href: "/guide", key: "guide" },
  { href: "/contact", key: "contact" },
] as const;
const LEGAL_LINKS = [
  { href: "/legal/terms", key: "terms" },
  { href: "/legal/privacy", key: "privacy" },
  { href: "/legal/commerce", key: "commerce" },
] as const;

export async function SiteFooter({ property }: { property: Property | null }) {
  const t = await getTranslations();
  const locale = await getLocale();
  const year = new Date().getFullYear();
  const link = "inline-block py-1.5 text-[0.95rem] text-soft transition-colors hover:text-fg";
  return (
    <footer className="tone-dark border-t border-rule">
      <div className="wrap grid gap-14 py-20 md:grid-cols-12 lg:py-24">
        <div className="md:col-span-5">
          <div className="flex items-center gap-5 text-gold">
            <Emblem className="h-16 w-16" strokeWidth={2} />
            <div>
              <p className="font-caps text-2xl tracking-[0.1em]">LUMINA FUJI</p>
              <p className="mt-1.5 text-[0.72rem] tracking-[0.3em]">RESIDENCE YAMANAKAKO</p>
            </div>
          </div>
          {property ? (
            <div className="mt-8 text-[0.95rem] leading-7 text-soft">
              <p>{pick(PUBLIC_ADDRESS, locale)}</p>
              {property.contactEmail ? (
                <a href={`mailto:${property.contactEmail}`} className="text-link mt-2 inline-block">
                  {property.contactEmail}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <nav className="md:col-span-2" aria-label={t("footer.site")}>
          <ul>
            {HOUSE_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={link}>
                  {t(`nav.${l.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav className="md:col-span-2" aria-label={t("footer.legal")}>
          <ul>
            {LEGAL_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={link}>
                  {t(`footer.${l.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {property ? (
          <dl className="space-y-4 text-[0.95rem] md:col-span-3">
            <div>
              <dt className="text-faint">{t(`license.${LICENSE_LABEL_KEYS[property.licenseType]}`)}</dt>
              <dd className="mt-0.5 text-soft">{property.licenseNumber ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-faint">{t("license.operator")}</dt>
              <dd className="mt-0.5 text-soft">{operatorName(property, locale)}</dd>
            </div>
          </dl>
        ) : null}
      </div>
      <div className="border-t border-rule">
        {/* スマートフォンでは下部の予約バーに隠れないよう余白を取る */}
        <p className="wrap pb-28 pt-6 text-sm text-faint lg:pb-6">
          © {year} {property?.name ?? "LUMINA FUJI"}
        </p>
      </div>
    </footer>
  );
}
