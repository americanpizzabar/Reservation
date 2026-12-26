import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { env, isDemoMode } from "@/lib/env";
import * as schema from "./schema";

export type Database = LibSQLDatabase<typeof schema>;

type DbHolder = { client: Client; db: Database; ready?: Promise<void> };

const globalForDb = globalThis as unknown as { __luminaDb?: DbHolder };

function demoDatabaseUrl(): string {
  // ビルド中は複数のプロセスが同時にページを作るため、書き込みがぶつからないようプロセスごとに一時ファイルを使う
  if (process.env.NEXT_PHASE === "phase-production-build") {
    const file = path.join(os.tmpdir(), `lumina-build-${process.pid}.db`);
    process.once("exit", () => ["", "-wal", "-shm"].forEach((suffix) => fs.rmSync(file + suffix, { force: true })));
    return `file:${file}`;
  }
  // Vercel 上では書き込み可能な /tmp、ローカルでは .data/ に SQLite ファイルを作成
  const dir = process.env.VERCEL ? "/tmp/lumina" : path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  return `file:${path.join(dir, "demo.db")}`;
}

/**
 * データベースへの通信。Next.js はビルド中の fetch の結果を .next/cache に保存し、次のビルドでも使う。
 * 問い合わせの結果まで保存されると、デプロイのたびに公開ページが前回の内容へ戻ってしまうため、対象から外す。
 * next.internal は公開されていない指定なので、効かなくなった場合に備えて no-store も付ける（遅くなるだけで、古い内容は使わない）。
 */
const uncachedFetch = (request: Request) => fetch(request, { cache: "no-store", next: { internal: true } } as RequestInit);

function createHolder(): DbHolder {
  const url = env.tursoUrl ?? demoDatabaseUrl();
  const client = createClient({ url, authToken: env.tursoToken, fetch: uncachedFetch });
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

/** 複数の文を1つのトランザクションで順に実行する（途中で失敗したら、すべてなかったことになる）。戻り値は文ごとの結果 */
export function runBatch(db: Database, statements: unknown[]): Promise<{ rowsAffected: number }[]> {
  return db.batch(statements as unknown as Parameters<Database["batch"]>[0]) as unknown as Promise<{ rowsAffected: number }[]>;
}

export function getRawClient(): Client {
  return holder().client;
}

export { isDemoMode, schema };
