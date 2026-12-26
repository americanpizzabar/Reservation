import { Button, Heading, Text } from "react-email";
import { BRAND } from "@/content/site";
import { bodyStyle, buttonStyle, colors, EmailLayout, headingStyle, Rows } from "./layout";

/** 自動の処理がうまくいかなかったときの、オーナーへのお知らせ（空室・料金の同期、予約の登録と取消、返金など） */
export function SyncAlertEmail({ propertyName, kind, message, adminUrl }: { propertyName: string; kind: string; message: string; adminUrl: string }) {
  return (
    <EmailLayout
      preview={`【要確認】${propertyName}（${kind}）`}
      footer={`${BRAND.name} 予約サイトからの自動通知です（同じ内容のお知らせは6時間に1回までです）。`}
    >
      <Heading as="h1" style={headingStyle}>
        確認が必要なことがあります
      </Heading>
      <Rows
        rows={[
          { label: "物件", value: propertyName },
          { label: "種別", value: kind },
        ]}
      />
      <Text style={{ ...bodyStyle, whiteSpace: "pre-wrap", backgroundColor: colors.ground, padding: 16 }}>{message}</Text>
      <Button href={adminUrl} style={buttonStyle}>
        同期モニターを開く
      </Button>
    </EmailLayout>
  );
}
