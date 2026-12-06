"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export type GalleryItem = { id: string; url: string; alt: string; category: string; mediaType: "image" | "video" };

export function Gallery({
  items,
  categories,
  labels,
}: {
  items: GalleryItem[];
  categories: { key: string; label: string }[];
  labels: { all: string; close: string; prev: string; next: string };
}) {
  const [active, setActive] = useState("all");
  const [index, setIndex] = useState<number | null>(null);
  const available = categories.filter((c) => items.some((i) => i.category === c.key));
  const filtered = useMemo(() => (active === "all" ? items : items.filter((i) => i.category === active)), [active, items]);

  const step = useCallback(
    (dir: 1 | -1) => setIndex((i) => (i == null ? i : (i + dir + filtered.length) % filtered.length)),
    [filtered.length],
  );

  useEffect(() => {
    if (index == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, step]);

  const current = index != null ? filtered[index] : null;

  return (
    <div>
      <div className="no-scrollbar -mx-5 flex gap-1 overflow-x-auto px-5 md:mx-0 md:px-0" role="tablist">
        {[{ key: "all", label: labels.all }, ...available].map((c) => (
          <button
            key={c.key}
            role="tab"
            aria-selected={active === c.key}
            onClick={() => setActive(c.key)}
            className={cn(
              "relative shrink-0 cursor-pointer px-4 py-3 text-xs tracking-[0.16em] transition-colors",
              active === c.key ? "text-paper" : "text-fog hover:text-mist",
            )}
          >
            {c.label}
            {active === c.key ? (
              <motion.span layoutId="gallery-tab" className="absolute inset-x-4 bottom-0 h-px bg-amber" />
            ) : null}
          </button>
        ))}
      </div>
      <motion.div layout className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
        <AnimatePresence mode="popLayout">
          {filtered.map((item, i) => (
            <motion.button
              layout
              key={item.id}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              onClick={() => setIndex(i)}
              className={cn(
                "group relative cursor-zoom-in overflow-hidden bg-ink-850",
                i === 0 && filtered.length > 2 ? "col-span-2 aspect-[4/3] md:row-span-2 md:aspect-auto" : "aspect-[4/3]",
              )}
              aria-label={item.alt}
            >
              {item.mediaType === "video" ? (
                <video src={item.url} muted loop playsInline autoPlay className="h-full w-full object-cover" />
              ) : (
                <Image
                  src={item.url}
                  alt={item.alt}
                  fill
                  sizes={i === 0 ? "(min-width: 1024px) 50vw, 100vw" : "(min-width: 1024px) 25vw, 50vw"}
                  className="object-cover transition-transform duration-[1.6s] ease-[var(--ease-luxe)] group-hover:scale-105"
                />
              )}
              <span className="absolute inset-0 bg-ink-950/0 transition-colors duration-500 group-hover:bg-ink-950/20" />
            </motion.button>
          ))}
        </AnimatePresence>
      </motion.div>

      <Dialog.Root open={index != null} onOpenChange={(open) => !open && setIndex(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-ink-950/95 backdrop-blur-sm" />
          <Dialog.Content className="fixed inset-0 z-[61] flex items-center justify-center p-4 focus:outline-none md:p-12">
            <Dialog.Title className="sr-only">{current?.alt ?? ""}</Dialog.Title>
            <Dialog.Description className="sr-only">{current?.alt ?? ""}</Dialog.Description>
            {current ? (
              <figure className="relative h-full w-full">
                {current.mediaType === "video" ? (
                  <video src={current.url} controls autoPlay className="h-full w-full object-contain" />
                ) : (
                  <Image src={current.url} alt={current.alt} fill sizes="100vw" className="object-contain" quality={85} />
                )}
                <figcaption className="absolute inset-x-0 -bottom-1 text-center text-xs tracking-wider text-mist md:-bottom-8">
                  {current.alt} · {index! + 1} / {filtered.length}
                </figcaption>
              </figure>
            ) : null}
            <Dialog.Close className="absolute right-4 top-4 cursor-pointer p-2 text-mist hover:text-paper" aria-label={labels.close}>
              <X className="h-6 w-6" strokeWidth={1.25} />
            </Dialog.Close>
            {filtered.length > 1 ? (
              <>
                <button
                  onClick={() => step(-1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer p-3 text-mist hover:text-paper md:left-6"
                  aria-label={labels.prev}
                >
                  <ChevronLeft className="h-8 w-8" strokeWidth={1} />
                </button>
                <button
                  onClick={() => step(1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-3 text-mist hover:text-paper md:right-6"
                  aria-label={labels.next}
                >
                  <ChevronRight className="h-8 w-8" strokeWidth={1} />
                </button>
              </>
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
