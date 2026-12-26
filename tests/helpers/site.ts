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
  /** 物件の設定を変えて（空なら変えずに）、最新の内容を読み直す */
  configure: (values: Partial<schema.NewProperty>) => Promise<schema.Property>;
  /** 日別の在庫・料金を書き込む */
  setDays: (days: Record<string, Partial<typeof schema.dailyInventoryRates.$inferInsert>>) => Promise<void>;
  /** 決済の代役をつなぐ（テスト用の鍵） */
  useStripe: (stripe: Stripe) => void;
  /**
   * 何回目のデータベース操作で失敗させるか（1 = 次の操作）。null で元に戻し、失敗が起きていたかを返す。
   * when が after なら、書き込みは済んだのに応答だけが届かない失敗にする
   */
  failAt: (n: number | null, when?: "before" | "after") => boolean;
  close: () => void;
};

export async function openTestSite(): Promise<TestSite> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumina-test-"));
  const raw = createClient({ url: `file:${path.join(dir, "site.db")}` });
  let countdown: number | null = null;
  let failsAfter = false;
  let failed = false;
  /** この操作で失敗させる番か */
  const tick = () => countdown != null && --countdown === 0;
  const fail = () => {
    failed = true;
    throw new Error("database connection lost (test)");
  };
  const client = new Proxy(raw, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (key !== "execute" && key !== "batch" && key !== "transaction") return value.bind(target);
      return async (...args: unknown[]) => {
        const failing = tick();
        if (failing && !failsAfter) fail();
        const result = await (value as (...a: unknown[]) => unknown).apply(target, args);
        if (failing) fail();
        return result;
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
      if (Object.keys(values).length) await db.update(schema.properties).set(values);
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
    useStripe(stripe) {
      g.__luminaStripe = stripe;
      process.env.STRIPE_SECRET_KEY = "sk_test_x";
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_x";
    },
    failAt(n, when = "before") {
      const happened = failed;
      countdown = n;
      failsAfter = when === "after";
      failed = false;
      return happened;
    },
    close() {
      raw.close();
      g.__luminaDb = undefined;
      g.__luminaStripe = undefined;
      for (const name of ["TURSO_DATABASE_URL", "STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"]) delete process.env[name];
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return site;
}
