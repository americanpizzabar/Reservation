import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterAll, describe, expect, it } from "vitest";
import { runMigrations } from "@/db/migrate-runtime";
import * as schema from "@/db/schema";
import { seedIfEmpty } from "@/db/seed";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumina-seed-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function open(name: string) {
  const client = createClient({ url: `file:${path.join(dir, name)}` });
  return { client, db: drizzle(client, { schema }) };
}

describe("starting data for the real site", () => {
  it("publishes LUMINA FUJI without any made-up business details", async () => {
    const { client, db } = open("live.db");
    expect(await runMigrations(client)).toBeGreaterThan(0);
    expect(await runMigrations(client)).toBe(0);
    expect(await seedIfEmpty(db, { demo: false })).toBe(true);

    const all = await db.select().from(schema.properties);
    expect(all).toHaveLength(1);
    const [house] = all;
    expect(house).toMatchObject({
      slug: "lumina-fuji",
      isPublished: true,
      minNightsDefault: 1,
      licenseNumber: "M190059704",
      invoiceRegistrationNumber: null,
      issueQualifiedInvoice: false,
      syncProvider: "airbnb_mirror",
      externalPropertyId: null,
    });
    expect(`${house.entityName} ${house.entityNameEn}`).not.toMatch(/サンプル|sample|合同会社|LLC/i);
    expect(house.icalExportToken.length).toBeGreaterThan(20);
    expect((await db.select({ n: count() }).from(schema.propertyMedia))[0].n).toBeGreaterThan(20);

    // 仮のオプションは止めた状態で、サンプルの予約や在庫は入れない
    const addons = await db.select().from(schema.addons);
    expect(addons.length).toBeGreaterThan(0);
    expect(addons.every((a) => !a.isActive)).toBe(true);
    for (const table of [schema.bookings, schema.bookingGuests, schema.dailyInventoryRates, schema.inquiries]) {
      expect((await db.select({ n: count() }).from(table))[0].n).toBe(0);
    }

    // 次のビルドでは、オーナーが変えた内容に触れない
    await db.update(schema.properties).set({ name: "LUMINA FUJI (edited)" });
    await db.delete(schema.addons);
    expect(await seedIfEmpty(db, { demo: false })).toBe(false);
    expect((await db.select().from(schema.properties))[0].name).toBe("LUMINA FUJI (edited)");
    expect(await db.select().from(schema.addons)).toHaveLength(0);
    client.close();
  });

  it("still fills the demo with samples", async () => {
    const { client, db } = open("demo.db");
    await runMigrations(client);
    await seedIfEmpty(db, { demo: true });
    const [house] = await db.select().from(schema.properties);
    expect(house).toMatchObject({ isPublished: true, syncProvider: "mock", icalExportToken: "demo-ical-lumina-fuji" });
    expect((await db.select().from(schema.addons)).filter((a) => a.isActive).map((a) => a.nameEn)).toHaveLength(4);
    expect((await db.select({ n: count() }).from(schema.bookings))[0].n).toBe(5);
    client.close();
  });
});
