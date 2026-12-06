import { Cinzel, Cormorant_Garamond, Inter, Noto_Sans_JP, Noto_Serif_JP } from "next/font/google";

export const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-cinzel", display: "swap" });
export const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});
export const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
export const notoSansJP = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-noto-sans-jp",
  display: "swap",
  preload: false,
});
export const notoSerifJP = Noto_Serif_JP({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  variable: "--font-noto-serif-jp",
  display: "swap",
  preload: false,
});

export const fontVariables = [cinzel, cormorant, inter, notoSansJP, notoSerifJP].map((f) => f.variable).join(" ");
