import type { Client } from "@libsql/client";
import { isDemoMode } from "@/lib/env";
import type { Database } from "./client";
import { runMigrations } from "./migrate-runtime";
import { seedIfEmpty } from "./seed";

/**
 * プロセス起動後、最初のDBアクセス時に一度だけ実行される。
 *  1. マイグレーション（適用済みなら何もしない）
 *  2. デモモードのみ：サンプルデータの投入（本番の初期データは、ビルド時に scripts/db-prepare.ts が入れる）
 */
export async function bootstrapDatabase(client: Client, db: Database): Promise<void> {
  if (!isDemoMode()) {
    await runMigrations(client);
    return;
  }
  await client.execute("PRAGMA journal_mode = WAL").catch(() => undefined);
  await client.execute("PRAGMA busy_timeout = 5000").catch(() => undefined);
  await runMigrations(client);
  await seedIfEmpty(db, { demo: true });
}
