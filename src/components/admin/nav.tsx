"use client";

import {
  ArrowLeftRight,
  CalendarRange,
  ChartColumn,
  Building2,
  ClipboardList,
  House,
  Inbox,
  RefreshCcw,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const ADMIN_NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin", label: "ダッシュボード", icon: House },
  { href: "/admin/bookings", label: "予約管理", icon: ClipboardList },
  { href: "/admin/calendar", label: "カレンダー・料金", icon: CalendarRange },
  { href: "/admin/properties", label: "物件", icon: Building2 },
  { href: "/admin/registry", label: "宿泊者名簿", icon: Users },
  { href: "/admin/accounting", label: "会計・CSV", icon: ChartColumn },
  { href: "/admin/beds24", label: "Beds24連携", icon: ArrowLeftRight },
  { href: "/admin/sync", label: "同期モニター", icon: RefreshCcw },
  { href: "/admin/inquiries", label: "お問い合わせ", icon: Inbox },
];

export function AdminNav({ badges }: { badges?: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0" aria-label="管理メニュー">
      {ADMIN_NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
        const badge = badges?.[href];
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex shrink-0 items-center gap-3 px-3 py-2.5 text-sm transition-colors",
              active ? "bg-white/[0.05] text-paper" : "text-mist hover:bg-white/[0.03] hover:text-paper",
            )}
          >
            <Icon className={cn("h-4 w-4", active ? "text-amber" : "text-fog")} strokeWidth={1.5} />
            <span className="whitespace-nowrap">{label}</span>
            {badge ? <span className="ml-auto bg-amber px-1.5 text-[0.65rem] text-ink-950 tabular-nums">{badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
