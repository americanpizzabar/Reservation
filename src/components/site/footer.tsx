import { getLocale, getTranslations } from "next-intl/server";
import type { Property } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { localized } from "@/lib/properties";
import { LICENSE_LABEL_KEYS } from "./license";

export async function SiteFooter({ villas }: { villas: Property[] }) {
  const t = await getTranslations("footer");
  const tv = await getTranslations("villa");
  const locale = await getLocale();
  const year = new Date().getFullYear();
  return (
    <footer id="contact" className="relative border-t border-line bg-ink-950">
      <div className="gold-rule absolute inset-x-0 top-0" />
      <div className="mx-auto grid max-w-7xl gap-14 px-6 py-20 md:grid-cols-12 md:px-10">
        <div className="md:col-span-4">
          <p className="font-caps text-2xl tracking-[0.5em] text-paper">LUMINA</p>
          <p className="mt-4 font-display text-lg italic text-mist">{t("tagline")}</p>
          {villas[0]?.contactEmail ? (
            <a href={`mailto:${villas[0].contactEmail}`} className="mt-8 inline-block text-sm text-amber underline-offset-8 hover:underline">
              {villas[0].contactEmail}
            </a>
          ) : null}
        </div>
        <div className="md:col-span-3">
          <p className="eyebrow">{t("villas")}</p>
          <ul className="mt-5 space-y-3 text-sm text-mist">
            {villas.map((v) => (
              <li key={v.id}>
                <Link href={`/villas/${v.slug}`} className="transition-colors hover:text-paper">
                  {v.name}
                  <span className="ml-2 text-fog">{localized(v, "location", locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="md:col-span-2">
          <p className="eyebrow">{t("info")}</p>
          <ul className="mt-5 space-y-3 text-sm text-mist">
            <li>
              <Link href="/legal/terms" className="transition-colors hover:text-paper">
                {t("terms")}
              </Link>
            </li>
            <li>
              <Link href="/legal/privacy" className="transition-colors hover:text-paper">
                {t("privacy")}
              </Link>
            </li>
            <li>
              <Link href="/legal/commerce" className="transition-colors hover:text-paper">
                {t("commerce")}
              </Link>
            </li>
          </ul>
        </div>
        <div className="md:col-span-3">
          <p className="eyebrow">{t("licenses")}</p>
          <ul className="mt-5 space-y-4 text-xs leading-6 text-fog">
            {villas.map((v) => (
              <li key={v.id}>
                <span className="text-mist">{v.name}</span>
                <br />
                {tv(LICENSE_LABEL_KEYS[v.licenseType])}: {v.licenseNumber ?? "—"}
                <br />
                {tv("operator")}: {v.entityName}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-6 text-[0.7rem] tracking-wider text-fog md:flex-row md:items-center md:justify-between md:px-10">
          <span>
            © {year} LUMINA. {t("rights")}
          </span>
          <span className="font-caps tracking-[0.3em]">Mt. Fuji · Japan</span>
        </div>
      </div>
    </footer>
  );
}
