import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="flex min-h-[80vh] flex-col items-center justify-center px-6 pt-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="display mt-6 text-5xl">{t("title")}</h1>
      <p className="mt-6 max-w-md text-mist">{t("body")}</p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-12" })}>
        {t("home")}
      </Link>
    </main>
  );
}
