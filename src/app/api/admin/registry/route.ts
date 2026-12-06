import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { registryRows } from "@/lib/admin/queries";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { countryOptions } from "@/lib/countries";
import { toCsv } from "@/lib/csv";
import { addDays, isISODate, todayInTokyo } from "@/lib/dates";

/**
 * GET /api/admin/registry?from&to&property&includeCancelled=1
 * 宿泊者名簿CSV（旅館業法・住宅宿泊事業法の記載事項：氏名・住所・職業・国籍・旅券番号・宿泊日）
 */
export async function GET(request: NextRequest) {
  const session = await getAdminSession().catch(() => null);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const today = todayInTokyo();
  const from = isISODate(sp.get("from")) ? sp.get("from")! : addDays(today, -30);
  const to = isISODate(sp.get("to")) ? sp.get("to")! : addDays(today, 60);
  const rows = await registryRows({
    from,
    to,
    propertyId: sp.get("property") || undefined,
    includeCancelled: sp.get("includeCancelled") === "1",
  });
  const countries = new Map(countryOptions("ja").map((c) => [c.code, c.name]));
  const csv = toCsv(
    ["物件", "予約番号", "予約状態", "チェックイン", "チェックアウト", "区分", "氏名", "国籍", "住所", "職業", "旅券番号", "旅券画像", "電話", "メール"],
    rows.map((r) => [
      r.propertyName,
      r.bookingCode,
      r.status === "confirmed" ? "確定" : "キャンセル",
      r.checkIn,
      r.checkOut,
      r.guest.isPrimary ? "代表者" : "同行者",
      r.guest.fullName,
      countries.get(r.guest.nationality) ?? r.guest.nationality,
      r.guest.address,
      r.guest.occupation,
      r.guest.passportNumber ?? "",
      r.guest.passportImageR2Key ? "あり" : "",
      r.guest.phone ?? "",
      r.guest.email ?? "",
    ]),
  );
  await writeSyncLog({
    propertyId: sp.get("property") || null,
    provider: "admin",
    syncType: "audit",
    status: "success",
    message: `宿泊者名簿CSVを出力: ${from}〜${to} ${rows.length}名（${session.user.email}）`,
  });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="guest-registry_${from}_${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
