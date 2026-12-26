"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MediaCategory } from "@/db/schema";
import { cn } from "@/lib/utils";

export type GalleryItem = {
  id: string;
  url: string;
  alt: string;
  category: MediaCategory;
  mediaType: "image" | "video";
  width: number;
  height: number;
};

export function Gallery({ items, categories }: { items: GalleryItem[]; categories: { key: MediaCategory; label: string }[] }) {
  const t = useTranslations("gallery");
  const [category, setCategory] = useState<MediaCategory | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => (category ? items.filter((i) => i.category === category) : items), [items, category]);
  const filters = [{ key: null, label: t("all") }, ...categories];

  return (
    <>
      <div className="no-scrollbar -mx-5 flex gap-7 overflow-x-auto border-b border-rule px-5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={t("filter")}>
        {filters.map((f) => (
          <button
            key={f.key ?? "all"}
            type="button"
            aria-pressed={category === f.key}
            onClick={() => setCategory(f.key)}
            className={cn(
              "-mb-px min-h-12 shrink-0 cursor-pointer whitespace-nowrap border-b-2 text-base transition-colors",
              category === f.key ? "border-accent text-fg" : "border-transparent text-faint hover:text-fg",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 並び順のまま左から右へ置き、背の低い列から埋める（写真の縦横比どおりの高さ） */}
      <div className="photo-wall mt-8">
        <ul ref={list}>
          {shown.map((item, i) => (
            <li key={item.id} style={{ gridRow: `span ${Math.round((item.height / item.width) * 34) + 1}` }}>
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="group relative block h-full w-full cursor-zoom-in overflow-hidden bg-surface"
                aria-label={t("enlarge", { name: item.alt })}
              >
                {item.mediaType === "video" ? (
                  <video src={item.url} muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <Image
                    src={item.url}
                    alt={item.alt}
                    fill
                    sizes="(min-width: 1024px) 33vw, 50vw"
                    quality={75}
                    loading={i < 6 ? "eager" : "lazy"}
                    className="object-cover transition-[filter] duration-500 group-hover:brightness-110"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <Lightbox items={shown} index={open} onChange={setOpen} onClosed={(i) => list.current?.querySelectorAll("button")[i]?.focus()} />
    </>
  );
}

function Lightbox({
  items,
  index,
  onChange,
  onClosed,
}: {
  items: GalleryItem[];
  index: number | null;
  onChange: (i: number | null) => void;
  /** 閉じたあと、最後に見ていた写真の番号で呼ばれる */
  onClosed: (last: number) => void;
}) {
  const t = useTranslations("gallery");
  const last = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const item = index == null ? null : items[index];
  const move = useCallback((d: 1 | -1) => index != null && onChange((index + d + items.length) % items.length), [index, items.length, onChange]);

  useEffect(() => {
    if (index == null) return;
    last.current = index;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, move]);

  const arrow = "flex h-12 w-12 cursor-pointer items-center justify-center text-soft transition-colors hover:text-fg";
  return (
    <Dialog.Root open={item != null} onOpenChange={(o) => !o && onChange(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[80] bg-[#050505]" />
        <Dialog.Content
          className="tone-dark fixed inset-0 z-[81] flex flex-col bg-transparent! focus:outline-none"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            // 一覧の、最後に見ていた写真へ戻す
            e.preventDefault();
            onClosed(last.current);
          }}
        >
          <Dialog.Title className="sr-only">{t("title")}</Dialog.Title>
          <div className="flex shrink-0 items-center justify-between px-4 py-2 md:px-6 md:py-4">
            <p className="text-sm tabular-nums text-faint" aria-live="polite">
              {index != null ? t("count", { current: index + 1, total: items.length }) : ""}
            </p>
            <Dialog.Close className={arrow} aria-label={t("close")}>
              <X className="h-6 w-6" strokeWidth={1.4} aria-hidden />
            </Dialog.Close>
          </div>
          {item ? (
            <div
              className="relative min-h-0 flex-1 touch-pan-y"
              onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
              onPointerUp={(e) => {
                const from = start.current;
                start.current = null;
                if (!from) return;
                const dx = e.clientX - from.x;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - from.y) * 1.4) move(dx < 0 ? 1 : -1);
              }}
            >
              {item.mediaType === "video" ? (
                <video key={item.id} src={item.url} controls autoPlay playsInline className="h-full w-full object-contain" />
              ) : (
                <Image key={item.id} src={item.url} alt={item.alt} fill sizes="100vw" quality={85} draggable={false} className="fade-in select-none object-contain" />
              )}
            </div>
          ) : null}
          <div className="flex shrink-0 items-center justify-between gap-4 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-6 md:pb-5">
            <button type="button" onClick={() => move(-1)} className={arrow} aria-label={t("prev")}>
              <ChevronLeft className="h-6 w-6" strokeWidth={1.4} aria-hidden />
            </button>
            <p className="text-center text-[0.95rem] leading-6 text-soft">{item?.alt}</p>
            <button type="button" onClick={() => move(1)} className={arrow} aria-label={t("next")}>
              <ChevronRight className="h-6 w-6" strokeWidth={1.4} aria-hidden />
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
