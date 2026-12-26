"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { bookings } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { requireAdmin } from "@/lib/auth";
import { cancelBooking } from "@/lib/booking/cancel";
import { BookingError, getBookingById } from "@/lib/booking/service";
import { writeSyncLog } from "@/lib/channel-sync/service";
import { isEmailEnabled } from "@/lib/env";
import { sendBookingConfirmation } from "@/lib/email/notifications";
import { formatJPY } from "@/lib/money";
import { getPropertyById } from "@/lib/properties";
import { refreshPublicPages } from "@/lib/public-pages";

const cancelSchema = z.object({
  bookingId: z.string().min(1).max(64),
  refundAmount: z.coerce.number().int().min(0).max(100_000_000),
  paidBefore: z.boolean(),
  refundedBefore: z.coerce.number().int().min(0),
  reason: z.string().trim().max(500).default(""),
  notifyGuest: z.boolean(),
});

export async function cancelBookingAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const parsed = cancelSchema.safeParse({
    bookingId: formData.get("bookingId"),
    refundAmount: formData.get("refundAmount") || 0,
    paidBefore: formData.get("paidBefore") === "1",
    refundedBefore: formData.get("refundedBefore") || 0,
    reason: formData.get("reason") ?? "",
    notifyGuest: formData.get("notifyGuest") === "on",
  });
  if (!parsed.success) return fail("入力内容を確認してください（返金額は0以上の整数）");
  try {
    const updated = await cancelBooking(parsed.data.bookingId, {
      refundAmount: parsed.data.refundAmount,
      seen: { paid: parsed.data.paidBefore, refunded: parsed.data.refundedBefore },
      reason: parsed.data.reason,
      notifyGuest: parsed.data.notifyGuest,
    });
    const refunded = updated.refundAmount - parsed.data.refundedBefore;
    await writeSyncLog({
      propertyId: updated.propertyId,
      provider: "admin",
      syncType: "audit",
      status: "success",
      message: `予約キャンセル: ${updated.bookingCode} 返金 ${formatJPY(refunded)}（${session.user.email}）${parsed.data.reason ? ` 理由: ${parsed.data.reason}` : ""}`,
    });
  } catch (error) {
    if (error instanceof BookingError) return fail(error.message);
    console.error("[admin] cancel failed", error);
    return fail(`キャンセル処理に失敗しました：${(error as Error).message}`);
  }
  // キャンセル後はフォーム自体が非表示になるため、結果はページ上部のバナーで伝える
  const notified = parsed.data.notifyGuest && isEmailEnabled() ? "1" : "0";
  refreshPublicPages();
  redirect(`/admin/bookings/${encodeURIComponent(parsed.data.bookingId)}?cancelled=1&notified=${notified}`);
}

export async function resendConfirmationAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(formData.get("bookingId") ?? "");
  const booking = await getBookingById(id);
  if (!booking) return fail("予約が見つかりません");
  if (booking.status !== "confirmed") return fail("確定済みの予約のみ送信できます");
  if (!isEmailEnabled()) return fail("メール送信が未設定です（RESEND_API_KEY）");
  const property = await getPropertyById(booking.propertyId);
  if (!property) return fail("物件が見つかりません");
  const sent = await sendBookingConfirmation(booking, property).catch(() => false);
  if (!sent) return fail("送信に失敗しました。時間をおいて再度お試しください");
  const db = await getDb();
  await db.update(bookings).set({ confirmationEmailSentAt: new Date() }).where(eq(bookings.id, id));
  refresh();
  return ok(`${booking.guestEmail} へ確認メールを再送しました`);
}
