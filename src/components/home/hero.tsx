import Image from "next/image";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { HeroBar } from "@/components/reserve/hero-bar";
import { Price } from "@/components/site/currency";
import { photoUrl } from "@/content/photos";

/** 写真のなかの富士の稜線（hero-diamond-fuji.jpg を 1350×1066 とした座標） */
const RIDGE =
  "M150 592.5C155.0 590.8 170.0 585.7 180 582.0C190.0 578.3 200.0 574.5 210 570.5C220.0 566.5 230.0 562.3 240 557.8C250.0 553.2 260.0 548.0 270 543.0C280.0 538.0 290.0 532.7 300 528.0C310.0 523.3 320.0 519.3 330 515.0C340.0 510.7 350.0 506.5 360 502.0C370.0 497.5 380.0 492.9 390 487.8C400.0 482.6 410.0 477.1 420 471.3C430.0 465.4 440.0 458.6 450 452.5C460.0 446.4 470.0 439.9 480 434.5C490.0 429.1 500.0 423.8 510 420.3C520.0 416.8 530.0 415.9 540 413.5C550.0 411.1 560.0 407.8 570 406.0C580.0 404.2 590.0 402.9 600 402.5C610.0 402.1 620.0 403.0 630 403.8C640.0 404.5 650.0 406.5 660 407.0C670.0 407.5 680.0 406.8 690 407.0C700.0 407.2 710.0 407.5 720 408.0C730.0 408.5 740.0 409.0 750 410.0C760.0 411.0 770.0 411.5 780 414.3C790.0 417.0 800.0 422.3 810 426.3C820.0 430.2 830.0 433.0 840 437.8C850.0 442.5 860.0 449.2 870 454.8C880.0 460.3 890.0 465.6 900 471.3C910.0 476.9 920.0 482.9 930 488.8C940.0 494.6 950.0 500.9 960 506.5C970.0 512.1 980.0 517.0 990 522.3C1000.0 527.5 1010.0 532.6 1020 538.0C1030.0 543.4 1040.0 549.2 1050 554.5C1060.0 559.8 1070.0 564.8 1080 569.8C1090.0 574.7 1100.0 579.3 1110 584.0C1120.0 588.7 1130.0 593.4 1140 598.0C1150.0 602.6 1160.0 607.5 1170 611.5C1180.0 615.5 1195.0 620.5 1200 622.3";

const rise = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

/**
 * トップの主役。初期設定のダイヤモンド富士では、玄関サインの紋章（稜線と円）を写真の上に描く。
 * 管理画面で別の写真に差し替えた場合は、線画なしでその写真を全面に表示する。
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
                {/* 稜線は両端を、円は社名に重なる下側を、写真に溶け込ませる */}
                <linearGradient id="hero-ridge" gradientUnits="userSpaceOnUse" x1="150" y1="0" x2="1200" y2="0">
                  <stop offset="0" stopColor="#f0dcb4" stopOpacity="0" />
                  <stop offset="0.16" stopColor="#f0dcb4" />
                  <stop offset="0.84" stopColor="#f0dcb4" />
                  <stop offset="1" stopColor="#f0dcb4" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="hero-ring" gradientUnits="userSpaceOnUse" x1="0" y1="448" x2="0" y2="648">
                  <stop offset="0.3" stopColor="#f0dcb4" />
                  <stop offset="1" stopColor="#f0dcb4" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="hero-ring-sm" gradientUnits="userSpaceOnUse" x1="0" y1="410" x2="0" y2="525">
                  <stop offset="0.1" stopColor="#f0dcb4" />
                  <stop offset="1" stopColor="#f0dcb4" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path className="hero-line" pathLength={1} d={RIDGE} stroke="url(#hero-ridge)" />
              {/* スマートフォンと縦の短い画面では、社名に届かない小さい円にする */}
              <circle className="hero-line hero-line--ring hero-ring-lg" pathLength={1} cx="675" cy="448" r="215" stroke="url(#hero-ring)" />
              <circle className="hero-line hero-line--ring hero-ring-sm" pathLength={1} cx="675" cy="443" r="190" stroke="url(#hero-ring-sm)" />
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
