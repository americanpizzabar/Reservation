import { getTranslations } from "next-intl/server";
import { Emblem } from "@/components/site/brand";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="tone-dark flex min-h-[86svh] flex-col items-center justify-center px-6 pb-16 pt-32 text-center">
      <Emblem className="h-20 w-20 text-gold" strokeWidth={2} />
      <h1 className="h-section mt-9">{t("title")}</h1>
      <p className="lead mt-5">{t("body")}</p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-10" })}>
        {t("home")}
      </Link>
    </main>
  );
}
