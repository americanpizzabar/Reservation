/*
 * 室内シーン（大開口から望む富士山・リビング・寝室）
 */
(() => {
  "use strict";
  const LP = window.LP;
  const {
    TAU, clamp, lerp, sstep, rng, noise, hex, mix, css, lg, rg, glow, layer, withLayer, camera, path3, fZ, fY, fX,
    fill3, line3, box, disc3, bounds, finish, bloom, cloud, cloudSea, foliage, forestHill, trunk, curvePts, fujiBackdrop, townLights,
  } = LP;

  // ---------------------------------------------------------------- 共通部品
  /** 窓の外の景色を描いたレイヤー */
  function outside(W, H, o) {
    const c = layer(W, H);
    const g = c.getContext("2d");
    fujiBackdrop(g, o);
    const s = W / 2400;
    const hz = o.horizon;
    if (o.seaOfClouds) {
      const { lit, shade, rim } = o.seaOfClouds;
      cloudSea(g, { y: hz + 22 * s, amp: 16, depth: 150, lit, shade, rimColor: rim, seed: o.seed + 60 });
    }
    if (o.lights) townLights(g, o.lights);
    if (o.near) {
      forestHill(g, { bottom: H, ...o.near });
    }
    return c;
  }

  /** 床・天井・壁（一点透視の箱） */
  function shell(ctx, P, R, st) {
    const z0 = R.z0 ?? 0.4;
    const face = (pts, style) => {
      if (!style) return;
      const pp = pts.map((pt) => P(pt[0], pt[1], pt[2]));
      ctx.fillStyle = typeof style === "function" ? style(bounds(pp)) : style;
      ctx.fill(path3(P, pts));
    };
    face(fY(R.x0, R.x1, z0, R.z1, R.y1), st.ceiling);
    face(fY(R.x0, R.x1, z0, R.z1, 0), st.floor);
    face(fX(z0, R.z1, 0, R.y1, R.x0), st.left);
    face(fX(z0, R.z1, 0, R.y1, R.x1), st.right);
    face(fZ(R.x0, R.x1, 0, R.y1, R.z1), st.back);
  }

  /** 光沢のある床への映り込み（窓などを上下反転してぼかす） */
  function floorReflection(ctx, P, src, clipRect, floorLineY, floorPath, o = {}) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { alpha = 0.35, blur = 6, fade = 0.5 } = o;
    const tmp = layer(W, H);
    const g = tmp.getContext("2d");
    g.save();
    g.translate(0, 2 * floorLineY);
    g.scale(1, -1);
    g.beginPath();
    g.rect(clipRect[0], clipRect[1], clipRect[2] - clipRect[0], clipRect[3] - clipRect[1]);
    g.clip();
    g.drawImage(src, 0, 0);
    g.restore();
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = lg(g, 0, floorLineY, 0, floorLineY + (H - floorLineY) * fade + 1, [[0, "#000", 1], [1, "#000", 0]]);
    g.fillRect(0, 0, W, H);
    ctx.save();
    ctx.clip(floorPath);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = "screen";
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  /** 壁面の石積み（x = 一定の面） */
  function stoneWallX(ctx, P, x, z0, z1, y0, y1, o = {}) {
    const { seed = 5, line = "#000000", lineA = 0.35, varA = 0.06, w = 1 } = o;
    const r = rng(seed);
    let y = y0;
    while (y < y1) {
      const rowH = 0.06 + r() * 0.07;
      let z = z0 - r() * 0.4;
      while (z < z1) {
        const len = 0.3 + r() * 0.6;
        const v = r();
        ctx.globalAlpha = varA * (0.4 + v);
        ctx.fillStyle = v < 0.5 ? "#000000" : "#fff3e2";
        ctx.fill(path3(P, fX(Math.max(z, z0), Math.min(z + len, z1), y, Math.min(y + rowH, y1), x)));
        z += len;
      }
      ctx.globalAlpha = lineA;
      line3(ctx, P, [x, y, z0], [x, y, z1], line, w);
      y += rowH;
    }
    ctx.globalAlpha = 1;
  }

  /** 後ろ姿のラウンジチェア（シルエット＋縁の光） */
  function loungeChairBack(ctx, x, y, k, o = {}) {
    const { body = "#1a1512", rim = "#ffd2a0", rimA = 0.5, flip = 1, tilt = 0 } = o;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k * flip, k);
    ctx.rotate(tilt);
    const back = new Path2D();
    back.moveTo(-0.36, -0.34);
    back.bezierCurveTo(-0.42, -0.55, -0.44, -0.74, -0.38, -0.8);
    back.bezierCurveTo(-0.2, -0.86, 0.2, -0.86, 0.38, -0.8);
    back.bezierCurveTo(0.44, -0.74, 0.42, -0.55, 0.36, -0.34);
    back.bezierCurveTo(0.2, -0.3, -0.2, -0.3, -0.36, -0.34);
    const arms = new Path2D();
    arms.roundRect(-0.46, -0.48, 0.92, 0.16, 0.05);
    ctx.fillStyle = body;
    ctx.fill(arms);
    ctx.lineCap = "round";
    ctx.strokeStyle = body;
    ctx.lineWidth = 0.035;
    for (const lx of [-0.34, 0.34]) {
      ctx.beginPath();
      ctx.moveTo(lx, -0.34);
      ctx.lineTo(lx * 1.12, 0);
      ctx.stroke();
    }
    ctx.fillStyle = lg(ctx, 0, -0.86, 0, -0.3, [[0, body], [1, mix(body, "#5a4535", 0.35)]]);
    ctx.fill(back);
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = css(rim, rimA);
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.moveTo(-0.4, -0.62);
    ctx.bezierCurveTo(-0.42, -0.74, -0.4, -0.79, -0.36, -0.8);
    ctx.bezierCurveTo(-0.18, -0.855, 0.18, -0.855, 0.36, -0.8);
    ctx.stroke();
    ctx.restore();
  }

  /** 生け花の枝（細い枝と小さな葉） */
  function branch(ctx, x, y, k, o = {}) {
    const { color = "#120d0a", leaf = "#3a2a20", seed = 3, flower = null } = o;
    const r = rng(seed);
    ctx.save();
    ctx.lineCap = "round";
    const stems = [
      [x, y, x - 0.35 * k, y - 1.1 * k, -0.25 * k],
      [x, y, x + 0.55 * k, y - 0.95 * k, 0.2 * k],
      [x, y, x + 0.1 * k, y - 1.35 * k, 0.12 * k],
    ];
    for (const [x0, y0, x1, y1, bend] of stems) {
      const pts = curvePts(x0, y0, x1, y1, bend, 20);
      trunk(ctx, pts, 0.018 * k, 0.004 * k, color);
      for (let i = 6; i < pts.length; i += 2) {
        const [px, py] = pts[i];
        const a = (r() - 0.5) * 2.4;
        ctx.fillStyle = flower && r() < 0.45 ? flower : leaf;
        ctx.beginPath();
        ctx.ellipse(px + Math.cos(a) * 0.03 * k, py + Math.sin(a) * 0.03 * k, 0.028 * k, 0.014 * k, a, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- 大開口から望む富士山（夜明け）
  window.LP_SCENES.view = (ctx, W, H) => {
    const s = W / 2400;
    const P = camera({ f: W * 0.6, cx: W * 0.5, cy: H * 0.6, pos: [0, 1.15, 0] });
    const R = { x0: -4.6, x1: 4.6, y1: 3.5, z1: 6.8 };
    const WIN = { x0: -4.25, x1: 4.25, y0: 0.0, y1: 3.32 };
    const [wx0, wy0] = P(WIN.x0, WIN.y1, R.z1);
    const [wx1, wy1] = P(WIN.x1, WIN.y0, R.z1);
    const hz = P.cy;
    const view = outside(W, H, {
      time: "dawn", horizon: hz, cx: W * 0.53, sy: wy0 + (hz - wy0) * 0.17, hw: W * 0.36, seed: 17, snowLine: 0.26,
      seaOfClouds: { lit: "#ffd9bf", shade: "#8f84ab", rim: "#fff0dc" },
      near: {
        y: hz + 170 * s, amp: 24 * s, freq: 0.0035, seed: 19, crown: 22 * s, crownFreq: 0.022, depth: 100 * s, tex: 0.025,
        contrast: 0.5, shade: "#120f18", lit: "#2e2433", top: "#e9a283", haze: "#8f84ab", hazeAmt: 0.12,
      },
    });
    // 室内（逆光で沈んだトーン、窓に近いほど明るい）
    shell(ctx, P, R, {
      ceiling: (b) => lg(ctx, 0, 0, 0, wy0, [[0, "#0d0b0a"], [0.7, "#231c18"], [1, "#4a3a31"]]),
      floor: (b) => lg(ctx, 0, wy1, 0, H, [[0, "#6a5040"], [0.18, "#33271f"], [1, "#0e0b09"]]),
      left: (b) => lg(ctx, 0, 0, wx0, 0, [[0, "#0b0908"], [0.75, "#1f1915"], [1, "#4a3a30"]]),
      right: (b) => lg(ctx, W, 0, wx1, 0, [[0, "#0b0908"], [0.75, "#201a16"], [1, "#55433a"]]),
      back: "#2d241f",
    });
    // 窓
    const winRect = [wx0, wy0, wx1, wy1];
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    ctx.clip();
    ctx.drawImage(view, 0, 0);
    ctx.restore();
    // 床の映り込み・朝日の当たる床
    const floorPath = path3(P, fY(R.x0, R.x1, 0.4, R.z1, 0));
    floorReflection(ctx, P, view, winRect, wy1, floorPath, { alpha: 0.42, blur: 7 * s, fade: 0.55 });
    withLayer(
      ctx,
      (g) => {
        g.fillStyle = lg(g, 0, wy1, 0, H, [[0, "#ffc890", 0.38], [1, "#ffb070", 0.05]]);
        g.fill(path3(P, [[-4.0, 0, R.z1], [-1.5, 0, R.z1], [1.6, 0, 2.6], [-0.9, 0, 2.6]]));
        g.fillStyle = lg(g, wx1, 0, W, 0, [[0, "#ffc890", 0.35], [1, "#ffb070", 0.05]]);
        g.fill(path3(P, [[R.x1, 0.0, 5.4], [R.x1, 0.0, 3.6], [R.x1, 1.6, 3.2], [R.x1, 2.1, 5.0]]));
      },
      { blur: 10 * s, op: "screen" },
    );
    // 光の筋
    withLayer(
      ctx,
      (g) => {
        g.fillStyle = lg(g, wx0, wy0, W * 0.6, H, [[0, "#ffd7a8", 0.12], [1, "#ffd7a8", 0]]);
        g.beginPath();
        g.moveTo(wx0 + 40 * s, wy0);
        g.lineTo(wx0 + 520 * s, wy0);
        g.lineTo(W * 0.66, H);
        g.lineTo(W * 0.18, H);
        g.closePath();
        g.fill();
      },
      { blur: 40 * s, op: "screen" },
    );
    // 方立・窓枠
    const frame = "#0f0c0b";
    for (const x of [-1.42, 1.42]) fill3(ctx, P, fZ(x - 0.025, x + 0.025, WIN.y0, WIN.y1, R.z1 - 0.01), frame);
    fill3(ctx, P, fZ(WIN.x0, WIN.x1, WIN.y1 - 0.04, WIN.y1, R.z1 - 0.01), frame);
    fill3(ctx, P, fZ(WIN.x0, WIN.x1, WIN.y0, WIN.y0 + 0.03, R.z1 - 0.01), frame);
    fill3(ctx, P, fX(R.z1 - 0.15, R.z1, WIN.y0, WIN.y1, WIN.x0), "#191412");
    fill3(ctx, P, fX(R.z1 - 0.15, R.z1, WIN.y0, WIN.y1, WIN.x1), "#2a211c");
    // 家具のシルエット
    {
      const k1 = P.f / 4.5;
      const [c1x, c1y] = P(-1.35, 0, 4.5);
      loungeChairBack(ctx, c1x, c1y, k1, { tilt: 0.02, rimA: 0.55 });
      const k2 = P.f / 4.7;
      const [c2x, c2y] = P(1.45, 0, 4.7);
      loungeChairBack(ctx, c2x, c2y, k2, { tilt: -0.02, rimA: 0.35 });
      // サイドテーブルとカップ
      const [tx, ty] = P(0.1, 0.46, 4.1);
      const kt = P.f / 4.1;
      ctx.fillStyle = "#140f0d";
      ctx.beginPath();
      ctx.ellipse(tx, ty, 0.24 * kt, 0.03 * kt, 0, 0, TAU);
      ctx.fill();
      ctx.fillRect(tx - 0.012 * kt, ty, 0.024 * kt, (P(0, 0, 4.1)[1] - ty));
      ctx.fillStyle = lg(ctx, tx - 0.05 * kt, 0, tx + 0.05 * kt, 0, [[0, "#d8cfc4"], [1, "#6f665d"]]);
      ctx.fillRect(tx - 0.045 * kt, ty - 0.085 * kt, 0.09 * kt, 0.08 * kt);
      LP.wisp(ctx, { x: tx + 0.01 * kt, y: ty - 0.2 * kt, w: 0.06 * kt, h: 0.05 * kt, color: "#ffe6cc", alpha: 0.25, seed: 7, blur: 3 * s, count: 6, tilt: -1.4 });
      // 生け花
      const [vx, vy] = P(3.35, 0, 6.1);
      const kv = P.f / 6.1;
      ctx.fillStyle = lg(ctx, vx - 0.14 * kv, 0, vx + 0.14 * kv, 0, [[0, "#15100d"], [0.7, "#2c231d"], [1, "#4b3b30"]]);
      ctx.beginPath();
      ctx.moveTo(vx - 0.07 * kv, vy - 0.62 * kv);
      ctx.bezierCurveTo(vx - 0.2 * kv, vy - 0.45 * kv, vx - 0.18 * kv, vy - 0.08 * kv, vx - 0.11 * kv, vy);
      ctx.lineTo(vx + 0.11 * kv, vy);
      ctx.bezierCurveTo(vx + 0.18 * kv, vy - 0.08 * kv, vx + 0.2 * kv, vy - 0.45 * kv, vx + 0.07 * kv, vy - 0.62 * kv);
      ctx.closePath();
      ctx.fill();
      branch(ctx, vx, vy - 0.6 * kv, kv, { color: "#0f0b09", leaf: "#2a1e18", flower: "#e9a7a0", seed: 9 });
    }
    bloom(ctx, { threshold: 0.66, strength: 0.55, radius: 18 * s, wide: 0.6 });
    finish(ctx, { grain: 3.4, vignette: 0.42, curve: 0.12, sat: 1.02, shadowTint: [0.004, -0.004, 0.02], highTint: [0.03, 0.012, -0.012] });
  };

  // ---------------------------------------------------------------- 間接照明のリビング（ブルーアワー）
  window.LP_SCENES.living = (ctx, W, H) => {
    const s = W / 2400;
    const P = camera({ f: W * 0.56, cx: W * 0.5, cy: H * 0.56, pos: [0.3, 1.35, 0] });
    const R = { x0: -4.4, x1: 4.8, y1: 3.3, z1: 8.6 };
    const WIN = { x0: -3.3, x1: 3.9, y0: 0.0, y1: 3.08 };
    const [wx0, wy0] = P(WIN.x0, WIN.y1, R.z1);
    const [wx1, wy1] = P(WIN.x1, WIN.y0, R.z1);
    const [bx0, by0] = P(R.x0, R.y1, R.z1);
    const [bx1, by1] = P(R.x1, 0, R.z1);
    const hz = P.cy;
    const view = outside(W, H, {
      time: "dusk", horizon: hz, cx: W * 0.47, sy: wy0 + (hz - wy0) * 0.2, hw: W * 0.27, seed: 23, snowLine: 0.25,
      lights: { x0: wx0, x1: wx1, y0: hz + 6 * s, y1: hz + 46 * s, count: 70, seed: 24 },
      near: {
        y: hz + 80 * s, amp: 18 * s, freq: 0.004, seed: 25, crown: 18 * s, crownFreq: 0.025, depth: 100 * s, tex: 0.025,
        contrast: 0.5, shade: "#0b0e1c", lit: "#191e36", top: "#3b4070", haze: "#3d4470", hazeAmt: 0.1,
      },
    });
    shell(ctx, P, R, {
      ceiling: () => lg(ctx, 0, 0, 0, by0, [[0, "#4a382b"], [0.6, "#6b5441"], [1, "#8a6e55"]]),
      floor: () => lg(ctx, 0, by1, 0, H, [[0, "#7a5638"], [0.35, "#4a321f"], [1, "#24170e"]]),
      left: () => lg(ctx, 0, 0, bx0, 0, [[0, "#3a2c22"], [1, "#6f5a48"]]),
      right: () => lg(ctx, W, 0, bx1, 0, [[0, "#3d2a1b"], [1, "#7b5636"]]),
      back: "#5e4a3a",
    });
    // 天井：ライン照明のスリット（手前ほど太く見える）
    for (const lx of [-1.7, 2.3]) {
      withLayer(ctx, (g) => {
        g.fillStyle = css("#ffd59c", 0.35);
        g.fill(path3(P, fY(lx - 0.7, lx + 0.7, 2.4, R.z1 - 0.3, R.y1 - 0.002)));
      }, { blur: 60 * s, op: "screen" });
      fill3(ctx, P, fY(lx - 0.022, lx + 0.022, 2.4, R.z1 - 0.3, R.y1 - 0.001), css("#fff4de", 0.95));
    }
    // 左：石張りの暖炉の壁（上からのウォールウォッシャー）
    ctx.save();
    ctx.clip(path3(P, fX(0.4, R.z1, 0, R.y1, R.x0)));
    stoneWallX(ctx, P, R.x0, 0.4, R.z1, 0, R.y1, { seed: 7, line: "#120c08", lineA: 0.32, varA: 0.05, w: 1.1 * s });
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = lg(ctx, 0, 0, 0, H * 0.75, [[0, "#ffcf92", 0.5], [0.5, "#ffb46a", 0.12], [1, "#000000", 0]]);
    ctx.fill(path3(P, fX(0.4, R.z1, 0, R.y1, R.x0)));
    ctx.restore();
    // 右：木のスリット壁
    ctx.save();
    ctx.clip(path3(P, fX(0.4, R.z1, 0, R.y1, R.x1)));
    for (let z = 0.6; z < R.z1; z += 0.09) {
      ctx.globalAlpha = 0.35;
      line3(ctx, P, [R.x1, 0, z], [R.x1, R.y1, z], "#2a1a0e", 1.4 * s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = lg(ctx, 0, 0, 0, H, [[0, "#ffcf92", 0.35], [0.45, "#ffb46a", 0.06], [1, "#000", 0]]);
    ctx.fill(path3(P, fX(0.4, R.z1, 0, R.y1, R.x1)));
    ctx.restore();
    // 窓（ブルーアワーの富士山）
    const winRect = [wx0, wy0, wx1, wy1];
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    ctx.clip();
    ctx.drawImage(view, 0, 0);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = lg(ctx, 0, wy0, 0, wy1, [[0, "#ffcf92", 0.04], [1, "#ffb46a", 0.12]]);
    ctx.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    ctx.restore();
    const frame = "#1a120c";
    for (const x of [-0.9, 1.5]) fill3(ctx, P, fZ(x - 0.025, x + 0.025, WIN.y0, WIN.y1, R.z1 - 0.01), frame);
    fill3(ctx, P, fZ(WIN.x0, WIN.x1, WIN.y1 - 0.05, WIN.y1, R.z1 - 0.01), frame);
    // 床：フローリング目地＋映り込み
    const floorPath = path3(P, fY(R.x0, R.x1, 0.4, R.z1, 0));
    ctx.save();
    ctx.clip(floorPath);
    for (let x = R.x0; x < R.x1; x += 0.19) {
      ctx.globalAlpha = 0.2;
      line3(ctx, P, [x, 0, 0.5], [x, 0, R.z1], "#1c1209", 1.2 * s);
    }
    ctx.restore();
    floorReflection(ctx, P, view, winRect, wy1, floorPath, { alpha: 0.36, blur: 6 * s, fade: 0.45 });
    // 炉端のベンチ（石）
    box(ctx, P, R.x0, -3.72, 0, 0.36, 1.6, R.z1, {
      right: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, "#9c8670"], [1, "#6b5a49"]]),
      front: "#5d4d3f",
      top: (pp) => lg(ctx, bounds(pp)[0], 0, bounds(pp)[2], 0, [[0, "#a58d74"], [1, "#d4bc9d"]]),
    });
    // 暖炉（炎はぼかしたレイヤーで）
    {
      const fz0 = 3.8;
      const fz1 = 6.9;
      const fire = path3(P, fX(fz0, fz1, 0.58, 1.02, R.x0 + 0.01));
      ctx.fillStyle = "#0d0705";
      ctx.fill(fire);
      ctx.save();
      ctx.clip(fire);
      withLayer(
        ctx,
        (g) => {
          const N = noise(41);
          for (let i = 0; i < 120; i++) {
            const t = i / 119;
            const z = lerp(fz0 + 0.1, fz1 - 0.1, t);
            const hgt = 0.1 + 0.26 * Math.pow(0.5 + 0.5 * N.n2(t * 14, 0.5), 1.4);
            const [bx, by] = P(R.x0, 0.62, z);
            const [, ty] = P(R.x0, 0.62 + hgt, z);
            const kk = P.f / z;
            const gr = g.createLinearGradient(0, by, 0, ty);
            gr.addColorStop(0, css("#fff4c8", 0.9));
            gr.addColorStop(0.3, css("#ffbe55", 0.75));
            gr.addColorStop(1, css("#ff5a14", 0));
            g.fillStyle = gr;
            g.beginPath();
            g.ellipse(bx, (by + ty) / 2, 0.035 * kk, (by - ty) / 2, 0, 0, TAU);
            g.fill();
          }
        },
        { blur: 2 * s },
      );
      ctx.restore();
      const [gx, gy] = P(R.x0 + 0.3, 0.8, 5.3);
      glow(ctx, gx, gy, 460 * s, "#ff8a3a", 0.4, { sx: 0.8 });
      glow(ctx, gx, gy, 130 * s, "#ffc070", 0.45, { sx: 0.6 });
      const [fgx, fgy] = P(-2.4, 0, 5.3);
      glow(ctx, fgx, fgy, 560 * s, "#ff9448", 0.22, { sy: 0.3 });
    }
    // ラグ
    {
      const pts = fY(-1.8, 2.25, 4.3, 7.5, 0.012);
      const bb = bounds(pts.map((pt) => P(...pt)));
      fill3(ctx, P, pts, lg(ctx, 0, bb[1], 0, bb[3], [[0, "#8d7c69"], [1, "#a69480"]]));
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = "#5a4c3f";
      ctx.lineWidth = 2 * s;
      ctx.stroke(path3(P, fY(-1.65, 2.1, 4.45, 7.35, 0.013)));
      ctx.restore();
    }
    // ローテーブル（トラバーチン）
    {
      const T = { x: 0.55, z: 5.9, r: 0.55 };
      const [, ty] = P(T.x, 0.36, T.z);
      ctx.fillStyle = "#3a2e24";
      ctx.fill(disc3(P, T.x, 0.02, T.z, T.r * 0.7));
      const [lx] = P(T.x - T.r * 0.7, 0.2, T.z);
      const [rx] = P(T.x + T.r * 0.7, 0.2, T.z);
      const [, yb] = P(T.x, 0.02, T.z - T.r * 0.7);
      ctx.fillStyle = lg(ctx, lx, 0, rx, 0, [[0, "#7c6a56"], [0.55, "#bca78b"], [1, "#6f5e4c"]]);
      ctx.fillRect(lx, ty, rx - lx, yb - ty);
      ctx.fillStyle = lg(ctx, 0, ty - 26 * s, 0, ty + 26 * s, [[0, "#ead9bf"], [1, "#cdb898"]]);
      ctx.fill(disc3(P, T.x, 0.36, T.z, T.r));
      box(ctx, P, T.x - 0.3, T.x + 0.12, 0.36, 0.41, T.z - 0.15, T.z + 0.12, { top: "#2d2721", front: "#1b1713", left: "#1b1713" });
      const [ox, oy] = P(T.x + 0.28, 0.42, T.z + 0.05);
      ctx.fillStyle = rg(ctx, ox - 5 * s, oy - 5 * s, 22 * s, [[0, "#6b5a4b"], [1, "#2a221c"]]);
      ctx.beginPath();
      ctx.ellipse(ox, oy, 20 * s, 9 * s, 0, 0, TAU);
      ctx.fill();
    }
    // ソファ（右側、暖炉に向かって）
    {
      const fab = ["#f0e5d3", "#d3c2a7", "#ad9a80", "#7f6d56"];
      const S = { x0: 2.3, xs: 3.05, x1: 3.3, z0: 4.4, z1: 7.6 };
      box(ctx, P, S.x0 + 0.06, S.x1, 0.0, 0.1, S.z0 + 0.06, S.z1, { left: "#1f160f", front: "#1f160f" });
      box(ctx, P, S.x0, S.xs, 0.1, 0.42, S.z0 + 0.22, S.z1 - 0.22, {
        left: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, fab[1]], [1, fab[3]]]),
        top: (pp) => lg(ctx, bounds(pp)[0], 0, bounds(pp)[2], 0, [[0, fab[0]], [1, fab[1]]]),
        front: fab[2],
      });
      box(ctx, P, S.xs, S.x1, 0.1, 0.78, S.z0 + 0.22, S.z1 - 0.22, {
        left: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, fab[0]], [1, fab[2]]]),
        top: fab[0],
        front: fab[2],
      });
      for (const [za, zb] of [[S.z0, S.z0 + 0.22], [S.z1 - 0.22, S.z1]]) {
        box(ctx, P, S.x0, S.x1, 0.1, 0.62, za, zb, {
          left: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, fab[0]], [1, fab[2]]]),
          front: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, fab[1]], [1, fab[3]]]),
          top: fab[0],
        });
      }
      for (const [cz, col] of [[5.35, "#b07a55"], [6.1, "#e7dac4"], [6.8, "#8a6a52"]]) {
        const [qx, qy] = P(2.98, 0.6, cz);
        const kq = P.f / cz;
        ctx.fillStyle = lg(ctx, 0, qy - 0.2 * kq, 0, qy + 0.18 * kq, [[0, mix(col, "#ffffff", 0.15)], [1, mix(col, "#000000", 0.25)]]);
        ctx.beginPath();
        ctx.roundRect(qx - 0.13 * kq, qy - 0.19 * kq, 0.24 * kq, 0.36 * kq, 0.08 * kq);
        ctx.fill();
      }
    }
    // 右壁際のキャビネットとテーブルランプ
    box(ctx, P, 4.3, R.x1, 0, 0.55, 1.8, 3.9, { left: "#4a3221", front: "#3a2718", top: "#6b4a30" });
    {
      const [lx, ly] = P(4.55, 0.95, 2.6);
      const k = P.f / 2.6;
      ctx.fillStyle = "#2a1c12";
      ctx.fillRect(lx - 0.012 * k, ly, 0.024 * k, P(4.55, 0.55, 2.6)[1] - ly);
      ctx.fillStyle = lg(ctx, 0, ly - 0.16 * k, 0, ly + 0.04 * k, [[0, "#fff6e2"], [1, "#ffc77f"]]);
      ctx.beginPath();
      ctx.moveTo(lx - 0.11 * k, ly - 0.16 * k);
      ctx.lineTo(lx + 0.11 * k, ly - 0.16 * k);
      ctx.lineTo(lx + 0.15 * k, ly + 0.03 * k);
      ctx.lineTo(lx - 0.15 * k, ly + 0.03 * k);
      ctx.closePath();
      ctx.fill();
      glow(ctx, lx, ly - 0.06 * k, 1.1 * k, "#ffc47a", 0.45);
    }
    // オリーブの木（窓辺）
    {
      const [px, py] = P(-3.2, 0, 7.7);
      const k = P.f / 7.7;
      ctx.fillStyle = lg(ctx, px - 0.3 * k, 0, px + 0.3 * k, 0, [[0, "#140e0a"], [1, "#3a2a1e"]]);
      ctx.beginPath();
      ctx.roundRect(px - 0.28 * k, py - 0.52 * k, 0.56 * k, 0.52 * k, 0.06 * k);
      ctx.fill();
      trunk(ctx, curvePts(px - 0.05 * k, py - 0.5 * k, px - 0.3 * k, py - 1.7 * k, -0.1 * k), 0.07 * k, 0.025 * k, "#24180f");
      trunk(ctx, curvePts(px + 0.05 * k, py - 0.5 * k, px + 0.35 * k, py - 1.9 * k, 0.12 * k), 0.06 * k, 0.02 * k, "#24180f");
      foliage(ctx, {
        x: px, y: py - 2.0 * k, rx: 0.95 * k, ry: 0.62 * k, seed: 71, clusters: 18, leaf: 2.2, clump: 0.32, spread: 0.95,
        dark: "#121410", mid: "#363a26", light: "#9a8c5a", lightDir: [0.85, -0.3],
      });
    }
    // フロアランプ（窓の右）
    {
      const [lx, ly] = P(3.95, 1.55, 7.7);
      const [, lb] = P(3.95, 0, 7.7);
      const k = P.f / 7.7;
      ctx.fillStyle = "#1a120c";
      ctx.fillRect(lx - 1.2 * s, ly, 2.4 * s, lb - ly);
      ctx.fillStyle = lg(ctx, 0, ly - 0.2 * k, 0, ly + 0.08 * k, [[0, "#fff7e6"], [1, "#ffc785"]]);
      ctx.beginPath();
      ctx.moveTo(lx - 0.14 * k, ly - 0.2 * k);
      ctx.lineTo(lx + 0.14 * k, ly - 0.2 * k);
      ctx.lineTo(lx + 0.2 * k, ly + 0.06 * k);
      ctx.lineTo(lx - 0.2 * k, ly + 0.06 * k);
      ctx.closePath();
      ctx.fill();
      glow(ctx, lx, ly, 1.6 * k, "#ffc47a", 0.5);
    }
    bloom(ctx, { threshold: 0.62, strength: 0.6, radius: 16 * s, wide: 0.6 });
    finish(ctx, { grain: 3.4, vignette: 0.36, curve: 0.12, sat: 1.03, shadowTint: [0.0, -0.004, 0.018], highTint: [0.025, 0.01, -0.012] });
  };

  // ---------------------------------------------------------------- ベッドルーム（朝）
  window.LP_SCENES.bedroom = (ctx, W, H) => {
    const s = W / 2400;
    const P = camera({ f: W * 0.52, cx: W * 0.5, cy: H * 0.52, pos: [-1.0, 1.25, 0] });
    const R = { x0: -3.4, x1: 3.4, y1: 2.65, z1: 7.6 };
    const WIN = { x0: -3.0, x1: 1.0, y0: 0.35, y1: 2.45 };
    const [wx0, wy0] = P(WIN.x0, WIN.y1, R.z1);
    const [wx1, wy1] = P(WIN.x1, WIN.y0, R.z1);
    const [bx0, by0] = P(R.x0, R.y1, R.z1);
    const [bx1, by1] = P(R.x1, 0, R.z1);
    const hz = P.cy;
    const view = outside(W, H, {
      time: "dawn", horizon: hz, cx: (wx0 + wx1) / 2 + 20 * s, sy: wy0 + (hz - wy0) * 0.16, hw: W * 0.19, seed: 29, snowLine: 0.27,
      seaOfClouds: { lit: "#ffe3cf", shade: "#a99cbd", rim: "#fff4e6" },
      near: {
        y: hz + 120 * s, amp: 14 * s, freq: 0.004, seed: 31, crown: 14 * s, crownFreq: 0.025, depth: 90 * s, tex: 0.025,
        contrast: 0.5, shade: "#2c2434", lit: "#4e4258", top: "#ffc7a2", haze: "#a99cbd", hazeAmt: 0.25,
      },
    });
    shell(ctx, P, R, {
      ceiling: () => lg(ctx, 0, 0, 0, by0, [[0, "#b3a493"], [1, "#e0d4c5"]]),
      floor: () => lg(ctx, 0, by1, 0, H, [[0, "#d1b896"], [0.4, "#b39470"], [1, "#7a6048"]]),
      left: () => lg(ctx, 0, 0, bx0, 0, [[0, "#9c8c7a"], [1, "#d6c9b8"]]),
      right: () => lg(ctx, W, 0, bx1, 0, [[0, "#968270"], [1, "#d6c4af"]]),
      back: () => lg(ctx, 0, by0, 0, by1, [[0, "#e6dccf"], [1, "#cfc1b0"]]),
    });
    // 床のフローリング
    const floorPath = path3(P, fY(R.x0, R.x1, 0.4, R.z1, 0));
    ctx.save();
    ctx.clip(floorPath);
    for (let x = R.x0; x < R.x1; x += 0.16) {
      ctx.globalAlpha = 0.14;
      line3(ctx, P, [x, 0, 0.5], [x, 0, R.z1], "#6b4f35", 1.1 * s);
    }
    ctx.restore();
    // 左壁のアート（抽象画）
    {
      const pts = fX(2.7, 4.3, 1.0, 1.9, R.x0 + 0.03);
      const bb = bounds(pts.map((pt) => P(...pt)));
      fill3(ctx, P, fX(2.68, 4.32, 0.98, 1.92, R.x0 + 0.02), "#cbbba7");
      fill3(ctx, P, pts, lg(ctx, bb[0], bb[1], bb[2], bb[3], [[0, "#efe5d6"], [1, "#d8c8b2"]]));
      ctx.save();
      ctx.clip(path3(P, pts));
      withLayer(ctx, (g) => {
        const [ax, ay] = P(R.x0, 1.42, 3.35);
        const k = P.f / 3.35;
        g.fillStyle = css("#b46a45", 0.75);
        g.beginPath();
        g.ellipse(ax, ay, 0.16 * k, 0.32 * k, 0.3, 0, TAU);
        g.fill();
        g.fillStyle = css("#3e4a52", 0.55);
        g.beginPath();
        g.ellipse(ax + 0.1 * k, ay + 0.1 * k, 0.1 * k, 0.24 * k, -0.2, 0, TAU);
        g.fill();
      }, { blur: 3 * s });
      ctx.restore();
    }
    // 窓
    const winRect = [wx0, wy0, wx1, wy1];
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    ctx.clip();
    ctx.drawImage(view, 0, 0);
    ctx.restore();
    fill3(ctx, P, fZ(WIN.x0 - 0.05, WIN.x1 + 0.05, WIN.y0 - 0.06, WIN.y0, R.z1 - 0.06), "#d9cbb9");
    // レースのカーテン（左）
    withLayer(
      ctx,
      (g) => {
        const [c0x, c0y] = P(WIN.x0 - 0.2, WIN.y1 + 0.15, R.z1 - 0.15);
        const [c1x, c1y] = P(WIN.x0 + 0.7, 0.02, R.z1 - 0.15);
        for (let i = 0; i < 14; i++) {
          const t = i / 13;
          const x = lerp(c0x, c1x, t);
          g.fillStyle = lg(g, x - 8 * s, 0, x + 8 * s, 0, [[0, "#ffffff", 0], [0.5, "#fff8f0", 0.32], [1, "#ffffff", 0]]);
          g.fillRect(x - 10 * s, c0y, 20 * s, c1y - c0y);
        }
      },
      { blur: 2 * s, alpha: 0.95 },
    );
    floorReflection(ctx, P, view, winRect, P(0, 0, R.z1)[1], floorPath, { alpha: 0.14, blur: 10 * s, fade: 0.3 });
    // 朝日の当たる床
    const patch = [[-2.7, 0, 7.0], [0.5, 0, 7.0], [2.0, 0, 3.6], [-1.2, 0, 3.6]];
    withLayer(ctx, (g) => {
      g.fillStyle = css("#fff0d8", 0.5);
      g.fill(path3(P, patch));
    }, { blur: 14 * s, op: "soft-light" });
    withLayer(ctx, (g) => {
      g.fillStyle = css("#ffe2b8", 0.34);
      g.fill(path3(P, patch));
    }, { blur: 16 * s, op: "screen" });
    // ヘッドボード（右壁）と間接照明
    {
      const HB = { z0: 4.6, z1: 7.4, y1: 1.3, x: R.x1 - 0.06 };
      const pts = fX(HB.z0, HB.z1, 0, HB.y1, HB.x);
      const bb = bounds(pts.map((pt) => P(...pt)));
      const hb = path3(P, pts);
      ctx.fillStyle = lg(ctx, bb[0], 0, bb[2], 0, [[0, "#8a7764"], [1, "#c2ae98"]]);
      ctx.fill(hb);
      ctx.save();
      ctx.clip(hb);
      for (let z = HB.z0; z < HB.z1; z += 0.2) {
        ctx.globalAlpha = 0.32;
        line3(ctx, P, [HB.x, 0, z], [HB.x, HB.y1, z], "#5f4f40", 1.5 * s);
      }
      ctx.restore();
      const [l0x, l0y] = P(R.x1 - 0.05, HB.y1 + 0.02, HB.z0);
      const [l1x, l1y] = P(R.x1 - 0.05, HB.y1 + 0.02, HB.z1);
      withLayer(ctx, (g) => {
        g.strokeStyle = css("#ffcf92", 0.55);
        g.lineWidth = 50 * s;
        g.beginPath();
        g.moveTo(l0x, l0y - 34 * s);
        g.lineTo(l1x, l1y - 18 * s);
        g.stroke();
      }, { blur: 36 * s, op: "screen" });
      ctx.strokeStyle = css("#fff2d8", 0.9);
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(l0x, l0y);
      ctx.lineTo(l1x, l1y);
      ctx.stroke();
    }
    // ラグ
    {
      const pts = fY(0.0, R.x1 - 0.1, 3.9, 7.5, 0.012);
      const bb = bounds(pts.map((pt) => P(...pt)));
      fill3(ctx, P, pts, lg(ctx, 0, bb[1], 0, bb[3], [[0, "#d9d3ca"], [1, "#bcb4a9"]]));
    }
    // サイドテーブルとペンダント
    for (const [z0, z1] of [[4.05, 4.55], [7.05, 7.5]]) {
      box(ctx, P, 2.85, R.x1 - 0.06, 0, 0.5, z0, z1, { left: "#6f553d", front: "#5a432f", top: "#9b7b5a" });
      const zc = (z0 + z1) / 2;
      const [px, py] = P(3.1, 1.2, zc);
      const [, pTop] = P(3.1, R.y1, zc);
      const k = P.f / zc;
      ctx.strokeStyle = css("#2a221c", 0.8);
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.moveTo(px, pTop);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = rg(ctx, px, py, 0.1 * k, [[0, "#fffaf0"], [1, "#ffd08f"]]);
      ctx.beginPath();
      ctx.arc(px, py, 0.1 * k, 0, TAU);
      ctx.fill();
      glow(ctx, px, py, 0.9 * k, "#ffc47a", 0.4);
    }
    // ベッド
    {
      const B = { x0: 1.25, x1: R.x1 - 0.08, z0: 4.8, z1: 6.8 };
      box(ctx, P, B.x0 + 0.1, B.x1, 0, 0.26, B.z0 + 0.08, B.z1 - 0.08, { left: "#4a3727", front: "#3e2e21" });
      const [gx, gy] = P(B.x0 + 0.1, 0.02, (B.z0 + B.z1) / 2);
      glow(ctx, gx, gy, 300 * s, "#ffcf92", 0.16, { sy: 0.12 });
      box(ctx, P, B.x0, B.x1, 0.26, 0.5, B.z0, B.z1, {
        left: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, "#f6f1ea"], [1, "#d2c8bb"]]),
        front: (pp) => lg(ctx, bounds(pp)[0], 0, bounds(pp)[2], 0, [[0, "#ebe4da"], [1, "#d0c6b9"]]),
        top: "#fbf8f3",
      });
      const tpts = fY(B.x0 - 0.02, B.x1 - 0.5, B.z0 - 0.02, B.z1 + 0.02, 0.56);
      const bb = bounds(tpts.map((pt) => P(...pt)));
      fill3(ctx, P, tpts, lg(ctx, bb[0], bb[1], bb[2], bb[3], [[0, "#ffffff"], [0.6, "#f1ece4"], [1, "#ddd4c8"]]));
      // 掛け布団の縁（厚み）
      fill3(ctx, P, fX(B.z0 - 0.02, B.z1 + 0.02, 0.44, 0.56, B.x0 - 0.02), lg(ctx, 0, P(B.x0, 0.56, B.z0)[1], 0, P(B.x0, 0.44, B.z0)[1], [[0, "#ffffff"], [1, "#e2d9cd"]]));
      fill3(ctx, P, fZ(B.x0 - 0.02, B.x1 - 0.5, 0.44, 0.56, B.z0 - 0.02), "#efe8de");
      // 足元のスロー
      box(ctx, P, B.x0 + 0.25, B.x0 + 0.62, 0.42, 0.585, B.z0 - 0.04, B.z1 + 0.04, {
        left: (pp) => lg(ctx, 0, bounds(pp)[1], 0, bounds(pp)[3], [[0, "#3b4a5c"], [1, "#27313d"]]),
        front: "#2c3744",
        top: (pp) => lg(ctx, bounds(pp)[0], 0, bounds(pp)[2], 0, [[0, "#4f6074"], [1, "#3e4c5d"]]),
      });
      // 枕
      for (const [pz, col, py0] of [[5.25, "#ffffff", 0.78], [6.35, "#fbfaf7", 0.78], [5.8, "#c9b49b", 0.7]]) {
        const [qx, qy] = P(B.x1 - 0.3, py0, pz);
        const kq = P.f / pz;
        ctx.fillStyle = lg(ctx, qx - 0.3 * kq, 0, qx + 0.2 * kq, 0, [[0, mix(col, "#b8ab9b", 0.4)], [1, col]]);
        ctx.beginPath();
        ctx.roundRect(qx - 0.16 * kq, qy - 0.22 * kq, 0.3 * kq, 0.42 * kq, 0.1 * kq);
        ctx.fill();
      }
      withLayer(ctx, (g) => {
        g.fillStyle = css("#ffe6c0", 0.42);
        g.fill(path3(P, [[B.x0, 0.56, 5.2], [B.x0 + 0.9, 0.56, 4.8], [B.x0 + 1.25, 0.56, 6.2], [B.x0 + 0.2, 0.56, 6.8]]));
      }, { blur: 12 * s, op: "screen" });
    }
    bloom(ctx, { threshold: 0.8, strength: 0.4, radius: 18 * s, wide: 0.6 });
    finish(ctx, { grain: 3.0, vignette: 0.3, curve: 0.08, lift: 0.015, sat: 0.98, shadowTint: [0.004, 0.0, 0.014], highTint: [0.02, 0.01, -0.008] });
  };
})();
