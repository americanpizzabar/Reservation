"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { btnPrimary, inputCls, labelCls } from "./ui";

export function LoginForm({ defaultEmail }: { defaultEmail: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    if (error) {
      setPending(false);
      setError(
        error.status === 429
          ? "ログインの試行が多すぎます。15分ほどたってから、もう一度お試しください。"
          : "メールアドレスまたはパスワードが正しくありません。",
      );
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <label className="block">
        <span className={labelCls}>メールアドレス</span>
        <input name="email" type="email" required autoComplete="username" defaultValue={defaultEmail} className={inputCls} />
      </label>
      <label className="block">
        <span className={labelCls}>パスワード</span>
        <input name="password" type="password" required autoComplete="current-password" minLength={8} className={inputCls} />
      </label>
      {error ? (
        <p role="alert" className="text-xs leading-5 text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={`${btnPrimary} w-full`}>
        {pending ? "確認中…" : "ログイン"}
      </button>
    </form>
  );
}
