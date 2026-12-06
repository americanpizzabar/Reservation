import { Button, Heading, Hr, Section, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { EmailLayout, Row2, colors } from "./layout";

export function BookingConfirmationEmail({ booking, property, portalUrl }: { booking: Booking; property: Property; portalUrl: string }) {
  const ja = booking.locale === "ja";
  const l = booking.locale;
  return (
    <EmailLayout preview={ja ? `ご予約が確定しました（${booking.bookingCode}）` : `Your reservation is confirmed (${booking.bookingCode})`}>
      <Text style={{ color: colors.amber, fontSize: 12, letterSpacing: "0.2em", margin: 0 }}>{ja ? "ご予約確定" : "RESERVATION CONFIRMED"}</Text>
      <Heading as="h1" style={{ fontSize: 22, margin: "8px 0 16px", color: colors.ink }}>
        {property.name}
      </Heading>
      <Text style={{ fontSize: 14, lineHeight: "22px", color: colors.ink, whiteSpace: "pre-line" }}>
        {ja
          ? `${booking.guestName} 様\nこの度は ${property.name} をご予約いただき誠にありがとうございます。ご予約内容は以下のとおりです。`
          : `Dear ${booking.guestName},\nThank you for booking ${property.name}. Here are your reservation details.`}
      </Text>
      <Section style={{ border: `1px solid ${colors.line}`, padding: "12px 16px", margin: "16px 0" }}>
        <Row2 label={ja ? "予約番号" : "Booking code"} value={booking.bookingCode} />
        <Row2 label={ja ? "チェックイン" : "Check-in"} value={`${formatDate(booking.checkIn, l)} ${property.checkInTime}〜`} />
        <Row2 label={ja ? "チェックアウト" : "Check-out"} value={`${formatDate(booking.checkOut, l)} 〜${property.checkOutTime}`} />
        <Row2 label={ja ? "人数" : "Guests"} value={ja ? `大人${booking.adults}名・子ども${booking.children}名` : `${booking.adults} adults, ${booking.children} children`} />
        <Hr style={{ borderColor: colors.line }} />
        <Row2 label={ja ? `宿泊料金（${booking.nights}泊）` : `Stay (${booking.nights} nights)`} value={formatJPY(booking.accommodationTotal, l)} />
        <Row2 label={ja ? "清掃費" : "Cleaning fee"} value={formatJPY(booking.cleaningFee, l)} />
        {booking.addonsTotal > 0 && <Row2 label={ja ? "オプション" : "Add-ons"} value={formatJPY(booking.addonsTotal, l)} />}
        {booking.taxTotal > 0 && <Row2 label={ja ? "宿泊税等" : "Taxes"} value={formatJPY(booking.taxTotal, l)} />}
        <Row2 label={ja ? "お支払い合計（税込）" : "Total paid (tax incl.)"} value={formatJPY(booking.grandTotal, l)} strong />
      </Section>
      <Text style={{ fontSize: 13, lineHeight: "21px", color: colors.ink }}>
        {ja
          ? "専用ページでは、チェックイン案内・アクセス・ハウスルール・領収書のダウンロードをご確認いただけます。玄関の暗証番号はチェックイン当日にこのページへ表示されます。"
          : "Your guest page has check-in instructions, directions, house rules and your receipt. The door PIN appears there on your arrival day."}
      </Text>
      <Button href={portalUrl} style={{ backgroundColor: colors.ink, color: "#F5F5F5", padding: "14px 24px", fontSize: 13, letterSpacing: "0.12em", textDecoration: "none", display: "inline-block", marginTop: 8 }}>
        {ja ? "ご予約専用ページを開く" : "Open your guest page"}
      </Button>
      <Text style={{ fontSize: 11, color: colors.mute, marginTop: 20 }}>
        {property.licenseType === "ryokan" ? (ja ? "旅館業許可" : "Hotel business license") : ja ? "住宅宿泊事業 届出番号" : "Minpaku registration"}: {property.licenseNumber ?? "-"}
      </Text>
    </EmailLayout>
  );
}
