"use client";

import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Suspense, useEffect, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { CurrencySelect } from "./currency";
import { LanguageSwitcher } from "./language-switcher";

export function SiteHeader({ villas }: { villas: { slug: string; name: string }[] }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const overHero = pathname === "/";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  const links = [
    { href: "/#villas", label: t("villas") },
    { href: "/#philosophy", label: t("philosophy") },
    { href: "/#scenes", label: t("scenes") },
    { href: "/#contact", label: t("contact") },
  ];
  const solid = scrolled || !overHero || open;

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-[var(--banner-h,0px)] z-40 transition-all duration-700 ease-[var(--ease-luxe)]",
        solid ? "glass border-b border-line" : "border-b border-transparent bg-gradient-to-b from-black/50 to-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:h-20 md:px-10">
        <Link href="/" className="font-caps text-lg tracking-[0.5em] text-paper md:text-xl" onClick={() => setOpen(false)}>
          LUMINA
        </Link>
        <nav className="hidden items-center gap-9 lg:flex" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="font-caps text-[0.68rem] tracking-[0.32em] text-mist transition-colors hover:text-paper">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-5">
          <div className="hidden items-center gap-5 md:flex">
            <Suspense fallback={null}>
              <LanguageSwitcher />
            </Suspense>
            <CurrencySelect label={t("currency")} />
          </div>
          <Link
            href={villas.length === 1 ? `/villas/${villas[0].slug}` : "/#search"}
            className="hidden border border-amber/60 px-5 py-2.5 font-caps text-[0.66rem] tracking-[0.3em] text-amber transition-colors duration-500 hover:bg-amber hover:text-ink-950 sm:inline-block"
          >
            {t("reserve")}
          </Link>
          <button
            type="button"
            className="relative h-8 w-8 cursor-pointer lg:hidden"
            aria-label={open ? t("close") : t("menu")}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span className={cn("absolute left-1 right-1 h-px bg-paper transition-all duration-500", open ? "top-4 rotate-45" : "top-3")} />
            <span className={cn("absolute left-1 right-1 h-px bg-paper transition-all duration-500", open ? "top-4 -rotate-45" : "top-5")} />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="fixed inset-0 top-16 z-30 flex flex-col bg-ink-950/98 px-8 pb-10 pt-10 lg:hidden"
          >
            <nav className="flex flex-col gap-7" aria-label="Mobile">
              {links.map((l, i) => (
                <motion.div key={l.href} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i + 0.1 }}>
                  <Link href={l.href} onClick={() => setOpen(false)} className="display text-4xl text-paper">
                    {l.label}
                  </Link>
                </motion.div>
              ))}
              {villas.map((v) => (
                <Link key={v.slug} href={`/villas/${v.slug}`} onClick={() => setOpen(false)} className="font-caps text-xs tracking-[0.3em] text-amber">
                  {v.name}
                </Link>
              ))}
            </nav>
            <div className="mt-auto flex items-center justify-between border-t border-line pt-6">
              <Suspense fallback={null}>
                <LanguageSwitcher />
              </Suspense>
              <CurrencySelect label={t("currency")} />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
