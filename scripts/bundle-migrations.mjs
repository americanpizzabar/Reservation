// drizzle/ のマイグレーションを TypeScript モジュールに同梱する（サーバーレス実行時に FS を読まずに適用するため）
// drizzle-orm の libsql migrator と同じ hash / created_at 形式で __drizzle_migrations を管理する。
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const folder = path.join(root, "drizzle");
const journal = JSON.parse(fs.readFileSync(path.join(folder, "meta/_journal.json"), "utf8"));

const migrations = journal.entries.map((entry) => {
  const query = fs.readFileSync(path.join(folder, `${entry.tag}.sql`), "utf8");
  return {
    tag: entry.tag,
    folderMillis: entry.when,
    hash: crypto.createHash("sha256").update(query).digest("hex"),
    sql: query.split("--> statement-breakpoint"),
  };
});

const out = `// このファイルは scripts/bundle-migrations.mjs により自動生成されます。直接編集しないでください。
export type BundledMigration = { tag: string; folderMillis: number; hash: string; sql: string[] };

export const bundledMigrations: BundledMigration[] = ${JSON.stringify(migrations, null, 2)};
`;
fs.writeFileSync(path.join(root, "src/db/migrations.generated.ts"), out);
console.log(`bundled ${migrations.length} migration(s) -> src/db/migrations.generated.ts`);
