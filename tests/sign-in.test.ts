import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openTestSite, type TestSite } from "./helpers/site";

let cookie = "";
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie, host: "localhost:3000" }),
  cookies: async () => ({ set: () => undefined }),
}));

import { POST } from "@/app/api/auth/[...all]/route";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as schema from "@/db/schema";
import { getAdminSession, getAuth } from "@/lib/auth";

const ORIGIN = "http://localhost:3000";
let site: TestSite;
/** 接続元。テストごとに変える（Better Auth は1分間の試行回数をサーバー内で覚えているため） */
let ip = "";
let visitors = 0;

/** 新しいサーバーで動き始めた状態にする（環境変数を変えて再デプロイしたのと同じ） */
const restart = () => {
  (globalThis as { __luminaAuth?: unknown }).__luminaAuth = undefined;
};

function call(path: string, body: unknown, from = ip): Promise<Response> {
  return POST(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: ORIGIN, "x-real-ip": from, "x-forwarded-for": from },
      body: JSON.stringify(body),
    }),
  );
}

async function signIn(email: string, password: string, from?: string) {
  const res = await call("/sign-in/email", { email, password }, from);
  const cookies = res.headers.getSetCookie().map((c) => c.split(";")[0]);
  return { status: res.status, cookies, attributes: res.headers.getSetCookie() };
}

beforeEach(async () => {
  site = await openTestSite();
  process.env.ADMIN_EMAIL = "Owner@example.com";
  process.env.ADMIN_PASSWORD = "first-password-1";
  process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-1";
  cookie = "";
  ip = `203.0.113.${++visitors}`;
  restart();
});
afterEach(() => {
  site.close();
  for (const name of ["ADMIN_EMAIL", "ADMIN_PASSWORD", "BETTER_AUTH_SECRET"]) delete process.env[name];
  restart();
});

describe("管理画面のログイン", () => {
  it("正しいメールアドレスとパスワードでだけ入れる", async () => {
    expect((await signIn("owner@example.com", "wrong-password")).status).toBe(401);
    expect((await signIn("someone@example.com", "first-password-1")).status).toBe(401);
    expect(await getAdminSession()).toBeNull();

    const ok = await signIn("owner@example.com", "first-password-1");
    expect(ok.status).toBe(200);
    for (const c of ok.attributes) expect(c).toMatch(/HttpOnly/i);
    for (const c of ok.attributes) expect(c).toMatch(/SameSite=Lax/i);
    cookie = ok.cookies.join("; ");
    expect((await getAdminSession())?.user.email).toBe("owner@example.com");
  });

  it("書き換えた Cookie では入れない", async () => {
    const ok = await signIn("owner@example.com", "first-password-1");
    const token = ok.cookies.find((c) => /session_token=/.test(c))!;
    const value = decodeURIComponent(token.split("=").slice(1).join("="));
    cookie = `${token.split("=")[0]}=${encodeURIComponent(`${value.split(".")[0]}x.${value.split(".").slice(1).join(".")}`)}`;
    expect(await getAdminSession()).toBeNull();
    cookie = `${token.split("=")[0]}=${encodeURIComponent(value.split(".")[0])}`;
    expect(await getAdminSession()).toBeNull();
  });

  it("パスワードを変えると、前のパスワードと、前のパスワードでのログインが使えなくなる", async () => {
    const before = await signIn("owner@example.com", "first-password-1");
    process.env.ADMIN_PASSWORD = "second-password-2";
    restart();
    cookie = before.cookies.join("; ");
    expect(await getAdminSession()).toBeNull();
    expect((await signIn("owner@example.com", "first-password-1")).status).toBe(401);
    expect((await signIn("owner@example.com", "second-password-2")).status).toBe(200);
  });

  it("同じ設定のまま動き直しても、ログインは続く", async () => {
    const before = await signIn("owner@example.com", "first-password-1");
    restart();
    cookie = before.cookies.join("; ");
    expect((await getAdminSession())?.user.email).toBe("owner@example.com");
  });

  it("ログアウトすると、写し取られていた Cookie もすぐに使えなくなる", async () => {
    cookie = (await signIn("owner@example.com", "first-password-1")).cookies.join("; ");
    expect((await getAdminSession())?.user.email).toBe("owner@example.com");
    await (await getAuth()).api.signOut({ headers: new Headers({ cookie }) });
    expect(await getAdminSession()).toBeNull();
  });

  it("管理者のメールアドレスを変えると、前のアドレスでは入れない", async () => {
    const before = await signIn("owner@example.com", "first-password-1");
    process.env.ADMIN_EMAIL = "new-owner@example.com";
    restart();
    cookie = before.cookies.join("; ");
    expect(await getAdminSession()).toBeNull();
    const old = await signIn("owner@example.com", "first-password-1");
    cookie = old.cookies.join("; ");
    expect(await getAdminSession()).toBeNull();
    const now = await signIn("new-owner@example.com", "first-password-1");
    cookie = now.cookies.join("; ");
    expect((await getAdminSession())?.user.email).toBe("new-owner@example.com");
  });

  it("管理者の設定がなければ、だれも入れない", async () => {
    const before = await signIn("owner@example.com", "first-password-1");
    delete process.env.ADMIN_EMAIL;
    restart();
    cookie = before.cookies.join("; ");
    expect(await getAdminSession()).toBeNull();
  });

  it("ログイン以外の機能（登録・変更など）は受け付けない", async () => {
    for (const path of ["/sign-up/email", "/update-user", "/change-password", "/change-email", "/delete-user", "/request-password-reset", "/revoke-sessions", "/sign-in/email/", "/sign-in/social", "//sign-in/email"]) {
      expect((await call(path, { email: "x@example.com", password: "password-123", name: "x" })).status, path).toBe(404);
    }
    expect(Object.keys(authRoute)).toEqual(["POST"]);
    expect(await site.db.select().from(schema.user)).toHaveLength(0);
  });

  it("同じ接続元からの試行は15分で10回まで。ほかの接続元（オーナー）は入れる", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await signIn("owner@example.com", `guess-${i}`, "198.51.100.7")).status);
    expect(statuses.filter((s) => s !== 429).length).toBeLessThanOrEqual(10);
    expect(statuses.slice(-2)).toEqual([429, 429]);
    // サーバーが入れ替わっても、回数は引き継ぐ
    (globalThis as { __luminaRate?: unknown }).__luminaRate = undefined;
    restart();
    expect((await signIn("owner@example.com", "first-password-1", "198.51.100.7")).status).toBe(429);
    expect((await signIn("owner@example.com", "first-password-1")).status).toBe(200);
  });
});
