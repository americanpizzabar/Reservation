import { getTranslations } from "next-intl/server";

export async function DemoBanner() {
  const t = await getTranslations("demo");
  return (
    <div className="fixed inset-x-0 top-0 z-50 flex h-8 items-center justify-center bg-amber px-4 text-center text-[0.68rem] font-medium tracking-wide text-ink-950">
      <span className="truncate">{t("banner")}</span>
    </div>
  );
}
