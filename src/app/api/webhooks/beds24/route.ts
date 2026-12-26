import { after } from "next/server";
import { jsonError } from "@/lib/api";
import { isWebhookKeyValid } from "@/lib/beds24/connection";
import { noteChange, runRequestedSync } from "@/lib/beds24/sync";
import { isDemoMode } from "@/lib/env";
import { refreshPublicPages } from "@/lib/public-pages";

/**
 * POST /api/webhooks/beds24?key=...
 * Beds24 の「Inventory Webhook」（予約・在庫・料金が変わったときの通知）。
 * 通知に含まれるのは部屋のIDだけなので、内容は API で読み直す。2xx を返さないと Beds24 が再送する。
 */
export async function POST(request: Request) {
  if (isDemoMode()) return jsonError("not_configured", "Beds24 webhook is not configured", 503);
  if (!isWebhookKeyValid(new URL(request.url).searchParams.get("key"))) return jsonError("unauthorized", "unauthorized", 401);
  const body = (await request.json().catch(() => null)) as { roomId?: unknown } | null;
  const roomId = String(body?.roomId ?? "");
  if (!/^\d{1,18}$/.test(roomId)) return jsonError("bad_request", "roomId is required", 400);

  const change = await noteChange(roomId);
  if (!change) return Response.json({ received: true, ignored: true });
  after(async () => {
    try {
      if (await runRequestedSync(change.propertyId, change.marker)) refreshPublicPages();
    } catch (error) {
      console.error("[beds24-webhook] sync failed", (error as Error).message);
    }
  });
  return Response.json({ received: true });
}
