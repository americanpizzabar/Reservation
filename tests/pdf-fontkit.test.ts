import fs from "node:fs";
import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, type PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { pdfFontkit } from "@/lib/pdf-fontkit";

const data = fs.readFileSync("node_modules/@expo-google-fonts/noto-sans-jp/400Regular/NotoSansJP_400Regular.ttf");
const TEXT = "領収書 山田 太郎 様 LUMINA FUJI ご宿泊代金 ¥68,095 適格請求書発行事業者 登録番号 T1234567890123";

/** 保存したPDFから埋め込みフォントを取り出す */
async function embeddedFont(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  for (const [, object] of pdf.context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && object.has(PDFName.of("FontFile2"))) {
      return decodePDFRawStream(object.lookup(PDFName.of("FontFile2")) as PDFRawStream).decode();
    }
  }
  throw new Error("font not found");
}

describe("receipt font", () => {
  it("embeds every used glyph with its original outline", async () => {
    const original = pdfFontkit.create(data);
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(pdfFontkit);
    const font = await pdf.embedFont(data, { subset: true });
    pdf.addPage().drawText(TEXT, { font, size: 10 });
    const embedded = pdfFontkit.create(await embeddedFont(await pdf.save()));

    // 埋め込み側の字形番号は、使った順（0番は未定義文字）
    const used = [...new Set(original.layout(TEXT).glyphs.map((g) => g.id))];
    expect(embedded.numGlyphs).toBeGreaterThanOrEqual(used.length + 1);
    used.forEach((id, i) => {
      expect(embedded.getGlyph(i + 1).path.toSVG(), `glyph ${i + 1}`).toBe(original.getGlyph(id).path.toSVG());
    });
  });
});
