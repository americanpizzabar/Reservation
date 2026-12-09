import { localePrefix, routing } from "@/i18n/routing";

/** 言語別URL（既定の英語はプレフィックスなし、日本語は /ja） */
export function localizedPath(path: string, locale: string): string {
  const prefix = localePrefix(locale);
  if (!prefix) return path;
  return path === "/" ? prefix : `${prefix}${path}`;
}

export function localeAlternates(path: string, locale: string) {
  const languages: Record<string, string> = Object.fromEntries(routing.locales.map((l) => [l, localizedPath(path, l)]));
  return {
    canonical: localizedPath(path, locale),
    languages: { ...languages, "x-default": localizedPath(path, routing.defaultLocale) },
  };
}

/** JSON-LD を安全に埋め込む（</script> 終端対策） */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
