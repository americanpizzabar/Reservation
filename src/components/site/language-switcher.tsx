"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_LABELS, routing, type AppLocale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * 言語メニュー（ヘッダー右上・全画面幅で表示）。
 * 現在のページのまま言語だけを切り替える（クエリ＝選択中の日程・人数も引き継ぐ）。
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations("nav");
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const current = LOCALE_LABELS[locale] ?? LOCALE_LABELS[routing.defaultLocale];

  function switchTo(next: string) {
    if (next === locale || !routing.locales.includes(next as AppLocale)) return;
    const query = window.location.search;
    startTransition(() => router.replace(`${pathname}${query}`, { locale: next as AppLocale, scroll: false }));
  }

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        aria-label={`${t("language")}: ${current.native}`}
        className={cn(
          "group flex h-9 cursor-pointer items-center gap-1.5 font-caps text-[0.68rem] tracking-[0.2em] text-mist transition-colors",
          "hover:text-paper focus-visible:text-paper focus-visible:outline-none data-[state=open]:text-paper",
          pending && "opacity-60",
          className,
        )}
      >
        <Globe className="h-4 w-4 shrink-0" strokeWidth={1.25} aria-hidden />
        <span className="hidden sm:inline">{current.native}</span>
        <span className="sm:hidden">{current.short}</span>
        <ChevronDown
          className="h-3 w-3 shrink-0 transition-transform duration-300 group-data-[state=open]:rotate-180"
          strokeWidth={1.5}
          aria-hidden
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          className="z-50 min-w-48 border border-line bg-ink-900/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl menu-in"
        >
          <DropdownMenu.Label className="px-3 pb-2 pt-2 font-caps text-[0.58rem] tracking-[0.32em] text-fog">{t("language")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={locale} onValueChange={switchTo}>
            {routing.locales.map((l) => (
              <DropdownMenu.RadioItem
                key={l}
                value={l}
                lang={l}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-8 px-3 py-2.5 text-sm text-mist outline-none transition-colors",
                  "data-[highlighted]:bg-white/6 data-[highlighted]:text-paper data-[state=checked]:text-amber",
                )}
              >
                <span>{LOCALE_LABELS[l].native}</span>
                <DropdownMenu.ItemIndicator>
                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
