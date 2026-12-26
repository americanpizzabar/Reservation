import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import { getSiteProperty } from "@/lib/properties";

export const dynamic = "force-dynamic";

/** 以前の物件ページのURL。サイトは LUMINA FUJI 専用になったため、日程の指定を引き継いでトップへ移す */
export default async function OldVillaPage({ params, searchParams }: PageProps<"/[locale]/villas/[slug]">) {
  const { locale, slug } = await params;
  const property = await getSiteProperty();
  if (!property || property.slug !== slug) notFound();
  const sp = await searchParams;
  const query = Object.fromEntries(
    ["checkIn", "checkOut", "adults", "children"].flatMap((k) => (typeof sp[k] === "string" ? [[k, sp[k] as string]] : [])),
  );
  redirect({ href: { pathname: "/", query }, locale });
}
