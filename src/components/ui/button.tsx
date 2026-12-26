import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const styles = cva(
  "inline-flex cursor-pointer select-none items-center justify-center gap-2.5 whitespace-nowrap text-center font-medium transition-colors duration-300 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-action text-on-action hover:bg-action-hover",
        outline: "border border-rule-strong text-fg hover:border-accent hover:text-accent",
        ghost: "text-soft hover:text-fg",
      },
      size: {
        sm: "h-10 px-4 text-sm",
        md: "h-12 px-6 text-[0.95rem]",
        lg: "h-14 px-8 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

/** 追加の className が既定の指定（表示・高さ・余白など）より必ず優先されるよう、重複を整理して返す */
export function buttonVariants(props?: Parameters<typeof styles>[0]) {
  return cn(styles(props));
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={buttonVariants({ variant, size, className })} {...props} />;
}
