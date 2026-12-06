import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookingGuests, bookings } from "@/db/schema";
import { getAdminSession } from "@/lib/auth";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { isR2Enabled } from "@/lib/env";
import { PASSPORT_URL_TTL_SECONDS, presignPrivateDownload } from "@/lib/storage";

/**
 * GET /api/admin/passport/[guestId]
 * 旅券画像を有効期限5分の署名付きURLへリダイレクト（閲覧は監査ログに記録）
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/admin/passport/[guestId]">) {
  const session = await getAdminSession().catch(() => null);
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { guestId } = await ctx.params;
  const db = await getDb();
  const [row] = await db
    .select({ key: bookingGuests.passportImageR2Key, name: bookingGuests.fullName, code: bookings.bookingCode, propertyId: bookings.propertyId })
    .from(bookingGuests)
    .innerJoin(bookings, eq(bookings.id, bookingGuests.bookingId))
    .where(eq(bookingGuests.id, guestId))
    .limit(1);
  if (!row?.key) return new Response("Not found", { status: 404 });
  if (!isR2Enabled()) return new Response("Storage is not configured", { status: 503 });

  const url = await presignPrivateDownload(row.key, PASSPORT_URL_TTL_SECONDS);
  await writeSyncLog({
    propertyId: row.propertyId,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `旅券画像を閲覧: ${row.code} / ${row.name}（${session.user.email}）`,
  });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
