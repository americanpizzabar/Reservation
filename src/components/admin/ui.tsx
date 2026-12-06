import type { ReactNode } from "react";
import type { BookingStatus, PaymentStatus } from "@/db/schema";
import { cn } from "@/lib/utils";

export const th = "px-3 py-2.5 text-left text-[0.65rem] font-normal uppercase tracking-[0.16em] text-fog whitespace-nowrap";
export const td = "px-3 py-3 align-top text-sm text-paper";
export const tableWrap = "overflow-x-auto border border-line bg-ink-900";
export const rowCls = "border-t border-line hover:bg-white/[0.02]";
export const inputCls =
  "h-10 w-full border border-line bg-ink-850 px-3 text-sm text-paper placeholder:text-fog focus:border-amber/70 focus:outline-none disabled:opacity-50";
export const selectCls = inputCls + " pr-8";
export const textareaCls =
  "min-h-24 w-full border border-line bg-ink-850 px-3 py-2 text-sm leading-6 text-paper placeholder:text-fog focus:border-amber/70 focus:outline-none";
export const labelCls = "mb-1.5 block text-[0.68rem] tracking-[0.14em] text-mist";
export const btnPrimary =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap bg-amber px-5 text-xs font-medium tracking-[0.14em] text-ink-950 transition-colors hover:bg-amber-light disabled:cursor-default disabled:opacity-50";
export const btnOutline =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap border border-line-strong px-4 text-xs tracking-[0.12em] text-paper transition-colors hover:border-amber hover:text-amber disabled:cursor-default disabled:opacity-50";
export const btnDanger =
  "inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap border border-danger/50 px-4 text-xs tracking-[0.12em] text-danger transition-colors hover:bg-danger/10 disabled:cursor-default disabled:opacity-50";
export const btnGhost = "inline-flex cursor-pointer items-center gap-1.5 text-xs tracking-[0.1em] text-mist transition-colors hover:text-amber";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="font-display text-3xl font-light tracking-wide">{title}</h1>
        {description ? <p className="mt-2 max-w-3xl text-xs leading-6 text-mist">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border border-line bg-ink-900", className)}>
      {title ? (
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <h2 className="text-xs tracking-[0.2em] text-amber">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "danger" | "amber" }) {
  return (
    <div className="border border-line bg-ink-900 p-5">
      <p className="text-[0.65rem] uppercase tracking-[0.18em] text-fog">{label}</p>
      <p className={cn("price mt-3 text-2xl", tone === "danger" ? "text-danger" : tone === "amber" ? "text-amber" : "text-paper")}>{value}</p>
      {hint ? <p className="mt-1.5 text-xs text-mist">{hint}</p> : null}
    </div>
  );
}

const pill = "inline-flex items-center whitespace-nowrap border px-2 py-0.5 text-[0.65rem] tracking-[0.08em]";

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending_payment: "決済待ち",
  confirmed: "確定",
  cancelled: "キャンセル",
  expired: "期限切れ",
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "未決済",
  paid: "決済済",
  partially_refunded: "一部返金",
  refunded: "全額返金",
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const tone =
    status === "confirmed"
      ? "border-success/40 text-success"
      : status === "pending_payment"
        ? "border-amber/50 text-amber"
        : status === "cancelled"
          ? "border-danger/50 text-danger"
          : "border-line-strong text-fog";
  return <span className={cn(pill, tone)}>{BOOKING_STATUS_LABEL[status]}</span>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const tone =
    status === "paid" ? "border-line-strong text-mist" : status === "unpaid" ? "border-line text-fog" : "border-amber/50 text-amber";
  return <span className={cn(pill, tone)}>{PAYMENT_STATUS_LABEL[status]}</span>;
}

export function LogStatusBadge({ status }: { status: "success" | "warning" | "error" }) {
  const map = {
    success: ["成功", "border-success/40 text-success"],
    warning: ["警告", "border-amber/50 text-amber"],
    error: ["エラー", "border-danger/50 text-danger"],
  } as const;
  return <span className={cn(pill, map[status][1])}>{map[status][0]}</span>;
}

export function Empty({ children, colSpan }: { children: ReactNode; colSpan?: number }) {
  if (colSpan) {
    return (
      <tr>
        <td colSpan={colSpan} className="px-3 py-10 text-center text-sm text-fog">
          {children}
        </td>
      </tr>
    );
  }
  return <p className="py-8 text-center text-sm text-fog">{children}</p>;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className={labelCls}>{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[0.7rem] leading-5 text-fog">{hint}</span> : null}
    </label>
  );
}
