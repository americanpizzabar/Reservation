import { Heading, Section, Text } from "react-email";
import type { Inquiry } from "@/db/schema";
import { EmailLayout, Row2, colors } from "./layout";

export function InquiryEmail({ inquiry, propertyName }: { inquiry: Inquiry; propertyName: string }) {
  const purpose = inquiry.purpose === "studio" ? "撮影・ロケ" : inquiry.purpose === "showroom" ? "ショールーム体験" : "宿泊";
  return (
    <EmailLayout preview={`お問い合わせ：${purpose}（${inquiry.name}）`} footer="LUMINA 予約プラットフォームからの自動通知です。">
      <Heading as="h1" style={{ fontSize: 20, margin: "0 0 12px", color: colors.ink }}>
        新しいお問い合わせ
      </Heading>
      <Section style={{ border: `1px solid ${colors.line}`, padding: "12px 16px" }}>
        <Row2 label="種別" value={purpose} />
        <Row2 label="物件" value={propertyName} />
        <Row2 label="お名前" value={inquiry.name} />
        {inquiry.company ? <Row2 label="会社名" value={inquiry.company} /> : null}
        <Row2 label="メール" value={inquiry.email} />
        {inquiry.phone ? <Row2 label="電話" value={inquiry.phone} /> : null}
        {inquiry.preferredDate ? <Row2 label="希望日" value={inquiry.preferredDate} /> : null}
      </Section>
      <Text style={{ fontSize: 13, color: colors.ink, whiteSpace: "pre-wrap" }}>{inquiry.message}</Text>
    </EmailLayout>
  );
}
