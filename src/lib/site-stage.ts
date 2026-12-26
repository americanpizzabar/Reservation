import "server-only";
import { cache } from "react";
import type { Property } from "@/db/schema";
import { isDemoMode, isDemoPaymentAllowed, isStripeEnabled, isStripeTestMode } from "./env";
import { getSiteProperty } from "./properties";

/**
 * サイトの状態
 *  demo      … データベース未接続。サンプルの料金と予約で動く
 *  preparing … 本番のデータベースで動いているが、予約の受付前（料金と空室は仮のものとして案内し、検索エンジンには載せない）
 *  open      … 予約を受付中
 */
export type SiteStage = "demo" | "preparing" | "open";

type ChannelFields = Pick<Property, "syncProvider" | "externalPropertyId" | "airbnbIcalUrl">;

/** 他の予約サイトで埋まった日を知る方法が決まっているか（「手動」は、オーナーが自分で管理すると決めた場合） */
export function hasAvailabilitySource(property: ChannelFields): boolean {
  switch (property.syncProvider) {
    case "beds24":
    case "manual":
      return true;
    case "airbnb_mirror":
      return Boolean(property.externalPropertyId || property.airbnbIcalUrl);
    default:
      return false;
  }
}

/** 予約の受付を始めるために、まだ足りないもの（公開中の物件・決済・空室の確認方法） */
export function remainingSteps(property: ChannelFields | null): ("property" | "payments" | "availability")[] {
  return [
    ...(property ? [] : ["property" as const]),
    ...(isStripeEnabled() && !isStripeTestMode() ? [] : ["payments" as const]),
    ...(property && hasAvailabilitySource(property) ? [] : ["availability" as const]),
  ];
}

/**
 * 予約の受け付け方
 *  open   … 実際に請求する予約を受け付ける
 *  trial  … 請求のない試し予約（デモ決済・Stripe のテスト用の鍵）
 *  closed … 受け付けない（支払い方法がない、または他の予約サイトとの重複を防げない）
 */
export function bookingState(property: ChannelFields): "open" | "trial" | "closed" {
  if (isDemoPaymentAllowed() || (isStripeEnabled() && isStripeTestMode())) return "trial";
  return remainingSteps(property).length ? "closed" : "open";
}

export const getSiteStage = cache(async (): Promise<SiteStage> => {
  if (isDemoMode()) return "demo";
  const property = await getSiteProperty();
  return property && bookingState(property) === "open" ? "open" : "preparing";
});
