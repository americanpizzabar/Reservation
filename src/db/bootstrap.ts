import type { Client } from "@libsql/client";
import { isDemoMode } from "@/lib/env";
import type { Database } from "./client";
import { runMigrations } from "./migrate-runtime";
import { seedIfEmpty } from "./seed";

/**
 * プロセス起動後、最初のDBアクセス時に一度だけ実行される。
 *  1. マイグレーション（適用済みなら何もしない）
 *  2. デモモード: サンプルデータ投入 / 本番: SEED_ON_EMPTY=true の場合のみひな形投入
 */
export async function bootstrapDatabase(client: Client, db: Database): Promise<void> {
  if (isDemoMode()) {
    await client.execute("PRAGMA journal_mode = WAL").catch(() => undefined);
    await client.execute("PRAGMA busy_timeout = 5000").catch(() => undefined);
  }
  try {
    await runMigrations(client);
  } catch (error) {
    // 同時起動した別インスタンスが先に適用した場合は再確認して続行
    const retried = await runMigrations(client).catch(() => -1);
    if (retried < 0) throw error;
  }
  if (isDemoMode()) {
    await seedIfEmpty(db, { demo: true });
  } else if (process.env.SEED_ON_EMPTY === "true") {
    await seedIfEmpty(db, { demo: false });
  }
}
