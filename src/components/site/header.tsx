"use client";

import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { ReserveButton } from "@/components/reserve/reserve-button";
import { useStay } from "@/components/reserve/stay-context";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { Wordmark } from "./brand";
import { CurrencySelect } from "./currency";
import { LanguageSwitcher } from "./language-switcher";

export const NAV = [
  { href: "/house", key: "house" },
  { href: "/gallery", key: "gallery" },
  { href: "/location", key: "location" },
  { href: "/guide", key: "guide" },
  { href: "/contact", key: "contact" },
] as const;

export function SiteHeader() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const stay = useStay();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  // 予約手続き・予約確認では寄り道のリンクを出さない
  const focused = pathname.startsWith("/book/") || pathname.startsWith("/stays/");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setOpen(false), [pathname]);

  const solid = scrolled || pathname !== "/";

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-[var(--banner-h,0px)] z-40 border-b transition-[background-color,border-color] duration-500",
        solid ? "glass border-line" : "border-transparent",
      )}
    >
      <div className="wrap flex h-16 items-center justify-between gap-5 lg:h-20">
        <Link href="/" className="shrink-0" aria-label={t("home")}>
          <Wordmark />
        </Link>

        {focused ? null : (
          <nav className="hidden items-center gap-7 lg:flex xl:gap-9" aria-label={t("main")}>
            {NAV.map((l) => {
              const active = pathname === l.href;
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "border-b py-1.5 text-[0.95rem] transition-colors",
                    active ? "border-accent text-fg" : "border-transparent text-paper/85 hover:text-fg",
                  )}
                >
                  {t(l.key)}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-4 sm:gap-5">
          {/* 言語メニューは全画面幅でヘッダーに常時表示 */}
          <LanguageSwitcher />
          <CurrencySelect label={t("currency")} className="hidden md:inline-flex" />
          <ReserveButton size="sm" className="hidden h-11 px-6 sm:inline-flex">
            {t("reserve")}
          </ReserveButton>
          {focused ? null : (
            <Dialog.Root open={open} onOpenChange={setOpen}>
              <Dialog.Trigger
                className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center text-fg lg:hidden"
                aria-label={t("menu")}
              >
                <Menu className="h-6 w-6" strokeWidth={1.4} aria-hidden />
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Content className="tone-dark sheet-in fixed inset-0 z-[75] flex flex-col overflow-y-auto focus:outline-none" aria-describedby={undefined}>
                  <Dialog.Title className="sr-only">{t("menu")}</Dialog.Title>
                  <div className="wrap flex h-16 shrink-0 items-center justify-between">
                    <Wordmark />
                    <Dialog.Close className="-mr-2 flex h-11 w-11 cursor-pointer items-center justify-center text-fg" aria-label={t("close")}>
                      <X className="h-6 w-6" strokeWidth={1.4} aria-hidden />
                    </Dialog.Close>
                  </div>
                  <nav className="wrap flex flex-1 flex-col justify-center py-8" aria-label={t("main")}>
                    {NAV.map((l) => (
                      <Link
                        key={l.href}
                        href={l.href}
                        onClick={() => setOpen(false)}
                        aria-current={pathname === l.href ? "page" : undefined}
                        className="border-b border-rule py-4 font-display text-[2rem] font-medium leading-tight text-fg aria-[current=page]:text-accent"
                      >
                        {t(l.key)}
                      </Link>
                    ))}
                  </nav>
                  <div className="wrap shrink-0 pb-[max(2rem,env(safe-area-inset-bottom))]">
                    <div className="mb-5 flex items-center justify-between text-soft">
                      <span className="text-base">{t("currency")}</span>
                      <CurrencySelect label={t("currency")} />
                    </div>
                    {stay ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          stay.setPanelOpen(true);
                        }}
                        className="flex h-14 w-full cursor-pointer items-center justify-center bg-action text-base font-medium text-on-action"
                      >
                        {t("reserve")}
                      </button>
                    ) : null}
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          )}
        </div>
      </div>
    </header>
  );
}
