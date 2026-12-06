import { Button, Heading, Section, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatJPY } from "@/lib/money";
import { EmailLayout, Row2, colors } from "./layout";

export function OwnerBookingEmail({ booking, property, adminUrl }: { booking: Booking; property: Property; adminUrl: string }) {
  return (
    <EmailLayout preview={`新規予約 ${booking.bookingCode} ${property.name}`} footer="LUMINA 予約プラットフォームからの自動通知です。">
      <Heading as="h1" style={{ fontSize: 20, margin: "0 0 12px", color: colors.ink }}>
        新規予約が確定しました
      </Heading>
      <Section style={{ border: `1px solid ${colors.line}`, padding: "12px 16px" }}>
        <Row2 label="予約番号" value={booking.bookingCode} />
        <Row2 label="物件" value={property.name} />
        <Row2 label="日程" value={`${booking.checkIn} 〜 ${booking.checkOut}（${booking.nights}泊）`} />
        <Row2 label="代表者" value={`${booking.guestName}（${booking.guestEmail}）`} />
        <Row2 label="人数" value={`大人${booking.adults}・子ども${booking.children}`} />
        <Row2 label="利用目的" value={booking.purpose} />
        <Row2 label="合計" value={formatJPY(booking.grandTotal)} strong />
      </Section>
      {booking.specialRequests && (
        <Text style={{ fontSize: 13, color: colors.ink, whiteSpace: "pre-wrap" }}>ご要望：{booking.specialRequests}</Text>
      )}
      <Button href={adminUrl} style={{ backgroundColor: colors.ink, color: "#F5F5F5", padding: "12px 20px", fontSize: 13, textDecoration: "none", display: "inline-block", marginTop: 12 }}>
        管理画面で確認
      </Button>
    </EmailLayout>
  );
}
