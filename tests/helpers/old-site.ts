import { createClient, type Client } from "@libsql/client";
import { bundledMigrations } from "@/db/migrations.generated";

/** 指定したマイグレーションの直前の状態のデータベース（それより前のものだけを適用済み）と、登録済みの物件 */
export async function databaseBefore(tag: string, property: { checkOutTime: string }): Promise<Client> {
  const client = createClient({ url: "file::memory:" });
  await client.execute(`CREATE TABLE "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`);
  const index = bundledMigrations.findIndex((m) => m.tag === tag);
  for (const m of bundledMigrations.slice(0, index)) {
    for (const sql of m.sql) if (sql.trim()) await client.execute(sql);
    await client.execute({ sql: `INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)`, args: [m.hash, m.folderMillis] });
  }
  await client.execute({
    sql: `INSERT INTO properties (id, slug, name, entity_name, address, max_guests, check_in_time, check_out_time, fallback_weekday_price, fallback_weekend_price,
      cancellation_policy, amenities, feature_tags_ja, feature_tags_en, checkin_guide_ja, checkin_guide_en, ical_export_token, created_at, updated_at)
      VALUES ('p1', 'lumina-fuji', 'LUMINA FUJI', 'x', 'x', 7, '15:00', ?, 1, 1, '{}', '[]', '[]', '[]',
      '暗証番号が表示されます。15:00以降に暗証番号を入力してご入室ください。', 'Your PIN appears here; enter it at the door from 15:00. Parking is free.', 't', 0, 0)`,
    args: [property.checkOutTime],
  });
  return client;
}
