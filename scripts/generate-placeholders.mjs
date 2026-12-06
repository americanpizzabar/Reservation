/**
 * 物件写真のプレースホルダー（イメージイラスト）を SVG で生成します。
 * 実運用では管理画面から実写真をアップロードして差し替えてください。
 *   node scripts/generate-placeholders.mjs
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "public/placeholders");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600;
const H = 1000;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs>${body}</svg>\n`;

const lin = (id, stops, x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops
    .map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
    .join("")}</linearGradient>`;
const rad = (id, stops, cx = 0.5, cy = 0.5, r = 0.5) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops
    .map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
    .join("")}</radialGradient>`;
const blur = (id, d) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${d}"/></filter>`;
const grain = `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.05 0"/></filter>`;
const grainLayer = `<rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.6"/>`;

function stars(seed, count, maxY) {
  const r = rng(seed);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = r() * W;
    const y = r() * maxY;
    const size = r() < 0.08 ? 1.8 : r() * 1.1 + 0.3;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(2)}" fill="#fff" opacity="${(0.25 + r() * 0.7).toFixed(2)}"/>`;
  }
  return out;
}

const FUJI = "M60 800 Q470 640 690 405 L742 338 Q800 322 858 338 L910 405 Q1130 640 1540 800 Z";
const SNOW =
  "M690 405 L742 338 Q800 322 858 338 L910 405 L888 426 L866 408 L846 446 L822 414 L800 458 L778 416 L756 444 L736 412 L716 432 Z";

function treeLine(seed, baseY, color, density = 40, hMin = 60, hMax = 150) {
  const r = rng(seed);
  let d = `M0 ${H} L0 ${baseY}`;
  let x = 0;
  while (x < W + 40) {
    const w = 18 + r() * 30;
    const h = hMin + r() * (hMax - hMin);
    d += ` L${(x + w / 2).toFixed(1)} ${(baseY - h).toFixed(1)} L${(x + w).toFixed(1)} ${baseY}`;
    x += w * (0.55 + r() * 0.3) * (40 / density);
  }
  d += ` L${W} ${H} Z`;
  return `<path d="${d}" fill="${color}"/>`;
}

function villa({ x, y, w, h, glow, wall = "#0c0c0c", lineLight = true }) {
  const roof = `<rect x="${x - 40}" y="${y - 18}" width="${w + 80}" height="18" fill="${wall}"/>`;
  const body = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${wall}"/>`;
  const panes = [];
  const n = 5;
  const pw = (w - 60) / n;
  for (let i = 0; i < n; i++) {
    panes.push(
      `<rect x="${x + 30 + i * pw + 4}" y="${y + 22}" width="${pw - 8}" height="${h - 44}" fill="url(#glass)" opacity="${glow}"/>`,
    );
  }
  const line = lineLight
    ? `<rect x="${x - 36}" y="${y - 2}" width="${w + 72}" height="3" fill="#F7D3A6" opacity="${glow}"/><rect x="${x - 36}" y="${y - 6}" width="${w + 72}" height="14" fill="#D4A373" opacity="${glow * 0.35}" filter="url(#b8)"/>`
    : "";
  return roof + body + panes.join("") + line;
}

const files = {};

/* 1. 富士山と外観（昼） */
files["fuji-day.svg"] = svg(
  lin("sky", [[0, "#6f8fae"], [0.55, "#c9d3da"], [1, "#efe3d2"]]) +
    lin("mtn", [[0, "#5d6f86"], [1, "#2f3a48"]]) +
    lin("snow", [[0, "#ffffff"], [1, "#dfe7ee"]]) +
    lin("glass", [[0, "#f3d9b8"], [1, "#b48a60"]]) +
    lin("ground", [[0, "#3b3f37"], [1, "#1d1f1b"]]) +
    blur("b8", 8) + blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
  <ellipse cx="1200" cy="230" rx="260" ry="60" fill="#fff" opacity="0.35" filter="url(#b30)"/>
  <ellipse cx="380" cy="180" rx="300" ry="50" fill="#fff" opacity="0.3" filter="url(#b30)"/>
  <path d="${FUJI}" fill="url(#mtn)"/><path d="${SNOW}" fill="url(#snow)"/>
  <rect y="640" width="${W}" height="200" fill="#e9e2d6" opacity="0.35" filter="url(#b30)"/>
  ${treeLine(7, 820, "#2a3029", 30, 50, 120)}
  <rect y="820" width="${W}" height="180" fill="url(#ground)"/>
  ${villa({ x: 520, y: 700, w: 560, h: 120, glow: 0.55, wall: "#1a1b19" })}
  <rect y="900" width="${W}" height="100" fill="#141512"/>
  ${grainLayer}`,
);

/* 2. 富士山と外観（夜） */
files["fuji-night.svg"] = svg(
  lin("sky", [[0, "#05070d"], [0.6, "#0d1524"], [1, "#1c2230"]]) +
    lin("mtn", [[0, "#1b2333"], [1, "#0b0e14"]]) +
    lin("snow", [[0, "#9aa7b8"], [1, "#56606e"]]) +
    lin("glass", [[0, "#ffd9a0"], [1, "#d4883f"]]) +
    rad("halo", [[0, "#D4A373", 0.55], [1, "#D4A373", 0]]) +
    blur("b8", 8) + blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(42, 320, 560)}
  <circle cx="1290" cy="170" r="26" fill="#f4f1e8" opacity="0.92"/><circle cx="1290" cy="170" r="70" fill="#f4f1e8" opacity="0.08" filter="url(#b30)"/>
  <path d="${FUJI}" fill="url(#mtn)"/><path d="${SNOW}" fill="url(#snow)" opacity="0.8"/>
  ${treeLine(11, 830, "#07090c", 32, 60, 140)}
  <ellipse cx="800" cy="790" rx="420" ry="90" fill="url(#halo)" filter="url(#b30)"/>
  ${villa({ x: 520, y: 700, w: 560, h: 120, glow: 1, wall: "#08090b" })}
  <rect y="828" width="${W}" height="172" fill="#060708"/>
  <rect x="470" y="836" width="660" height="40" fill="#D4A373" opacity="0.12" filter="url(#b30)"/>
  ${grainLayer}`,
);

/* 3. リビング（間接照明） */
files["living.svg"] = svg(
  lin("wall", [[0, "#151412"], [1, "#0b0b0a"]]) +
    lin("win", [[0, "#1b2638"], [0.7, "#a86d45"], [1, "#e4a66b"]]) +
    lin("mtn", [[0, "#20283a"], [1, "#11151f"]]) +
    lin("floor", [[0, "#1d1a16"], [1, "#0c0b0a"]]) +
    lin("glass", [[0, "#ffd9a0"], [1, "#d4883f"]]) +
    blur("b8", 8) + blur("b20", 20) + blur("b40", 40) + grain,
  `<rect width="${W}" height="${H}" fill="url(#wall)"/>
  <rect x="160" y="150" width="1280" height="520" fill="url(#win)"/>
  <path d="M260 670 Q560 560 720 430 L760 392 Q800 384 840 392 L880 430 Q1040 560 1340 670 Z" fill="url(#mtn)"/>
  <g stroke="#0a0a0a" stroke-width="10"><line x1="480" y1="150" x2="480" y2="670"/><line x1="800" y1="150" x2="800" y2="670"/><line x1="1120" y1="150" x2="1120" y2="670"/></g>
  <rect x="160" y="140" width="1280" height="6" fill="#F7D3A6" opacity="0.9"/><rect x="160" y="128" width="1280" height="30" fill="#D4A373" opacity="0.35" filter="url(#b20)"/>
  <rect y="670" width="${W}" height="330" fill="url(#floor)"/>
  <rect x="0" y="668" width="${W}" height="4" fill="#D4A373" opacity="0.45"/>
  <rect x="380" y="720" width="840" height="110" rx="18" fill="#2a2520"/><rect x="380" y="690" width="840" height="60" rx="18" fill="#332c25"/>
  <rect x="640" y="860" width="320" height="26" rx="6" fill="#3a3027"/>
  <ellipse cx="800" cy="920" rx="520" ry="40" fill="#D4A373" opacity="0.08" filter="url(#b40)"/>
  <rect x="1320" y="520" width="6" height="150" fill="#2b2620"/><circle cx="1323" cy="510" r="34" fill="#ffd9a0" opacity="0.85" filter="url(#b8)"/>
  ${grainLayer}`,
);

/* 4. ライン照明のファサード */
files["facade.svg"] = svg(
  lin("sky", [[0, "#04050a"], [1, "#151a24"]]) +
    lin("glass", [[0, "#ffd9a0"], [1, "#c97f3a"]]) +
    blur("b8", 8) + blur("b20", 20) + blur("b40", 40) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(5, 160, 420)}
  <rect x="180" y="330" width="1240" height="430" fill="#0b0b0c"/>
  <rect x="140" y="300" width="1320" height="34" fill="#101011"/>
  ${[0, 1, 2].map((i) => `<rect x="${240 + i * 400}" y="380" width="340" height="330" fill="url(#glass)" opacity="${0.75 - i * 0.12}"/>`).join("")}
  <rect x="150" y="333" width="1300" height="4" fill="#ffe3bf"/><rect x="150" y="320" width="1300" height="30" fill="#D4A373" opacity="0.5" filter="url(#b20)"/>
  <rect x="180" y="756" width="1240" height="4" fill="#ffe3bf" opacity="0.8"/><rect x="180" y="744" width="1240" height="30" fill="#D4A373" opacity="0.35" filter="url(#b20)"/>
  <rect y="760" width="${W}" height="240" fill="#070707"/>
  <rect x="160" y="780" width="1280" height="160" fill="#D4A373" opacity="0.07" filter="url(#b40)"/>
  ${treeLine(19, 790, "#050505", 26, 40, 120)}
  ${grainLayer}`,
);

/* 5. ベッドルーム */
files["bedroom.svg"] = svg(
  lin("wall", [[0, "#171513"], [1, "#0c0b0a"]]) +
    lin("win", [[0, "#0e1626"], [1, "#2b3446"]]) +
    blur("b8", 8) + blur("b20", 20) + blur("b40", 40) + grain,
  `<rect width="${W}" height="${H}" fill="url(#wall)"/>
  <rect x="1060" y="170" width="380" height="480" fill="url(#win)"/>${stars(3, 40, 600).replace(/<circle cx="(\d+)/g, (m, x) => (Number(x) > 1060 && Number(x) < 1440 ? m : "<circle cx=\"-10"))}
  <rect x="200" y="330" width="760" height="230" rx="8" fill="#211d19"/>
  <rect x="200" y="320" width="760" height="5" fill="#F7D3A6" opacity="0.9"/><rect x="200" y="300" width="760" height="40" fill="#D4A373" opacity="0.4" filter="url(#b20)"/>
  <rect x="160" y="560" width="840" height="150" rx="14" fill="#e9e1d4"/><rect x="160" y="620" width="840" height="110" rx="14" fill="#cfc4b4"/>
  <rect x="240" y="520" width="200" height="70" rx="20" fill="#f4efe7"/><rect x="480" y="520" width="200" height="70" rx="20" fill="#f4efe7"/>
  <rect y="760" width="${W}" height="240" fill="#0d0c0b"/>
  <circle cx="110" cy="520" r="30" fill="#ffd9a0" opacity="0.8" filter="url(#b8)"/><circle cx="1050" cy="520" r="30" fill="#ffd9a0" opacity="0.6" filter="url(#b8)"/>
  <ellipse cx="580" cy="760" rx="600" ry="50" fill="#D4A373" opacity="0.08" filter="url(#b40)"/>
  ${grainLayer}`,
);

/* 6. BBQテラス・焚き火 */
files["bbq.svg"] = svg(
  lin("sky", [[0, "#05060a"], [1, "#1a1712"]]) +
    rad("fire", [[0, "#ffe2a8", 1], [0.3, "#f0a050", 0.8], [1, "#D4A373", 0]]) +
    blur("b8", 8) + blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(77, 220, 520)}
  ${treeLine(23, 640, "#08090a", 30, 80, 220)}
  <rect y="640" width="${W}" height="360" fill="#0e0d0b"/>
  <rect y="700" width="${W}" height="8" fill="#1d1a15"/>
  <ellipse cx="800" cy="760" rx="380" ry="160" fill="url(#fire)" opacity="0.5" filter="url(#b30)"/>
  <ellipse cx="800" cy="790" rx="120" ry="26" fill="#1c1a17"/>
  <path d="M760 790 Q780 700 800 660 Q820 710 840 790 Z" fill="#ffd28a" filter="url(#b8)"/>
  <path d="M780 790 Q795 730 805 700 Q815 740 825 790 Z" fill="#fff1d0"/>
  ${[440, 1100].map((x) => `<rect x="${x}" y="760" width="90" height="70" rx="12" fill="#191714"/><rect x="${x}" y="700" width="90" height="70" rx="14" fill="#221f1b"/>`).join("")}
  ${Array.from({ length: 14 }, (_, i) => `<circle cx="${180 + i * 95}" cy="${330 + Math.sin(i / 2) * 24}" r="5" fill="#ffd9a0"/><circle cx="${180 + i * 95}" cy="${330 + Math.sin(i / 2) * 24}" r="16" fill="#D4A373" opacity="0.25" filter="url(#b8)"/>`).join("")}
  ${grainLayer}`,
);

/* 7. 大開口から望む富士山（朝焼け） */
files["view.svg"] = svg(
  lin("sky", [[0, "#2c3550"], [0.5, "#c98a6a"], [1, "#f2c79b"]]) +
    lin("mtn", [[0, "#3c3a52"], [1, "#1c1c2a"]]) +
    lin("snow", [[0, "#ffe9dc"], [1, "#e2b9a8"]]) +
    blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
  <ellipse cx="1150" cy="560" rx="160" ry="160" fill="#ffe2b8" opacity="0.5" filter="url(#b30)"/>
  <path d="${FUJI}" fill="url(#mtn)"/><path d="${SNOW}" fill="url(#snow)"/>
  <rect y="760" width="${W}" height="80" fill="#f2c79b" opacity="0.25" filter="url(#b30)"/>
  ${treeLine(31, 860, "#141216", 34, 40, 110)}
  <rect y="860" width="${W}" height="140" fill="#0f0e10"/>
  <rect x="0" y="0" width="${W}" height="70" fill="#0a0a0a"/><rect x="0" y="930" width="${W}" height="70" fill="#0a0a0a"/>
  <rect x="0" y="0" width="60" height="${H}" fill="#0a0a0a"/><rect x="${W - 60}" y="0" width="60" height="${H}" fill="#0a0a0a"/>
  <rect x="790" y="0" width="20" height="${H}" fill="#0a0a0a"/>
  ${grainLayer}`,
);

/* 8. 森のヴィラ（昼） */
files["forest-day.svg"] = svg(
  lin("sky", [[0, "#9fb4b0"], [1, "#e1e4d8"]]) +
    lin("glass", [[0, "#f3d9b8"], [1, "#b48a60"]]) +
    blur("b8", 8) + blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>
  ${treeLine(51, 620, "#7d9188", 40, 140, 320)}
  ${treeLine(52, 720, "#4c5f55", 36, 160, 360)}
  <rect y="720" width="${W}" height="280" fill="#2c3a31"/>
  ${villa({ x: 560, y: 600, w: 480, h: 130, glow: 0.5, wall: "#2b2722", lineLight: false })}
  ${treeLine(53, 860, "#1d2721", 30, 120, 300)}
  <rect y="860" width="${W}" height="140" fill="#18211b"/>
  ${grainLayer}`,
);

/* 9. 森のヴィラ（夜・星空） */
files["forest-night.svg"] = svg(
  lin("sky", [[0, "#020306"], [1, "#0d1418"]]) +
    lin("glass", [[0, "#ffd9a0"], [1, "#d4883f"]]) +
    rad("halo", [[0, "#D4A373", 0.5], [1, "#D4A373", 0]]) +
    blur("b8", 8) + blur("b30", 30) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(99, 520, 620)}
  <path d="M0 260 Q800 120 1600 300" stroke="#cfd8ff" stroke-width="120" opacity="0.05" fill="none" filter="url(#b30)"/>
  ${treeLine(61, 680, "#06090a", 40, 160, 340)}
  <ellipse cx="800" cy="700" rx="380" ry="120" fill="url(#halo)" filter="url(#b30)"/>
  ${villa({ x: 560, y: 600, w: 480, h: 130, glow: 1, wall: "#070807" })}
  ${treeLine(62, 880, "#030404", 30, 140, 320)}
  <rect y="880" width="${W}" height="120" fill="#020303"/>
  ${grainLayer}`,
);

/* 10. バレルサウナ */
files["sauna.svg"] = svg(
  lin("sky", [[0, "#06080b"], [1, "#171b1f"]]) +
    lin("wood", [[0, "#5a3f2a"], [1, "#2a1c12"]]) +
    rad("warm", [[0, "#ffd9a0", 0.9], [1, "#D4A373", 0]]) +
    blur("b8", 8) + blur("b30", 30) + blur("b60", 60) + grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(13, 140, 400)}
  ${treeLine(71, 640, "#080a0b", 34, 120, 300)}
  <rect y="640" width="${W}" height="360" fill="#0c0d0d"/>
  <ellipse cx="760" cy="420" rx="260" ry="120" fill="#e9eef2" opacity="0.08" filter="url(#b60)"/>
  <path d="M480 760 L480 560 A280 200 0 0 1 1040 560 L1040 760 Z" fill="url(#wood)"/>
  ${Array.from({ length: 9 }, (_, i) => `<line x1="${520 + i * 60}" y1="${i === 0 || i === 8 ? 560 : 400}" x2="${520 + i * 60}" y2="760" stroke="#1d140d" stroke-width="3" opacity="0.5"/>`).join("")}
  <rect x="700" y="600" width="120" height="160" rx="6" fill="#1a120b"/>
  <rect x="716" y="616" width="88" height="70" rx="4" fill="#ffd9a0" opacity="0.9"/>
  <ellipse cx="760" cy="650" rx="140" ry="110" fill="url(#warm)" opacity="0.4" filter="url(#b30)"/>
  <rect y="760" width="${W}" height="10" fill="#1b1712"/>
  ${grainLayer}`,
);

/* OGP / 共有用 */
files["og.svg"] = svg(
  lin("sky", [[0, "#05070d"], [0.6, "#0d1524"], [1, "#1c2230"]]) +
    lin("mtn", [[0, "#1b2333"], [1, "#0b0e14"]]) +
    lin("snow", [[0, "#9aa7b8"], [1, "#56606e"]]) +
    grain,
  `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(8, 260, 600)}
  <path d="${FUJI}" fill="url(#mtn)"/><path d="${SNOW}" fill="url(#snow)" opacity="0.8"/>
  <rect y="800" width="${W}" height="200" fill="#060708"/>
  <text x="800" y="560" text-anchor="middle" font-family="Georgia, serif" font-size="120" letter-spacing="28" fill="#F5F5F5">LUMINA</text>
  <text x="800" y="630" text-anchor="middle" font-family="Georgia, serif" font-size="34" letter-spacing="10" fill="#D4A373">PRIVATE VILLAS · FUJI</text>
  ${grainLayer}`,
);

for (const [name, content] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), content);
}
console.log(`generated ${Object.keys(files).length} placeholders → ${OUT}`);
