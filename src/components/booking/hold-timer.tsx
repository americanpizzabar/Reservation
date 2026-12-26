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
    <div className={cn("flex items-center justify-between gap-4 border px-5 py-3.5", remaining < 120_000 ? "border-alert text-alert" : "border-rule text-soft")}>
      <span className="text-[0.95rem]">{label}</span>
      <span className="text-xl font-medium tabular-nums text-fg" role="timer" aria-live="off">
        {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
      </span>
    </div>
  );
}
