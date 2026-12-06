/** 言語別URL（日本語はプレフィックスなし、英語は /en） */
export function localizedPath(path: string, locale: string): string {
  if (locale === "ja") return path;
  return path === "/" ? "/en" : `/en${path}`;
}

export function localeAlternates(path: string, locale: string) {
  return {
    canonical: localizedPath(path, locale),
    languages: { ja: localizedPath(path, "ja"), en: localizedPath(path, "en"), "x-default": localizedPath(path, "ja") },
  };
}

/** JSON-LD を安全に埋め込む（</script> 終端対策） */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
