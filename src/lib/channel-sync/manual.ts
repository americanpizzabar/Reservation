import type { ChannelSyncAdapter } from "./types";

/** 外部同期なし（手動上書き価格・デフォルト単価・iCal のみで運用） */
export class ManualAdapter implements ChannelSyncAdapter {
  readonly provider = "manual" as const;

  configurationIssue(): string | null {
    return null;
  }

  async fetchDailyRatesAndAvailability() {
    return { currency: "JPY", cleaningFee: null, days: [], warnings: ["手動運用：価格同期はありません"] };
  }

  async verifyRealTimeQuote() {
    return { verified: false, available: true, accommodationTotal: null, cleaningFee: null, minNights: null };
  }

  async pushBooking() {
    return { externalBookingId: null, skipped: true };
  }

  async cancelBooking() {
    return { ok: true, skipped: true };
  }
}
