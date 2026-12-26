import { getTranslations } from "next-intl/server";

/** 画面のいちばん上の帯：料金と空室が本物ではないあいだ、そのことを常に示す（デモ／予約の受付前） */
export async function StageBanner({ stage }: { stage: "demo" | "preparing" }) {
  const t = await getTranslations(stage);
  return (
    <aside aria-label={t("bannerShort")} className="fixed inset-x-0 top-0 z-50 flex h-8 items-center justify-center gap-2.5 border-b border-line bg-ink-850 px-4 text-[0.75rem] text-paper">
      <span className="lamp" aria-hidden />
      <span className="hidden sm:inline">{t("banner")}</span>
      <span className="sm:hidden">{t("bannerShort")}</span>
    </aside>
  );
}
