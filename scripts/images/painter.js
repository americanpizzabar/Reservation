/*
 * LUMINA イメージイラスト描画エンジン（ブラウザ側コード）
 *
 * Chromium の Canvas 2D 上で、なめらかなグラデーション・光のにじみ・霞・粒子感を持つ
 * 写真調のイメージ画像を描画します。scripts/images/generate.mjs から読み込まれます。
 *
 * - すべて乱数シード固定のため、同じコードからは同じ画像が生成されます。
 * - 3D 透視投影（垂直線が平行に保たれる建築写真の撮り方）で建物・室内を描きます。
 * - 富士山・地面などはピクセル単位でシェーディングしています。
 */
(() => {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const norm3 = ([x, y, z]) => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };

  // ------------------------------------------------------------------ 乱数・ノイズ
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function noise(seed) {
    const r = rng(seed * 7919 + 13);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [p[i], p[j]] = [p[j], p[i]];
    }
    const perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const grad = (h, x, y) => {
      switch (h & 7) {
        case 0: return x + y;
        case 1: return -x + y;
        case 2: return x - y;
        case 3: return -x - y;
        case 4: return x;
        case 5: return -x;
        case 6: return y;
        default: return -y;
      }
    };
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const n2 = (x, y) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const X = xi & 255;
      const Y = yi & 255;
      const xf = x - xi;
      const yf = y - yi;
      const u = fade(xf);
      const v = fade(yf);
      const a = perm[X] + Y;
      const b = perm[X + 1] + Y;
      return lerp(
        lerp(grad(perm[a], xf, yf), grad(perm[b], xf - 1, yf), u),
        lerp(grad(perm[a + 1], xf, yf - 1), grad(perm[b + 1], xf - 1, yf - 1), u),
        v,
      );
    };
    const fbm = (x, y, oct = 5, gain = 0.5) => {
      let s = 0;
      let amp = 1;
      let f = 1;
      let n = 0;
      for (let i = 0; i < oct; i++) {
        s += amp * n2(x * f + i * 19.7, y * f - i * 7.3);
        n += amp;
        amp *= gain;
        f *= 2.03;
      }
      return s / n;
    };
    return { n2, fbm };
  }

  // ------------------------------------------------------------------ 色（OKLab で補間）
  const hexCache = new Map();
  function hex(c) {
    if (Array.isArray(c)) return c;
    let v = hexCache.get(c);
    if (v) return v;
    let s = c.replace("#", "");
    if (s.length === 3) s = s.replace(/./g, "$&$&");
    const n = parseInt(s, 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    hexCache.set(c, v);
    return v;
  }
  const toLin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const toSrgb = (c) => 255 * clamp(c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055);
  function oklab(c) {
    const [r, g, b] = hex(c).map(toLin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function fromOklab([L, A, B]) {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [
      toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    ];
  }
  function mix(a, b, t) {
    if (t <= 0) return hex(a);
    if (t >= 1) return hex(b);
    const A = oklab(a);
    const B = oklab(b);
    return fromOklab([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]);
  }
  const css = (c, a = 1) => {
    const [r, g, b] = hex(c);
    return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${clamp(a)})`;
  };
  const mixRGB = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // ------------------------------------------------------------------ グラデーション・光
  function addStops(g, list, dens = 24) {
    for (let i = 0; i < list.length - 1; i++) {
      const [p0, c0, a0 = 1] = list[i];
      const [p1, c1, a1 = 1] = list[i + 1];
      const n = Math.max(1, Math.ceil((p1 - p0) * dens));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        g.addColorStop(clamp(lerp(p0, p1, t)), css(mix(c0, c1, t), lerp(a0, a1, t)));
      }
    }
    const [pl, cl, al = 1] = list[list.length - 1];
    g.addColorStop(clamp(pl), css(cl, al));
    return g;
  }
  const lg = (ctx, x0, y0, x1, y1, list) => addStops(ctx.createLinearGradient(x0, y0, x1, y1), list);
  const rg = (ctx, x, y, r, list, r0 = 0) => addStops(ctx.createRadialGradient(x, y, r0, x, y, r), list);

  /** ガウス状に減衰する光のにじみ */
  function glow(ctx, x, y, r, color, a = 1, o = {}) {
    const { op = "screen", sx = 1, sy = 1, rot = 0, k = 3.6 } = o;
    if (!(r > 0) || a <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(sx, sy);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      g.addColorStop(t, css(color, a * Math.exp(-t * t * k) * (1 - t) ** 1.4));
    }
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
  }

  function layer(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  function put(ctx, src, o = {}) {
    const { blur = 0, op = "source-over", alpha = 1, x = 0, y = 0 } = o;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = op;
    if (blur > 0) ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(src, x, y);
    ctx.restore();
  }
  /** 同じ大きさのレイヤーに描いて合成するヘルパー */
  function withLayer(ctx, draw, o = {}) {
    const c = layer(ctx.canvas.width, ctx.canvas.height);
    const g = c.getContext("2d");
    draw(g, c);
    put(ctx, c, o);
    return c;
  }

  // ------------------------------------------------------------------ 3D 投影（建築写真の 1 点・2 点透視）
  function camera({ f, cx, cy, pos = [0, 1.5, 0], yaw = 0 }) {
    const [px, py, pz] = pos;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const P = (x, y, z) => {
      const dx = x - px;
      const dz = z - pz;
      const rx = dx * c + dz * s;
      const rz = -dx * s + dz * c;
      return [cx + (f * rx) / rz, cy - (f * (y - py)) / rz];
    };
    Object.assign(P, { f, cx, cy, pos, yaw });
    return P;
  }
  function path3(P, pts) {
    const p = new Path2D();
    pts.forEach((pt, i) => {
      const [x, y] = P(pt[0], pt[1], pt[2]);
      if (i) p.lineTo(x, y);
      else p.moveTo(x, y);
    });
    p.closePath();
    return p;
  }
  const fZ = (x0, x1, y0, y1, z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  const fY = (x0, x1, z0, z1, y) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
  const fX = (z0, z1, y0, y1, x) => [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];
  function fill3(ctx, P, pts, style) {
    ctx.fillStyle = style;
    ctx.fill(path3(P, pts));
  }
  /** 線分（3D）を描く */
  function line3(ctx, P, a, b, style, width) {
    const [x0, y0] = P(...a);
    const [x1, y1] = P(...b);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  /** 直方体（カメラから見える面だけを描く）。st: { top, bottom, front, back, left, right } */
  function box(ctx, P, x0, x1, y0, y1, z0, z1, st) {
    const [cx, cy, cz] = P.pos;
    const faces = [];
    if (cy > y1 && st.top) faces.push([fY(x0, x1, z0, z1, y1), st.top]);
    if (cy < y0 && st.bottom) faces.push([fY(x0, x1, z0, z1, y0), st.bottom]);
    if (cz < z0 && st.front) faces.push([fZ(x0, x1, y0, y1, z0), st.front]);
    if (cz > z1 && st.back) faces.push([fZ(x0, x1, y0, y1, z1), st.back]);
    if (cx < x0 && st.left) faces.push([fX(z0, z1, y0, y1, x0), st.left]);
    if (cx > x1 && st.right) faces.push([fX(z0, z1, y0, y1, x1), st.right]);
    for (const [pts, style] of faces) {
      const path = path3(P, pts);
      ctx.fillStyle = typeof style === "function" ? style(pts.map((pt) => P(pt[0], pt[1], pt[2]))) : style;
      ctx.fill(path);
    }
  }
  /** 水平な円（テーブル天板など） */
  function disc3(P, cx, y, cz, r, n = 64) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
    }
    return path3(P, pts);
  }
  /** 投影後の点列の外接矩形 */
  const bounds = (pts) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return [x0, y0, x1, y1];
  };

  /** 水平面（y = planeY）をピクセル単位で描画。shader(wx, wz, px, py) -> [r, g, b, a] */
  function shadePlane(ctx, P, planeY, clip, bbox, shader) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const bx0 = clamp(Math.floor(bbox[0]), 0, W);
    const by0 = clamp(Math.floor(bbox[1]), 0, H);
    const bx1 = clamp(Math.ceil(bbox[2]), 0, W);
    const by1 = clamp(Math.ceil(bbox[3]), 0, H);
    const w = bx1 - bx0;
    const h = by1 - by0;
    if (w <= 0 || h <= 0) return;
    const img = new ImageData(w, h);
    const d = img.data;
    const [cx0, cy0, cz0] = P.pos;
    // カメラ座標（rx, rz）→ ワールド座標（yaw の逆回転）
    const yc = Math.cos(P.yaw || 0);
    const ys = Math.sin(P.yaw || 0);
    for (let j = 0; j < h; j++) {
      const py = by0 + j + 0.5;
      const den = py - P.cy;
      if (Math.abs(den) < 1e-6) continue;
      const rz = (P.f * (cy0 - planeY)) / den;
      if (rz <= 0) continue;
      for (let i = 0; i < w; i++) {
        const px = bx0 + i + 0.5;
        const rx = ((px - P.cx) * rz) / P.f;
        const wx = cx0 + rx * yc - rz * ys;
        const wz = cz0 + rx * ys + rz * yc;
        const c = shader(wx, wz, px, py);
        const k = (j * w + i) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = (c[3] ?? 1) * 255;
      }
    }
    const c = layer(w, h);
    c.getContext("2d").putImageData(img, 0, 0);
    ctx.save();
    if (clip) ctx.clip(clip);
    ctx.drawImage(c, bx0, by0);
    ctx.restore();
  }

  // ------------------------------------------------------------------ 仕上げ（グレーディング・周辺減光・粒子）
  const sCurve = (x, k) => x - (k * Math.sin(TAU * x)) / TAU;
  function finish(ctx, o = {}) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const {
      grain = 3.2,
      vignette = 0.3,
      lift = 0,
      curve = 0.18,
      sat = 1,
      shadowTint = [0, 0, 0],
      highTint = [0, 0, 0],
      seed = 4242,
    } = o;
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const r = rng(seed);
    const cx = W / 2;
    const cy = H / 2;
    const liftV = lift * 255;
    for (let y = 0; y < H; y++) {
      const ny = (y + 0.5 - cy) / cy;
      for (let x = 0; x < W; x++) {
        const nx = (x + 0.5 - cx) / cx;
        const i = (y * W + x) * 4;
        let R = d[i] / 255;
        let G = d[i + 1] / 255;
        let B = d[i + 2] / 255;
        const L = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        const ws = (1 - L) * (1 - L);
        const wh = L * L;
        R += shadowTint[0] * ws + highTint[0] * wh;
        G += shadowTint[1] * ws + highTint[1] * wh;
        B += shadowTint[2] * ws + highTint[2] * wh;
        if (sat !== 1) {
          const l2 = 0.2126 * R + 0.7152 * G + 0.0722 * B;
          R = l2 + (R - l2) * sat;
          G = l2 + (G - l2) * sat;
          B = l2 + (B - l2) * sat;
        }
        if (curve) {
          R = sCurve(clamp(R), curve);
          G = sCurve(clamp(G), curve);
          B = sCurve(clamp(B), curve);
        }
        const dd = Math.sqrt(nx * nx * 0.72 + ny * ny) / 1.31;
        const v = 1 - vignette * sstep(0.3, 1.05, dd);
        const n = (r() + r() - 1) * grain;
        d[i] = liftV + R * v * (255 - liftV) + n;
        d[i + 1] = liftV + G * v * (255 - liftV) + n;
        d[i + 2] = liftV + B * v * (255 - liftV) + n;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** 明るい部分だけを取り出してぼかし、スクリーン合成（ブルーム） */
  function bloom(ctx, o = {}) {
    const { threshold = 0.7, strength = 0.6, radius = 18, wide = 0.5, scale = 0.25 } = o;
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const sw = Math.round(W * scale);
    const sh = Math.round(H * scale);
    const c = layer(sw, sh);
    const g = c.getContext("2d");
    g.drawImage(ctx.canvas, 0, 0, sw, sh);
    const img = g.getImageData(0, 0, sw, sh);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const L = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      const k = clamp((L - threshold) / (1 - threshold));
      const m = k * k;
      d[i] *= m;
      d[i + 1] *= m;
      d[i + 2] *= m;
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = strength;
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(c, 0, 0, W, H);
    if (wide > 0) {
      ctx.globalAlpha = strength * wide;
      ctx.filter = `blur(${radius * 4}px)`;
      ctx.drawImage(c, 0, 0, W, H);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ 空・星・月・雲
  function skyGradient(ctx, list, y0 = 0, y1 = ctx.canvas.height) {
    ctx.fillStyle = lg(ctx, 0, y0, 0, y1, list);
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  function milkyWay(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { x0, y0, x1, y1, width, seed = 3, alpha = 0.5, maxY = H, color = [205, 214, 240], core = [236, 214, 190] } = o;
    const N = noise(seed);
    const s = W / 2400;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const h = Math.min(H, Math.ceil(maxY));
    const img = ctx.getImageData(0, 0, W, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const fadeY = sstep(maxY, maxY * 0.55, y);
      if (fadeY <= 0) continue;
      for (let x = 0; x < W; x++) {
        const px = x - x0;
        const py = y - y0;
        const along = px * ux + py * uy;
        const across = -px * uy + py * ux;
        const t = across / width;
        const band = Math.exp(-t * t * 2.2);
        if (band < 0.01) continue;
        const cloud = 0.55 + 0.45 * N.fbm((along / s) * 0.0025, (across / s) * 0.006, 5);
        const dust = sstep(0.05, 0.35, N.fbm((along / s) * 0.004 + 9, (across / s) * 0.011, 4) + 0.12 * (1 - Math.abs(t)));
        const coreW = Math.exp(-t * t * 9) * sstep(0.2, 0.8, along / len);
        const v = band * cloud * (1 - 0.65 * dust * Math.exp(-t * t * 3)) * alpha * fadeY;
        const i = (y * W + x) * 4;
        const cr = lerp(color[0], core[0], coreW);
        const cg = lerp(color[1], core[1], coreW);
        const cb = lerp(color[2], core[2], coreW);
        // スクリーン合成
        d[i] = 255 - ((255 - d[i]) * (255 - cr * v)) / 255;
        d[i + 1] = 255 - ((255 - d[i + 1]) * (255 - cg * v)) / 255;
        d[i + 2] = 255 - ((255 - d[i + 2]) * (255 - cb * v)) / 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function stars(ctx, o = {}) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const s = W / 2400;
    const { seed = 5, count = 2400, maxY = H * 0.65, band = null, alpha = 1 } = o;
    const r = rng(seed);
    ctx.save();
    const drawStar = (x, y, b) => {
      const fade = sstep(maxY, maxY * 0.6, y) * alpha;
      if (fade <= 0) return;
      const tint = r();
      const col = tint < 0.33 ? "#c9d6ff" : tint < 0.8 ? "#f4f6ff" : "#ffe9c9";
      const rad = (0.45 + b * 1.25) * s;
      ctx.fillStyle = css(col, (0.22 + 0.78 * b) * fade);
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, TAU);
      ctx.fill();
      if (b > 0.82) glow(ctx, x, y, (6 + b * 10) * s, col, 0.35 * fade);
    };
    for (let i = 0; i < count; i++) {
      const x = r() * W;
      const y = Math.pow(r(), 1.25) * maxY;
      drawStar(x, y, Math.pow(r(), 5));
    }
    if (band) {
      const { x0, y0, x1, y1, width, count: bc = 1800 } = band;
      for (let i = 0; i < bc; i++) {
        const t = r();
        const g = (r() + r() + r() - 1.5) * 0.8;
        const nx = -(y1 - y0);
        const ny = x1 - x0;
        const nl = Math.hypot(nx, ny);
        const x = lerp(x0, x1, t) + (nx / nl) * g * width;
        const y = lerp(y0, y1, t) + (ny / nl) * g * width;
        if (x < 0 || x > W || y < 0) continue;
        drawStar(x, y, Math.pow(r(), 7) * 0.8);
      }
    }
    ctx.restore();
  }

  function moon(ctx, x, y, r, o = {}) {
    const { halo = 1, color = "#f6f1e3" } = o;
    glow(ctx, x, y, r * 26, "#8fa6d6", 0.16 * halo);
    glow(ctx, x, y, r * 9, "#dfe6f5", 0.3 * halo);
    glow(ctx, x, y, r * 3.2, "#fffaf0", 0.55 * halo);
    ctx.save();
    ctx.fillStyle = rg(ctx, x - r * 0.3, y - r * 0.3, r * 1.3, [[0, "#ffffff"], [0.6, color], [1, "#d9d2c0"]]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.clip();
    const R = rng(77);
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = css("#b9b3a5", 0.18 + R() * 0.12);
      ctx.beginPath();
      ctx.ellipse(x + (R() - 0.5) * r * 1.1, y + (R() - 0.5) * r * 1.1, r * (0.15 + R() * 0.3), r * (0.12 + R() * 0.25), R() * 3, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** ふんわりした雲（光源側が明るい） */
  function cloud(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const {
      x, y, w, h, seed = 1, lit = "#ffffff", shade = "#b5c3d6", alpha = 1, puffs = 70, blur = 3,
      light = [-0.35, -1], flat = 0.25,
    } = o;
    const r = rng(seed);
    withLayer(
      ctx,
      (g) => {
        const list = [];
        for (let i = 0; i < puffs; i++) {
          const u = r();
          const env = Math.pow(Math.sin(Math.PI * u), 0.8);
          const px = x + (u - 0.5) * w;
          const py = y - r() * h * env * 0.75;
          const pr = (0.35 + 0.65 * r()) * h * 0.5 * (0.45 + env * 0.7);
          list.push([px, py, pr]);
        }
        list.sort((a, b) => b[1] - a[1]);
        for (const [px, py, pr] of list) {
          const gr = g.createRadialGradient(px + light[0] * pr * 0.35, py + light[1] * pr * 0.4, pr * 0.05, px, py, pr);
          addStops(gr, [[0, lit, 1], [0.5, mix(lit, shade, 0.35), 0.95], [0.85, shade, 0.5], [1, shade, 0]], 10);
          g.fillStyle = gr;
          g.beginPath();
          g.arc(px, py, pr, 0, TAU);
          g.fill();
        }
        // 雲底を平らに
        g.globalCompositeOperation = "destination-in";
        g.fillStyle = lg(g, 0, y - h, 0, y + h * flat, [[0, "#000", 1], [0.78, "#000", 1], [1, "#000", 0]]);
        g.fillRect(0, 0, W, H);
      },
      { blur, alpha },
    );
  }

  /** 細くたなびく雲 */
  function wisp(ctx, o) {
    const { x, y, w, h = 10, color = "#ffffff", alpha = 0.5, seed = 2, blur = 6, count = 14, tilt = 0 } = o;
    const r = rng(seed);
    withLayer(
      ctx,
      (g) => {
        for (let i = 0; i < count; i++) {
          const cx = x + (r() - 0.5) * w * 0.8;
          const cy = y + (r() - 0.5) * h * 2.5 + (cx - x) * tilt;
          const ww = w * (0.18 + r() * 0.4);
          const hh = h * (0.4 + r() * 0.8);
          g.fillStyle = rg(g, 0, 0, 1, [[0, color, 0.5 + r() * 0.4], [1, color, 0]]);
          g.save();
          g.translate(cx, cy);
          g.rotate(tilt);
          g.scale(ww, hh);
          g.beginPath();
          g.arc(0, 0, 1, 0, TAU);
          g.fill();
          g.restore();
        }
      },
      { blur, alpha },
    );
  }

  // ------------------------------------------------------------------ 富士山（ピクセル単位のシェーディング）
  function fuji(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const {
      cx, sy, by, hw, seed = 7, snowLine = 0.25, light = [-0.8, 0.5, 0.5], ambient = 0.38,
      snowLit, snowShade, rockLit, rockShade, haze, hazeAmt = 0.5, bottom = by + 60, rim = null, forest = null,
    } = o;
    const N = noise(seed);
    const height = by - sy;
    const L = norm3(light);
    const PL = 0.03;
    const sc = hw / 1500;
    const sides = [{ hw, n: 1.62 }, { hw: hw * 1.06, n: 1.7 }];
    const yOfRho = (rho, sd) => sy + height * (1 - Math.pow(1 - clamp((rho - PL) / (1 - PL)), sd.n));
    const rhoOfY = (y, sd) => {
      const t = clamp((y - sy) / height);
      return PL + (1 - PL) * (1 - Math.pow(1 - t, 1 / sd.n));
    };
    const edge = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx;
      const sd = sides[dx < 0 ? 0 : 1];
      const ad = Math.abs(dx) / sd.hw;
      let y = yOfRho(ad, sd);
      y += 4.2 * sc * N.n2((x / sc) * 0.03, 2.2) * (1 - sstep(PL * 0.5, PL * 1.7, ad));
      y += 6.5 * sc * N.fbm((x / sc) * 0.0032, 7.7, 4) * sstep(PL, PL * 5, ad);
      edge[x] = y;
    }
    const y0 = Math.max(0, Math.floor(sy - 14 * sc));
    const y1 = Math.min(H, Math.ceil(bottom));
    const h = y1 - y0;
    if (h <= 0) return;
    const img = new ImageData(W, h);
    const d = img.data;
    const cSL = hex(snowLit);
    const cSS = hex(snowShade);
    const cRL = hex(rockLit);
    const cRS = hex(rockShade);
    const cHz = hex(haze);
    const cFD = forest ? hex(forest[0]) : null;
    const cFL = forest ? hex(forest[1]) : null;
    const shadeSide = Math.sign(-L[0]) || 1;
    for (let j = 0; j < h; j++) {
      const y = y0 + j + 0.5;
      for (let x = 0; x < W; x++) {
        const cov = clamp(y - edge[x] + 0.5);
        if (cov <= 0) continue;
        const dx = x + 0.5 - cx;
        const sd = sides[dx < 0 ? 0 : 1];
        const rho = Math.max(PL * 1.01, rhoOfY(y, sd));
        const sphi = clamp(dx / (rho * sd.hw), -1, 1);
        const phi = Math.asin(sphi);
        const cphi = Math.cos(phi);
        const t = clamp((rho - PL) / (1 - PL));
        const dydr = (height * sd.n * Math.pow(Math.max(1 - t, 0.02), sd.n - 1)) / (1 - PL);
        const tanT = (dydr / sd.hw) * 1.25;
        const cosT = 1 / Math.sqrt(1 + tanT * tanT);
        const sinT = tanT * cosT;
        const diff = Math.max(0, sphi * sinT * L[0] + cosT * L[1] + cphi * sinT * L[2]);
        // 落水線に沿った筋模様（細かい筋を重ねる）
        const st = N.n2(phi * 24, rho * 2.4) * 0.45 + N.n2(phi * 63, rho * 5.1) * 0.3 + N.n2(phi * 150, rho * 11) * 0.25;
        // 雪の境界：谷筋に沿って細い雪渓が長く伸びる
        const env = 0.55 + 0.45 * N.n2(phi * 3.6, 9.2);
        const fb =
          (Math.pow(Math.max(0, N.n2(phi * 13, 0.37)), 1.6) * 0.17 +
            Math.pow(Math.max(0, N.n2(phi * 29, 5.1)), 1.4) * 0.11 +
            Math.max(0, N.n2(phi * 66, 2.9)) * 0.055) * env +
          N.n2(phi * 3.1, 1.7) * 0.025;
        const rb = snowLine + fb + 0.03 * sphi * shadeSide;
        const rr = rho + 0.007 * N.n2(phi * 140, rho * 45);
        let snow = sstep(rb + 0.006, rb - 0.006, rr);
        const patch = N.n2(phi * 85, rho * 26);
        snow = Math.max(snow, sstep(0.32, 0.5, patch - (rho - rb) * 5) * sstep(rb + 0.12, rb, rho) * 0.85);
        const streak = sstep(0.5, 0.78, N.n2(phi * 52, rho * 1.3));
        snow *= 1 - 0.45 * streak * sstep(0.04, 0.09, rho) * sstep(rb - 0.02, rb - 0.09, rho);
        const thin = 1 - 0.22 * sstep(snowLine - 0.02, snowLine + 0.16, rho);
        const shS = clamp((ambient + (1 - ambient) * diff * 1.3 + st * 0.04) * thin);
        const fineT = N.n2(x * 0.11 / sc, y * 0.05 / sc) * 0.5 + N.n2(x * 0.31 / sc, y * 0.14 / sc) * 0.5;
        const shR = clamp(ambient * 0.85 + (1 - ambient) * diff * 0.9 + st * 0.07 + fineT * 0.06);
        let r = lerp(lerp(cRS[0], cRL[0], shR), lerp(cSS[0], cSL[0], shS), snow);
        let g = lerp(lerp(cRS[1], cRL[1], shR), lerp(cSS[1], cSL[1], shS), snow);
        let b = lerp(lerp(cRS[2], cRL[2], shR), lerp(cSS[2], cSL[2], shS), snow);
        if (forest) {
          // 裾野の樹海（もこもこした樹冠）
          const fk = sstep(0.55, 0.75, rho + 0.04 * N.n2(phi * 9, 3.3)) * (1 - snow);
          if (fk > 0) {
            const crown = 0.5 + 0.5 * N.n2(x * 0.09 / sc, y * 0.16 / sc);
            const fc = mixRGB(cFD, cFL, clamp(crown * 0.7 + diff * 0.5));
            r = lerp(r, fc[0], fk);
            g = lerp(g, fc[1], fk);
            b = lerp(b, fc[2], fk);
          }
        }
        const hz = hazeAmt * Math.pow(sstep(0.1, 1.05, rho), 1.1);
        r = lerp(r, cHz[0], hz);
        g = lerp(g, cHz[1], hz);
        b = lerp(b, cHz[2], hz);
        if (rim) {
          // 稜線の縁が光る（逆光・月明かり）
          const e = Math.exp(-(y - edge[x]) / (2.2 * sc));
          r = lerp(r, rim[0], e * rim[3]);
          g = lerp(g, rim[1], e * rim[3]);
          b = lerp(b, rim[2], e * rim[3]);
        }
        const i = (j * W + x) * 4;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255 * cov;
      }
    }
    const c = layer(W, h);
    c.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(c, 0, y0);
    return { edge, yOfRho, sides };
  }

  // ------------------------------------------------------------------ 山並み・森
  function ridgePath(W, o) {
    const { y, amp, freq, seed, crown = 0, crownFreq = 0.05, bottom, x0 = -40, x1 = W + 40, step = 2 } = o;
    const N = noise(seed);
    const s = W / 2400;
    const p = new Path2D();
    p.moveTo(x0, bottom);
    for (let x = x0; x <= x1; x += step) {
      let yy = y + amp * N.fbm((x / s) * freq, 0.31, 4);
      if (crown) {
        yy -= crown * (Math.abs(N.n2((x / s) * crownFreq, 4.2)) * 0.7 + Math.abs(N.n2((x / s) * crownFreq * 2.6, 8.8)) * 0.3);
      }
      p.lineTo(x, yy);
    }
    p.lineTo(x1, bottom);
    p.closePath();
    return p;
  }
  function ridge(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const p = ridgePath(W, { bottom: H + 10, ...o });
    const top = o.y - o.amp - (o.crown || 0);
    ctx.save();
    ctx.fillStyle = lg(ctx, 0, top, 0, o.y + (o.depth ?? H * 0.1), o.colors);
    if (o.blur) ctx.filter = `blur(${o.blur}px)`;
    ctx.fill(p);
    ctx.restore();
    if (o.rimColor) {
      ctx.save();
      ctx.clip(p);
      ctx.globalCompositeOperation = "screen";
      ctx.filter = `blur(${o.rimBlur ?? 3}px)`;
      ctx.strokeStyle = css(o.rimColor, o.rimAlpha ?? 0.4);
      ctx.lineWidth = o.rimWidth ?? 4;
      ctx.stroke(p);
      ctx.restore();
    }
    return p;
  }
  /** 霞の帯 */
  function hazeBand(ctx, y, h, color, a) {
    const W = ctx.canvas.width;
    ctx.save();
    ctx.fillStyle = lg(ctx, 0, y - h, 0, y + h, [[0, color, 0], [0.5, color, a], [1, color, 0]]);
    ctx.fillRect(0, y - h, W, 2 * h);
    ctx.restore();
  }

  /** 広葉樹の樹冠（房状の葉群を光源側から明るく。下地の塊＋細かな葉で隙間なく） */
  function canopy(ctx, o) {
    const {
      x, y, rx, ry, seed = 1, dark, mid, light, lightDir = [-0.6, -0.8], clusters = 16, leaves = 120, leaf = 5,
      blur = 0.8, alpha = 1, glowFrom = null, mass = 0.9,
    } = o;
    const r = rng(seed);
    const glowMix = (col, px, py) => {
      if (!glowFrom) return col;
      const dx = (px - glowFrom.x) / glowFrom.r;
      const dy = (py - glowFrom.y) / glowFrom.r;
      const gk = Math.exp(-(dx * dx + dy * dy) * 1.6);
      return gk > 0.01 ? mixRGB(col, hex(glowFrom.color), clamp(gk * glowFrom.a)) : col;
    };
    withLayer(
      ctx,
      (g) => {
        const cl = [];
        for (let k = 0; k < clusters; k++) {
          const a = r() * TAU;
          const dd = Math.sqrt(r()) * 0.72;
          const ccx = x + Math.cos(a) * dd * rx;
          const ccy = y + Math.sin(a) * dd * ry;
          const cr = (0.3 + r() * 0.28) * Math.min(rx, ry) * 1.15;
          const gl = clamp(0.5 + 0.45 * (((ccx - x) / rx) * lightDir[0] + ((ccy - y) / ry) * lightDir[1]));
          cl.push([ccx, ccy, cr, gl]);
        }
        cl.sort((p, q) => p[3] - q[3]);
        // 下地の塊（葉の隙間を埋める）
        for (const [ccx, ccy, cr, gl] of cl) {
          const base = glowMix(mix(dark, mid, gl * 0.8), ccx, ccy + cr * 0.3);
          g.fillStyle = rg(g, ccx, ccy, cr * 1.05, [[0, base, mass], [0.75, base, mass * 0.9], [1, base, 0]]);
          g.beginPath();
          g.arc(ccx, ccy, cr * 1.05, 0, TAU);
          g.fill();
        }
        // 葉
        const items = [];
        for (const [ccx, ccy, cr, gl] of cl) {
          for (let i = 0; i < leaves; i++) {
            const aa = r() * TAU;
            const rr = Math.pow(r(), 0.6) * cr;
            const px = ccx + Math.cos(aa) * rr;
            const py = ccy + Math.sin(aa) * rr * 0.85;
            const lx = (px - ccx) / cr;
            const ly = (py - ccy) / cr;
            let lit = 0.18 + 0.5 * gl + 0.38 * (lx * lightDir[0] + ly * lightDir[1]);
            lit = clamp(lit + (r() - 0.5) * 0.28);
            items.push([px, py, lit, leaf * (0.5 + r() * 0.8), r() * TAU]);
          }
        }
        items.sort((p, q) => p[2] - q[2]);
        for (const [px, py, lit, sz, rot] of items) {
          const col = glowMix(lit < 0.5 ? mix(dark, mid, lit * 2) : mix(mid, light, (lit - 0.5) * 2), px, py);
          g.fillStyle = css(col, 0.9);
          g.beginPath();
          g.ellipse(px, py, sz, sz * 0.7, rot, 0, TAU);
          g.fill();
        }
      },
      { blur, alpha },
    );
  }

  /**
   * 樹冠（ピクセル単位）：房の密度場＋葉のノイズで不規則な輪郭と隙間をつくり、
   * 密度の勾配から光の当たり方を計算する
   */
  function foliage(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const s = W / 2400;
    const {
      x, y, rx, ry, seed = 1, dark, mid, light, lightDir = [-0.6, -0.8], clusters = 16, leaf = 6, alpha = 1,
      glowFrom = null, spread = 0.75, clump = 0.2, variant = null,
    } = o;
    const r = rng(seed);
    const N = noise(seed + 7);
    const cl = [];
    for (let k = 0; k < clusters; k++) {
      const a = r() * TAU;
      const dd = Math.sqrt(r()) * spread;
      const cr = (0.28 + r() * 0.32) * Math.min(rx, ry) * 1.1;
      cl.push([x + Math.cos(a) * dd * rx, y + Math.sin(a) * dd * ry, cr]);
    }
    const pad = Math.max(rx, ry) * 0.45;
    const x0 = Math.max(0, Math.floor(x - rx - pad));
    const x1 = Math.min(W, Math.ceil(x + rx + pad));
    const y0 = Math.max(0, Math.floor(y - ry - pad));
    const y1 = Math.min(H, Math.ceil(y + ry + pad));
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    const dens = (px, py) => {
      let v = 0;
      for (const [cx, cy, cr] of cl) {
        const dx = (px - cx) / cr;
        const dy = (py - cy) / (cr * 0.85);
        const d2 = dx * dx + dy * dy;
        if (d2 < 2.2) v = Math.max(v, 1 - d2 / 2.2);
      }
      return v;
    };
    const cs = 1 / (clump * Math.min(rx, ry));
    const lf = 1 / (leaf * s);
    // 高さ場：房（大）＋小房（billow）＋葉（細）
    const hf = (px, py) => {
      const b = dens(px, py);
      if (b <= 0) return -1;
      const c = Math.abs(N.n2(px * cs, py * cs)) * 0.6 + Math.abs(N.n2(px * cs * 2.2 + 5.3, py * cs * 2.2 - 1.7)) * 0.4;
      const f = N.n2(px * lf, py * lf) * 0.6 + N.n2(px * lf * 2.3 + 9, py * lf * 2.3) * 0.4;
      return b * 0.78 + c * 0.42 + f * 0.13;
    };
    const cD = hex(dark);
    const cM = hex(mid);
    const cL = hex(light);
    const cV = variant ? hex(variant) : null;
    const cG = glowFrom ? hex(glowFrom.color) : null;
    const img = new ImageData(w, h);
    const d = img.data;
    const e = 2.2 * s;
    for (let j = 0; j < h; j++) {
      const py = y0 + j + 0.5;
      for (let i = 0; i < w; i++) {
        const px = x0 + i + 0.5;
        const h0 = hf(px, py);
        if (h0 < 0.22) continue;
        const a = sstep(0.27, 0.34, h0);
        if (a <= 0) continue;
        const gx = hf(px + e, py) - h0;
        const gy = hf(px, py + e) - h0;
        let lit = 0.46 + (-gx * lightDir[0] - gy * lightDir[1]) * 5.5 + (h0 - 0.62) * 0.95;
        lit += 0.2 * (((px - x) / rx) * lightDir[0] + ((py - y) / ry) * lightDir[1]);
        lit = clamp(lit);
        let c = lit < 0.5 ? mixRGB(cD, cM, lit * 2) : mixRGB(cM, cL, (lit - 0.5) * 2);
        if (cV) c = mixRGB(c, cV, clamp(0.5 + N.n2(px * cs * 0.45 + 31, py * cs * 0.45)) * 0.45);
        if (cG) {
          const dx = (px - glowFrom.x) / glowFrom.r;
          const dy = (py - glowFrom.y) / glowFrom.r;
          const gk = Math.exp(-(dx * dx + dy * dy) * 1.6) * glowFrom.a * (0.45 + 0.55 * clamp(0.5 + (gy * 6 + gx * 0)));
          c = mixRGB(c, cG, clamp(gk));
        }
        const k = (j * w + i) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = 255 * a * alpha;
      }
    }
    const c = layer(w, h);
    c.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(c, x0, y0);
  }

  /** 森に覆われた丘（ピクセル単位：樹冠の凹凸を上からの光で立体的に） */
  function forestHill(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const s = W / 2400;
    const {
      y, amp, freq, seed, crown = 0, crownFreq = 0.05, shade, lit, top = null, haze, hazeAmt = 0, depth = 120,
      tex = 0.06, bottom = H, light = [-0.6, -0.8], contrast = 1,
    } = o;
    const N = noise(seed);
    const T = noise(seed + 101);
    const edge = new Float32Array(W);
    let minY = H;
    for (let x = 0; x < W; x++) {
      let yy = y + amp * N.fbm((x / s) * freq, 0.31, 4);
      if (crown) yy -= crown * (Math.abs(N.n2((x / s) * crownFreq, 4.2)) * 0.7 + Math.abs(N.n2((x / s) * crownFreq * 2.6, 8.8)) * 0.3);
      edge[x] = yy;
      if (yy < minY) minY = yy;
    }
    const y0 = Math.max(0, Math.floor(minY - 2));
    const y1 = Math.min(H, Math.ceil(bottom));
    const h = y1 - y0;
    if (h <= 0) return edge;
    const img = new ImageData(W, h);
    const d = img.data;
    const cS = hex(shade);
    const cL = hex(lit);
    const cT = top ? hex(top) : null;
    const cH = haze ? hex(haze) : null;
    const k = tex / s;
    for (let j = 0; j < h; j++) {
      const py = y0 + j + 0.5;
      for (let x = 0; x < W; x++) {
        const cov = clamp(py - edge[x] + 0.5);
        if (cov <= 0) continue;
        const n0 = T.fbm(x * k, py * k * 1.6, 3);
        const n1 = T.fbm((x - light[0] * 2.5 * s) * k, (py - light[1] * 2.5 * s) * k * 1.6, 3);
        const bump = (n1 - n0) * 6 * contrast;
        const dd = clamp((py - edge[x]) / depth);
        let c = mixRGB(cS, cL, clamp(0.45 + bump + n0 * 0.35 - dd * 0.25));
        if (cT) c = mixRGB(c, cT, Math.exp(-(py - edge[x]) / (3 * s)) * 0.6);
        if (cH) c = mixRGB(c, cH, hazeAmt * (1 - dd * 0.5));
        const i = (j * W + x) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255 * cov;
      }
    }
    const c = layer(W, h);
    c.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(c, 0, y0);
    return edge;
  }

  /** 雲海（ピクセル単位：もこもこした上面が光を受け、下へ行くほど影色） */
  function cloudSea(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const s = W / 2400;
    const { y, amp = 14, depth = 140, lit, shade, rimColor = null, seed = 5, bottom = H } = o;
    const N = noise(seed);
    const cL = hex(lit);
    const cS = hex(shade);
    const cR = rimColor ? hex(rimColor) : cL;
    const top = new Float32Array(W);
    let minY = H;
    for (let x = 0; x < W; x++) {
      const t = y + amp * s * (N.fbm((x / s) * 0.0022, 0.4, 4) * 1.6) - amp * s * 0.9 * Math.abs(N.n2((x / s) * 0.011, 3.1)) - amp * s * 0.4 * Math.abs(N.n2((x / s) * 0.03, 7.7));
      top[x] = t;
      if (t < minY) minY = t;
    }
    const y0 = Math.max(0, Math.floor(minY - 2));
    const y1 = Math.min(H, Math.ceil(bottom));
    const h = y1 - y0;
    if (h <= 0) return;
    const img = new ImageData(W, h);
    const d = img.data;
    for (let j = 0; j < h; j++) {
      const py = y0 + j + 0.5;
      for (let x = 0; x < W; x++) {
        const dd = py - top[x];
        if (dd < -1) continue;
        const a = clamp(dd + 1);
        const t = clamp(dd / (depth * s));
        const n = N.fbm((x / s) * 0.006, (py / s) * 0.03, 4);
        const bil = Math.abs(N.n2((x / s) * 0.018, (py / s) * 0.05));
        let k = clamp(1 - Math.pow(t, 0.6) + n * 0.35 - bil * 0.25);
        let c = mixRGB(cS, cL, k);
        c = mixRGB(c, cR, Math.exp(-dd / (2.5 * s)) * 0.6);
        const i = (j * W + x) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255 * a;
      }
    }
    const c = layer(W, h);
    c.getContext("2d").putImageData(img, 0, 0);
    ctx.drawImage(c, 0, y0);
  }

  /** 被写界深度：指定範囲を徐々にぼかす */
  function dof(ctx, y0, y1, radius, fromTop = false) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const c = layer(W, H);
    const g = c.getContext("2d");
    g.filter = `blur(${radius}px)`;
    g.drawImage(ctx.canvas, 0, 0);
    g.filter = "none";
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = fromTop
      ? lg(g, 0, y0, 0, y1, [[0, "#000", 1], [1, "#000", 0]])
      : lg(g, 0, y0, 0, y1, [[0, "#000", 0], [1, "#000", 1]]);
    g.fillRect(0, 0, W, H);
    ctx.drawImage(c, 0, 0);
  }

  /** なめらかに先細りする幹・枝 */
  function trunk(ctx, pts, w0, w1, style) {
    // pts: [[x,y], ...] 根元から先端へ
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const w = lerp(w0, w1, t) / 2;
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      left.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]);
      right.push([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (const p of left.slice(1)) ctx.lineTo(p[0], p[1]);
    for (const p of right.reverse()) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.fillStyle = style;
    ctx.fill();
  }
  function curvePts(x0, y0, x1, y1, bend, n = 16) {
    const out = [];
    const mx = (x0 + x1) / 2 + bend;
    const my = (y0 + y1) / 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([
        (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * mx + t * t * x1,
        (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * my + t * t * y1,
      ]);
    }
    return out;
  }

  /** 観賞用グラス（細い葉が弧を描いて広がる） */
  function grass(ctx, x, y, o = {}) {
    const { h = 60, spread = 1, count = 40, seed = 3, base = "#2c3a25", tip = "#a9b77a", alpha = 1, width = 1.6, lean = 0 } = o;
    const r = rng(seed);
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const a = (r() - 0.5) * 1.6 * spread + lean;
      const len = h * (0.55 + r() * 0.6);
      const ex = x + Math.sin(a) * len * 0.9;
      const ey = y - Math.cos(a) * len;
      const cxp = x + Math.sin(a) * len * 0.25;
      const cyp = y - len * 0.75;
      const gr = ctx.createLinearGradient(x, y, ex, ey);
      gr.addColorStop(0, css(base, alpha));
      gr.addColorStop(1, css(mix(base, tip, 0.5 + r() * 0.5), alpha * 0.9));
      ctx.strokeStyle = gr;
      ctx.lineWidth = width * (0.6 + r() * 0.8);
      ctx.beginPath();
      ctx.moveTo(x + (r() - 0.5) * 4, y);
      ctx.quadraticCurveTo(cxp, cyp, ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 前景のボケ（被写界深度） */
  function bokeh(ctx, pts, o = {}) {
    const { color = "#ffcf8a", alpha = 0.35, blur = 2 } = o;
    withLayer(
      ctx,
      (g) => {
        for (const [x, y, r, a = 1] of pts) {
          g.fillStyle = rg(g, x, y, r, [[0, color, alpha * a * 0.75], [0.85, color, alpha * a], [1, color, 0]]);
          g.beginPath();
          g.arc(x, y, r, 0, TAU);
          g.fill();
        }
      },
      { blur, op: "screen" },
    );
  }

  // 共有ユーティリティを外部へ（シーンファイルから利用）
  window.LP = {
    TAU, clamp, lerp, sstep, norm3, rng, noise, hex, mix, mixRGB, css, oklab, addStops, lg, rg, glow, layer, put, withLayer,
    camera, path3, fZ, fY, fX, fill3, line3, box, disc3, bounds, shadePlane, finish, bloom, skyGradient, milkyWay, stars, moon, cloud, wisp,
    fuji, ridgePath, ridge, hazeBand, canopy, foliage, forestHill, cloudSea, dof, trunk, curvePts, grass, bokeh,
  };
  window.LP_SCENES = window.LP_SCENES || {};
  window.LuminaPainter = {
    render(name, w, h, opts = {}) {
      const fn = window.LP_SCENES[name];
      if (!fn) throw new Error(`unknown scene: ${name}`);
      const c = layer(w, h);
      const ctx = c.getContext("2d", { willReadFrequently: false });
      fn(ctx, w, h, opts);
      return c.toDataURL("image/png");
    },
    list: () => Object.keys(window.LP_SCENES),
  };
})();
