"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ROOMS } from "@/content/house";
import { pick } from "@/content/site";
import { cn } from "@/lib/utils";
import { PlanDrawing } from "./plan-drawing";

const floorOf = (id: string) => ROOMS.find((r) => r.id === id)?.floor ?? 2;

/** 読んでいる部屋を示す間取り図。部屋名または図を押すと、その部屋の説明へ移動する */
export function PlanNav() {
  const t = useTranslations("house");
  const locale = useLocale();
  const [active, setActive] = useState(ROOMS[0].id);
  const [floor, setFloor] = useState<1 | 2>(ROOMS[0].floor);
  // 押した部屋へ移動しているあいだは、途中で通り過ぎる部屋に切り替えない
  const jumping = useRef<number | null>(null);
  // 読んでいる部屋が変わったときだけ階を合わせる（手で選んだ階が、少し動かしただけで戻らないように）
  const reading = useRef(ROOMS[0].id);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        if (jumping.current != null) return;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = (e.target as HTMLElement).dataset.room!;
          if (id === reading.current) continue;
          reading.current = id;
          setActive(id);
          setFloor(floorOf(id));
        }
      },
      { rootMargin: "-42% 0px -55% 0px" },
    );
    document.querySelectorAll<HTMLElement>("[data-room]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  function go(id: string) {
    reading.current = id;
    setActive(id);
    setFloor(floorOf(id));
    if (jumping.current != null) window.clearTimeout(jumping.current);
    jumping.current = window.setTimeout(() => (jumping.current = null), 1100);
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }

  return (
    <div>
      <div className="flex border-b border-rule" role="group" aria-label={t("floors")}>
        {([2, 1] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={floor === f}
            onClick={() => setFloor(f)}
            className={cn(
              "-mb-px flex-1 cursor-pointer border-b-2 py-3 text-base transition-colors",
              floor === f ? "border-accent text-fg" : "border-transparent text-faint hover:text-fg",
            )}
          >
            {t(`floor${f}`)}
          </button>
        ))}
      </div>
      <PlanDrawing floor={floor} locale={locale} active={active} onSelect={go} fujiLabel={t("fujiSide")} className="mt-7" />
      <ul className="mt-6 flex flex-wrap gap-2">
        {ROOMS.filter((r) => r.floor === floor).map((r) => (
          <li key={r.id}>
            <button
              type="button"
              aria-current={r.id === active ? "true" : undefined}
              onClick={() => go(r.id)}
              className={cn(
                "min-h-11 cursor-pointer border px-3.5 text-sm transition-colors",
                r.id === active ? "border-action bg-action text-on-action" : "border-rule-strong text-soft hover:border-accent hover:text-accent",
              )}
            >
              {pick(r.name, locale)}
            </button>
          </li>
        ))}
      </ul>
      <p className="label mt-5">{t("planNote")}</p>
    </div>
  );
}
