import { Button, Heading, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { bodyStyle, buttonStyle, EmailLayout, headingStyle, Rows } from "./layout";

/** 支払いの手続き後に予約が成立しなかったときのお知らせ（請求していない場合と、全額返金した場合がある） */
export function NotCompletedEmail({
  booking,
  property,
  reason,
  bookingUrl,
}: {
  booking: Booking;
  property: Property;
  reason: "conflict" | "not_completed";
  bookingUrl: string;
}) {
  const ja = booking.locale === "ja";
  const l = booking.locale;
  // 返金が済んでいなくても（自動でやり直し中でも）、請求済みなら全額を返金すると伝える
  const charged = booking.paymentStatus !== "unpaid";
  return (
    <EmailLayout
      lang={ja ? "ja" : "en"}
      preview={ja ? `ご予約は確定していません（${booking.bookingCode}）` : `Your reservation was not confirmed (${booking.bookingCode})`}
      footer={ja ? "このメールは送信専用です。ご不明な点は、サイトのお問い合わせ窓口までご連絡ください。" : "This address only sends mail. If you have a question, please use the contact page on our site."}
    >
      <Heading as="h1" style={headingStyle}>
        {ja ? "ご予約を確定できませんでした" : "We couldn't confirm your reservation"}
      </Heading>
      <Text style={bodyStyle}>{ja ? `${booking.guestName} 様` : `Dear ${booking.guestName},`}</Text>
      <Text style={bodyStyle}>
        {reason === "conflict"
          ? ja
            ? `お手続き中に他のお客様のご予約が入ったため、${property.name} のご予約を確定できませんでした。申し訳ございません。`
            : `Another reservation was made for these dates while you were checking out, so we couldn't confirm your stay at ${property.name}. We're sorry.`
          : ja
            ? `予約システムに登録できず、${property.name} のご予約を確定できませんでした。申し訳ございません。お手数ですが、もう一度お手続きください。`
            : `We couldn't register your stay at ${property.name} in our booking system, so it is not confirmed. We're sorry. Please try booking again.`}
      </Text>
      <Rows
        rows={[
          { label: ja ? "受付番号" : "Reference", value: booking.bookingCode },
          { label: ja ? "チェックイン" : "Check-in", value: formatDate(booking.checkIn, l) },
          { label: ja ? "チェックアウト" : "Check-out", value: formatDate(booking.checkOut, l) },
          charged
            ? { label: ja ? "返金額" : "Refund", value: formatJPY(booking.grandTotal, l), strong: true }
            : { label: ja ? "ご請求" : "Amount charged", value: formatJPY(0, l), strong: true },
        ]}
      />
      <Text style={bodyStyle}>
        {charged
          ? ja
            ? "お支払いは全額返金いたします。反映まで5〜10営業日ほどかかる場合があります。"
            : "Your payment will be refunded in full. It may take 5 to 10 business days to appear on your card."
          : ja
            ? "カードへのご請求はありません。利用枠の確保が数日のあいだ表示されることがありますが、カード会社で解除されます。"
            : "Your card has not been charged. A pending amount may still show for a few days until your bank releases it."}
      </Text>
      <Button href={bookingUrl} style={buttonStyle}>
        {reason === "conflict" ? (ja ? "別の日程を選ぶ" : "Choose other dates") : ja ? "もう一度予約する" : "Book again"}
      </Button>
    </EmailLayout>
  );
}
