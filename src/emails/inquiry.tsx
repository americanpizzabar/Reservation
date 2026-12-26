import { Heading, Text } from "react-email";
import { BRAND } from "@/content/site";
import type { Inquiry } from "@/db/schema";
import { bodyStyle, EmailLayout, headingStyle, Rows } from "./layout";

export function InquiryEmail({ inquiry, propertyName }: { inquiry: Inquiry; propertyName: string }) {
  const purpose = inquiry.purpose === "studio" ? "写真・映像の撮影" : inquiry.purpose === "showroom" ? "照明の見学" : "宿泊";
  return (
    <EmailLayout preview={`お問い合わせ：${purpose}（${inquiry.name}）`} footer={`${BRAND.name} 予約サイトからの自動通知です。このメールに返信すると、お客様へ届きます。`}>
      <Heading as="h1" style={headingStyle}>
        新しいお問い合わせ
      </Heading>
      <Rows
        rows={[
          { label: "ご用件", value: purpose },
          { label: "物件", value: propertyName },
          { label: "お名前", value: inquiry.name },
          ...(inquiry.company ? [{ label: "会社名", value: inquiry.company }] : []),
          { label: "メール", value: inquiry.email },
          ...(inquiry.phone ? [{ label: "電話", value: inquiry.phone }] : []),
          ...(inquiry.preferredDate ? [{ label: "希望日", value: inquiry.preferredDate }] : []),
        ]}
      />
      <Text style={{ ...bodyStyle, whiteSpace: "pre-wrap" }}>{inquiry.message}</Text>
    </EmailLayout>
  );
}
