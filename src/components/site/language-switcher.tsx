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
        aria-label={`${t("language")}: ${current.native}, ${current.short}`}
        className={cn(
          "group flex h-11 cursor-pointer items-center gap-2 text-sm text-soft transition-colors hover:text-fg data-[state=open]:text-fg",
          pending && "opacity-60",
          className,
        )}
      >
        <Globe className="h-[1.1rem] w-[1.1rem] shrink-0" strokeWidth={1.4} aria-hidden />
        <span className="hidden sm:inline">{current.native}</span>
        <span className="sm:hidden">{current.short}</span>
        <ChevronDown
          className="h-3.5 w-3.5 shrink-0 transition-transform duration-300 group-data-[state=open]:rotate-180"
          strokeWidth={1.5}
          aria-hidden
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          className="menu-in z-[80] min-w-52 border border-line-strong bg-ink-850 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]"
        >
          <DropdownMenu.Label className="px-3 pb-1.5 pt-2 text-sm text-mist">{t("language")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={locale} onValueChange={switchTo}>
            {routing.locales.map((l) => (
              <DropdownMenu.RadioItem
                key={l}
                value={l}
                lang={l}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-8 px-3 py-3 text-base text-paper outline-none transition-colors",
                  "data-[highlighted]:bg-white/8 data-[state=checked]:text-amber",
                )}
              >
                <span>{LOCALE_LABELS[l].native}</span>
                <DropdownMenu.ItemIndicator>
                  <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
