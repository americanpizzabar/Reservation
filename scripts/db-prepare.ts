/**
 * 本番のデータベース（Turso）の準備。ビルドのはじめ（npm run build）に自動で実行される。手動では npm run db:prepare。
 *   1. 表の作成・変更（マイグレーション）
 *   2. 空のデータベースなら、LUMINA FUJI の物件情報と写真を入れる
 * 済んでいる作業は飛ばすので、何度実行しても、管理画面で変えた内容は変わらない。
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { runMigrations } from "../src/db/migrate-runtime";
import * as schema from "../src/db/schema";
import { seedIfEmpty } from "../src/db/seed";

const log = (message: string) => console.log(`[db] ${message}`);

async function main() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (process.env.VERCEL_ENV === "preview") {
    return log("プレビューのため、本番のデータベースには接続しません（デモモードで動きます）");
  }
  if (!url) {
    if (process.argv.includes("--required")) throw new Error("TURSO_DATABASE_URL が設定されていません");
    // 接続するときに接頭辞を付けると、別の名前で登録されて読み取れない
    const similar = Object.keys(process.env).filter((name) => name.endsWith("TURSO_DATABASE_URL"));
    log(`TURSO_DATABASE_URL が未設定のため、デモモードで動きます${similar.length ? `（似た名前があります：${similar.join(", ")}）` : ""}`);
    return;
  }
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() });
  try {
    const applied = await runMigrations(client);
    log(applied ? `表を作成・変更しました（${applied}件）` : "表は最新です");
    const seeded = await seedIfEmpty(drizzle(client, { schema }), { demo: false });
    log(seeded ? "LUMINA FUJI の初期データを入れました" : "登録済みのデータをそのまま使います");
  } finally {
    client.close();
  }
}

main().catch((error) => {
  console.error("[db] データベースを準備できませんでした:", error);
  process.exit(1);
});
