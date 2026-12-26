import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 下層ページの見出し（ヘッダーの高さぶんの余白を含む） */
export function PageTitle({ title, lead, children, className }: { title: string; lead?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("wrap pt-[calc(var(--banner-h,0px)+8rem)] lg:pt-[calc(var(--banner-h,0px)+11rem)]", className)}>
      <h1 className="h-display max-w-[14em]">{title}</h1>
      {lead ? <p className="lead mt-6">{lead}</p> : null}
      {children}
    </div>
  );
}
