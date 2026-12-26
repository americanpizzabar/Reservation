import "server-only";
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { dailyInventoryRates, type Property } from "@/db/schema";
import { todayInTokyo } from "@/lib/dates";

/**
 * 空室・料金の取り込み元をやめる・変えるときの後始末。
 * 取り込みをやめると、取り込みで閉じた日を開け直すものがなくなる。予約が入っている日かもしれないため閉じたままにし、
 * 管理画面から開けられるよう「オーナーブロック」に置き換える。料金と最低泊数などの条件は、物件に登録した内容に戻す。
 * close の文の件数の合計が、閉じたままにした日数になる（close をすべて行ってから clear を行う）。
 */
type Release = { close: unknown[]; clear: unknown[] };

const NO_CONDITIONS = { minNights: null, maxNights: null, noCheckIn: false, noCheckOut: false, channelBlackout: false };
const NO_PRICE = { syncedPrice: null, priceSyncedAt: null, source: null };

function upcomingDays(propertyIds: string[]) {
  return and(inArray(dailyInventoryRates.propertyId, propertyIds), gte(dailyInventoryRates.date, todayInTokyo()));
}

/** 掲載サイト・Beds24 から取り込んだ空室・条件・料金を手放す */
export function releaseChannelDays(db: Database, propertyIds: string[]): Release {
  const upcoming = upcomingDays(propertyIds);
  return {
    close: [
      db
        .update(dailyInventoryRates)
        .set({ ownerBlocked: true })
        .where(and(upcoming, eq(dailyInventoryRates.isAvailable, false), eq(dailyInventoryRates.ownerBlocked, false), isNull(dailyInventoryRates.bookingId))),
    ],
    clear: [db.update(dailyInventoryRates).set({ isAvailable: true, ...NO_CONDITIONS, ...NO_PRICE, updatedAt: new Date() }).where(upcoming)],
  };
}

/** iCal で取り込んだ予約済みの日を手放す */
function releaseIcalDays(db: Database, propertyIds: string[]): Release {
  const closed = and(upcomingDays(propertyIds), eq(dailyInventoryRates.icalBlocked, true));
  return {
    close: [
      db
        .update(dailyInventoryRates)
        .set({ ownerBlocked: true })
        .where(and(closed, eq(dailyInventoryRates.ownerBlocked, false), isNull(dailyInventoryRates.bookingId))),
    ],
    clear: [db.update(dailyInventoryRates).set({ icalBlocked: false, updatedAt: new Date() }).where(closed)],
  };
}

export type SourceSettings = Pick<Property, "syncProvider" | "externalPropertyId" | "airbnbIcalUrl">;

export type SourceChange = Release & {
  /** 物件に加える変更（前の取り込み元の清掃費と取り込み時刻を引き継がない） */
  patch: Partial<Pick<Property, "syncedCleaningFee" | "lastRatesSyncAt" | "lastIcalSyncAt">>;
  /** 保存した後、すぐに取り込むもの */
  reads: ("rates" | "ical")[];
};

/** 管理画面で取り込み元の設定を変えたときに、あわせて行うこと（Beds24 は対象外。接続と解除は専用の画面で行う） */
export function planSourceChange(db: Database, before: Property, next: SourceSettings): SourceChange {
  const providerChanged = before.syncProvider !== next.syncProvider;
  const listingChanged = before.externalPropertyId !== next.externalPropertyId;
  const calendarChanged = before.airbnbIcalUrl !== next.airbnbIcalUrl;
  const releases: Release[] = [];
  if (providerChanged && before.syncProvider !== "manual") {
    releases.push(releaseChannelDays(db, [before.id]));
  } else if (listingChanged) {
    // 別の掲載ページに変えた場合：空室は次の取り込みで置き換わる。料金と条件は、前の掲載ページのものを残さない
    releases.push({ close: [], clear: [db.update(dailyInventoryRates).set({ ...NO_CONDITIONS, ...NO_PRICE, updatedAt: new Date() }).where(upcomingDays([before.id]))] });
  }
  if (calendarChanged && !next.airbnbIcalUrl) releases.push(releaseIcalDays(db, [before.id]));
  return {
    close: releases.flatMap((r) => r.close),
    clear: releases.flatMap((r) => r.clear),
    patch: {
      ...(providerChanged || listingChanged ? { syncedCleaningFee: null, lastRatesSyncAt: null } : {}),
      ...(calendarChanged ? { lastIcalSyncAt: null } : {}),
    },
    reads: [
      ...(calendarChanged && next.airbnbIcalUrl ? ["ical" as const] : []),
      ...((providerChanged || listingChanged) && next.syncProvider === "airbnb_mirror" && next.externalPropertyId ? ["rates" as const] : []),
    ],
  };
}
