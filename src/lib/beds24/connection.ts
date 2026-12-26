import "server-only";
import { and, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bookings, dailyInventoryRates, properties, type Property } from "@/db/schema";
import { syncProperty } from "@/lib/channel-sync/service";
import { todayInTokyo } from "@/lib/dates";
import { env, getSiteUrl, isDemoMode } from "@/lib/env";
import { sign, verifySignature } from "@/lib/signing";
import {
  Beds24Error,
  clearConnection,
  exchangeInviteCode,
  fetchAccount,
  fetchRooms,
  getConnection,
  refreshTokenOf,
  revokeRefreshToken,
  storeConnection,
} from "./client";
import { missingScopes } from "./mapping";
import type { Beds24Settings } from "./types";

/** 接続を始める前に必要なもの（null = 準備できている） */
export function connectionPrerequisite(): string | null {
  if (isDemoMode()) return "先にデータベース（Turso）を設定してください。デモモードでは Beds24 に接続できません";
  if (!env.betterAuthSecret) return "先に環境変数 BETTER_AUTH_SECRET を設定してください（接続情報の暗号化に使います）";
  return null;
}

/** 招待コードで接続する。許可が足りないコードは使わず、取り消してから知らせる */
export async function connectBeds24(code: string): Promise<void> {
  const issue = connectionPrerequisite();
  if (issue) throw new Beds24Error(issue, "config");
  const previous = refreshTokenOf(await getConnection());
  const issued = await exchangeInviteCode(code);
  const account = await fetchAccount(issued.token);
  const missing = missingScopes(account.scopes);
  if (missing.length) {
    await revokeRefreshToken(issued.refreshToken);
    throw new Beds24Error(`招待コードの許可が足りません（不足：${missing.join("、")}）。許可を選び直して、新しいコードを作ってください`, "rejected");
  }
  await storeConnection({ refreshToken: issued.refreshToken, token: issued.token, expiresIn: issued.expiresIn, account });
  // つなぎ直したときは、使わなくなった以前の許可を Beds24 側でも無効にする
  if (previous.source === "db" && previous.token) await revokeRefreshToken(previous.token);
}

export type RoomSettingsInput = Pick<Beds24Settings, "priceColumn" | "applyMinStay" | "useCleaningFee"> & { roomId: string };

/**
 * 使う部屋と設定を保存し、すぐに取り込む。取り込めなければ、設定を元に戻す。
 * （日別の空室・料金は取り込みが成功したときにまとめて置き換わるため、途中の状態は残らない）
 */
export async function saveRoomSettings(property: Property, input: RoomSettingsInput): Promise<{ ok: boolean; message: string }> {
  const [room] = await fetchRooms({ roomId: input.roomId });
  if (!room) return { ok: false, message: "Beds24 にこの部屋が見つかりません。部屋の一覧を読み込み直してください" };
  if (input.priceColumn > 0 && room.currency && room.currency !== "JPY") {
    return { ok: false, message: `Beds24 の物件の通貨が ${room.currency} です。サイトの料金は日本円のため、Beds24 側を JPY にするか「サイトの料金を使う」を選んでください` };
  }
  const settings: Beds24Settings = {
    propertyId: room.propertyId,
    propertyName: room.propertyName,
    roomName: room.roomName,
    priceColumn: input.priceColumn,
    applyMinStay: input.applyMinStay,
    useCleaningFee: input.useCleaningFee,
  };
  const db = await getDb();
  const before = {
    syncProvider: property.syncProvider,
    externalPropertyId: property.externalPropertyId,
    beds24Settings: property.beds24Settings,
    beds24Status: property.beds24Status,
    lastRatesSyncAt: property.lastRatesSyncAt,
  };
  await db
    .update(properties)
    .set({ syncProvider: "beds24", externalPropertyId: input.roomId, beds24Settings: settings, beds24Status: null, lastRatesSyncAt: null })
    .where(eq(properties.id, property.id));
  const [updated] = await db.select().from(properties).where(eq(properties.id, property.id)).limit(1);
  const { rates } = await syncProperty(updated);
  if (rates.ok) return { ok: true, message: rates.message };
  await db.update(properties).set(before).where(eq(properties.id, property.id));
  return { ok: false, message: rates.message };
}

/**
 * 連携を解除する。Beds24 で閉じていた日は「オーナー休止」として閉じたままにする
 * （ほかの予約サイトで埋まっている日が、解除した途端に空室へ戻らないように）。
 */
export async function disconnectBeds24(): Promise<{ ok: boolean; message: string }> {
  const db = await getDb();
  const linked = await db.select().from(properties).where(eq(properties.syncProvider, "beds24"));
  const ids = linked.map((p) => p.id);
  if (ids.length) {
    const inProgress = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(inArray(bookings.propertyId, ids), eq(bookings.status, "pending_payment"), isNotNull(bookings.channelPushAttemptedAt)))
      .limit(1);
    if (inProgress.length) return { ok: false, message: "いま確定の手続き中の予約があります。数分後にもう一度お試しください" };
    const today = todayInTokyo();
    const upcoming = and(inArray(dailyInventoryRates.propertyId, ids), gte(dailyInventoryRates.date, today));
    await db.batch([
      db
        .update(dailyInventoryRates)
        .set({ ownerBlocked: true })
        .where(and(upcoming, eq(dailyInventoryRates.isAvailable, false), isNull(dailyInventoryRates.bookingId))),
      db
        .update(dailyInventoryRates)
        .set({ isAvailable: true, minNights: null, maxNights: null, noCheckIn: false, noCheckOut: false, channelBlackout: false })
        .where(upcoming),
      db
        .update(bookings)
        .set({ channelPushStatus: "failed", channelIssue: "Beds24 との連携を解除しました。Beds24 側にこの予約が残っていれば、Beds24 の画面で取り消してください" })
        .where(and(inArray(bookings.propertyId, ids), eq(bookings.channelPushStatus, "cancel_pending"))),
      db
        .update(properties)
        .set({ syncProvider: "manual", externalPropertyId: null, beds24Settings: null, beds24Status: null, syncedCleaningFee: null, channelSyncRequestedAt: null })
        .where(inArray(properties.id, ids)),
    ]);
  }
  const { token, source } = refreshTokenOf(await getConnection());
  if (source === "db" && token) await revokeRefreshToken(token);
  await clearConnection();
  return { ok: true, message: "Beds24 との連携を解除しました" };
}

/* -------------------------------------------------------------------------- */
/* 変更通知（Webhook）の受け口                                                   */
/* -------------------------------------------------------------------------- */
const WEBHOOK_PAYLOAD = "beds24-webhook";

/** Beds24 に登録する URL。鍵を含むため、管理画面にだけ表示する */
export function beds24WebhookUrl(): string {
  return `${getSiteUrl()}/api/webhooks/beds24?key=${sign(WEBHOOK_PAYLOAD)}`;
}

export function isWebhookKeyValid(key: string | null): boolean {
  return verifySignature(WEBHOOK_PAYLOAD, key);
}
