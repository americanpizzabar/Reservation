import "server-only";
import type { Property } from "@/db/schema";
import {
  Beds24Error,
  fetchAvailability,
  fetchBookingsArriving,
  fetchBookingsById,
  fetchCalendar,
  fetchRooms,
  getConnection,
  refreshTokenOf,
  writeBooking,
} from "@/lib/beds24/client";
import { isOurBooking, messagesOf, toBeds24Booking, toDailyRates, writtenId } from "@/lib/beds24/mapping";
import type { Beds24Room, Beds24WriteResult } from "@/lib/beds24/types";
import { addDays, eachNight, type ISODate } from "@/lib/dates";
import { isDemoMode } from "@/lib/env";
import { MAX_STAY_NIGHTS } from "@/lib/pricing";
import type {
  ChannelBookingKey,
  ChannelBookingPayload,
  ChannelCancelResult,
  ChannelPushResult,
  ChannelQuoteResult,
  ChannelRatesResult,
  ChannelSyncAdapter,
} from "./types";

/** 部屋の情報（泊数の数え方・清掃費など）を読み直す間隔 */
const ROOM_MAX_AGE_MS = 24 * 3600_000;

/**
 * Phase 2: サイトコントローラー（Beds24 API V2）アダプター
 *  - external_property_id は Beds24 の roomId。接続・部屋・料金の設定は管理画面「Beds24連携」で行う
 *  - 予約は「満室なら保存しない」指定で Beds24 に登録し、登録できた予約だけを確定する（docs/beds24.md）
 */
export class Beds24Adapter implements ChannelSyncAdapter {
  readonly provider = "beds24" as const;
  readonly registersBeforeConfirm = true;

  constructor(private readonly property: Pick<Property, "beds24Settings" | "beds24Status">) {}

  async configurationIssue(roomId: string | null) {
    if (isDemoMode()) return "デモモードでは Beds24 に接続しません";
    if (!roomId || !this.property.beds24Settings) return "Beds24 の部屋が選ばれていません（「Beds24連携」で設定してください）";
    const { token, unreadable } = refreshTokenOf(await getConnection());
    if (unreadable) return "保存した接続情報を読み取れません（「Beds24連携」で接続し直してください）";
    return token ? null : "Beds24 に接続されていません（「Beds24連携」で接続してください）";
  }

  async fetchDailyRatesAndAvailability(roomId: string, from: ISODate, to: ISODate): Promise<ChannelRatesResult> {
    const settings = this.settings();
    const [room, ranges, availability] = await Promise.all([
      this.room(roomId),
      fetchCalendar(roomId, from, to),
      fetchAvailability(roomId, from, to),
    ]);
    // 連携した後に Beds24 の通貨が変えられた場合：外貨の金額を円として売らないよう、取り込まない
    const currency = room.info?.currency ?? "JPY";
    if (settings.priceColumn > 0 && currency !== "JPY") {
      throw new Beds24Error(`Beds24 の物件の通貨が ${currency} です。日本円（JPY）に戻すか、「Beds24連携」で「サイトの料金を使う」を選んでください`, "config");
    }
    const { days, summary } = toDailyRates({ ranges, availability, from, to, settings, room: room.info });
    const warnings: string[] = [];
    if (settings.priceColumn > 0 && summary.priced === 0) {
      warnings.push(`Beds24 の「料金${settings.priceColumn}」に金額が1日も入っていないため、すべての日を受付停止にしています`);
    }
    return {
      currency,
      cleaningFee: settings.useCleaningFee ? (room.info?.cleaningFee ?? null) : null,
      days,
      warnings,
      authoritative: true,
      beds24Status: { ...summary, syncedAt: new Date().toISOString(), room: room.info, roomCheckedAt: room.checkedAt },
    };
  }

  async verifyRealTimeQuote(roomId: string, checkIn: ISODate, checkOut: ISODate): Promise<ChannelQuoteResult> {
    // 泊数の条件は先の日付も見て決まるため、最長の滞在日数ぶん先まで取得する
    const result = await this.fetchDailyRatesAndAvailability(roomId, checkIn, addDays(checkOut, MAX_STAY_NIGHTS));
    const days = result.days.filter((d) => d.date <= checkOut);
    const nights = days.filter((d) => d.date < checkOut);
    const prices = nights.map((d) => d.price);
    return {
      verified: true,
      available: nights.length === eachNight(checkIn, checkOut).length && nights.every((d) => d.available),
      accommodationTotal: prices.every((p) => p != null) ? prices.reduce<number>((sum, p) => sum + p!, 0) : null,
      cleaningFee: result.cleaningFee,
      minNights: nights[0]?.minNights ?? null,
      days,
    };
  }

  /**
   * 予約の登録。応答が途切れて結果が分からないときは、登録し直す前に必ず照会する。
   * 照会もできなければ例外を投げ、呼び出し側（予約の確定処理）があとで再開する。
   */
  async pushBooking(b: ChannelBookingPayload): Promise<ChannelPushResult> {
    if (b.attemptedBefore) {
      const existing = await this.findBooking(b);
      if (existing) return { status: "registered", externalBookingId: existing };
    }
    let result: Beds24WriteResult;
    try {
      result = await writeBooking(toBeds24Booking(b));
    } catch (error) {
      if (error instanceof Beds24Error && error.kind === "unknown") {
        const existing = await this.findBooking(b).catch(() => null);
        if (existing) return { status: "registered", externalBookingId: existing };
      }
      if (error instanceof Beds24Error && error.kind === "rejected") return this.explainRefusal(b, error.message);
      throw error;
    }
    // success が false でも、予約自体は作られていることがある（IDの有無で判断する）
    const id = writtenId(result);
    if (id) {
      return { status: "registered", externalBookingId: id, message: messagesOf([...(result.errors ?? []), ...(result.warnings ?? [])]) || undefined };
    }
    return this.explainRefusal(b, messagesOf(result.errors) || "理由の記載なし");
  }

  async findBooking(b: ChannelBookingKey): Promise<string | null> {
    const found = (await fetchBookingsArriving(b.externalPropertyId, b.checkIn)).find((x) => isOurBooking(x, b));
    return found ? String(found.id) : null;
  }

  async cancelBooking(externalBookingId: string): Promise<ChannelCancelResult> {
    let message = "";
    try {
      const result = await writeBooking({ id: Number(externalBookingId), status: "cancelled" });
      if (result.success !== false) return { ok: true };
      message = messagesOf(result.errors);
    } catch (error) {
      if (!(error instanceof Beds24Error && error.kind === "rejected")) throw error;
      message = error.message;
    }
    // 断られた場合でも、すでに取り消し・削除されていれば完了とみなす
    const [remote] = await fetchBookingsById([externalBookingId]);
    if (!remote || remote.status === "cancelled") return { ok: true, message: "Beds24 側で取り消し済み" };
    return { ok: false, message: message || "理由の記載なし" };
  }

  private settings() {
    const settings = this.property.beds24Settings;
    if (!settings) throw new Beds24Error("Beds24 の部屋が選ばれていません", "config");
    return settings;
  }

  /** 部屋の情報。1日1回だけ読み直し、読み直せなければ前回の情報を使う */
  private async room(roomId: string): Promise<{ info: Beds24Room | null; checkedAt: string | null }> {
    const status = this.property.beds24Status;
    const known = status?.room && String(status.room.roomId) === roomId ? status.room : null;
    if (known && status?.roomCheckedAt && Date.now() - Date.parse(status.roomCheckedAt) < ROOM_MAX_AGE_MS) {
      return { info: known, checkedAt: status.roomCheckedAt };
    }
    try {
      const [room] = await fetchRooms({ roomId });
      if (room) return { info: room, checkedAt: new Date().toISOString() };
    } catch (error) {
      if (!known) throw error;
    }
    return { info: known, checkedAt: known ? (status?.roomCheckedAt ?? null) : null };
  }

  /** 登録を断られた理由の切り分け：登録済み → 満室 → それ以外 の順に確かめる */
  private async explainRefusal(b: ChannelBookingPayload, message: string): Promise<ChannelPushResult> {
    const existing = await this.findBooking(b);
    if (existing) return { status: "registered", externalBookingId: existing };
    const quote = await this.verifyRealTimeQuote(b.externalPropertyId, b.checkIn, b.checkOut);
    return { status: quote.available ? "rejected" : "unavailable", message };
  }
}
