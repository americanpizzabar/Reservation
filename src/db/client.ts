import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { env, isDemoMode } from "@/lib/env";
import * as schema from "./schema";

export type Database = LibSQLDatabase<typeof schema>;

type DbHolder = { client: Client; db: Database; ready?: Promise<void> };

const globalForDb = globalThis as unknown as { __luminaDb?: DbHolder };

function demoDatabaseUrl(): string {
  // Vercel 上では書き込み可能な /tmp、ローカルでは .data/ に SQLite ファイルを作成
  const dir = process.env.VERCEL ? "/tmp/lumina" : path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  return `file:${path.join(dir, "demo.db")}`;
}

function createHolder(): DbHolder {
  const url = env.tursoUrl ?? demoDatabaseUrl();
  const client = createClient({ url, authToken: env.tursoToken });
  const db = drizzle(client, { schema });
  return { client, db };
}

function holder(): DbHolder {
  globalForDb.__luminaDb ??= createHolder();
  return globalForDb.__luminaDb;
}

/**
 * DBハンドルを取得（初回のみマイグレーション・デモデータ投入・管理者作成を実行）
 */
export async function getDb(): Promise<Database> {
  const h = holder();
  if (!h.ready) {
    h.ready = import("./bootstrap")
      .then((m) => m.bootstrapDatabase(h.client, h.db))
      .catch((error) => {
        h.ready = undefined;
        throw error;
      });
  }
  await h.ready;
  return h.db;
}

export function getRawClient(): Client {
  return holder().client;
}

export { isDemoMode, schema };
