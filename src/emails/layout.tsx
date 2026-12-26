import { Body, Container, Head, Html, Preview, Section, Text } from "react-email";
import type { ReactNode } from "react";
import { BRAND } from "@/content/site";

/** サイトと同じ色（漆黒・生成り・真鍮） */
export const colors = {
  ink: "#0A0A0A",
  text: "#27241F",
  mute: "#6F6A62",
  gold: "#F0DCB4",
  line: "#DDD6CA",
  ground: "#EFEAE1",
  paper: "#FBF9F5",
};

const SERIF = "'Cormorant Garamond', Georgia, 'Hiragino Mincho ProN', 'Yu Mincho', serif";
const SANS = "'Helvetica Neue', Arial, 'Hiragino Sans', 'Noto Sans JP', sans-serif";

/** 見出し（各メールで共通） */
export const headingStyle = { fontFamily: SERIF, fontWeight: 500, fontSize: 28, lineHeight: "36px", margin: "0 0 16px", color: colors.ink };
export const bodyStyle = { fontSize: 15, lineHeight: "26px", margin: "0 0 16px", color: colors.text };
export const buttonStyle = {
  backgroundColor: colors.ink,
  color: colors.paper,
  padding: "15px 28px",
  fontSize: 15,
  lineHeight: "20px",
  textDecoration: "none",
  display: "inline-block",
  marginTop: 8,
};

export function EmailLayout({ preview, children, footer, lang = "ja" }: { preview: string; children: ReactNode; footer: string; lang?: string }) {
  return (
    <Html lang={lang}>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.ground, margin: 0, padding: "32px 0", fontFamily: SANS }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", backgroundColor: colors.paper }}>
          <Section style={{ backgroundColor: colors.ink, padding: "34px 36px 32px" }}>
            <Text style={{ margin: 0, color: colors.gold, fontFamily: `Cinzel, ${SERIF}`, letterSpacing: "0.12em", fontSize: 24, lineHeight: "28px" }}>{BRAND.name}</Text>
            <Text style={{ margin: "8px 0 0", color: colors.gold, letterSpacing: "0.28em", fontSize: 10, lineHeight: "14px" }}>{BRAND.place}</Text>
          </Section>
          <Section style={{ padding: "36px 36px 32px" }}>{children}</Section>
          <Section style={{ padding: "20px 36px 28px", borderTop: `1px solid ${colors.line}` }}>
            <Text style={{ margin: 0, color: colors.mute, fontSize: 12, lineHeight: "20px", whiteSpace: "pre-line" }}>{footer}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

/** 明細（左に項目、右に値）。rows の区切りは細い線 */
export function Rows({ rows }: { rows: { label: string; value: string; strong?: boolean }[] }) {
  return (
    <table width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "collapse", margin: "24px 0", borderTop: `1px solid ${colors.line}` }}>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td style={{ padding: "11px 16px 11px 0", borderBottom: `1px solid ${colors.line}`, color: colors.mute, fontSize: 14, lineHeight: "22px", verticalAlign: "top", whiteSpace: "nowrap" }}>
              {row.label}
            </td>
            <td
              style={{
                padding: "11px 0",
                borderBottom: `1px solid ${colors.line}`,
                textAlign: "right",
                color: colors.ink,
                fontSize: row.strong ? 18 : 14,
                fontWeight: row.strong ? 700 : 400,
                lineHeight: "22px",
              }}
            >
              {row.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
