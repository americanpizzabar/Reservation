import { Button, Heading, Text } from "react-email";
import { BRAND } from "@/content/site";
import { bodyStyle, buttonStyle, colors, EmailLayout, headingStyle, Rows } from "./layout";

export function SyncAlertEmail({ propertyName, syncType, message, adminUrl }: { propertyName: string; syncType: string; message: string; adminUrl: string }) {
  return (
    <EmailLayout
      preview={`【同期エラー】${propertyName} ${syncType}`}
      footer={`${BRAND.name} 予約サイトからの自動通知です（同じ種別のエラーは6時間に1回までお知らせします）。`}
    >
      <Heading as="h1" style={headingStyle}>
        同期エラーが発生しました
      </Heading>
      <Rows
        rows={[
          { label: "物件", value: propertyName },
          { label: "種別", value: syncType },
        ]}
      />
      <Text style={{ ...bodyStyle, whiteSpace: "pre-wrap", backgroundColor: colors.ground, padding: 16 }}>{message}</Text>
      <Text style={bodyStyle}>サイトでは、直近に取得した料金（期限切れの日は曜日別の既定単価）で販売を続けています。</Text>
      <Button href={adminUrl} style={buttonStyle}>
        同期モニターを開く
      </Button>
    </EmailLayout>
  );
}
