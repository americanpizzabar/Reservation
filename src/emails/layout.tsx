import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "react-email";
import type { ReactNode } from "react";

export const colors = {
  ink: "#0A0A0A",
  charcoal: "#141414",
  paper: "#F5F5F5",
  mute: "#71717A",
  amber: "#D4A373",
  line: "#E4E4E7",
};

export function EmailLayout({ preview, children, footer }: { preview: string; children: ReactNode; footer?: string }) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.paper, margin: 0, padding: "24px 0", fontFamily: "'Helvetica Neue', Arial, 'Hiragino Sans', 'Noto Sans JP', sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", backgroundColor: "#ffffff", border: `1px solid ${colors.line}` }}>
          <Section style={{ backgroundColor: colors.ink, padding: "28px 32px" }}>
            <Text style={{ margin: 0, color: colors.amber, letterSpacing: "0.4em", fontSize: 12 }}>LUMINA</Text>
            <Text style={{ margin: "6px 0 0", color: "#F5F5F5", fontSize: 11, letterSpacing: "0.2em" }}>PRIVATE VILLAS & LIGHT ARCHITECTURE</Text>
          </Section>
          <Section style={{ padding: "28px 32px" }}>{children}</Section>
          <Hr style={{ borderColor: colors.line, margin: 0 }} />
          <Section style={{ padding: "18px 32px" }}>
            <Text style={{ margin: 0, color: colors.mute, fontSize: 11, lineHeight: "18px" }}>
              {footer ?? "このメールは送信専用です。ご不明な点は本メールへの返信ではなく、予約ページのお問い合わせ先までご連絡ください。"}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function Row2({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <table width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "collapse" }}>
      <tbody>
        <tr>
          <td style={{ padding: "6px 0", color: colors.mute, fontSize: 13 }}>{label}</td>
          <td style={{ padding: "6px 0", textAlign: "right", fontSize: strong ? 16 : 13, fontWeight: strong ? 700 : 400, color: colors.ink }}>
            {value}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
