import { useTranslations } from "next-intl";
import type { Property } from "@/db/schema";
import { cn } from "@/lib/utils";

/** 周辺の地図。正確な場所は予約確定後に案内するため、エリアがわかる縮尺で表示する */
export function AreaMap({ property, locale, className }: { property: Property; locale: string; className?: string }) {
  const t = useTranslations("location");
  if (property.latitude == null || property.longitude == null) return null;
  const at = `${property.latitude},${property.longitude}`;
  return (
    <figure className={cn("flex flex-col", className)}>
      <div className="min-h-0 flex-1 border border-rule bg-surface">
        <iframe
          title={t("mapTitle")}
          src={`https://www.google.com/maps?q=${at}&z=12&hl=${locale}&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full"
        />
      </div>
      <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm leading-6 text-faint">
        <span>{t("mapNote")}</span>
        <a href={`https://www.google.com/maps/search/?api=1&query=${at}`} target="_blank" rel="noreferrer" className="text-link">
          {t("mapLink")}
        </a>
      </figcaption>
    </figure>
  );
}
