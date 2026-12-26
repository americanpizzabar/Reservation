import { getTranslations } from "next-intl/server";

/** デモ環境の表示（料金・予約がサンプルであることを常に示す） */
export async function DemoBanner() {
  const t = await getTranslations("demo");
  return (
    <aside aria-label={t("bannerShort")} className="fixed inset-x-0 top-0 z-50 flex h-8 items-center justify-center gap-2.5 border-b border-line bg-ink-850 px-4 text-[0.75rem] text-paper">
      <span className="lamp" aria-hidden />
      <span className="hidden sm:inline">{t("banner")}</span>
      <span className="sm:hidden">{t("bannerShort")}</span>
    </aside>
  );
}
