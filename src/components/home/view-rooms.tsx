"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Tabs } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ViewRoom = {
  key: string;
  name: string;
  caption: string;
  src: string;
  alt: string;
  /** 写真のなかの山頂の位置（0〜1） */
  summit: [number, number];
};

/** 枠（4:5）のなかで山頂を固定する位置 */
const TARGET = { x: 0.5, y: 0.31 };
const FRAME = 4 / 5;
const PHOTO = 3 / 2;
const INTERVAL = 5200;

/** 山頂が必ず同じ位置に来るように、写真の大きさと位置を決める（枠に対する割合） */
function placement([sx, sy]: [number, number]) {
  const height = Math.max(
    TARGET.y / sy,
    (1 - TARGET.y) / (1 - sy),
    ((TARGET.x / sx) * FRAME) / PHOTO,
    (((1 - TARGET.x) / (1 - sx)) * FRAME) / PHOTO,
  );
  const width = (height * PHOTO) / FRAME;
  return {
    width: `${width * 100}%`,
    height: `${height * 100}%`,
    left: `${(TARGET.x - sx * width) * 100}%`,
    top: `${(TARGET.y - sy * height) * 100}%`,
  };
}

/** 部屋を切り替えても富士の山頂が動かない窓 */
export function ViewRooms({ rooms, title, body }: { rooms: ViewRoom[]; title: string; body: string }) {
  const t = useTranslations("home");
  const [active, setActive] = useState(rooms[0].key);
  // まず表示中の部屋とその次を読み込み、しばらく見ている人には残りも用意する
  const [loaded, setLoaded] = useState<string[]>([rooms[0].key]);
  // 選んだ部屋の写真が届くまでは、直前の写真を見せておく
  const [visible, setVisible] = useState(rooms[0].key);
  const [ready, setReady] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [inView, setInView] = useState(false);
  const [held, setHeld] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(true);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    const next = rooms[(rooms.findIndex((r) => r.key === active) + 1) % rooms.length].key;
    setLoaded((prev) => [...new Set([...prev, active, next])]);
    const id = setTimeout(() => setLoaded(rooms.map((r) => r.key)), 2500);
    return () => clearTimeout(id);
  }, [active, inView, rooms]);

  useEffect(() => {
    if (ready.includes(active)) setVisible(active);
  }, [active, ready]);

  useEffect(() => {
    if (!playing || !inView || held) return;
    const id = setTimeout(() => {
      setActive((key) => rooms[(rooms.findIndex((r) => r.key === key) + 1) % rooms.length].key);
    }, INTERVAL);
    return () => clearTimeout(id);
  }, [playing, inView, held, active, rooms]);

  return (
    <Tabs.Root
      ref={root}
      value={active}
      onValueChange={(key) => {
        setLoaded((prev) => [...new Set([...prev, key])]);
        setActive(key);
      }}
      orientation="vertical"
      className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-8"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className="lg:col-span-5 lg:pr-6">
        <h2 className="h-section">{title}</h2>
        <p className="lead mt-6">{body}</p>
        <Tabs.List aria-label={title} className="mt-9 hidden border-t border-rule lg:block">
          {rooms.map((room) => (
            <Tabs.Trigger
              key={room.key}
              value={room.key}
              onClick={() => setPlaying(false)}
              className="group flex w-full cursor-pointer items-center gap-5 border-b border-rule py-4 text-left transition-colors focus-visible:outline-offset-[-2px]"
            >
              <span aria-hidden className="lamp opacity-0 transition-opacity duration-500 group-data-[state=active]:opacity-100" />
              <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-display text-[1.6rem] font-medium leading-tight text-faint transition-colors duration-500 group-hover:text-fg group-data-[state=active]:text-fg">
                  {room.name}
                </span>
                <span className="text-sm text-faint opacity-0 transition-opacity duration-500 group-data-[state=active]:opacity-100">
                  {room.caption}
                </span>
              </span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </div>

      <div className="lg:col-span-6 lg:col-start-7">
        <div className="relative mx-auto aspect-[4/5] w-full overflow-hidden bg-surface lg:w-[min(100%,calc(84svh*0.8))]">
          {rooms.map((room) => {
            const on = room.key === visible;
            return (
              <Tabs.Content
                key={room.key}
                value={room.key}
                forceMount
                tabIndex={-1}
                inert={room.key !== active}
                className={cn(
                  "absolute inset-0 transition-opacity",
                  // 新しい写真を上に重ねて灯し、直前の写真はその下に残しておく（切り替えの途中で暗くならないように）
                  on ? "z-1 opacity-100 duration-[1100ms] ease-[var(--ease-lamp)]" : "opacity-0 delay-[1100ms] duration-0",
                )}
              >
                {loaded.includes(room.key) ? (
                  <span className="absolute block" style={placement(room.summit)}>
                    <Image
                      src={room.src}
                      alt={room.alt}
                      fill
                      quality={75}
                      sizes="(min-width: 1024px) 80rem, 150vw"
                      onLoad={() => setReady((prev) => (prev.includes(room.key) ? prev : [...prev, room.key]))}
                      className="object-fill"
                    />
                  </span>
                ) : null}
              </Tabs.Content>
            );
          })}
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="absolute bottom-3 right-3 z-2 flex h-11 w-11 cursor-pointer items-center justify-center bg-ink-950/70 text-paper transition-colors hover:bg-ink-950"
            aria-label={playing ? t("viewPause") : t("viewPlay")}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
              {playing ? <path d="M4 2.5h2.6v11H4zM9.4 2.5H12v11H9.4z" /> : <path d="M4.5 2.4 13 8l-8.5 5.6z" />}
            </svg>
          </button>
        </div>
        {/* スマートフォンでは写真の下に部屋名を並べる */}
        <div className="mt-4 grid grid-cols-3 gap-px bg-rule lg:hidden" role="group" aria-label={title}>
          {rooms.map((room) => (
            <button
              key={room.key}
              type="button"
              aria-pressed={room.key === active}
              onClick={() => {
                setPlaying(false);
                setLoaded((prev) => [...new Set([...prev, room.key])]);
                setActive(room.key);
              }}
              className={cn(
                "flex min-h-13 cursor-pointer items-center justify-center px-2 py-2.5 text-center text-sm leading-5 transition-colors",
                room.key === active ? "bg-action text-on-action" : "bg-ground text-soft",
              )}
            >
              {room.name}
            </button>
          ))}
        </div>
      </div>
    </Tabs.Root>
  );
}
