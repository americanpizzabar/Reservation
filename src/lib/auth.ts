import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import type { Database } from "@/db/client";
import { bootstrapAdminCredentials, getSiteUrl } from "@/lib/env";
import { signingSecret } from "@/lib/signing";

/**
 * 認証のベースURL：リクエストのホストが許可リストに含まれる場合はそのホストを使う
 * （Vercel の本番ドメイン・プレビューURL・独自ドメインのいずれからでもログインできるように）
 * 独自ドメインは NEXT_PUBLIC_SITE_URL、追加のホストは AUTH_ALLOWED_HOSTS（カンマ区切り）で指定
 */
function authBaseURL() {
  const hosts = new Set<string>();
  const add = (value: string | undefined) => {
    const v = value?.trim();
    if (!v) return;
    try {
      hosts.add(new URL(v.includes("://") ? v : `https://${v}`).host);
    } catch {
      // 無効な値は無視
    }
  };
  add(getSiteUrl());
  add(process.env.BETTER_AUTH_URL);
  add(process.env.VERCEL_URL);
  add(process.env.VERCEL_BRANCH_URL);
  add(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  for (const h of (process.env.AUTH_ALLOWED_HOSTS ?? "").split(",")) add(h);
  if (!process.env.VERCEL) {
    hosts.add("localhost:*");
    hosts.add("127.0.0.1:*");
  }
  return {
    allowedHosts: [...hosts],
    fallback: getSiteUrl(),
    protocol: process.env.VERCEL ? ("https" as const) : ("auto" as const),
  };
}

/**
 * 管理画面の認証（Better Auth / メール＋パスワード）
 *  - 新規登録は無効。管理者は環境変数 ADMIN_EMAIL / ADMIN_PASSWORD の1人だけで、起動時に作成・同期
 *  - DB の初期化（マイグレーション）完了後に遅延生成する
 */
function createAuth(db: Database) {
  return betterAuth({
    appName: "LUMINA FUJI Admin",
    baseURL: authBaseURL(),
    secret: signingSecret(),
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      // Cookie の控えだけでは通さず、毎回データベースで確かめる（ログアウトやパスワード変更がすぐに効くように）
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: { "/sign-in/email": { window: 60, max: 8 } },
    },
    advanced: {
      cookiePrefix: "lumina",
    },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __luminaAuth?: Promise<Auth> };

async function ensureAdminUser(auth: Auth) {
  const creds = bootstrapAdminCredentials();
  if (!creds) return;
  const ctx = await auth.$context;
  const existing = await ctx.internalAdapter.findUserByEmail(creds.email, { includeAccounts: true });
  if (!existing) {
    try {
      const user = await ctx.internalAdapter.createUser(
        { email: creds.email, name: creds.name, emailVerified: true },
        { method: "admin" },
      );
      await ctx.internalAdapter.linkAccount({
        userId: user.id,
        providerId: "credential",
        accountId: user.id,
        password: await ctx.password.hash(creds.password),
      });
    } catch (error) {
      // 別インスタンスが同時に作成した場合（ユニーク制約）は無視
      if (!(await ctx.internalAdapter.findUserByEmail(creds.email))) throw error;
    }
    return;
  }
  // 環境変数のパスワードを正とする（変更時は起動時に同期）
  const credential = existing.accounts.find((a) => a.providerId === "credential");
  if (!credential) {
    await ctx.internalAdapter.linkAccount({
      userId: existing.user.id,
      providerId: "credential",
      accountId: existing.user.id,
      password: await ctx.password.hash(creds.password),
    });
  } else if (!credential.password || !(await ctx.password.verify({ password: creds.password, hash: credential.password }))) {
    await ctx.internalAdapter.updatePassword(existing.user.id, await ctx.password.hash(creds.password));
    // 前のパスワードでログインした端末は、すべてログアウトさせる
    await ctx.internalAdapter.deleteUserSessions(existing.user.id);
  }
}

export function getAuth(): Promise<Auth> {
  if (!globalForAuth.__luminaAuth) {
    globalForAuth.__luminaAuth = (async () => {
      const db = await getDb();
      const auth = createAuth(db);
      await ensureAdminUser(auth).catch((error) => console.error("[auth] admin bootstrap failed", error));
      return auth;
    })().catch((error) => {
      globalForAuth.__luminaAuth = undefined;
      throw error;
    });
  }
  return globalForAuth.__luminaAuth;
}

/**
 * ログイン中の管理者（同じリクエストの中では1回だけ調べる）。
 * 入れるのは、いま環境変数に設定されている管理者だけ（ADMIN_EMAIL を変えたら、前のアドレスでは入れない）
 */
export const getAdminSession = cache(async () => {
  const admin = bootstrapAdminCredentials();
  if (!admin) return null;
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.email === admin.email ? session : null;
});

/**
 * 管理画面（Server Component / Server Action）用：未ログインならログイン画面へ。
 * レイアウトは表示のたびに実行されるとは限らないので、ページ・データの取得・操作のそれぞれで必ず呼ぶ
 * （tests/admin-access.test.ts が付け忘れを検出する）
 */
export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  return session;
}

/** 管理API用：未ログインなら 401 レスポンスを返す */
export async function requireAdminApi(): Promise<Response | null> {
  const session = await getAdminSession().catch(() => null);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  return null;
}
