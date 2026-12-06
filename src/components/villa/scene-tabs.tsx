"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type SceneContent = {
  key: "stay" | "studio" | "showroom";
  label: string;
  lead: string;
  body: string;
  image: string;
  cta: { label: string; href: string; kind: "book" | "inquire" };
};

export function SceneTabs({ scenes, initial }: { scenes: SceneContent[]; initial?: string }) {
  const [active, setActive] = useState(scenes.find((s) => s.key === initial)?.key ?? scenes[0]?.key);
  const current = scenes.find((s) => s.key === active) ?? scenes[0];
  if (!current) return null;
  return (
    <div>
      <div className="grid grid-cols-3 border-b border-line" role="tablist">
        {scenes.map((s, i) => (
          <button
            key={s.key}
            role="tab"
            aria-selected={active === s.key}
            onClick={() => setActive(s.key)}
            className={cn(
              "relative cursor-pointer px-2 pb-4 pt-2 text-left transition-colors",
              active === s.key ? "text-paper" : "text-fog hover:text-mist",
            )}
          >
            <span className="block font-caps text-[0.6rem] tracking-[0.35em] text-amber/80">0{i + 1}</span>
            <span className="mt-2 block text-xs tracking-[0.08em] sm:text-sm md:text-base">{s.label}</span>
            {active === s.key ? <motion.span layoutId="scene-tab" className="absolute inset-x-0 -bottom-px h-px bg-amber" /> : null}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={current.key}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 grid gap-10 md:grid-cols-2 md:items-center"
          role="tabpanel"
        >
          <div className="relative aspect-[4/3] overflow-hidden bg-ink-850">
            <Image src={current.image} alt={current.label} fill sizes="(min-width: 768px) 40vw, 100vw" className="object-cover" />
          </div>
          <div>
            <h3 className="display text-3xl text-paper">{current.label}</h3>
            <p className="mt-3 font-display text-lg italic text-amber/90">{current.lead}</p>
            <p className="prose-luxe mt-6 whitespace-pre-line">{current.body}</p>
            <Link
              href={current.cta.href}
              className={buttonVariants({ variant: current.cta.kind === "book" ? "primary" : "outline", className: "mt-8" })}
            >
              {current.cta.label}
            </Link>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
