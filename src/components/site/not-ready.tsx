import { getTranslations } from "next-intl/server";
import { PageTitle } from "./page-title";

/** 公開中の物件がまだないとき（本番の初期設定中）の案内 */
export async function NotReady() {
  const t = await getTranslations("notReady");
  return (
    <main className="tone-dark min-h-[80svh] pb-24">
      <PageTitle title={t("title")} lead={t("body")} />
    </main>
  );
}
