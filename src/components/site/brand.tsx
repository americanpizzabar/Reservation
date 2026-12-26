import { cn } from "@/lib/utils";

/** 玄関サインの紋章（円と富士の稜線）。線の色は文字色に従う */
export function Emblem({ className, strokeWidth = 3.2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="-2 0 104 100" fill="none" stroke="currentColor" strokeWidth={strokeWidth} className={className} aria-hidden>
      <circle cx="50" cy="50" r="46" />
      <path d="M0 79C10 75 20 66 30.5 52C34 47 37 41.5 39.7 36H60.3C63 41.5 66 47 69.5 52C80 66 90 75 100 79" strokeLinejoin="round" />
    </svg>
  );
}

/** 横組みロゴ（紋章＋LUMINA FUJI） */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-3 text-gold", className)}>
      <Emblem className="h-7 w-7 md:h-8 md:w-8" />
      <span className="whitespace-nowrap font-caps text-[0.98rem] leading-none tracking-[0.12em] md:text-lg">LUMINA FUJI</span>
    </span>
  );
}
