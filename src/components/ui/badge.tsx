import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const tones = {
  default: "border-line-strong text-mist",
  amber: "border-amber/50 text-amber",
  success: "border-success/40 text-success",
  danger: "border-danger/50 text-danger",
  muted: "border-line text-fog",
} as const;

export function Badge({ className, tone = "default", ...props }: ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 border px-2.5 py-1 text-[0.62rem] uppercase tracking-[0.2em]",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
