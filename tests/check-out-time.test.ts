import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, describe, expect, it } from "vitest";
import { runMigrations } from "@/db/migrate-runtime";
import * as schema from "@/db/schema";
import { seedIfEmpty } from "@/db/seed";
import { databaseBefore } from "./helpers/old-site";

const clients: Client[] = [];
afterEach(() => clients.splice(0).forEach((c) => c.close()));

/** 変更前の本番と同じ状態（指定の時刻で登録済み、0005 は未適用） */
async function siteWith(time: string) {
  const client = await databaseBefore("0005_check_out_10", { checkOutTime: time });
  clients.push(client);
  return client;
}
const timeOf = async (client: Client) =>
  (await client.execute("SELECT check_out_time FROM properties WHERE slug = 'lumina-fuji'")).rows[0].check_out_time;

describe("チェックアウト時刻の変更（11:00 → 10:00）", () => {
  it("新しく作るデータは 10:00", async () => {
    const client = createClient({ url: "file::memory:" });
    clients.push(client);
    await runMigrations(client);
    await seedIfEmpty(drizzle(client, { schema }), { demo: false });
    expect(await timeOf(client)).toBe("10:00");
  });

  it("登録済みの 11:00 を一度だけ 10:00 にし、あとで管理画面で変えた時刻は戻さない", async () => {
    const client = await siteWith("11:00");
    expect(await runMigrations(client)).toBeGreaterThan(0);
    expect(await timeOf(client)).toBe("10:00");
    await client.execute("UPDATE properties SET check_out_time = '11:00'");
    expect(await runMigrations(client)).toBe(0);
    expect(await timeOf(client)).toBe("11:00");
  });

  it("別の時刻にしてある場合は変えない", async () => {
    const client = await siteWith("09:30");
    await runMigrations(client);
    expect(await timeOf(client)).toBe("09:30");
  });
});
