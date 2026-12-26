import "server-only";
import { addDays, eachDay, type ISODate } from "@/lib/dates";
import { env } from "@/lib/env";
import {
  ChannelSyncError,
  fetchWithTimeout,
  type ChannelBookingPayload,
  type ChannelDailyRate,
  type ChannelQuoteResult,
  type ChannelRatesResult,
  type ChannelSyncAdapter,
} from "./types";

/**
 * Phase 2: サイトコントローラー（Beds24 API v2）アダプター
 * external_property_id には Beds24 の roomId を設定します。
 * 認証: BEDS24_REFRESH_TOKEN（長期トークン）から 24h のアクセストークンを取得して利用。
 * ※ 本番切替前に Beds24 の最新APIドキュメントでレスポンス形式を確認してください。
 */
let tokenCache: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  const { refreshToken, apiBase } = env.beds24;
  if (!refreshToken) throw new ChannelSyncError("BEDS24_REFRESH_TOKEN が未設定です", "beds24", false);
  const res = await fetchWithTimeout(`${apiBase}/authentication/token`, {
    headers: { refreshToken, Accept: "application/json" },
    timeoutMs: 10_000,
  });
  if (!res.ok) throw new ChannelSyncError(`Beds24 認証に失敗しました (HTTP ${res.status})`, "beds24");
  const json = (await res.json()) as { token?: string; expiresIn?: number };
  if (!json.token) throw new ChannelSyncError("Beds24 認証レスポンスにトークンがありません", "beds24");
  tokenCache = { token: json.token, expiresAt: Date.now() + (json.expiresIn ?? 3600) * 1000 };
  return json.token;
}

async function beds24<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  const res = await fetchWithTimeout(`${env.beds24.apiBase}${path}`, {
    ...init,
    headers: { token, Accept: "application/json", "Content-Type": "application/json", ...(init.headers ?? {}) },
    timeoutMs: 20_000,
  });
  if (!res.ok) throw new ChannelSyncError(`Beds24 API エラー ${path} (HTTP ${res.status})`, "beds24");
  return (await res.json()) as T;
}

type CalendarRange = { from?: string; to?: string; numAvail?: number; minStay?: number; price1?: number };

export class Beds24Adapter implements ChannelSyncAdapter {
  readonly provider = "beds24" as const;

  configurationIssue(externalPropertyId: string | null): string | null {
    if (!env.beds24.refreshToken) return "BEDS24_REFRESH_TOKEN が未設定です";
    if (!externalPropertyId) return "Beds24 の roomId（external_property_id）が未設定です";
    return null;
  }

  async fetchDailyRatesAndAvailability(roomId: string, fromDate: ISODate, toDate: ISODate): Promise<ChannelRatesResult> {
    const q = new URLSearchParams({
      roomId,
      startDate: fromDate,
      endDate: toDate,
      includeNumAvail: "true",
      includeMinStay: "true",
      includePrices: "true",
    });
    const json = await beds24<{ data?: { calendar?: CalendarRange[] }[] }>(`/inventory/rooms/calendar?${q}`);
    const days = new Map<ISODate, ChannelDailyRate>();
    for (const range of json.data?.[0]?.calendar ?? []) {
      if (!range.from) continue;
      for (const date of eachDay(range.from, range.to ?? range.from)) {
        if (date < fromDate || date > toDate) continue;
        days.set(date, {
          date,
          price: typeof range.price1 === "number" ? Math.round(range.price1) : null,
          available: typeof range.numAvail === "number" ? range.numAvail > 0 : null,
          minNights: typeof range.minStay === "number" ? range.minStay : null,
        });
      }
    }
    return { currency: "JPY", cleaningFee: null, days: [...days.values()], warnings: [] };
  }

  async verifyRealTimeQuote(roomId: string, checkIn: ISODate, checkOut: ISODate, guests: number): Promise<ChannelQuoteResult> {
    const q = new URLSearchParams({ roomId, arrival: checkIn, departure: checkOut, numAdults: String(Math.max(1, guests)) });
    const json = await beds24<{ data?: { offers?: { price?: number; unitsAvailable?: number }[] }[] }>(
      `/inventory/rooms/offers?${q}`,
    );
    const offer = json.data?.[0]?.offers?.[0];
    return {
      verified: true,
      available: Boolean(offer && (offer.unitsAvailable ?? 1) > 0),
      accommodationTotal: typeof offer?.price === "number" ? Math.round(offer.price) : null,
      cleaningFee: null,
      minNights: null,
    };
  }

  async pushBooking(b: ChannelBookingPayload) {
    const [lastName, ...rest] = b.guestName.trim().split(/\s+/);
    const json = await beds24<{ success?: boolean; new?: { id?: number }; errors?: unknown }[]>(`/bookings`, {
      method: "POST",
      body: JSON.stringify([
        {
          roomId: Number(b.externalPropertyId),
          status: "confirmed",
          arrival: b.checkIn,
          departure: b.checkOut,
          numAdult: b.adults,
          numChild: b.children,
          firstName: rest.join(" ") || lastName,
          lastName,
          email: b.guestEmail,
          phone: b.guestPhone ?? undefined,
          price: b.grandTotal,
          referer: "Direct (LUMINA FUJI)",
          apiReference: b.bookingCode,
        },
      ]),
    });
    const id = json?.[0]?.new?.id;
    if (!json?.[0]?.success || !id) throw new ChannelSyncError("Beds24 への予約登録に失敗しました", "beds24");
    return { externalBookingId: String(id) };
  }

  async cancelBooking(externalBookingId: string) {
    const json = await beds24<{ success?: boolean }[]>(`/bookings`, {
      method: "POST",
      body: JSON.stringify([{ id: Number(externalBookingId), status: "cancelled" }]),
    });
    return { ok: Boolean(json?.[0]?.success) };
  }
}

export function beds24DateRange(from: ISODate, days: number) {
  return { from, to: addDays(from, days) };
}
