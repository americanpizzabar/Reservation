import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type Stripe from "stripe";
import type { Database } from "@/db/client";
import { runMigrations } from "@/db/migrate-runtime";
import * as schema from "@/db/schema";
import { seedIfEmpty } from "@/db/seed";

/**
 * 本番と同じ状態（データベース接続済み・サンプルなし）のサイトを、一時ファイルのデータベースで用意する。
 * Stripe などの外部サービスには接続しない。
 */
type Globals = {
  __luminaDb?: { client: Client; db: Database; ready?: Promise<void> };
  __luminaStripe?: Stripe;
  __luminaRate?: Map<string, unknown>;
};

const g = globalThis as unknown as Globals;

export type TestSite = {
  db: Database;
  property: schema.Property;
  /** 物件の設定を変えて、最新の内容を返す */
  configure: (values: Partial<schema.NewProperty>) => Promise<schema.Property>;
  /** 日別の在庫・料金を書き込む */
  setDays: (days: Record<string, Partial<typeof schema.dailyInventoryRates.$inferInsert>>) => Promise<void>;
  /** 何文目のデータベース操作で失敗させるか（1 = 次の文）。null で元に戻す */
  failAt: (n: number | null) => void;
  close: () => void;
};

export async function openTestSite(): Promise<TestSite> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumina-test-"));
  const raw = createClient({ url: `file:${path.join(dir, "site.db")}` });
  let countdown: number | null = null;
  const tick = () => {
    if (countdown == null) return;
    countdown -= 1;
    if (countdown === 0) throw new Error("database connection lost (test)");
  };
  const client = new Proxy(raw, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (key !== "execute" && key !== "batch" && key !== "transaction") return value.bind(target);
      return async (...args: unknown[]) => {
        tick();
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  }) as Client;
  const db = drizzle(client, { schema }) as Database;
  await runMigrations(raw);
  await seedIfEmpty(db, { demo: false });

  process.env.TURSO_DATABASE_URL = "libsql://test.invalid";
  g.__luminaDb = { client, db, ready: Promise.resolve() };
  g.__luminaRate = undefined;

  const [first] = await db.select().from(schema.properties);
  const site: TestSite = {
    db,
    property: first,
    async configure(values) {
      await db.update(schema.properties).set(values);
      [site.property] = await db.select().from(schema.properties);
      return site.property;
    },
    async setDays(days) {
      for (const [date, values] of Object.entries(days)) {
        await db
          .insert(schema.dailyInventoryRates)
          .values({ propertyId: first.id, date, ...values })
          .onConflictDoUpdate({
            target: [schema.dailyInventoryRates.propertyId, schema.dailyInventoryRates.date],
            set: { updatedAt: new Date(), ...values },
          });
      }
    },
    failAt(n) {
      countdown = n;
    },
    close() {
      raw.close();
      g.__luminaDb = undefined;
      g.__luminaStripe = undefined;
      delete process.env.TURSO_DATABASE_URL;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return site;
}
