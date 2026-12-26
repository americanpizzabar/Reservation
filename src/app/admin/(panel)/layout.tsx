import { count, eq } from "drizzle-orm";
import { ExternalLink, LogOut } from "lucide-react";
import Link from "next/link";
import { signOutAction } from "@/app/admin/_actions/auth";
import { AdminNav } from "@/components/admin/nav";
import { Wordmark } from "@/components/site/brand";
import { getDb } from "@/db/client";
import { inquiries } from "@/db/schema";
import { channelAttentionCount } from "@/lib/admin/queries";
import { requireAdmin } from "@/lib/auth";
import { isDemoMode, isEmailEnabled, isR2Enabled, isStripeEnabled } from "@/lib/env";
import { getSiteProperty } from "@/lib/properties";
import { remainingSteps } from "@/lib/site-stage";

const STEP_LABEL = {
  property: "物件の公開（「物件」の「サイトに公開する」）",
  payments: "決済（Stripe の本番用の鍵）",
  availability: "他の予約サイトの空室の確認（「Beds24連携」）",
};

export default async function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireAdmin();
  const db = await getDb();
  const [[newInquiries], attention, siteProperty] = await Promise.all([
    db.select({ n: count() }).from(inquiries).where(eq(inquiries.status, "new")),
    channelAttentionCount(),
    getSiteProperty(),
  ]);
  const demo = isDemoMode();
  const remaining = demo ? [] : remainingSteps(siteProperty);
  const services = [
    { label: "Stripe", on: isStripeEnabled() },
    { label: "メール", on: isEmailEnabled() },
    { label: "R2", on: isR2Enabled() },
  ];

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-line bg-ink-900 lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-6 py-5 lg:block">
          <Link href="/admin" className="block">
            <Wordmark />
            <span className="mt-2 block text-xs text-mist">管理画面</span>
          </Link>
          <Link href="/" target="_blank" className="flex items-center gap-1 text-xs text-mist hover:text-amber lg:mt-4">
            サイトを表示 <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
        <AdminNav badges={{ "/admin/inquiries": newInquiries?.n ?? 0, "/admin/beds24": attention }} />
        <div className="mt-auto hidden border-t border-line px-6 py-5 lg:block">
          <div className="flex flex-wrap gap-1.5">
            {services.map((s) => (
              <span
                key={s.label}
                className={`border px-1.5 py-0.5 text-[0.6rem] tracking-wider ${s.on ? "border-success/40 text-success" : "border-line text-fog"}`}
                title={s.on ? "設定済み" : "未設定"}
              >
                {s.label}
              </span>
            ))}
          </div>
          <p className="mt-4 truncate text-xs text-mist" title={session.user.email}>
            {session.user.email}
          </p>
          <form action={signOutAction} className="mt-2">
            <button type="submit" className="flex cursor-pointer items-center gap-1.5 text-xs text-fog hover:text-amber">
              <LogOut className="h-3.5 w-3.5" /> ログアウト
            </button>
          </form>
        </div>
      </aside>
      <div className="min-w-0">
        {demo ? (
          <div className="bg-amber/90 px-4 py-1.5 text-center text-[0.7rem] text-ink-950">
            デモ環境（サンプルデータ・外部送信なし）。Turso を接続すると本番モードになります。
          </div>
        ) : null}
        {remaining.length ? (
          <div className="bg-amber/90 px-4 py-1.5 text-center text-[0.7rem] leading-5 text-ink-950">
            予約の受付前です（サイトにも「準備中」と表示しています）。受付を始めるために残っている設定：{remaining.map((step) => STEP_LABEL[step]).join("、")}
          </div>
        ) : null}
        <main className="mx-auto max-w-[1400px] px-5 py-8 md:px-8 lg:py-10">{children}</main>
        <form action={signOutAction} className="px-5 pb-8 lg:hidden">
          <button type="submit" className="flex cursor-pointer items-center gap-1.5 text-xs text-fog hover:text-amber">
            <LogOut className="h-3.5 w-3.5" /> ログアウト（{session.user.email}）
          </button>
        </form>
      </div>
    </div>
  );
}
