import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string, name: RegExp): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => name.test(f))
    .map((f) => join(dir, f))
    .sort();

/** 関数の先頭の文（シグネチャの次の行） */
const firstStatement = (source: string, signature: RegExp): string => {
  const m = signature.exec(source);
  if (!m) return "";
  return source.slice(m.index + m[0].length).trimStart().split("\n")[0];
};

describe("管理者だけが見られること", () => {
  const pages = files("src/app/admin/(panel)", /page\.tsx$/);

  it("管理画面のページは、それぞれが最初にログインを確かめる（レイアウト任せにしない）", () => {
    expect(pages.length).toBeGreaterThanOrEqual(12);
    const missing = pages.filter(
      (f) => !/await requireAdmin\(\);$/.test(firstStatement(readFileSync(f, "utf8"), /export default async function \w+\([^)]*\) \{\n/)),
    );
    expect(missing).toEqual([]);
  });

  it("管理画面のページは、ログインを確かめる前に動く generateMetadata を持たない", () => {
    expect(pages.filter((f) => /generateMetadata/.test(readFileSync(f, "utf8")))).toEqual([]);
  });

  it("管理画面の操作（Server Action）と一覧データの取得は、すべて最初にログインを確かめる", () => {
    const missing: string[] = [];
    for (const f of [...files("src/app/admin/_actions", /\.ts$/), "src/lib/admin/queries.ts"]) {
      const source = readFileSync(f, "utf8");
      for (const m of source.matchAll(/^export (?:async )?function (\w+)|^export const (\w+) = async/gm)) {
        const name = m[1] ?? m[2];
        if (name === "signOutAction") continue; // 自分のログアウトだけ
        const body = source.slice(m.index);
        const open = body.indexOf(" {\n");
        if (!/await requireAdmin\(\);$/.test(body.slice(open + 3).trimStart().split("\n")[0])) missing.push(`${f}: ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("管理用の API は、すべてログインを確かめる", () => {
    const routes = files("src/app/api/admin", /route\.ts$/);
    expect(routes.length).toBeGreaterThanOrEqual(5);
    const missing: string[] = [];
    for (const f of routes) {
      const source = readFileSync(f, "utf8");
      for (const m of source.matchAll(/^export async function (GET|POST|PUT|PATCH|DELETE)\b/gm)) {
        const body = source.slice(m.index);
        if (!/requireAdminApi\(\)|getAdminSession\(\)/.test(body.slice(body.indexOf(" {\n") + 3).trimStart().split("\n")[0])) missing.push(`${f}: ${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
