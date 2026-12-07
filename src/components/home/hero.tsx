"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** 1枚あたりの表示時間（切り替え間隔）とクロスフェードの長さ */
const HOLD_MS = 7000;
const FADE_S = 1.8;

/**
 * 全画面ヒーロー：写真をゆっくりズームさせながら、クロスフェードで交互に切り替える。スクロールで視差効果。
 * 動きを減らす設定の環境では1枚目を静止表示する。
 */
export function Hero({
  day,
  night,
  eyebrow,
  title,
  lead,
  scrollLabel,
  children,
}: {
  day?: { url: string; alt: string };
  night?: { url: string; alt: string };
  eyebrow: string;
  title: string;
  lead: string;
  scrollLabel: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imageY = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "18%"]);
  const imageScale = useTransform(scrollYProgress, [0, 1], [1.04, reduce ? 1.04 : 1.14]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.55], [1, 0]);
  const contentY = useTransform(scrollYProgress, [0, 0.55], ["0%", reduce ? "0%" : "-12%"]);
  const slides = [day, night].filter((s): s is { url: string; alt: string } => Boolean(s));
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (reduce || slides.length < 2) return;
    const id = window.setInterval(() => setActive((i) => (i + 1) % slides.length), HOLD_MS);
    return () => window.clearInterval(id);
  }, [reduce, slides.length]);

  return (
    <section ref={ref} className="relative h-[100svh] min-h-[640px] w-full overflow-hidden bg-ink-950">
      <motion.div className="absolute inset-0" style={{ y: imageY, scale: imageScale }}>
        {slides.map((slide, i) => {
          const on = i === active;
          return (
            <motion.div
              key={slide.url}
              className="absolute inset-0"
              aria-hidden={!on}
              initial={{ opacity: i === 0 ? 1 : 0, scale: 1 }}
              animate={{ opacity: on ? 1 : 0, scale: on && !reduce ? 1.08 : 1 }}
              transition={{
                opacity: { duration: FADE_S, ease: [0.45, 0, 0.2, 1] },
                // 表示中はゆっくりズーム、非表示になったらフェードアウト後に元の大きさへ戻す
                scale: on ? { duration: HOLD_MS / 1000 + FADE_S, ease: "linear" } : { duration: 0, delay: FADE_S },
              }}
            >
              <Image src={slide.url} alt={slide.alt} fill preload={i === 0} sizes="100vw" quality={85} className="object-cover" />
            </motion.div>
          );
        })}
      </motion.div>
      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/10 to-ink-950" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(0,0,0,0.55)_100%)]" />

      <motion.div
        style={{ opacity: contentOpacity, y: contentY }}
        className="relative z-10 mx-auto flex h-full max-w-7xl flex-col items-center justify-center px-6 pt-16 text-center"
      >
        <motion.p
          className="eyebrow [text-shadow:0_1px_12px_rgba(0,0,0,0.7)]"
          initial={{ opacity: 0, letterSpacing: "0.2em" }}
          animate={{ opacity: 1, letterSpacing: "0.42em" }}
          transition={{ duration: 2, ease: [0.22, 1, 0.36, 1] }}
        >
          {eyebrow}
        </motion.p>
        <motion.h1
          className="mt-7 font-caps text-[3.4rem] font-normal tracking-[0.32em] text-paper [text-shadow:0_2px_32px_rgba(0,0,0,0.55)] sm:text-7xl md:text-8xl md:tracking-[0.4em]"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.6, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {title}
        </motion.h1>
        <motion.p
          className="mt-8 max-w-xl text-balance font-display text-xl font-light italic leading-relaxed text-paper/90 [text-shadow:0_1px_18px_rgba(0,0,0,0.75)] [word-break:auto-phrase] md:text-2xl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.6, delay: 0.7 }}
        >
          {lead}
        </motion.p>
        {children ? (
          <motion.div
            className="mt-14 w-full max-w-5xl"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1.2, delay: 1.1, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        ) : null}
      </motion.div>

      <div className="absolute bottom-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-3 md:flex">
        <span className="font-caps text-[0.6rem] tracking-[0.4em] text-mist">{scrollLabel}</span>
        <span className="relative h-12 w-px overflow-hidden bg-white/15">
          <span className="absolute inset-x-0 top-0 h-1/2 animate-[scrollcue_2.4s_ease-in-out_infinite] bg-amber" />
        </span>
      </div>
    </section>
  );
}
