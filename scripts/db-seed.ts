/**
 * 本番DB（Turso）に LUMINA FUJI のひな形（非公開）を作成します。
 *   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... npm run db:seed
 * デモデータを入れる場合は --demo を付与（検証環境向け）。
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { runMigrations } from "../src/db/migrate-runtime";
import * as schema from "../src/db/schema";
import { seedIfEmpty } from "../src/db/seed";

async function main() {
  const url = process.env.TURSO_DATABASE_URL ?? "file:./.data/local.db";
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  const db = drizzle(client, { schema });
  await runMigrations(client);
  const demo = process.argv.includes("--demo");
  const seeded = await seedIfEmpty(db, { demo });
  console.log(seeded ? `[db-seed] 初期データを投入しました（demo=${demo}）` : "[db-seed] 既にデータがあるためスキップしました");
  client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
