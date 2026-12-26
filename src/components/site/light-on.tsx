"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 照明が灯るように、暗い状態から写真を表示する。
 * 最初から見えている写真・JavaScriptが動かない環境・動きを減らす設定では、そのまま表示する。
 */
export function LightOn({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.dataset.light = "off";
    const io = new IntersectionObserver(
      ([entry]) => {
        // 一気に下までスクロールして通り過ぎた場合も点灯させる
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
        el.dataset.light = "on";
        io.disconnect();
      },
      { rootMargin: "0px 0px -14% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={cn("light-on overflow-hidden", className)}>
      {children}
    </div>
  );
}
