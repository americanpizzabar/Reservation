import fontkit from "@pdf-lib/fontkit";

type FontkitFont = ReturnType<typeof fontkit.create>;
type BufferLike = { alloc(size: number): Uint8Array };
type GlyfSubset = { glyf: Uint8Array[]; offset: number; _addGlyph(gid: number): number };

/**
 * pdf-lib に渡す fontkit。
 *
 * 元の実装は、使った文字だけを埋め込むときに字形データの長さをそろえない。埋め込む字形が合計64KB以下だと
 * 位置を2で割って記録する形式になるため、長さが奇数の字形があると、それ以降の文字が欠けてしまう
 * （Noto Sans JP では約半数の文字が該当）。字形ごとに4の倍数まで0で埋めて防ぐ。
 */
export const pdfFontkit = {
  create(data: Uint8Array, postscriptName?: string): FontkitFont {
    const font = fontkit.create(data, postscriptName);
    const createSubset = font.createSubset.bind(font);
    font.createSubset = () => {
      const subset = createSubset();
      const target = subset as unknown as GlyfSubset;
      if (typeof target._addGlyph !== "function") return subset; // CFF 形式のフォントは対象外
      const addGlyph = target._addGlyph;
      target._addGlyph = function (this: GlyfSubset, gid) {
        const index = addGlyph.call(this, gid);
        const glyph = this.glyf[index];
        const length = Math.ceil(glyph.length / 4) * 4;
        if (length !== glyph.length) {
          // ライブラリ内蔵の Buffer しか受け付けないため、元のデータと同じ型で作る
          const padded = (glyph.constructor as unknown as BufferLike).alloc(length);
          padded.set(glyph);
          this.glyf[index] = padded;
          this.offset += length - glyph.length;
        }
        return index;
      };
      return subset;
    };
    return font;
  },
};
