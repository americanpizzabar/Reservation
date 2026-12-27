import type { AddonPricingType, Booking, BookingPurpose, ChannelPushStatus, LicenseType, MediaCategory, SyncProvider } from "@/db/schema";
import type { SyncType } from "@/lib/channel-sync/service";

export const MEDIA_CATEGORY_LABEL: Record<MediaCategory, string> = {
  exterior: "外観",
  view: "眺望",
  living: "リビング",
  lighting: "照明",
  dining: "キッチン・ダイニング",
  bedroom: "寝室",
  bath: "バスルーム",
  bbq: "アウトドア（BBQ・サウナ等）",
};

export const PRICING_TYPE_LABEL: Record<AddonPricingType, string> = {
  per_stay: "1回あたり",
  per_night: "1泊あたり",
  per_guest: "1名あたり",
  per_unit: "数量単位",
  per_hour: "1時間あたり",
};

export const PURPOSE_LABEL: Record<BookingPurpose, string> = { stay: "宿泊", studio: "撮影利用", showroom: "ショールーム体験" };

export const LICENSE_LABEL: Record<LicenseType, string> = {
  minpaku: "住宅宿泊事業（民泊新法）届出",
  ryokan: "旅館業 許可",
  tokku: "国家戦略特区（特区民泊）認定",
};

export const PROVIDER_LABEL: Record<SyncProvider, string> = {
  airbnb_mirror: "Airbnb 価格ミラーリング（Phase 1）",
  beds24: "Beds24 連携（Phase 2）",
  manual: "手動（同期なし）",
  mock: "デモ（疑似Airbnb）",
};

/** 記録とお知らせメールの種別 */
export const SYNC_TYPE_LABEL: Record<SyncType, string> = {
  rates: "空室・料金",
  ical_import: "iCal取込",
  quote_verify: "決済前検証",
  push_booking: "予約登録",
  cancel_booking: "予約取消",
  refund: "返金",
  maintenance: "メンテナンス",
  email: "メール",
  audit: "操作ログ",
};

const CHANNEL_PUSH_LABEL: Record<ChannelPushStatus, string> = {
  pending: "未登録",
  pushed: "登録済み",
  skipped: "対象外（iCal エクスポートで連携）",
  failed: "登録なし",
  cancel_pending: "取消の処理待ち（自動でやり直します）",
  cancelled: "取消済み",
  settled: "確認済み（照合の対象外）",
};

/** お客様がカードの入力を終え、Beds24 への登録の結果を待っている予約か */
export function isRegistering(booking: Pick<Booking, "status" | "channelPushAttemptedAt">): boolean {
  return booking.status === "pending_payment" && booking.channelPushAttemptedAt != null;
}

/** 連携先とのやり取りの状況 */
export function channelPushLabel(booking: Pick<Booking, "status" | "channelPushStatus" | "channelPushAttemptedAt" | "externalBookingId">): string {
  if (isRegistering(booking) && !booking.externalBookingId) return "登録の結果待ち（自動でやり直します）";
  // 連携を解除したあとなど、連携先に予約が残っているかもしれないとき
  if (booking.channelPushStatus === "failed" && booking.externalBookingId) return "取消の確認が必要";
  return CHANNEL_PUSH_LABEL[booking.channelPushStatus];
}

/** Beds24 の招待コードを作るときに選ぶ許可 */
export const BEDS24_SCOPE_LABEL: Record<string, string> = {
  "read:bookings": "予約の読み取り",
  "write:bookings": "予約の登録と取消",
  "write:bookings-personal": "宿泊者の氏名・連絡先の登録",
  "write:bookings-financial": "予約の料金の登録",
  "read:inventory": "空室と料金の読み取り",
  "write:inventory": "休止日の設定",
  "read:properties": "物件と部屋の一覧の読み取り",
};
