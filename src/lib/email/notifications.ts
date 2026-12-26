import "server-only";
import { createElement } from "react";
import type { Booking, Inquiry, Property } from "@/db/schema";
import { BookingConfirmationEmail } from "@/emails/booking-confirmation";
import { CancellationEmail } from "@/emails/cancellation";
import { InquiryEmail } from "@/emails/inquiry";
import { NotCompletedEmail } from "@/emails/not-completed";
import { OwnerBookingEmail } from "@/emails/owner-booking";
import { SyncAlertEmail } from "@/emails/sync-alert";
import { localePrefix } from "@/i18n/routing";
import { SYNC_TYPE_LABEL } from "@/lib/admin/labels";
import type { SyncType } from "@/lib/channel-sync/service";
import { env, getSiteUrl } from "@/lib/env";
import { sendEmail } from "./send";

export function portalUrl(booking: Pick<Booking, "bookingCode" | "accessToken" | "locale">): string {
  return `${getSiteUrl()}${localePrefix(booking.locale)}/stays/${booking.bookingCode}?t=${encodeURIComponent(booking.accessToken)}`;
}

function ownerRecipients(property?: Property | null): string[] {
  return [property?.contactEmail, env.ownerEmail].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);
}

/** once: 確定したときの自動送信（やり直しても1通だけ届く）。管理画面からの再送では付けない */
export async function sendBookingConfirmation(booking: Booking, property: Property, opts: { once?: boolean } = {}): Promise<boolean> {
  const ja = booking.locale === "ja";
  return sendEmail({
    to: booking.guestEmail,
    subject: ja ? `【${property.name}】ご予約確定のお知らせ（${booking.bookingCode}）` : `[${property.name}] Reservation confirmed (${booking.bookingCode})`,
    react: createElement(BookingConfirmationEmail, { booking, property, portalUrl: portalUrl(booking) }),
    replyTo: ownerRecipients(property)[0],
    idempotencyKey: opts.once ? `booking-confirmed/${booking.id}` : undefined,
  });
}

export async function sendOwnerBookingNotification(booking: Booking, property: Property): Promise<boolean> {
  const to = ownerRecipients(property);
  if (to.length === 0) return false;
  return sendEmail({
    to,
    subject: `【新規予約】${property.name} ${booking.checkIn}〜 ${booking.guestName}様（${booking.bookingCode}）`,
    react: createElement(OwnerBookingEmail, { booking, property, adminUrl: `${getSiteUrl()}/admin/bookings/${booking.id}` }),
    idempotencyKey: `owner-booking/${booking.id}`,
  });
}

export async function sendCancellationNotice(booking: Booking, property: Property, refundAmount: number): Promise<boolean> {
  const ja = booking.locale === "ja";
  return sendEmail({
    to: booking.guestEmail,
    subject: ja ? `【${property.name}】ご予約キャンセルのお知らせ（${booking.bookingCode}）` : `[${property.name}] Reservation cancelled (${booking.bookingCode})`,
    react: createElement(CancellationEmail, { booking, property, refundAmount }),
    replyTo: ownerRecipients(property)[0],
  });
}

/** 支払いの手続き後に予約が成立しなかったお知らせ */
export async function sendBookingNotCompleted(booking: Booking, property: Property, reason: "conflict" | "not_completed"): Promise<boolean> {
  const ja = booking.locale === "ja";
  const params = new URLSearchParams({
    ...(reason === "conflict" ? {} : { checkIn: booking.checkIn, checkOut: booking.checkOut }),
    adults: String(booking.adults),
    children: String(booking.children),
  });
  return sendEmail({
    to: booking.guestEmail,
    subject: ja ? `【${property.name}】ご予約は確定していません（${booking.bookingCode}）` : `[${property.name}] Your reservation was not confirmed (${booking.bookingCode})`,
    react: createElement(NotCompletedEmail, {
      booking,
      property,
      reason,
      bookingUrl: `${getSiteUrl()}${localePrefix(booking.locale)}/book/${property.slug}?${params}`,
    }),
    replyTo: ownerRecipients(property)[0],
    idempotencyKey: `booking-closed/${booking.id}`,
  });
}

export async function sendSyncAlert(input: { property: Property; syncType: SyncType; message: string }): Promise<boolean> {
  const to = ownerRecipients(input.property);
  if (to.length === 0) return false;
  const kind = SYNC_TYPE_LABEL[input.syncType];
  return sendEmail({
    to,
    subject: `【要確認】${input.property.name}（${kind}）`,
    react: createElement(SyncAlertEmail, {
      propertyName: input.property.name,
      kind,
      message: input.message,
      adminUrl: `${getSiteUrl()}/admin/sync`,
    }),
  });
}

export async function sendInquiryNotification(inquiry: Inquiry, property: Property | null): Promise<boolean> {
  const to = ownerRecipients(property);
  if (to.length === 0) return false;
  return sendEmail({
    to,
    subject: `【お問い合わせ】${property?.name ?? "LUMINA FUJI"}：${inquiry.name}様`,
    react: createElement(InquiryEmail, { inquiry, propertyName: property?.name ?? "-" }),
    replyTo: inquiry.email,
  });
}
