// ビルド時（npm run build）および手動（npm run db:migrate）で Turso にマイグレーションを適用する。
// TURSO_DATABASE_URL 未設定時はスキップ（デモモードは実行時に自動作成）。
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

const required = process.argv.includes("--required");
const url = process.env.TURSO_DATABASE_URL;

if (process.env.SKIP_DB_MIGRATE === "1") {
  console.log("[db-migrate] SKIP_DB_MIGRATE=1 のためスキップしました");
  process.exit(0);
}
if (!url) {
  if (required) {
    console.error("[db-migrate] TURSO_DATABASE_URL が設定されていません");
    process.exit(1);
  }
  console.log("[db-migrate] TURSO_DATABASE_URL 未設定：デモモードのためスキップ（実行時に /tmp へ自動作成）");
  process.exit(0);
}

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
try {
  await migrate(drizzle(client), { migrationsFolder: path.resolve(import.meta.dirname, "../drizzle") });
  console.log("[db-migrate] マイグレーションを適用しました");
} catch (error) {
  console.error("[db-migrate] 失敗:", error);
  process.exit(1);
} finally {
  client.close();
}
