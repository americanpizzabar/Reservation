/**
 * 日本語ページで使う文字を、文章のもとになるファイルから集める。
 *  - all   : 本文用。サイトに書かれているすべての文字
 *  - short : 見出し・ボタン用。短い文（24文字以下）に出てくる文字だけ
 * フォントの生成（scripts/build-fonts.mjs）と、入れ忘れのテスト（tests/fonts.test.ts）で使う。
 */
import fs from "node:fs";
import path from "node:path";

const SOURCES = [
  "messages/ja.json",
  "src/content/*.ts",
  "src/db/seed-content.ts",
  "src/lib/*.ts",
  "src/app/\\[locale\\]/**/*.tsx",
  "src/components/{site,home,house,booking,reserve,ui}/*.{ts,tsx}",
];
const SHORT_LENGTH = 24;

const isTarget = (char) => char.codePointAt(0) >= 0x2010 && /\S/u.test(char);

function withoutComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "");
}

/** JSON の値、または TypeScript の文字列・タグの間の文 */
function stringsIn(file, text) {
  if (file.endsWith(".json")) {
    const values = [];
    const walk = (v) => (typeof v === "string" ? values.push(v) : Object.values(v).forEach(walk));
    walk(JSON.parse(text));
    return values;
  }
  const pattern = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|>([^<>{}]+)</g;
  return [...withoutComments(text).matchAll(pattern)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");
}

export function collectCharacters(root) {
  const all = new Set();
  const short = new Set();
  for (const file of SOURCES.flatMap((pattern) => fs.globSync(pattern, { cwd: root }))) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    for (const char of file.endsWith(".json") ? text : withoutComments(text)) if (isTarget(char)) all.add(char);
    for (const value of stringsIn(file, text)) {
      const chars = [...value.trim()];
      if (chars.length <= SHORT_LENGTH) chars.filter(isTarget).forEach((char) => short.add(char));
    }
  }
  return { all, short };
}
