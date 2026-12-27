import Image from "next/image";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { HeroBar } from "@/components/reserve/hero-bar";
import { Price } from "@/components/site/currency";
import { photoUrl } from "@/content/photos";

const rise = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

/**
 * トップの主役。初期設定のダイヤモンド富士では、山頂を囲む金の円を写真の上に描く。
 * 管理画面で別の写真に差し替えた場合は、円なしでその写真を全面に表示する。
 */
export function Hero({
  image,
  locale,
  lowestPrice,
  freeDays,
}: {
  image: { url: string; alt: string };
  locale: string;
  lowestPrice: number | null;
  freeDays: number | null;
}) {
  const t = useTranslations("home");
  const signature = image.url === photoUrl("diamond-fuji");
  return (
    <section className="hero">
      <div className="hero-drift absolute inset-0">
        {signature ? (
          <div className="hero-frame">
            <Image
              src="/photos/lumina-fuji/hero-diamond-fuji.jpg"
              alt={image.alt}
              fill
              loading="eager"
              fetchPriority="high"
              quality={85}
              sizes="(max-aspect-ratio: 1/1) 65vh, 100vw"
              className="object-cover"
            />
            <svg viewBox="0 0 1350 1066" className="absolute inset-0 h-full w-full" aria-hidden>
              <defs>
                {/* 社名に重なる下側を、写真に溶け込ませる */}
                <linearGradient id="hero-ring" gradientUnits="userSpaceOnUse" x1="0" y1="448" x2="0" y2="648">
                  <stop offset="0.3" stopColor="#f0dcb4" />
                  <stop offset="1" stopColor="#f0dcb4" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="hero-ring-sm" gradientUnits="userSpaceOnUse" x1="0" y1="410" x2="0" y2="525">
                  <stop offset="0.1" stopColor="#f0dcb4" />
                  <stop offset="1" stopColor="#f0dcb4" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* スマートフォンと縦の短い画面では、社名に届かない小さい円にする */}
              <circle className="hero-line hero-ring-lg" pathLength={1} cx="675" cy="448" r="215" stroke="url(#hero-ring)" />
              <circle className="hero-line hero-ring-sm" pathLength={1} cx="675" cy="443" r="190" stroke="url(#hero-ring-sm)" />
            </svg>
          </div>
        ) : (
          <Image src={image.url} alt={image.alt} fill preload quality={85} sizes="100vw" className="object-cover" />
        )}
      </div>
      <div className="hero-shade" aria-hidden />

      <div className="wrap relative z-10 flex h-full flex-col items-center justify-end pb-7 text-center max-md:[@media(max-height:760px)]:pb-5 md:pb-10">
        <h1
          className="hero-rise pl-[0.09em] font-caps text-[clamp(2.35rem,6.2vw,5.6rem)] leading-none tracking-[0.09em] text-[#f3dfb8] [text-shadow:0_2px_34px_rgb(0_0_0/0.6)]"
          style={rise(0.7)}
        >
          LUMINA FUJI
        </h1>
        <p
          className="hero-rise mt-4 pl-[0.42em] text-[0.7rem] font-medium tracking-[0.42em] text-[#f3dfb8] [text-shadow:0_1px_14px_rgb(0_0_0/0.7)] md:mt-5 md:text-[0.82rem]"
          style={rise(0.85)}
        >
          RESIDENCE YAMANAKAKO
        </p>
        <p
          className="hero-rise mt-6 max-w-[34em] text-balance text-[1.05rem] leading-7 [word-break:auto-phrase] max-md:[@media(max-height:760px)]:mt-4 text-paper [text-shadow:0_1px_18px_rgb(0_0_0/0.8)] md:mt-7 md:text-lg"
          style={rise(1)}
        >
          {t("heroLead")}
        </p>
        <div className="hero-rise mt-7 w-full max-w-[58rem] max-md:[@media(max-height:760px)]:mt-5 md:mt-9" style={rise(1.15)}>
          <HeroBar />
          <p className="mt-4 text-sm leading-6 text-paper/85 max-md:[@media(max-height:760px)]:mt-3">
            {lowestPrice != null
              ? t.rich("heroPrice", { price: () => <Price amount={lowestPrice} locale={locale} inline approxClassName="text-paper/70" /> })
              : null}
            {freeDays != null ? <span className="block max-md:[@media(max-height:760px)]:hidden md:inline md:before:mx-3 md:before:content-['·']">{t("heroCancel", { days: freeDays })}</span> : null}
          </p>
        </div>
      </div>
    </section>
  );
}
