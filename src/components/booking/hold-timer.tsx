"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function HoldTimer({ expiresAt, label, onExpire }: { expiresAt: string; label: string; onExpire: () => void }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Date.parse(expiresAt) - Date.now()));
  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, Date.parse(expiresAt) - Date.now());
      setRemaining(left);
      if (left <= 0) onExpire();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt, onExpire]);
  const minutes = Math.floor(remaining / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  return (
    <div className={cn("flex items-center justify-between border px-4 py-3 text-sm", remaining < 120_000 ? "border-danger/50 text-danger" : "border-amber/40 text-amber")}>
      <span className="text-xs tracking-[0.12em]">{label}</span>
      <span className="font-caps text-lg tabular-nums tracking-[0.2em]" aria-live="off">
        {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
      </span>
    </div>
  );
}
