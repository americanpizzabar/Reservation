import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const tones = {
  default: "border-rule-strong text-soft",
  amber: "border-accent text-accent",
  success: "border-success/60 text-success",
  danger: "border-alert text-alert",
  muted: "border-rule text-faint",
} as const;

export function Badge({ className, tone = "default", ...props }: ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1 border px-3 py-1 text-sm", tones[tone], className)} {...props} />;
}
