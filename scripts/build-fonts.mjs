/**
 * サイトで使う文字だけを収めた軽いフォントを作る（src/fonts/*.woff2）。
 *
 *   npm run fonts:build
 *
 * 文章（messages/ja.json や src/content/ など）を変えて新しい漢字が増えたら実行する。
 * 忘れても表示は崩れない：足りない文字だけ、全文字版の Noto Sans JP / Noto Serif JP で表示される。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";
import { collectCharacters } from "./font-characters.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src/fonts");
const CACHE = path.join(ROOT, "node_modules/.cache/lumina-fonts");
const VERSIONS = { "noto-sans-jp": "0.4.4", "noto-serif-jp": "0.4.4", cinzel: "0.4.2" };

/** もとのフォント（npm の @expo-google-fonts/*）を取り出す。手元になければダウンロードする */
function sourceFont(name, file) {
  const installed = path.join(ROOT, "node_modules/@expo-google-fonts", name, file);
  if (fs.existsSync(installed)) return fs.readFileSync(installed);
  const dir = path.join(CACHE, name);
  const cached = path.join(dir, "package", file);
  if (!fs.existsSync(cached)) {
    fs.mkdirSync(dir, { recursive: true });
    const tarball = execFileSync("npm", ["pack", `@expo-google-fonts/${name}@${VERSIONS[name]}`, "--pack-destination", dir, "--silent"], {
      cwd: dir,
      encoding: "utf8",
    }).trim();
    execFileSync("tar", ["xzf", path.join(dir, tarball), "-C", dir, `package/${file}`]);
    fs.rmSync(path.join(dir, tarball));
  }
  return fs.readFileSync(cached);
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
/** ひらがな・カタカナ・全角の記号と英数字と、日付の表記（ブラウザが組み立てるため文章には出てこない）は必ず入れておく */
const COMMON = [...range(0x3001, 0x3011), ...range(0x3041, 0x3096), ...range(0x3099, 0x30ff), ...range(0xff01, 0xff5e), ..."年月日曜火水木金土"];
const LATIN = range(0x20, 0x7e);

function countryNames() {
  const codes = fs.readFileSync(path.join(ROOT, "src/lib/countries.ts"), "utf8").match(/\b[A-Z]{2}\b/g) ?? [];
  const names = new Intl.DisplayNames(["ja"], { type: "region" });
  return [...codes.map((code) => names.of(code) ?? "").join("")].filter((char) => char.codePointAt(0) >= 0x3000);
}

const { all, short } = collectCharacters(ROOT);
const body = [...new Set([...COMMON, ...all, ...countryNames()])].sort();
const heading = [...new Set([...COMMON, ...short])].sort();

const FONTS = [
  { out: "noto-sans-jp-400.woff2", source: ["noto-sans-jp", "400Regular/NotoSansJP_400Regular.ttf"], chars: body },
  { out: "noto-sans-jp-500.woff2", source: ["noto-sans-jp", "500Medium/NotoSansJP_500Medium.ttf"], chars: heading },
  { out: "noto-serif-jp-400.woff2", source: ["noto-serif-jp", "400Regular/NotoSerifJP_400Regular.ttf"], chars: heading },
  { out: "cinzel-400.woff2", source: ["cinzel", "400Regular/Cinzel_400Regular.ttf"], chars: LATIN },
];

fs.mkdirSync(OUT, { recursive: true });
for (const font of FONTS) {
  const data = await subsetFont(sourceFont(...font.source), font.chars.join(""), {
    targetFormat: "woff2",
    // 横書きで使う機能だけ残す（palt：和文の字間、kern：欧文の字間）
    keepFeatures: ["ccmp", "halt", "kern", "liga", "mark", "palt"],
  });
  fs.writeFileSync(path.join(OUT, font.out), data);
  console.log(`${font.out}\t${font.chars.length}文字\t${(data.length / 1024).toFixed(0)}KB`);
}
fs.writeFileSync(path.join(OUT, "characters.json"), `${JSON.stringify({ body: body.join(""), heading: heading.join("") }, null, 2)}\n`);
