"use client";

import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className={cn("flex items-center gap-2 font-caps text-[0.68rem] tracking-[0.2em]", pending && "opacity-60", className)}>
      {routing.locales.map((l, i) => (
        <span key={l} className="flex items-center gap-2">
          {i > 0 ? <span className="text-ink-600">/</span> : null}
          <button
            type="button"
            onClick={() => {
              const query = searchParams.toString();
              startTransition(() => router.replace(`${pathname}${query ? `?${query}` : ""}`, { locale: l, scroll: false }));
            }}
            aria-current={l === locale ? "true" : undefined}
            className={cn("cursor-pointer uppercase transition-colors", l === locale ? "text-amber" : "text-mist hover:text-paper")}
          >
            {l === "ja" ? "JP" : "EN"}
          </button>
        </span>
      ))}
    </div>
  );
}
