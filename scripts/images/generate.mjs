#!/usr/bin/env node
/**
 * サンプル物件（LUMINA FOREST）と代替画像用のイメージイラスト（public/placeholders/*.jpg）を生成します。
 * LUMINA FUJI は実際の物件写真（public/photos/lumina-fuji）を使用しているため、ここでは生成しません。
 *
 *   node scripts/images/generate.mjs               # すべてのシーン
 *   node scripts/images/generate.mjs forest-night  # 指定したシーンのみ
 *   PREVIEW_DIR=/tmp/preview node scripts/images/generate.mjs   # 確認用の縮小 PNG も出力
 *
 * Chromium（Playwright）の Canvas 2D で描画し、sharp で JPEG に圧縮します。
 */
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function load(name, hint) {
  try {
    return require(name);
  } catch {
    console.error(`${name} が見つかりません。${hint}`);
    process.exit(1);
  }
}
const { chromium } = load("playwright", "Playwright と Chromium をインストールしてください（npm i -D playwright && npx playwright install chromium）。");
const sharp = load("sharp", "npm i -D sharp を実行してください。");

/** シーン名 → 出力サイズ・出力先 */
const SCENES = {
  living: { size: [2400, 1500], out: "public/placeholders/living.jpg" },
  bedroom: { size: [2400, 1500], out: "public/placeholders/bedroom.jpg" },
  "forest-day": { size: [2400, 1500], out: "public/placeholders/forest-day.jpg" },
  "forest-night": { size: [2400, 1500], out: "public/placeholders/forest-night.jpg" },
  sauna: { size: [2400, 1500], out: "public/placeholders/sauna.jpg" },
};

// scenes-fuji.js は室内シーンが使う富士山の遠景・街明かりの描画部品を含む
const SCRIPTS = ["painter.js", "scenes-fuji.js", "scenes-interior.js", "scenes-forest.js"];

const targets = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const names = targets.length ? targets : Object.keys(SCENES);
for (const n of names) {
  if (!SCENES[n]) {
    console.error(`不明なシーン: ${n}（${Object.keys(SCENES).join(", ")}）`);
    process.exit(1);
  }
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") console.error("[browser]", m.text());
  });
  page.on("pageerror", (e) => console.error("[browser]", e.message));
  await page.setContent("<!doctype html><html><head><meta charset='utf-8'></head><body></body></html>");
  for (const file of SCRIPTS) {
    await page.addScriptTag({ content: await readFile(path.join(here, file), "utf8") });
  }

  const previewDir = process.env.PREVIEW_DIR;
  if (previewDir) await mkdir(previewDir, { recursive: true });

  for (const name of names) {
    const { size, out } = SCENES[name];
    const started = Date.now();
    const dataUrl = await page.evaluate(([n, w, h]) => window.LuminaPainter.render(n, w, h), [name, size[0], size[1]]);
    const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    const dest = path.join(root, out);
    await mkdir(path.dirname(dest), { recursive: true });
    const info = await sharp(png).jpeg({ quality: 84, mozjpeg: true, progressive: true }).toFile(dest);
    if (previewDir) {
      await sharp(png).resize({ width: 1200 }).png().toFile(path.join(previewDir, `${name}.png`));
    }
    console.log(`${name.padEnd(13)} ${size.join("x").padEnd(10)} ${(info.size / 1024).toFixed(0).padStart(5)} KB  ${((Date.now() - started) / 1000).toFixed(1)}s → ${out}`);
  }
} finally {
  await browser.close();
}
