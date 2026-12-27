import { Button, Heading, Text } from "react-email";
import type { Booking, Property } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { bookingTimes } from "@/lib/stay-times";
import { bodyStyle, buttonStyle, colors, EmailLayout, headingStyle, Rows } from "./layout";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function BookingConfirmationEmail({ booking, property, portalUrl }: { booking: Booking; property: Property; portalUrl: string }) {
  const ja = booking.locale === "ja";
  const l = booking.locale;
  const times = bookingTimes(booking, property);
  const guests = ja
    ? `大人${booking.adults}名${booking.children > 0 ? `・子ども${booking.children}名` : ""}`
    : [plural(booking.adults, "adult", "adults"), booking.children > 0 ? plural(booking.children, "child", "children") : ""].filter(Boolean).join(", ");
  const license = {
    ryokan: ja ? "旅館業 許可番号" : "Ryokan business licence No.",
    tokku: ja ? "特区民泊 認定番号" : "Special zone lodging certification No.",
    minpaku: ja ? "住宅宿泊事業 届出番号" : "Private lodging notification No.",
  }[property.licenseType];

  return (
    <EmailLayout
      lang={ja ? "ja" : "en"}
      preview={ja ? `ご予約が確定しました（${booking.bookingCode}）` : `Your reservation is confirmed (${booking.bookingCode})`}
      footer={
        (ja
          ? "このメールは送信専用です。ご不明な点は、ご予約内容のページのお問い合わせ先までご連絡ください。"
          : "This address only sends mail. If you have a question, please use the contact link on your reservation page.") +
        (property.licenseNumber ? `\n${license}${ja ? "：" : ": "}${property.licenseNumber}` : "")
      }
    >
      <Heading as="h1" style={headingStyle}>
        {ja ? "ご予約が確定しました" : "Your reservation is confirmed"}
      </Heading>
      <Text style={bodyStyle}>{ja ? `${booking.guestName} 様` : `Dear ${booking.guestName},`}</Text>
      <Text style={bodyStyle}>
        {ja
          ? `この度は ${property.name} をご予約いただき、誠にありがとうございます。ご予約内容は次のとおりです。`
          : `Thank you for booking ${property.name}. Here are the details of your stay.`}
      </Text>
      <Rows
        rows={[
          { label: ja ? "予約番号" : "Reservation No.", value: booking.bookingCode },
          {
            label: ja ? "チェックイン" : "Check-in",
            value: ja ? `${formatDate(booking.checkIn, l)} ${times.checkIn}から` : `${formatDate(booking.checkIn, l)}, from ${times.checkIn}`,
          },
          {
            label: ja ? "チェックアウト" : "Check-out",
            value: ja ? `${formatDate(booking.checkOut, l)} ${times.checkOut}まで` : `${formatDate(booking.checkOut, l)}, by ${times.checkOut}`,
          },
          { label: ja ? "人数" : "Guests", value: guests },
        ]}
      />
      <Rows
        rows={[
          { label: ja ? `宿泊料金（${booking.nights}泊）` : `Stay (${plural(booking.nights, "night", "nights")})`, value: formatJPY(booking.accommodationTotal, l) },
          { label: ja ? "清掃費" : "Cleaning fee", value: formatJPY(booking.cleaningFee, l) },
          ...booking.selectedAddons.map((a) => ({ label: `${ja ? a.nameJa : a.nameEn}${a.quantity > 1 ? ` × ${a.quantity}` : ""}`, value: formatJPY(a.total, l) })),
          ...(booking.taxTotal > 0 ? [{ label: ja ? "宿泊税" : "Lodging tax", value: formatJPY(booking.taxTotal, l) }] : []),
          { label: ja ? "お支払い合計（税込）" : "Total paid (tax included)", value: formatJPY(booking.grandTotal, l), strong: true },
        ]}
      />
      <Text style={bodyStyle}>
        {ja
          ? "ご予約内容のページで、チェックインのご案内・アクセス・ハウスルールの確認と、領収書のダウンロードができます。玄関の暗証番号は、チェックイン当日にこのページへ表示されます。"
          : "Your reservation page has the check-in guide, directions, house rules and your receipt. The PIN for the front door appears there on the day you check in."}
      </Text>
      <Button href={portalUrl} style={buttonStyle}>
        {ja ? "ご予約内容を確認" : "View your reservation"}
      </Button>
      <Text style={{ ...bodyStyle, fontSize: 13, lineHeight: "22px", color: colors.mute, margin: "24px 0 0" }}>
        {ja ? "このリンクはお客様専用です。第三者と共有しないでください。" : "This link is private to you. Please don't share it."}
      </Text>
    </EmailLayout>
  );
}
