import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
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
        <p className="text-center font-caps text-2xl tracking-[0.5em] text-paper">LUMINA</p>
        <p className="mt-3 text-center text-[0.65rem] uppercase tracking-[0.4em] text-amber">Owner Console</p>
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
              管理者アカウントが未設定です。環境変数 ADMIN_EMAIL / ADMIN_PASSWORD を設定して再デプロイしてください。
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
