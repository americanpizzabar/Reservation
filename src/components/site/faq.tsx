import { useTranslations } from "next-intl";
import type { FaqItem } from "@/content/faq";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const LINKS = { location: "/location", guide: "/guide#cancellation", contact: "/contact" } as const;

/** よくある質問（開閉は details 要素で行い、JavaScript がなくても読める） */
export function Faq({ items, className }: { items: FaqItem[]; className?: string }) {
  const t = useTranslations("faq");
  return (
    <div className={cn("border-t border-rule", className)}>
      {items.map((item) => (
        <details key={item.id} className="group border-b border-rule">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[1.05rem] font-medium leading-7 text-fg [&::-webkit-details-marker]:hidden">
            {item.q}
            <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-accent transition-transform duration-300 group-open:rotate-45" aria-hidden>
              <path d="M8 1.5v13M1.5 8h13" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </summary>
          <div className="pb-7 pr-10">
            <p className="body max-w-[40em]">{item.a}</p>
            {item.link ? (
              <p className="mt-3">
                <Link href={LINKS[item.link]} className="text-link text-[0.95rem]">
                  {t(`link_${item.link}`)}
                </Link>
              </p>
            ) : null}
          </div>
        </details>
      ))}
    </div>
  );
}
