import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { Emblem } from "@/components/site/brand";
import { getAdminSession } from "@/lib/auth";
import { bootstrapAdminCredentials, DEMO_ADMIN, isDemoMode } from "@/lib/env";

export const metadata: Metadata = { title: "ログイン" };

export default async function AdminLoginPage() {
  const session = await getAdminSession().catch(() => null);
  if (session) redirect("/admin");
  const demo = isDemoMode();
  const creds = bootstrapAdminCredentials();
  return (
    <main className="flex min-h-svh items-center justify-center px-5 py-16">
      <div className="w-full max-w-sm">
        <Emblem className="mx-auto h-14 w-14 text-gold" />
        <h1 className="mt-5 text-center font-caps text-2xl tracking-[0.12em] text-gold">LUMINA FUJI</h1>
        <p className="mt-2 text-center text-sm text-mist">管理画面</p>
        <div className="mt-10 border border-line bg-ink-900 p-7">
          <LoginForm defaultEmail={demo && creds?.isDemo ? DEMO_ADMIN.email : ""} />
          {demo && creds?.isDemo ? (
            <p className="mt-6 border-t border-line pt-5 text-xs leading-6 text-mist">
              デモ環境のログイン情報
              <br />
              メール: <span className="text-paper">{DEMO_ADMIN.email}</span>
              <br />
              パスワード: <span className="text-paper">{DEMO_ADMIN.password}</span>
            </p>
          ) : null}
          {!creds ? (
            <p className="mt-6 border-t border-line pt-5 text-xs leading-6 text-danger">
              管理者がまだ登録されていません。Vercel の Settings → Environment Variables に ADMIN_EMAIL（メール）と ADMIN_PASSWORD（パスワード）を追加し、もう一度デプロイしてください。
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
