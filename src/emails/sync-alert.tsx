import { Button, Heading, Text } from "react-email";
import { EmailLayout, colors } from "./layout";

export function SyncAlertEmail({ propertyName, syncType, message, adminUrl }: { propertyName: string; syncType: string; message: string; adminUrl: string }) {
  return (
    <EmailLayout preview={`【同期エラー】${propertyName} ${syncType}`} footer="LUMINA 同期モニターからの自動通知です（同一物件・同種別は6時間に1回まで）。">
      <Heading as="h1" style={{ fontSize: 20, margin: "0 0 12px", color: colors.ink }}>
        同期エラーが発生しました
      </Heading>
      <Text style={{ fontSize: 14, color: colors.ink }}>物件：{propertyName}</Text>
      <Text style={{ fontSize: 14, color: colors.ink }}>種別：{syncType}</Text>
      <Text style={{ fontSize: 13, color: colors.ink, whiteSpace: "pre-wrap", backgroundColor: "#FAFAFA", padding: 12 }}>{message}</Text>
      <Text style={{ fontSize: 12, color: colors.mute }}>
        自社サイトでは直近のキャッシュ（期限切れ日程は曜日別デフォルト単価）で販売を継続しています。
      </Text>
      <Button href={adminUrl} style={{ backgroundColor: colors.ink, color: "#F5F5F5", padding: "12px 20px", fontSize: 13, textDecoration: "none", display: "inline-block" }}>
        同期モニターを開く
      </Button>
    </EmailLayout>
  );
}
