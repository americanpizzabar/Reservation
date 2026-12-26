"use client";

import { Minus, Plus } from "lucide-react";

const btn =
  "flex h-11 w-11 cursor-pointer items-center justify-center border border-rule-strong text-soft transition-colors hover:border-accent hover:text-accent disabled:cursor-default disabled:opacity-35 disabled:hover:border-rule-strong disabled:hover:text-soft";

export function Stepper({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div>
        <p className="text-base text-fg">{label}</p>
        {hint ? <p className="text-sm text-faint">{hint}</p> : null}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} className={btn} aria-label={`${label} −1`}>
          <Minus className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        </button>
        <span className="w-6 text-center text-base tabular-nums text-fg" aria-live="polite">
          {value}
        </span>
        <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} className={btn} aria-label={`${label} +1`}>
          <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}
