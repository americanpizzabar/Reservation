import { Heading, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { EmailLayout, colors } from "./layout";

export function CancellationEmail({ booking, property, refundAmount }: { booking: Booking; property: Property; refundAmount: number }) {
  const ja = booking.locale === "ja";
  return (
    <EmailLayout preview={ja ? `ご予約のキャンセルを承りました（${booking.bookingCode}）` : `Your reservation has been cancelled (${booking.bookingCode})`}>
      <Heading as="h1" style={{ fontSize: 20, margin: "0 0 12px", color: colors.ink }}>
        {ja ? "キャンセルのお知らせ" : "Cancellation notice"}
      </Heading>
      <Text style={{ fontSize: 14, lineHeight: "22px", color: colors.ink, whiteSpace: "pre-line" }}>
        {ja
          ? `${booking.guestName} 様\n${property.name}（${formatDate(booking.checkIn, "ja")}〜）のご予約（${booking.bookingCode}）をキャンセルいたしました。`
          : `Dear ${booking.guestName},\nYour reservation ${booking.bookingCode} at ${property.name} (from ${formatDate(booking.checkIn, "en")}) has been cancelled.`}
      </Text>
      <Text style={{ fontSize: 14, color: colors.ink }}>
        {ja ? "返金額" : "Refund"}: <strong>{formatJPY(refundAmount, booking.locale)}</strong>
      </Text>
      <Text style={{ fontSize: 12, color: colors.mute }}>
        {ja
          ? "返金はご利用のカード会社を通じて行われ、反映まで5〜10営業日ほどかかる場合があります。"
          : "Refunds are returned to your card and may take 5–10 business days to appear."}
      </Text>
    </EmailLayout>
  );
}
