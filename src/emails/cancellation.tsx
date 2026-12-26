import { Heading, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { bodyStyle, EmailLayout, headingStyle, Rows } from "./layout";

export function CancellationEmail({ booking, property, refundAmount }: { booking: Booking; property: Property; refundAmount: number }) {
  const ja = booking.locale === "ja";
  const l = booking.locale;
  return (
    <EmailLayout
      lang={ja ? "ja" : "en"}
      preview={ja ? `ご予約のキャンセルを承りました（${booking.bookingCode}）` : `Your reservation has been cancelled (${booking.bookingCode})`}
      footer={ja ? "このメールは送信専用です。ご不明な点は、サイトのお問い合わせ窓口までご連絡ください。" : "This address only sends mail. If you have a question, please use the contact page on our site."}
    >
      <Heading as="h1" style={headingStyle}>
        {ja ? "ご予約をキャンセルしました" : "Your reservation is cancelled"}
      </Heading>
      <Text style={bodyStyle}>{ja ? `${booking.guestName} 様` : `Dear ${booking.guestName},`}</Text>
      <Text style={bodyStyle}>
        {ja ? `${property.name} の次のご予約をキャンセルいたしました。` : `We have cancelled the following reservation at ${property.name}.`}
      </Text>
      <Rows
        rows={[
          { label: ja ? "予約番号" : "Reservation No.", value: booking.bookingCode },
          { label: ja ? "チェックイン" : "Check-in", value: formatDate(booking.checkIn, l) },
          { label: ja ? "チェックアウト" : "Check-out", value: formatDate(booking.checkOut, l) },
          { label: ja ? "返金額" : "Refund", value: formatJPY(refundAmount, l), strong: true },
        ]}
      />
      {refundAmount > 0 ? (
        <Text style={bodyStyle}>
          {ja
            ? "返金はご利用のカード会社を通じて行われます。反映まで5〜10営業日ほどかかる場合があります。"
            : "The refund goes back to your card and may take 5 to 10 business days to appear."}
        </Text>
      ) : null}
    </EmailLayout>
  );
}
