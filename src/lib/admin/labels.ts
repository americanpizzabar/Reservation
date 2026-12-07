import type { AddonPricingType, BookingPurpose, LicenseType, MediaCategory, SyncProvider } from "@/db/schema";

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
};

export const PURPOSE_LABEL: Record<BookingPurpose, string> = { stay: "宿泊", studio: "撮影利用", showroom: "ショールーム体験" };

export const LICENSE_LABEL: Record<LicenseType, string> = {
  minpaku: "住宅宿泊事業（民泊新法）届出",
  ryokan: "旅館業 許可",
  tokku: "国家戦略特区（特区民泊）認定",
};

export const PROVIDER_LABEL: Record<SyncProvider, string> = {
  airbnb_mirror: "Airbnb 価格ミラーリング（Phase 1）",
  beds24: "Beds24 API（Phase 2）",
  manual: "手動（同期なし）",
  mock: "デモ（疑似Airbnb）",
};
