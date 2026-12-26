"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { bookings, properties, type Property } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/admin/action-result";
import { requireAdmin } from "@/lib/auth";
import { fetchAccount } from "@/lib/beds24/client";
import { connectBeds24, disconnectBeds24, saveRoomSettings } from "@/lib/beds24/connection";
import { missingScopes } from "@/lib/beds24/mapping";
import { moveSiteBlocks } from "@/lib/beds24/sync";
import { cancelInChannel, registerInChannel } from "@/lib/booking/channel";
import { syncProperty, writeSyncLog } from "@/lib/channel-sync/service";
import { ChannelSyncError } from "@/lib/channel-sync/types";
import { refreshPublicPages } from "@/lib/public-pages";

async function audit(propertyId: string | null, message: string, email: string) {
  await writeSyncLog({ propertyId, provider: "admin", syncType: "audit", status: "success", message: `${message}（${email}）` });
}

/** Beds24 との通信で起きる失敗は、そのまま画面に出せる日本語の文になっている */
function failure(context: string, error: unknown): ActionResult {
  if (error instanceof ChannelSyncError) return fail(error.message);
  console.error(`[admin/beds24] ${context} failed`, (error as Error).message);
  return fail("処理に失敗しました。時間をおいて再度お試しください");
}

async function linkedProperty(): Promise<Property | null> {
  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.syncProvider, "beds24")).limit(1);
  return property ?? null;
}

/* -------------------------------------------------------------------------- */
/* 接続と設定                                                                   */
/* -------------------------------------------------------------------------- */
// HTTP ヘッダーに入れて送るため、空白や改行を含まない文字だけを受け付ける
const codeSchema = z
  .string()
  .trim()
  .regex(/^[\x21-\x7e]{16,4000}$/);

export async function connectBeds24Action(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const code = codeSchema.safeParse(formData.get("code"));
  if (!code.success) return fail("招待コードを正しく貼り付けてください（空白や改行は含まれません）");
  try {
    await connectBeds24(code.data);
  } catch (error) {
    return failure("connect", error);
  }
  await audit(null, "Beds24 に接続", session.user.email);
  const property = await linkedProperty();
  if (!property) {
    refresh();
    return ok("Beds24 に接続しました。続けて、使う部屋と料金を選んでください");
  }
  // 接続し直したときは、選んである部屋を取り込めるかまで確かめる
  const { rates } = await syncProperty(property);
  refreshPublicPages();
  refresh();
  return rates.ok ? ok(`Beds24 に接続し直しました（${rates.message}）`) : fail(`接続し直しましたが、選んである部屋を取り込めませんでした：${rates.message}`);
}

const roomSchema = z.object({
  propertyId: z.string().min(1).max(64),
  roomId: z.string().regex(/^\d{1,18}$/),
  priceColumn: z.coerce.number().int().min(0).max(16),
  applyMinStay: z.boolean(),
  useCleaningFee: z.boolean(),
});

export async function saveBeds24RoomAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const parsed = roomSchema.safeParse({
    propertyId: formData.get("propertyId"),
    roomId: formData.get("roomId"),
    priceColumn: formData.get("priceColumn"),
    applyMinStay: formData.get("applyMinStay") === "on",
    useCleaningFee: formData.get("useCleaningFee") === "on",
  });
  if (!parsed.success) return fail("部屋と料金を選んでください");
  const { propertyId, ...input } = parsed.data;
  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.id, propertyId)).limit(1);
  if (!property) return fail("物件が見つかりません");
  const linked = await linkedProperty();
  if (linked && linked.id !== propertyId) return fail(`「${linked.name}」が Beds24 と連携中です。先に連携を解除してください`);
  try {
    const result = await saveRoomSettings(property, input);
    refreshPublicPages();
    refresh();
    if (!result.ok) return fail(`取り込めなかったため、設定を元に戻しました：${result.message}`);
    await audit(propertyId, `Beds24 の設定を保存: 部屋 ${input.roomId} / 料金 ${input.priceColumn || "サイトの設定"} / 最低泊数の反映 ${input.applyMinStay ? "する" : "しない"}`, session.user.email);
    return ok(`保存して取り込みました（${result.message}）`);
  } catch (error) {
    return failure("save room", error);
  }
}

/** 接続の確認：認証と許可を Beds24 に問い合わせる */
export async function testBeds24Action(_prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  try {
    const account = await fetchAccount();
    const missing = missingScopes(account.scopes);
    return missing.length
      ? fail(`接続できていますが、許可が足りません（不足：${missing.join("、")}）。新しい招待コードで接続し直してください`)
      : ok(`接続できています（アカウント ${account.ownerId ?? "—"}）`);
  } catch (error) {
    return failure("test", error);
  }
}

export async function syncBeds24Action(_prev: ActionResult): Promise<ActionResult> {
  await requireAdmin();
  const property = await linkedProperty();
  if (!property) return fail("先に部屋を選んでください");
  try {
    const { rates } = await syncProperty(property);
    refreshPublicPages();
    refresh();
    return rates.ok ? ok(rates.message) : fail(rates.message);
  } catch (error) {
    return failure("sync", error);
  }
}

export async function disconnectBeds24Action(_prev: ActionResult): Promise<ActionResult> {
  const session = await requireAdmin();
  try {
    const result = await disconnectBeds24();
    if (!result.ok) return fail(result.message);
    await audit(null, "Beds24 との連携を解除", session.user.email);
    refreshPublicPages();
    refresh();
    return ok(`${result.message}。閉じていた日は「オーナーブロック」として残しています`);
  } catch (error) {
    return failure("disconnect", error);
  }
}

/** サイトだけで閉じている日を、Beds24 の休止日に移す（他の予約サイトも閉じる） */
export async function moveSiteBlocksAction(_prev: ActionResult): Promise<ActionResult> {
  const session = await requireAdmin();
  const property = await linkedProperty();
  if (!property) return fail("Beds24 と連携していません");
  try {
    const { moved, cleared } = await moveSiteBlocks(property);
    await audit(property.id, `サイトだけで閉じていた日を Beds24 に移動: 休止 ${moved}日 / 予約済み・休止済み ${cleared}日`, session.user.email);
    refreshPublicPages();
    refresh();
    return ok(`${moved}日を Beds24 の休止日にしました${cleared ? `（Beds24 ですでに埋まっている ${cleared}日は、そのままです）` : ""}`);
  } catch (error) {
    return failure("move blocks", error);
  }
}

/* -------------------------------------------------------------------------- */
/* 予約ごとの操作                                                                */
/* -------------------------------------------------------------------------- */
const bookingIdOf = (formData: FormData) => String(formData.get("bookingId") ?? "").slice(0, 64);

export async function registerInBeds24Action(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const id = bookingIdOf(formData);
  try {
    const result = await registerInChannel(id);
    if (result.ok) await audit(null, `予約を Beds24 に登録: ${id}`, session.user.email);
    refresh();
    return result.ok ? ok(result.message) : fail(result.message);
  } catch (error) {
    return failure("register booking", error);
  }
}

export async function retryChannelCancelAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  try {
    const done = await cancelInChannel(bookingIdOf(formData));
    refreshPublicPages();
    refresh();
    return done ? ok("Beds24 の予約を取り消しました") : fail("取り消せませんでした。同期モニターで内容を確認してください");
  } catch (error) {
    return failure("retry cancel", error);
  }
}

export async function dismissChannelIssueAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireAdmin();
  const db = await getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingIdOf(formData))).limit(1);
  if (!booking) return fail("予約が見つかりません");
  await db
    .update(bookings)
    // 確認した予約は、以後の照合と未登録の一覧から外す（取消の処理待ちはそのまま続ける）
    .set({ channelIssue: null, ...(booking.channelPushStatus === "cancel_pending" ? {} : { channelPushStatus: "settled" as const }) })
    .where(eq(bookings.id, booking.id));
  await audit(booking.propertyId, `Beds24 との食い違いを確認済みに: ${booking.bookingCode} ${booking.channelIssue ?? ""}`, session.user.email);
  refresh();
  return ok("確認済みにしました");
}
