import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-caps text-[0.72rem] uppercase tracking-[0.28em] transition-all duration-500 ease-[var(--ease-luxe)] disabled:pointer-events-none disabled:opacity-40 cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary: "bg-amber text-ink-950 hover:bg-amber-light shadow-[0_0_0_1px_rgba(212,163,115,0.4),0_10px_40px_-12px_rgba(212,163,115,0.45)]",
        outline: "border border-line-strong text-paper hover:border-amber hover:text-amber bg-transparent",
        ghost: "text-mist hover:text-paper bg-transparent",
        subtle: "bg-ink-750 text-paper hover:bg-ink-700 border border-line",
        danger: "bg-danger/90 text-ink-950 hover:bg-danger",
        link: "text-amber underline-offset-8 hover:underline tracking-[0.2em] px-0 h-auto",
      },
      size: {
        sm: "h-9 px-4",
        md: "h-11 px-6",
        lg: "h-14 px-9 text-[0.78rem]",
        icon: "h-10 w-10 tracking-normal",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
