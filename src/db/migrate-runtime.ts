import type { Client } from "@libsql/client";
import { bundledMigrations } from "./migrations.generated";

async function pendingMigrations(client: Client) {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`,
  );
  const last = await client.execute(
    `SELECT id, hash, created_at FROM "__drizzle_migrations" ORDER BY created_at DESC LIMIT 1`,
  );
  const lastMillis = last.rows.length > 0 ? Number(last.rows[0].created_at) : -1;
  return bundledMigrations.filter((m) => m.folderMillis > lastMillis);
}

/**
 * drizzle-orm の libsql migrator と互換のマイグレーション（ビルド時と、起動後の最初のDBアクセス時に実行）。
 * （__drizzle_migrations の hash / created_at を同形式で記録するため drizzle-kit migrate と併用可能）
 */
export async function runMigrations(client: Client): Promise<number> {
  const pending = await pendingMigrations(client);
  if (pending.length === 0) return 0;

  const statements = pending.flatMap((m) => [
    ...m.sql.map((s) => s.trim()).filter(Boolean).map((sql) => ({ sql, args: [] })),
    {
      sql: `INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)`,
      args: [m.hash, m.folderMillis],
    },
  ]);
  try {
    await client.migrate(statements);
  } catch (error) {
    // 同時に動いた別の処理が先に適用していれば、それでよい
    if ((await pendingMigrations(client)).length > 0) throw error;
    return 0;
  }
  return pending.length;
}
