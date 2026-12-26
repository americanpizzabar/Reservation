"use client";

import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { VariantProps } from "class-variance-authority";
import { useStay } from "./stay-context";

/** 予約パネルを開くボタン（公開中の物件がない場合・予約手続き中は表示しない） */
export function ReserveButton({
  children,
  className,
  variant,
  size,
}: { children: ReactNode; className?: string } & VariantProps<typeof buttonVariants>) {
  const ctx = useStay();
  if (!ctx || ctx.hidden) return null;
  return (
    <button type="button" onClick={() => ctx.setPanelOpen(true)} className={buttonVariants({ variant, size, className })}>
      {children}
    </button>
  );
}
