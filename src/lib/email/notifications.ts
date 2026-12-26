import "server-only";
import { createElement } from "react";
import type { Booking, Inquiry, Property } from "@/db/schema";
import { BookingConfirmationEmail } from "@/emails/booking-confirmation";
import { CancellationEmail } from "@/emails/cancellation";
import { InquiryEmail } from "@/emails/inquiry";
import { OwnerBookingEmail } from "@/emails/owner-booking";
import { SyncAlertEmail } from "@/emails/sync-alert";
import { localePrefix } from "@/i18n/routing";
import { env, getSiteUrl } from "@/lib/env";
import { sendEmail } from "./send";

export function portalUrl(booking: Pick<Booking, "bookingCode" | "accessToken" | "locale">): string {
  return `${getSiteUrl()}${localePrefix(booking.locale)}/stays/${booking.bookingCode}?t=${encodeURIComponent(booking.accessToken)}`;
}

function ownerRecipients(property?: Property | null): string[] {
  return [property?.contactEmail, env.ownerEmail].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);
}

export async function sendBookingConfirmation(booking: Booking, property: Property): Promise<boolean> {
  const ja = booking.locale === "ja";
  return sendEmail({
    to: booking.guestEmail,
    subject: ja ? `【${property.name}】ご予約確定のお知らせ（${booking.bookingCode}）` : `[${property.name}] Reservation confirmed (${booking.bookingCode})`,
    react: createElement(BookingConfirmationEmail, { booking, property, portalUrl: portalUrl(booking) }),
    replyTo: ownerRecipients(property)[0],
  });
}

export async function sendOwnerBookingNotification(booking: Booking, property: Property): Promise<boolean> {
  const to = ownerRecipients(property);
  if (to.length === 0) return false;
  return sendEmail({
    to,
    subject: `【新規予約】${property.name} ${booking.checkIn}〜 ${booking.guestName}様（${booking.bookingCode}）`,
    react: createElement(OwnerBookingEmail, { booking, property, adminUrl: `${getSiteUrl()}/admin/bookings/${booking.id}` }),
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

export async function sendSyncAlert(input: { property: Property; syncType: string; message: string }): Promise<boolean> {
  const to = ownerRecipients(input.property);
  if (to.length === 0) return false;
  return sendEmail({
    to,
    subject: `【同期エラー】${input.property.name}（${input.syncType}）`,
    react: createElement(SyncAlertEmail, {
      propertyName: input.property.name,
      syncType: input.syncType,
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
