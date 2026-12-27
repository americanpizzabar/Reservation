import { Button, Heading, Text } from "react-email";
import { BRAND } from "@/content/site";
import type { Booking, Property } from "@/db/schema";
import { formatJPY } from "@/lib/money";
import { bookingTimes } from "@/lib/stay-times";
import { bodyStyle, buttonStyle, EmailLayout, headingStyle, Rows } from "./layout";

const PURPOSE: Record<string, string> = { stay: "宿泊", studio: "写真・映像の撮影", showroom: "照明の見学" };

export function OwnerBookingEmail({ booking, property, adminUrl }: { booking: Booking; property: Property; adminUrl: string }) {
  const times = bookingTimes(booking, property);
  return (
    <EmailLayout preview={`新規予約 ${booking.bookingCode} ${property.name}`} footer={`${BRAND.name} 予約サイトからの自動通知です。`}>
      <Heading as="h1" style={headingStyle}>
        新しいご予約が入りました
      </Heading>
      <Rows
        rows={[
          { label: "予約番号", value: booking.bookingCode },
          { label: "物件", value: property.name },
          { label: "日程", value: `${booking.checkIn} 〜 ${booking.checkOut}（${booking.nights}泊）` },
          { label: "時刻", value: `チェックイン ${times.checkIn}から・チェックアウト ${times.checkOut}まで` },
          { label: "代表者", value: `${booking.guestName}（${booking.guestEmail}）` },
          { label: "人数", value: `大人${booking.adults}名・子ども${booking.children}名` },
          { label: "利用目的", value: PURPOSE[booking.purpose] ?? booking.purpose },
          ...(booking.selectedAddons.length
            ? [{ label: "オプション", value: booking.selectedAddons.map((a) => `${a.nameJa}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`).join("、") }]
            : []),
          { label: "合計", value: formatJPY(booking.grandTotal), strong: true },
        ]}
      />
      {booking.specialRequests ? <Text style={{ ...bodyStyle, whiteSpace: "pre-wrap" }}>ご要望：{booking.specialRequests}</Text> : null}
      <Button href={adminUrl} style={buttonStyle}>
        管理画面で確認
      </Button>
    </EmailLayout>
  );
}
