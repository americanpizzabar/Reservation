/*
 * LUMINA FUJI のシーン（外観・富士山の背景）
 */
(() => {
  "use strict";
  const LP = window.LP;
  const {
    TAU, clamp, lerp, sstep, rng, noise, hex, mix, mixRGB, css, lg, rg, glow, layer, put, withLayer, camera, path3,
    fZ, fY, fX, fill3, line3, shadePlane, finish, bloom, skyGradient, milkyWay, stars, moon, cloud, wisp, fuji, ridge,
    hazeBand, canopy, foliage, forestHill, dof, trunk, curvePts, grass, bokeh,
  } = LP;

  // ---------------------------------------------------------------- 時間帯ごとの色
  const FUJI_PAL = {
    day: {
      sky: [[0, "#3566a0"], [0.32, "#5283ba"], [0.6, "#8db3d6"], [0.84, "#c9d9e4"], [1, "#e7e7e1"]],
      sun: { x: -0.08, y: -0.12, r: 1.0, color: "#fff2d6", a: 0.3 },
      fuji: {
        snowLit: "#fbfaf6", snowShade: "#a2b1c8", rockLit: "#7c8aa0", rockShade: "#4c5971", haze: "#c8d4de",
        hazeAmt: 0.66, light: [-0.75, 0.55, 0.55], ambient: 0.42, forest: ["#3b4b57", "#62737c"],
      },
      ridges: [
        { shade: "#7d95aa", lit: "#9fb3c4", haze: "#cbd7e0", hazeAmt: 0.42 },
        { shade: "#4b6572", lit: "#7c95a0", haze: "#cbd7e0", hazeAmt: 0.22 },
      ],
      haze: "#d8e2ea",
    },
    night: {
      sky: [[0, "#02040a"], [0.35, "#050c1d"], [0.7, "#0d1a36"], [0.9, "#1a2a4c"], [1, "#29375a"]],
      fuji: {
        snowLit: "#7887ad", snowShade: "#2d3a60", rockLit: "#16213d", rockShade: "#0a1127", haze: "#1b2a4d",
        hazeAmt: 0.5, light: [0.72, 0.5, 0.48], ambient: 0.27, rim: [180, 198, 232, 0.25], forest: ["#070c1a", "#0f1830"],
      },
      ridges: [
        { shade: "#0e172d", lit: "#1a2644", haze: "#22335a", hazeAmt: 0.25 },
        { shade: "#090f22", lit: "#121c35", haze: "#22335a", hazeAmt: 0.12 },
      ],
      haze: "#24365c",
    },
    dawn: {
      sky: [[0, "#26396a"], [0.32, "#535d97"], [0.58, "#b488a5"], [0.79, "#eeae8f"], [0.93, "#ffd29f"], [1, "#ffeccb"]],
      sun: { x: 0.02, y: 1.0, r: 0.8, color: "#ffd9a6", a: 0.5 },
      fuji: {
        snowLit: "#ffd8c8", snowShade: "#9286b4", rockLit: "#6c5884", rockShade: "#393360", haze: "#d6a6a9",
        hazeAmt: 0.5, light: [-0.85, 0.25, 0.5], ambient: 0.36, forest: ["#2f2a4b", "#4d4468"],
      },
      ridges: [
        { shade: "#655f88", lit: "#8a7fa5", haze: "#e2b4ad", hazeAmt: 0.35 },
        { shade: "#403d64", lit: "#5f5884", haze: "#e2b4ad", hazeAmt: 0.18 },
      ],
      haze: "#e6b9ae",
    },
    dusk: {
      sky: [[0, "#0d1938"], [0.3, "#1f3464"], [0.58, "#495a8c"], [0.8, "#9f7990"], [0.93, "#dea07c"], [1, "#f0be8c"]],
      sun: { x: 0.98, y: 1.02, r: 0.7, color: "#ffb27a", a: 0.38 },
      fuji: {
        snowLit: "#c4c8e2", snowShade: "#6a7198", rockLit: "#363e68", rockShade: "#1f2749", haze: "#7b7397",
        hazeAmt: 0.52, light: [0.8, 0.3, 0.45], ambient: 0.36, rim: [255, 204, 172, 0.22], forest: ["#171d38", "#2a3155"],
      },
      ridges: [
        { shade: "#363e69", lit: "#4e5684", haze: "#8b7f9e", hazeAmt: 0.3 },
        { shade: "#20274a", lit: "#30385f", haze: "#8b7f9e", hazeAmt: 0.14 },
      ],
      haze: "#8b7f9e",
    },
  };
  LP.FUJI_PAL = FUJI_PAL;

  /**
   * 空・天体・雲・富士山・遠景の山並み
   * o: { time, horizon, cx, sy, hw, seed, milky, moonAt, clouds, region }
   */
  function fujiBackdrop(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const s = W / 2400;
    const pal = FUJI_PAL[o.time];
    const hz = o.horizon;
    const night = o.time === "night";
    skyGradient(ctx, pal.sky, 0, hz);
    if (pal.sun) glow(ctx, W * pal.sun.x, hz * pal.sun.y, W * pal.sun.r, pal.sun.color, pal.sun.a, { k: 2.2 });
    if (night) {
      // 地平線付近のほのかな街明かり
      ctx.fillStyle = lg(ctx, 0, hz * 0.7, 0, hz, [[0, "#3a3550", 0], [1, "#4a3f52", 0.55]]);
      ctx.fillRect(0, hz * 0.7, W, hz * 0.3 + 2);
      if (o.milky) {
        const mw = { x0: W * 0.02, y0: -H * 0.05, x1: W * 0.42, y1: hz * 1.02, width: W * 0.085 };
        milkyWay(ctx, { ...mw, alpha: 0.32, maxY: hz, seed: o.seed + 4 });
        stars(ctx, { seed: o.seed + 5, count: 2600, maxY: hz * 0.98, band: { ...mw, count: 2200 } });
      } else {
        stars(ctx, { seed: o.seed + 5, count: 2000, maxY: hz * 0.95 });
      }
      if (o.moonAt) moon(ctx, o.moonAt[0], o.moonAt[1], 11 * s, { halo: 0.65 });
    }
    if (o.clouds !== false) {
      if (o.time === "day") {
        cloud(ctx, { x: W * 0.1, y: hz * 0.93, w: W * 0.36, h: H * 0.085, seed: 21, lit: "#ffffff", shade: "#c0cddc", blur: 3 * s, alpha: 0.95 });
        cloud(ctx, { x: W * 0.9, y: hz * 0.91, w: W * 0.34, h: H * 0.075, seed: 22, lit: "#fffdf8", shade: "#bccada", blur: 3 * s, alpha: 0.9 });
      } else if (o.time === "dawn") {
        wisp(ctx, { x: W * 0.3, y: hz * 0.32, w: W * 0.7, h: 9 * s, color: "#ffc8a8", alpha: 0.5, seed: 5, blur: 9 * s, tilt: 0.03 });
        wisp(ctx, { x: W * 0.78, y: hz * 0.22, w: W * 0.5, h: 7 * s, color: "#f3b3a6", alpha: 0.4, seed: 6, blur: 9 * s, tilt: -0.02 });
      } else if (o.time === "dusk") {
        wisp(ctx, { x: W * 0.7, y: hz * 0.55, w: W * 0.8, h: 10 * s, color: "#f0a888", alpha: 0.45, seed: 8, blur: 10 * s, tilt: -0.02 });
        wisp(ctx, { x: W * 0.25, y: hz * 0.38, w: W * 0.6, h: 7 * s, color: "#c99ab4", alpha: 0.35, seed: 9, blur: 10 * s });
      } else {
        wisp(ctx, { x: W * 0.78, y: hz * 0.78, w: W * 0.5, h: 8 * s, color: "#6f7fa8", alpha: 0.18, seed: 10, blur: 12 * s });
      }
    }
    fuji(ctx, { cx: o.cx, sy: o.sy, by: hz, hw: o.hw, seed: o.seed, snowLine: o.snowLine ?? 0.24, bottom: hz + H * 0.08, ...pal.fuji });
    // 山腹にかかる薄い雲・霞
    if (o.time === "day") {
      wisp(ctx, { x: o.cx + W * 0.05, y: hz - H * 0.13, w: W * 0.8, h: 9 * s, color: "#ffffff", alpha: 0.42, seed: 31, blur: 9 * s, count: 18 });
    } else if (o.time === "dawn") {
      wisp(ctx, { x: o.cx - W * 0.05, y: hz - H * 0.1, w: W * 0.9, h: 7 * s, color: "#ffd2b4", alpha: 0.2, seed: 32, blur: 12 * s, count: 22 });
    }
    hazeBand(ctx, hz - H * 0.035, H * 0.06, pal.haze, o.time === "night" ? 0.35 : 0.55);
    // 遠景の山並み（森の凹凸）
    const [rA, rB] = pal.ridges;
    forestHill(ctx, { y: hz - H * 0.032, amp: H * 0.02, freq: 0.0014, seed: o.seed + 40, crown: 2 * s, ...rA, depth: H * 0.05, tex: 0.035, contrast: 0.6, bottom: hz + H * 0.06 });
    hazeBand(ctx, hz - H * 0.012, H * 0.03, pal.haze, o.time === "night" ? 0.25 : 0.38);
    forestHill(ctx, { y: hz - H * 0.012, amp: H * 0.014, freq: 0.0021, seed: o.seed + 41, crown: 4 * s, crownFreq: 0.04, ...rB, depth: H * 0.05, tex: 0.05, contrast: 0.8, bottom: hz + H * 0.08 });
  }
  LP.fujiBackdrop = fujiBackdrop;

  /** 遠くの街明かり */
  function townLights(ctx, o) {
    const W = ctx.canvas.width;
    const s = W / 2400;
    const { x0, x1, y0, y1, count = 120, seed = 9, color = "#ffc27a" } = o;
    const r = rng(seed);
    const N = noise(seed);
    for (let i = 0; i < count; i++) {
      const x = lerp(x0, x1, r());
      const y = lerp(y0, y1, Math.pow(r(), 0.8));
      if (N.n2(x * 0.01 / s, y * 0.02 / s) < -0.1) continue;
      const a = 0.35 + r() * 0.65;
      const col = r() < 0.2 ? "#e9f0ff" : color;
      glow(ctx, x, y, (3 + r() * 5) * s, col, 0.5 * a);
      ctx.fillStyle = css(col, a);
      ctx.fillRect(x - 0.6 * s, y - 0.6 * s, 1.3 * s, 1.3 * s);
    }
  }
  LP.townLights = townLights;

  // ---------------------------------------------------------------- 室内（ガラス越し）
  function fujiInterior(ctx, P, night, s) {
    const X0 = -3.9;
    const X1 = 9.0;
    const Z0 = 22;
    const Z1 = 29;
    const Y1 = 3.2;
    const [bx0, by0] = P(X0, Y1, Z1);
    const [bx1, by1] = P(X1, 0, Z1);
    const warm = night;
    // 天井（木）
    {
      const [, yFront] = P(0, Y1, Z0);
      ctx.fillStyle = warm
        ? lg(ctx, 0, yFront, 0, by0, [[0, "#5e3b22"], [0.7, "#a06a3d"], [1, "#e2a564"]])
        : lg(ctx, 0, yFront, 0, by0, [[0, "#6b5545"], [1, "#8c735e"]]);
      ctx.fill(path3(P, fY(X0, X1, Z0, Z1, Y1)));
      ctx.save();
      ctx.globalAlpha = warm ? 0.18 : 0.12;
      for (let x = X0; x <= X1; x += 0.3) line3(ctx, P, [x, Y1, Z0], [x, Y1, Z1], "#2a180c", 1.2 * s);
      ctx.restore();
    }
    // 奥の壁（上部の間接照明で明るい）
    ctx.fillStyle = warm
      ? lg(ctx, 0, by0, 0, by1, [[0, "#ffe2b5"], [0.25, "#f0c690"], [0.7, "#c99566"], [1, "#a87850"]])
      : lg(ctx, 0, by0, 0, by1, [[0, "#9a948c"], [1, "#77716a"]]);
    ctx.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
    // 左壁（暖炉）・右壁
    ctx.fillStyle = warm ? lg(ctx, P(X0, 0, Z0)[0], 0, bx0, 0, [[0, "#6e4a2e"], [1, "#b78655"]]) : "#6f6962";
    ctx.fill(path3(P, fX(Z0, Z1, 0, Y1, X0)));
    ctx.fillStyle = warm ? lg(ctx, P(X1, 0, Z0)[0], 0, bx1, 0, [[0, "#6a462b"], [1, "#c08d5a"]]) : "#77716a";
    ctx.fill(path3(P, fX(Z0, Z1, 0, Y1, X1)));
    // 床（反射）
    {
      const [, yF] = P(0, 0, Z0);
      ctx.fillStyle = warm
        ? lg(ctx, 0, by1, 0, yF, [[0, "#9b6b42"], [0.4, "#5a3a22"], [1, "#2c1c11"]])
        : lg(ctx, 0, by1, 0, yF, [[0, "#5e5853"], [1, "#3b3733"]]);
      ctx.fill(path3(P, fY(X0, X1, Z0, Z1, 0)));
    }
    // 間接照明のライン
    if (warm) {
      const [lx0, ly] = P(X0, Y1 - 0.02, Z1);
      const [lx1] = P(X1, Y1 - 0.02, Z1);
      ctx.save();
      ctx.fillStyle = css("#fff3dc", 0.95);
      ctx.fillRect(lx0, ly - 1.2 * s, lx1 - lx0, 2.4 * s);
      ctx.restore();
      glow(ctx, (lx0 + lx1) / 2, ly + 6 * s, (lx1 - lx0) * 0.55, "#ffcf8f", 0.35, { sy: 0.08 });
    }
    // アート
    {
      const pts = fZ(-0.3, 2.9, 1.15, 2.35, Z1 - 0.02);
      const [ax0, ay0] = P(-0.3, 2.35, Z1);
      const [ax1, ay1] = P(2.9, 1.15, Z1);
      ctx.fillStyle = warm
        ? lg(ctx, ax0, ay0, ax1, ay1, [[0, "#2f3a46"], [0.5, "#6d5a4a"], [1, "#c59a6a"]])
        : lg(ctx, ax0, ay0, ax1, ay1, [[0, "#4b4f55"], [1, "#77706a"]]);
      ctx.fill(path3(P, pts));
    }
    // ラグ
    ctx.fillStyle = warm ? "#b49674" : "#7a736a";
    ctx.fill(path3(P, fY(-1.6, 4.4, 24.2, 27.4, 0.01)));
    // ソファ
    {
      const sofa = warm ? ["#e8d6bb", "#a68d70", "#7d6a55"] : ["#9d968c", "#7c766e", "#635e57"];
      ctx.fillStyle = sofa[2];
      ctx.fill(path3(P, fZ(-1.2, 3.8, 0.05, 0.42, 26.4)));
      ctx.fillStyle = sofa[0];
      ctx.fill(path3(P, fY(-1.2, 3.8, 26.4, 27.1, 0.42)));
      ctx.fillStyle = lg(ctx, 0, P(0, 0.78, 27.1)[1], 0, P(0, 0.42, 27.1)[1], [[0, sofa[0]], [1, sofa[1]]]);
      ctx.fill(path3(P, fZ(-1.2, 3.8, 0.42, 0.78, 27.1)));
      ctx.fillStyle = sofa[1];
      ctx.fill(path3(P, fZ(-1.2, -0.95, 0.05, 0.62, 26.4)));
      ctx.fill(path3(P, fZ(3.55, 3.8, 0.05, 0.62, 26.4)));
      // クッション
      for (const cxw of [-0.3, 0.9, 2.1, 3.1]) {
        const [qx, qy] = P(cxw, 0.62, 27.0);
        const qw = (0.55 * P.f) / 27;
        ctx.fillStyle = lg(ctx, 0, qy - qw * 0.34, 0, qy + qw * 0.3, [[0, warm ? "#f3e6d0" : "#a9a298"], [1, warm ? "#c6ae8e" : "#77716a"]]);
        ctx.beginPath();
        ctx.roundRect(qx - qw * 0.45, qy - qw * 0.32, qw * 0.9, qw * 0.6, qw * 0.16);
        ctx.fill();
      }
    }
    // ローテーブル
    ctx.fillStyle = warm ? "#3a271a" : "#3d3934";
    ctx.fill(path3(P, fY(0.4, 2.2, 24.9, 25.7, 0.36)));
    ctx.fillStyle = "#1a120c";
    ctx.fill(path3(P, fZ(0.4, 2.2, 0.3, 0.36, 24.9)));
    ctx.fill(path3(P, fZ(0.6, 2.0, 0.0, 0.3, 25.1)));
    // ダイニングと照明
    ctx.fillStyle = warm ? "#2e1f14" : "#38342f";
    ctx.fill(path3(P, fY(5.3, 7.9, 25.2, 26.4, 0.74)));
    ctx.fillStyle = "#17100b";
    ctx.fill(path3(P, fZ(5.3, 7.9, 0.68, 0.74, 25.2)));
    for (const lx of [5.5, 7.7]) ctx.fill(path3(P, fZ(lx - 0.04, lx + 0.04, 0, 0.68, 25.25)));
    for (const cxw of [5.7, 6.6, 7.5]) {
      ctx.fillStyle = warm ? "#3b2a1d" : "#2f2b27";
      ctx.fill(path3(P, fZ(cxw - 0.22, cxw + 0.22, 0, 0.88, 24.85)));
    }
    // 観葉植物
    {
      const [px, py] = P(4.6, 0, 28.2);
      const [, ptop] = P(4.6, 2.3, 28.2);
      const k = P.f / 28.2;
      ctx.fillStyle = warm ? "#2c2018" : "#34302b";
      ctx.fillRect(px - 0.22 * k, py - 0.45 * k, 0.44 * k, 0.45 * k);
      trunk(ctx, curvePts(px, py - 0.45 * k, px + 0.08 * k, ptop + 0.6 * k, 0.06 * k), 0.07 * k, 0.03 * k, warm ? "#3a2a1c" : "#3b3631");
      foliage(ctx, {
        x: px + 0.05 * k, y: ptop + 0.4 * k, rx: 0.6 * k, ry: 0.42 * k, seed: 61, clusters: 9, leaf: 1.6, clump: 0.3,
        dark: warm ? "#2a2414" : "#252b22", mid: warm ? "#5e5a33" : "#3f4637", light: warm ? "#b9a467" : "#5b6150",
        lightDir: [0.3, -0.9],
      });
    }
    // フロアランプ
    if (warm) {
      const [lx, ly] = P(-1.8, 1.42, 27.6);
      const [, lb] = P(-1.8, 0, 27.6);
      const k = P.f / 27.6;
      ctx.fillStyle = "#2a1c12";
      ctx.fillRect(lx - 0.8 * s, ly, 1.6 * s, lb - ly);
      ctx.fillStyle = lg(ctx, 0, ly - 0.14 * k, 0, ly + 0.12 * k, [[0, "#fff6e0"], [1, "#ffc77e"]]);
      ctx.fillRect(lx - 0.2 * k, ly - 0.14 * k, 0.4 * k, 0.26 * k);
      glow(ctx, lx, ly, 0.9 * k, "#ffc47a", 0.55);
    }
    // ペンダントライト
    for (const cxw of [5.8, 6.6, 7.4]) {
      const [gx, gy] = P(cxw, 1.75, 25.8);
      const [, cyTop] = P(cxw, Y1, 25.8);
      const k = P.f / 25.8;
      ctx.strokeStyle = css("#1a120c", 0.8);
      ctx.lineWidth = 0.8 * s;
      ctx.beginPath();
      ctx.moveTo(gx, cyTop);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.fillStyle = warm ? rg(ctx, gx, gy, 0.13 * k, [[0, "#fffaf0"], [1, "#ffcf8a"]]) : "#3c3732";
      ctx.beginPath();
      ctx.arc(gx, gy, 0.13 * k, 0, TAU);
      ctx.fill();
      if (warm) glow(ctx, gx, gy, 0.8 * k, "#ffc47a", 0.5);
    }
    // 暖炉（左壁）
    if (warm) {
      const fire = path3(P, fX(24.1, 26.2, 0.35, 0.95, X0 + 0.01));
      ctx.save();
      ctx.fillStyle = "#1a0d06";
      ctx.fill(fire);
      ctx.clip(fire);
      const [fx0, fy0] = P(X0, 0.95, 24.1);
      const [fx1, fy1] = P(X0, 0.35, 26.2);
      ctx.fillStyle = lg(ctx, 0, fy0, 0, fy1, [[0, "#ff9a3c", 0.2], [0.55, "#ffb050"], [1, "#fff0b0"]]);
      ctx.fillRect(Math.min(fx0, fx1), fy0, Math.abs(fx1 - fx0), fy1 - fy0 + 4 * s);
      ctx.restore();
      const [gx, gy] = P(X0 + 0.5, 0.7, 25.1);
      glow(ctx, gx, gy, 140 * s, "#ff8d3a", 0.45);
    }
  }

  // ---------------------------------------------------------------- 建物
  function fujiVilla(ctx, P, night, s) {
    const W = ctx.canvas.width;
    // 主要寸法（m）
    const G = { x0: -3.9, x1: 9.0, z: 22, y1: 3.2 };
    const ROOF = { x0: -10.2, x1: 10.8, z0: 19.8, z1: 29.6, y0: 3.2, y1: 3.55 };
    const WALL = { x0: -9.0, x1: -5.0 };
    const CH = { x0: -5.0, x1: -3.9, z0: 21.4, z1: 22.6, y1: 5.0 };

    // --- 室内とガラス
    const glass = path3(P, fZ(G.x0, G.x1, 0, G.y1, G.z));
    ctx.save();
    ctx.clip(glass);
    withLayer(ctx, (g) => fujiInterior(g, P, night, s), { blur: 0.6 * s });
    const [gx0, gy0] = P(G.x0, G.y1, G.z);
    const [gx1, gy1] = P(G.x1, 0, G.z);
    if (night) {
      // 夜：空の映り込みはごく淡く
      ctx.fillStyle = lg(ctx, 0, gy0, 0, gy1, [[0, "#6d84b5", 0.16], [0.35, "#6d84b5", 0.04], [1, "#000000", 0]]);
      ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
    } else {
      // 昼：空と木立が映り込む
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = lg(ctx, 0, gy0, 0, gy1, [[0, "#d7e5f0", 0.92], [0.3, "#b9cfe2", 0.75], [0.5, "#7d8e98", 0.4], [1, "#3e4a43", 0.25]]);
      ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
      ctx.globalCompositeOperation = "source-over";
      // 木立の映り込み（なだらかな稜線）
      const N = noise(91);
      ctx.beginPath();
      ctx.moveTo(gx0, gy1);
      for (let x = gx0; x <= gx1; x += 3 * s) {
        const yy = gy0 + (gy1 - gy0) * (0.5 + 0.12 * N.fbm(x * 0.004 / s, 1.5, 4)) - 10 * s * Math.abs(N.n2(x * 0.03 / s, 2));
        ctx.lineTo(x, yy);
      }
      ctx.lineTo(gx1, gy1);
      ctx.closePath();
      ctx.fillStyle = lg(ctx, 0, gy0 + (gy1 - gy0) * 0.4, 0, gy1, [[0, "#3f5146", 0.55], [1, "#26302a", 0.7]]);
      ctx.filter = `blur(${1.5 * s}px)`;
      ctx.fill();
      ctx.filter = "none";
      // 斜めの反射
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = lg(ctx, gx0, gy0, gx0 + (gx1 - gx0) * 0.35, gy1, [[0, "#ffffff", 0], [0.45, "#ffffff", 0.12], [0.55, "#ffffff", 0.0], [1, "#ffffff", 0]]);
      ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
    }
    ctx.restore();
    // 方立（マリオン）
    const panes = 6;
    for (let i = 0; i <= panes; i++) {
      const x = G.x0 + ((G.x1 - G.x0) * i) / panes;
      fill3(ctx, P, fZ(x - 0.03, x + 0.03, 0, G.y1, G.z - 0.01), night ? "#0c0c0d" : "#1b1c1e");
    }
    fill3(ctx, P, fZ(G.x0, G.x1, 0, 0.06, G.z - 0.01), night ? "#0c0c0d" : "#1f2022");

    // --- 外壁（焼杉）
    {
      const wall = path3(P, fZ(WALL.x0, WALL.x1, 0, G.y1, G.z));
      const [wx0, wy0] = P(WALL.x0, G.y1, G.z);
      const [, wy1] = P(WALL.x0, 0, G.z);
      ctx.save();
      ctx.fillStyle = night
        ? lg(ctx, 0, wy0, 0, wy1, [[0, "#151413"], [1, "#100f0e"]])
        : lg(ctx, 0, wy0, 0, wy1, [[0, "#1f1d1b"], [0.25, "#2b2926"], [1, "#33302c"]]);
      ctx.fill(wall);
      ctx.clip(wall);
      const r = rng(17);
      for (let x = WALL.x0; x < WALL.x1; x += 0.14) {
        ctx.globalAlpha = 0.12 + r() * 0.1;
        line3(ctx, P, [x, 0, G.z], [x, G.y1, G.z], r() < 0.5 ? "#000000" : "#4a4641", 1.1 * s);
      }
      ctx.globalAlpha = 1;
      if (night) {
        // ダウンライトのスカラップ
        for (const lx of [-8.2, -5.9]) {
          const [sx, sy] = P(lx, G.y1 - 0.05, G.z);
          const k = P.f / G.z;
          glow(ctx, sx, sy + 0.9 * k, 1.5 * k, "#ffbf7a", 0.55, { sx: 0.45, sy: 1 });
          glow(ctx, sx, sy + 0.25 * k, 0.5 * k, "#ffe2b0", 0.6, { sx: 0.6, sy: 1 });
        }
      }
      ctx.restore();
      // 木製の玄関扉
      const door = path3(P, fZ(-7.7, -6.5, 0, 2.7, G.z - 0.01));
      const [, dy0] = P(-7.7, 2.7, G.z);
      const [, dy1] = P(-7.7, 0, G.z);
      ctx.fillStyle = night
        ? lg(ctx, 0, dy0, 0, dy1, [[0, "#d29660"], [0.35, "#8a5a33"], [1, "#4a2e1a"]])
        : lg(ctx, 0, dy0, 0, dy1, [[0, "#6b4a30"], [1, "#8a6343"]]);
      ctx.fill(door);
      const [hx, hy] = P(-6.65, 1.1, G.z);
      ctx.fillStyle = night ? "#f3d7a8" : "#c9b597";
      ctx.fillRect(hx - 0.8 * s, hy - 14 * s, 1.6 * s, 28 * s);
    }

    // --- 軒天（木）
    {
      const soffit = path3(P, fY(ROOF.x0, ROOF.x1, ROOF.z0, G.z, ROOF.y0));
      const [, sy0] = P(0, ROOF.y0, ROOF.z0);
      const [, sy1] = P(0, ROOF.y0, G.z);
      ctx.save();
      ctx.fillStyle = night
        ? lg(ctx, 0, sy0, 0, sy1, [[0, "#ffd29a"], [0.35, "#d79a5a"], [1, "#8d5b33"]])
        : lg(ctx, 0, sy0, 0, sy1, [[0, "#8b6440"], [1, "#a97d53"]]);
      ctx.fill(soffit);
      ctx.clip(soffit);
      ctx.globalAlpha = 0.16;
      for (let x = ROOF.x0; x <= ROOF.x1; x += 0.25) line3(ctx, P, [x, ROOF.y0, ROOF.z0], [x, ROOF.y0, G.z], "#2b1a0d", 1 * s);
      ctx.restore();
    }

    // --- 煙突（石積み）
    const stone = (g, face, x0, x1, y0, y1, lit) => {
      const [, fy0] = P(x0, y1, CH.z0);
      const [, fy1] = P(x0, y0, CH.z0);
      g.save();
      g.fillStyle = night
        ? lg(g, 0, fy0, 0, fy1, lit ? [[0, "#1d1a17"], [0.55, "#4a3c30"], [1, "#c9a279"]] : [[0, "#121110"], [1, "#1c1916"]])
        : lg(g, 0, fy0, 0, fy1, [[0, "#a9a398"], [1, "#8c867b"]]);
      g.fill(face);
      g.clip(face);
      // 薄い石を横に積んだレッジストーン：段ごとの影と、石ごとのわずかな色むら
      const r = rng(23);
      let yy = y0;
      while (yy < y1) {
        const rowH = 0.055 + r() * 0.06;
        let x = x0 - r() * 0.3;
        while (x < x1) {
          const len = 0.25 + r() * 0.5;
          const v = r();
          g.globalAlpha = night ? 0.03 + v * 0.03 : 0.03 + v * 0.05;
          g.fillStyle = v < 0.5 ? "#000000" : "#fff6e8";
          g.fill(path3(P, fZ(Math.max(x, x0), Math.min(x + len, x1), yy, Math.min(yy + rowH, y1), CH.z0)));
          x += len;
        }
        g.globalAlpha = night ? (lit ? 0.55 : 0.3) : 0.35;
        line3(g, P, [x0, yy, CH.z0], [x1, yy, CH.z0], night ? "#0b0908" : "#5d574e", 0.9 * s);
        yy += rowH;
      }
      g.restore();
    };
    {
      const lower = path3(P, fZ(CH.x0, CH.x1, 0, ROOF.y0, CH.z0));
      stone(ctx, lower, CH.x0, CH.x1, 0, ROOF.y0, true);
      fill3(ctx, P, fX(CH.z0, G.z, 0, ROOF.y0, CH.x1), night ? "#0f0e0d" : "#77716a");
      const upper = path3(P, fZ(CH.x0, CH.x1, ROOF.y1, CH.y1, CH.z0));
      stone(ctx, upper, CH.x0, CH.x1, ROOF.y1, CH.y1, false);
      fill3(ctx, P, fX(CH.z0, CH.z1, ROOF.y1, CH.y1, CH.x1), night ? "#0c0b0b" : "#6f695f");
      // 笠木
      fill3(ctx, P, fZ(CH.x0 - 0.05, CH.x1 + 0.05, CH.y1 - 0.08, CH.y1, CH.z0 - 0.05), night ? "#0d0d0d" : "#3a3835");
    }

    // --- 屋根スラブの鼻先（ファサードの水平ライン）
    {
      const fascia = path3(P, fZ(ROOF.x0, ROOF.x1, ROOF.y0, ROOF.y1, ROOF.z0));
      const [, fy0] = P(0, ROOF.y1, ROOF.z0);
      const [, fy1] = P(0, ROOF.y0, ROOF.z0);
      ctx.fillStyle = night
        ? lg(ctx, 0, fy0, 0, fy1, [[0, "#1a1c22"], [0.15, "#101114"], [1, "#0a0a0b"]])
        : lg(ctx, 0, fy0, 0, fy1, [[0, "#8e9aa6"], [0.08, "#45433f"], [1, "#2a2826"]]);
      ctx.fill(fascia);
      if (night) {
        // 軒先のライン照明
        const [lx0, ly] = P(ROOF.x0 + 0.1, ROOF.y0 - 0.01, ROOF.z0 + 0.15);
        const [lx1] = P(ROOF.x1 - 0.1, ROOF.y0 - 0.01, ROOF.z0 + 0.15);
        ctx.fillStyle = css("#fff1d6", 0.95);
        ctx.fillRect(lx0, ly - 1.1 * s, lx1 - lx0, 2.2 * s);
        glow(ctx, (lx0 + lx1) / 2, ly, (lx1 - lx0) * 0.52, "#ffc983", 0.4, { sy: 0.035 });
      }
    }
    return { G, ROOF, WALL, CH };
  }

  // ---------------------------------------------------------------- 外観（メイン画像）
  function luminaHero(ctx, W, H, mode) {
    const night = mode === "night";
    const pal = FUJI_PAL[mode];
    const s = W / 2400;
    const hz = H * 0.62;
    const P = camera({ f: W * 0.72, cx: W * 0.5, cy: hz, pos: [0.8, 1.3, 0] });
    const LAWN_Y = -0.45;
    const DECK = { x0: -11.5, x1: 11.8, z0: 17.5, z1: 22 };

    fujiBackdrop(ctx, {
      time: mode, horizon: hz, cx: W * 0.47, sy: H * 0.19, hw: W * 0.62, seed: 11, milky: night,
      moonAt: night ? [W * 0.85, H * 0.12] : null,
    });

    if (night) {
      townLights(ctx, { x0: 0, x1: W * 0.2, y0: hz - H * 0.006, y1: hz + H * 0.012, count: 70, seed: 12 });
      townLights(ctx, { x0: W * 0.84, x1: W, y0: hz - H * 0.004, y1: hz + H * 0.012, count: 55, seed: 13 });
    }
    // 手前の丘陵（森）
    forestHill(ctx, {
      y: hz + H * 0.016, amp: H * 0.014, freq: 0.003, seed: 14, crown: 9 * s, crownFreq: 0.045, depth: H * 0.06, tex: 0.09,
      ...(night
        ? { shade: "#04070d", lit: "#0c1322", top: "#2a3a60", haze: "#1a2747", hazeAmt: 0.1 }
        : { shade: "#203027", lit: "#5d7350", top: "#b8c9b3", haze: "#c9d6e0", hazeAmt: 0.12 }),
    });

    // 建物の背後の木立（左右）
    const backTrees = [
      [-21, 40, 7.5, 3.6, 31], [-16.5, 44, 9, 3.2, 32], [17.5, 41, 8, 3.4, 33], [22, 46, 9.5, 3.8, 34], [-26, 38, 6.5, 3.0, 35],
    ];
    for (const [tx, tz, th, tr, seed] of backTrees) {
      const [x, y] = P(tx, th, tz);
      const k = P.f / tz;
      foliage(ctx, {
        x, y, rx: tr * k, ry: tr * k * 0.85, seed, clusters: 14, leaf: 7,
        dark: night ? "#04060b" : "#1f2e25", mid: night ? "#090e17" : "#3b5240", light: night ? "#18243c" : "#86996a",
        lightDir: night ? [0.7, -0.7] : [-0.7, -0.7],
      });
    }

    // 芝生（ピクセル単位：刈り込みのストライプ・距離による霞・夜は照明のたまり）
    const N = noise(15);
    const lights = night
      ? [
          { x: -0.6, z: 9.5, r: 1.8, a: 0.55 }, { x: 3.4, z: 12.6, r: 1.8, a: 0.5 }, { x: -0.4, z: 15.6, r: 1.6, a: 0.45 },
          { x: -13, z: 26.5, r: 3.2, a: 0.4 }, { x: 13.5, z: 25.5, r: 3, a: 0.35 },
        ]
      : [];
    const lawnTop = P(0, LAWN_Y, 40)[1];
    const lawnPath = new Path2D();
    lawnPath.rect(0, lawnTop, W, H - lawnTop + 2);
    const grassDay = [hex("#4f5c36"), hex("#77854f"), hex("#adb595")];
    const grassNight = [hex("#0b130e"), hex("#121c16"), hex("#1f2d33")];
    shadePlane(ctx, P, LAWN_Y, lawnPath, [0, lawnTop, W, H], (wx, wz) => {
      const stripe = sstep(-0.25, 0.25, Math.sin((wx * Math.PI) / 1.5));
      const fine = N.n2(wx * 3.1, wz * 3.1) * 0.5 + N.n2(wx * 9, wz * 9) * 0.25 * sstep(14, 6, wz) + N.n2(wx * 0.35, wz * 0.35) * 0.5;
      const far = sstep(8, 40, wz);
      let c;
      if (night) {
        c = mixRGB(grassNight[0], grassNight[1], clamp(0.45 + stripe * 0.12 + fine * 0.25));
        c = mixRGB(c, grassNight[2], far * 0.45);
        let warmK = 0;
        // デッキ下のライン照明
        if (wx > DECK.x0 && wx < DECK.x1) warmK += 0.85 * Math.exp(-(DECK.z0 - wz) * 1.2) * (wz < DECK.z0 ? 1 : 0);
        for (const l of lights) {
          const dd = ((wx - l.x) ** 2 + (wz - l.z) ** 2) / (l.r * l.r);
          warmK += l.a / (1 + dd * 2.2);
        }
        c = mixRGB(c, [255, 176, 96], clamp(warmK * 0.55));
        c = [c[0] + 30 * warmK, c[1] + 22 * warmK, c[2] + 10 * warmK];
      } else {
        c = mixRGB(grassDay[0], grassDay[1], clamp(0.5 + stripe * 0.09 + fine * 0.3));
        // 左の樹木の影
        const sh = Math.exp(-(((wx + 11.8) / 3.4) ** 2 + ((wz - 27.6) / 2.4) ** 2) * 1.4);
        const sh2 = Math.exp(-(((wx - 15.2) / 2.6) ** 2 + ((wz - 27.4) / 2.0) ** 2) * 1.4);
        c = mixRGB(c, [36, 52, 30], clamp((sh + sh2 * 0.7) * 0.55));
        c = mixRGB(c, grassDay[2], far * 0.42);
      }
      return [c[0], c[1], c[2], 1];
    });

    // デッキ（石張り・夜は室内光の映り込み）
    {
      const top = path3(P, fY(DECK.x0, DECK.x1, DECK.z0, DECK.z1, 0));
      const [, ty0] = P(0, 0, DECK.z1);
      const [, ty1] = P(0, 0, DECK.z0);
      const tileHash = (i, j) => {
        const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
        return h - Math.floor(h);
      };
      shadePlane(ctx, P, 0, top, [0, ty0 - 2, W, ty1 + 2], (wx, wz) => {
        const ti = Math.floor(wx / 1.2);
        const tj = Math.floor(wz / 0.6);
        const fx = wx / 1.2 - ti;
        const fz = wz / 0.6 - tj;
        const joint = Math.min(fx, 1 - fx) * 1.2 < 0.008 || Math.min(fz, 1 - fz) * 0.6 < 0.008 ? 1 : 0;
        const v = tileHash(ti, tj);
        let c;
        if (night) {
          c = mixRGB([36, 32, 29], [48, 42, 37], v);
          let refl = 0;
          if (wx > -3.9 && wx < 9) refl += 0.9 * Math.exp(-(22 - wz) * 0.55);
          refl += 0.5 * Math.exp(-((wx + 6.6) ** 2) * 1.1 - (21.3 - wz) ** 2 * 0.5);
          refl += 0.35 * Math.exp(-(wz - 17.6) * 3.5);
          c = mixRGB(c, [232, 170, 105], clamp(refl * 0.75));
        } else {
          c = mixRGB([196, 189, 177], [214, 207, 195], v);
          const shade = sstep(20.1, 20.5, wz + wx * 0.012);
          c = mixRGB(c, [128, 124, 118], shade * 0.55);
        }
        if (joint) c = mixRGB(c, [0, 0, 0], 0.35);
        return [c[0], c[1], c[2], 1];
      });
      // 端部（浮いて見えるデッキ：石の小口＋影の目地、夜は目地にライン照明）
      const face = path3(P, fZ(DECK.x0, DECK.x1, -0.22, 0, DECK.z0));
      const gap = path3(P, fZ(DECK.x0 + 0.25, DECK.x1 - 0.25, LAWN_Y, -0.22, DECK.z0 + 0.25));
      const [, fy0] = P(0, 0, DECK.z0);
      const [, fy1] = P(0, -0.22, DECK.z0);
      ctx.fillStyle = night ? "#060606" : "#24221f";
      ctx.fill(gap);
      ctx.fillStyle = night
        ? lg(ctx, 0, fy0, 0, fy1, [[0, "#2c2723"], [1, "#171513"]])
        : lg(ctx, 0, fy0, 0, fy1, [[0, "#d6d0c5"], [1, "#b1aa9e"]]);
      ctx.fill(face);
      if (night) {
        const [lx0, ly] = P(DECK.x0 + 0.3, -0.26, DECK.z0 + 0.2);
        const [lx1] = P(DECK.x1 - 0.3, -0.26, DECK.z0 + 0.2);
        ctx.fillStyle = css("#ffe7c2", 0.92);
        ctx.fillRect(lx0, ly - 1 * s, lx1 - lx0, 2 * s);
        glow(ctx, (lx0 + lx1) / 2, ly + 8 * s, (lx1 - lx0) * 0.5, "#ffb76a", 0.38, { sy: 0.045 });
      }
    }

    // 建物
    fujiVilla(ctx, P, night, s);

    // 左の樹木（モミジ風）と右の白樺
    {
      const k = P.f / 26;
      const [tx, ty] = P(-13.6, LAWN_Y, 26);
      const top = P(-13.6, 4.2, 26)[1];
      ctx.save();
      trunk(ctx, curvePts(tx, ty, tx + 18 * s, top + 40 * s, -22 * s), 0.34 * k, 0.12 * k, night ? "#0d0a08" : "#3a2b20");
      trunk(ctx, curvePts(tx + 6 * s, ty - 1.4 * k, tx + 1.4 * k, top + 0.7 * k, 30 * s), 0.16 * k, 0.05 * k, night ? "#0d0a08" : "#3a2b20");
      trunk(ctx, curvePts(tx + 4 * s, ty - 1.2 * k, tx - 1.5 * k, top + 0.9 * k, -24 * s), 0.14 * k, 0.04 * k, night ? "#0d0a08" : "#3a2b20");
      ctx.restore();
      foliage(ctx, {
        x: tx + 0.15 * k, y: top, rx: 3.1 * k, ry: 1.9 * k, seed: 41, clusters: 22, leaf: 5,
        dark: night ? "#080605" : "#4a2213", mid: night ? "#1c100a" : "#a5431d", light: night ? "#3a2416" : "#ec9a50",
        lightDir: night ? [0, 1] : [-0.6, -0.8],
        glowFrom: night ? { x: tx + 0.1 * k, y: top + 1.6 * k, r: 2.6 * k, color: "#ffb15f", a: 0.85 } : null,
      });
      if (night) glow(ctx, tx + 0.2 * k, ty, 1.4 * k, "#ffb56a", 0.45, { sy: 0.35 });

      // 白樺
      const birches = [[12.4, 24.5, 7.2, 51], [13.8, 26.5, 8.4, 52], [15.6, 25.2, 6.6, 53]];
      for (const [bx, bz, bh, seed] of birches) {
        const kb = P.f / bz;
        const [x0, y0] = P(bx, LAWN_Y, bz);
        const [, y1] = P(bx, bh, bz);
        const lean = (seed % 2 ? 1 : -1) * 0.25 * kb;
        const tcol = night
          ? lg(ctx, x0 - 0.1 * kb, 0, x0 + 0.1 * kb, 0, [[0, "#3e3a36"], [0.5, "#8b7a66"], [1, "#2e2a27"]])
          : lg(ctx, x0 - 0.1 * kb, 0, x0 + 0.1 * kb, 0, [[0, "#b9b6ae"], [0.45, "#f4f1ea"], [1, "#a29f97"]]);
        trunk(ctx, curvePts(x0, y0, x0 + lean, y1, lean * 0.6), 0.2 * kb, 0.07 * kb, tcol);
        // 樹皮の模様
        const rr = rng(seed);
        ctx.save();
        for (let i = 0; i < 16; i++) {
          const t = rr();
          const yy = lerp(y0, y1, t * 0.85);
          ctx.fillStyle = css("#1d1b19", night ? 0.5 : 0.65);
          ctx.fillRect(x0 + lean * t * t - 0.06 * kb, yy, 0.09 * kb * (0.5 + rr()), 1.5 * s + rr() * 2 * s);
        }
        ctx.restore();
        foliage(ctx, {
          x: x0 + lean, y: y1 + 1.2 * kb, rx: 1.5 * kb, ry: 2.2 * kb, seed, clusters: 13, leaf: 4.5,
          dark: night ? "#07070a" : "#5a4520", mid: night ? "#161512" : "#b48c3b", light: night ? "#3b3324" : "#f2d47e",
          lightDir: night ? [0, 1] : [-0.7, -0.7], alpha: 0.97,
          glowFrom: night ? { x: x0, y: y1 + 3.2 * kb, r: 2.8 * kb, color: "#ffc27a", a: 0.6 } : null,
        });
        if (night) glow(ctx, x0, y0, 0.9 * kb, "#ffbb70", 0.35, { sy: 0.4 });
      }
    }

    // 飛び石のアプローチ
    {
      const r = rng(71);
      for (let i = 0; i < 12; i++) {
        const z = 6.2 + i * 0.98;
        if (z > DECK.z0 - 0.4) break;
        const cxw = 1.25 + 0.35 * Math.sin(i * 0.85) + (r() - 0.5) * 0.1;
        const hw = 0.5 + r() * 0.06;
        const hd = 0.24 + r() * 0.04;
        const pts = [];
        const rad = 0.08;
        for (let a = 0; a < 4; a++) {
          const cxs = a === 0 || a === 3 ? -1 : 1;
          const czs = a < 2 ? -1 : 1;
          for (let q = 0; q <= 6; q++) {
            const ang = (a * Math.PI) / 2 + (q / 6) * (Math.PI / 2) + Math.PI;
            pts.push([cxw + cxs * (hw - rad) + Math.cos(ang) * rad, LAWN_Y + 0.02, z + czs * (hd - rad) + Math.sin(ang) * rad]);
          }
        }
        // 角丸の順番を整える
        const ordered = pts.sort((p, q) => Math.atan2(p[2] - z, p[0] - cxw) - Math.atan2(q[2] - z, q[0] - cxw));
        const path = path3(P, ordered);
        const [, py0] = P(cxw, LAWN_Y, z + hd);
        const [, py1] = P(cxw, LAWN_Y, z - hd);
        ctx.fillStyle = night
          ? lg(ctx, 0, py0, 0, py1, [[0, "#3a3532"], [1, "#24211f"]])
          : lg(ctx, 0, py0, 0, py1, [[0, "#d9d4ca"], [1, "#b9b3a8"]]);
        ctx.fill(path);
        ctx.save();
        ctx.clip(path);
        ctx.strokeStyle = css(night ? "#000000" : "#6f6a62", 0.35);
        ctx.lineWidth = 2 * s;
        ctx.translate(0, 1.5 * s);
        ctx.stroke(path);
        ctx.restore();
      }
      // 足元灯
      const posts = [[-0.6, 9.5], [3.4, 12.6], [-0.4, 15.6]];
      for (const [px, pz] of posts) {
        const k = P.f / pz;
        const [x, y] = P(px, LAWN_Y, pz);
        const [, yt] = P(px, LAWN_Y + 0.5, pz);
        ctx.fillStyle = night ? "#121110" : "#2a2826";
        ctx.fillRect(x - 0.045 * k, yt, 0.09 * k, y - yt);
        if (night) {
          ctx.fillStyle = css("#fff0d0", 0.95);
          ctx.fillRect(x - 0.045 * k, yt + 0.03 * k, 0.09 * k, 0.05 * k);
          glow(ctx, x, yt + 0.06 * k, 0.5 * k, "#ffc27a", 0.6);
        }
      }
    }

    // 観賞用グラス（デッキ前と手前）
    {
      const r = rng(81);
      const clumps = [];
      for (let i = 0; i < 26; i++) {
        const x = DECK.x0 + 0.4 + r() * (DECK.x1 - DECK.x0 - 0.8);
        if (Math.abs(x - 1.25) < 1.0) continue;
        clumps.push([x, DECK.z0 - 0.35 - r() * 0.5]);
      }
      clumps.sort((a, b) => b[1] - a[1]);
      for (const [gx, gz] of clumps) {
        const k = P.f / gz;
        const [x, y] = P(gx, LAWN_Y, gz);
        grass(ctx, x, y, {
          h: 0.75 * k, count: 34, seed: Math.round(gx * 100), spread: 0.9, width: 1.3 * s,
          base: night ? "#0a0f0b" : "#3b4a2a", tip: night ? "#2a2a22" : "#e2d6a2", alpha: 0.95,
        });
        if (night) glow(ctx, x, y - 0.25 * k, 0.6 * k, "#ffb36a", 0.18);
      }
      // 手前の大きなグラス（ボケ）
      withLayer(
        ctx,
        (g) => {
          grass(g, W * 0.06, H * 1.02, { h: H * 0.34, count: 60, seed: 5, spread: 1.1, width: 5 * s, base: night ? "#050706" : "#2a361f", tip: night ? "#1d1d16" : "#cdbf88", lean: 0.25 });
          grass(g, W * 0.95, H * 1.03, { h: H * 0.3, count: 55, seed: 6, spread: 1.1, width: 5 * s, base: night ? "#050706" : "#2a361f", tip: night ? "#1d1d16" : "#cdbf88", lean: -0.3 });
        },
        { blur: 7 * s, alpha: 0.95 },
      );
    }

    dof(ctx, H * 0.84, H, 6 * s);

    if (night) {
      bokeh(ctx, [[W * 0.03, H * 0.83, 26 * s, 0.6], [W * 0.075, H * 0.9, 18 * s, 0.5], [W * 0.965, H * 0.86, 22 * s, 0.55]], { color: "#ffbf7a", alpha: 0.3, blur: 1.5 * s });
      bloom(ctx, { threshold: 0.62, strength: 0.7, radius: 14 * s, wide: 0.6 });
      finish(ctx, { grain: 3.6, vignette: 0.38, curve: 0.12, sat: 1.04, shadowTint: [-0.01, 0.0, 0.025], highTint: [0.02, 0.008, -0.01] });
    } else {
      bloom(ctx, { threshold: 0.86, strength: 0.25, radius: 16 * s, wide: 0.4 });
      finish(ctx, { grain: 3.0, vignette: 0.24, curve: 0.1, lift: 0.012, sat: 0.95, shadowTint: [-0.006, 0.0, 0.018], highTint: [0.02, 0.012, -0.006] });
    }
  }

  window.LP_SCENES["fuji-day"] = (ctx, W, H) => luminaHero(ctx, W, H, "day");
  window.LP_SCENES["fuji-night"] = (ctx, W, H) => luminaHero(ctx, W, H, "night");
})();
