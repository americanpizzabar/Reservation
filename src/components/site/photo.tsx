import Image from "next/image";
import { photo, type PhotoKey } from "@/content/photos";
import { cn } from "@/lib/utils";
import { LightOn } from "./light-on";

/** 台帳の写真を枠いっぱいに表示する（既定では画面に入ったときに灯る） */
export function Photo({
  name,
  locale,
  sizes,
  className,
  imageClassName,
  preload = false,
  light = true,
  quality = 75,
}: {
  name: PhotoKey;
  locale: string;
  sizes: string;
  /** 縦横比（aspect-*）や高さを指定する */
  className?: string;
  imageClassName?: string;
  preload?: boolean;
  light?: boolean;
  quality?: 75 | 85;
}) {
  const p = photo(name, locale);
  const image = (
    <Image src={p.src} alt={p.alt} fill sizes={sizes} preload={preload} quality={quality} className={cn("object-cover", imageClassName)} />
  );
  if (!light) return <div className={cn("relative overflow-hidden", className)}>{image}</div>;
  return <LightOn className={className}>{image}</LightOn>;
}
