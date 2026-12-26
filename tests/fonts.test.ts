import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { collectCharacters } from "../scripts/font-characters.mjs";

const included = JSON.parse(fs.readFileSync("src/fonts/characters.json", "utf8")) as { body: string; heading: string };

describe("lightweight Japanese fonts", () => {
  // 失敗したら：文章に新しい文字が増えています。`npm run fonts:build` を実行してください
  it("contain every character written on the site", () => {
    const { all, short } = collectCharacters(process.cwd());
    const missing = (chars: Set<string>, font: string) => [...chars].filter((char) => !font.includes(char)).join("");
    expect(all.size).toBeGreaterThan(600);
    expect(missing(all, included.body)).toBe("");
    expect(missing(short, included.heading)).toBe("");
  });
});
