/*
 * LUMINA FOREST のシーン（森の別荘・バレルサウナ）
 *
 * 霧に包まれた針葉樹の森を「奥ほど霞む層」として描き、ガラスの妻面を持つ黒い切妻の別荘を
 * カメラを振った 2 点透視で配置します。昼（霧と光芒）と夜（星と灯り）は同じ構図です。
 */
(() => {
  "use strict";
  const LP = window.LP;
  const {
    TAU, clamp, lerp, sstep, rng, noise, hex, mix, mixRGB, css, lg, rg, glow, layer, withLayer, camera, path3, fZ, fY, fX,
    fill3, line3, box, disc3, bounds, shadePlane, finish, bloom, skyGradient, stars, curvePts, dof, wisp, foliage,
  } = LP;

  // ---------------------------------------------------------------- 座標の補助
  /** カメラ座標系の奥行き */
  const depthOf = (P, x, z) => -(x - P.pos[0]) * Math.sin(P.yaw) + (z - P.pos[2]) * Math.cos(P.yaw);
  /** 画面 x と奥行きからワールド座標（地面上）へ */
  const toWorld = (P, sx, rz) => {
    const rx = ((sx - P.cx) * rz) / P.f;
    const c = Math.cos(P.yaw);
    const s = Math.sin(P.yaw);
    return [P.pos[0] + rx * c - rz * s, P.pos[2] + rx * s + rz * c];
  };
  /** 画面 x の視線が矩形（ワールド xz）に入る奥行き。当たらなければ Infinity */
  const rayEntry = (P, sx, rect) => {
    const rxn = (sx - P.cx) / P.f;
    const c = Math.cos(P.yaw);
    const sn = Math.sin(P.yaw);
    const dir = [rxn * c - sn, rxn * sn + c];
    const org = [P.pos[0], P.pos[2]];
    const lo = [rect[0], rect[1]];
    const hi = [rect[2], rect[3]];
    let t0 = 0;
    let t1 = Infinity;
    for (let i = 0; i < 2; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (org[i] < lo[i] || org[i] > hi[i]) return Infinity;
        continue;
      }
      let ta = (lo[i] - org[i]) / dir[i];
      let tb = (hi[i] - org[i]) / dir[i];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return Infinity;
    }
    return t0;
  };
  const shadeRGBA = (a) => `rgba(0,0,0,${clamp(a)})`;

  // ---------------------------------------------------------------- 霧（低解像度のノイズを拡大してやわらかく）
  function fogLayer(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { y0, y1, peak = 0.6, color, a = 0.5, seed = 1, wispy = 0.6, fx = 3, fy = 10, top = 0, bottom = 0, op = "source-over" } = o;
    const gw = 220;
    const gh = 138;
    const c = layer(gw, gh);
    const g = c.getContext("2d");
    const img = g.createImageData(gw, gh);
    const N = noise(seed);
    const col = hex(color);
    for (let j = 0; j < gh; j++) {
      const py = ((j + 0.5) / gh) * H;
      const t = (py - y0) / (y1 - y0);
      let prof;
      if (t <= 0) prof = top;
      else if (t >= 1) prof = bottom;
      else if (t < peak) prof = lerp(top, 1, sstep(0, 1, t / peak));
      else prof = lerp(1, bottom, sstep(0, 1, (t - peak) / (1 - peak)));
      if (prof <= 0) continue;
      for (let i = 0; i < gw; i++) {
        const n = N.fbm(((i + 0.5) / gw) * fx, (py / H) * fy, 4);
        const m = clamp(1 - wispy + wispy * (0.55 + n * 1.7));
        const k = (j * gw + i) * 4;
        img.data[k] = col[0];
        img.data[k + 1] = col[1];
        img.data[k + 2] = col[2];
        img.data[k + 3] = 255 * clamp(a * prof * m);
      }
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = `blur(${(W / gw) * 0.9}px)`;
    ctx.drawImage(c, 0, 0, W, H);
    ctx.restore();
  }

  // ---------------------------------------------------------------- 針葉樹
  /**
   * モミのような円錐形の樹冠。垂れ下がる枝の段を下から順に重ね、上の段が下の段に影を落とすように描く。
   * x, yb: 樹冠の下端（画面座標）, yt: 梢, hw: 最下段の半幅（px）
   */
  function fir(g, x, yb, yt, hw, seed, col, o = {}) {
    const { skirt = 0.95, fringe = 1, shade = 0.3, lightX = -1, tiersPx = 12, droop = 1, lean = 0 } = o;
    const sc = g.canvas.width / 2400;
    const r = rng(seed);
    const Ht = yb - yt;
    if (Ht < 3 || hw < 0.5) return;
    const n = Math.max(5, Math.min(34, Math.round(Ht / (tiersPx * sc))));
    for (let i = n - 1; i >= 0; i--) {
      const ta = (i / n) * skirt;
      const tb = ((i + 1) / n) * skirt;
      const ya = yt + Ht * ta;
      const yb2 = yt + Ht * tb;
      const dh = yb2 - ya;
      const xc = x + lean * tb;
      const prof = Math.pow(tb / skirt, 0.88);
      const wR = hw * prof * (0.74 + r() * 0.5);
      const wL = hw * prof * (0.74 + r() * 0.5);
      const top = ya - dh * (i === 0 ? 0.02 : 0.75);
      const tipR = yb2 + dh * (0.2 + r() * 0.35) * droop;
      const tipL = yb2 + dh * (0.2 + r() * 0.35) * droop;
      const und = yb2 - dh * 0.05;
      const p = new Path2D();
      p.moveTo(xc, top);
      p.quadraticCurveTo(xc + wR * 0.4, lerp(top, tipR, 0.38), xc + wR, tipR);
      const m = fringe ? Math.max(3, Math.min(16, Math.round(wR / (3.2 * sc)))) : 2;
      for (let k = 1; k <= m; k++) {
        const t = k / m;
        let py = lerp(tipR, und, t) + Math.sin(t * Math.PI) * dh * 0.2;
        if (fringe && k < m) py += (k % 2 ? 1 : -0.4) * dh * (0.1 + r() * 0.22);
        p.lineTo(xc + wR * (1 - t), py);
      }
      for (let k = 1; k <= m; k++) {
        const t = k / m;
        let py = lerp(und, tipL, t) + Math.sin(t * Math.PI) * dh * 0.2;
        if (fringe && k < m) py += (k % 2 ? 1 : -0.4) * dh * (0.1 + r() * 0.22);
        p.lineTo(xc - wL * t, py);
      }
      p.quadraticCurveTo(xc - wL * 0.4, lerp(top, tipL, 0.38), xc, top);
      p.closePath();
      const gr = g.createLinearGradient(0, top, 0, Math.max(tipR, tipL) + dh * 0.2);
      gr.addColorStop(0, col.top);
      gr.addColorStop(0.5, col.mid);
      gr.addColorStop(1, col.under);
      g.fillStyle = gr;
      g.fill(p);
      if (shade > 0.005) {
        const sg = g.createLinearGradient(xc - wL, 0, xc + wR, 0);
        sg.addColorStop(0, shadeRGBA(lightX < 0 ? 0 : shade));
        sg.addColorStop(0.5, shadeRGBA(shade * 0.3));
        sg.addColorStop(1, shadeRGBA(lightX < 0 ? shade : 0));
        g.fillStyle = sg;
        g.fill(p);
      }
    }
  }

  /**
   * 近景用の針葉樹（ピクセル単位）。垂れ下がる枝の段を「上面は明るく下面は暗い楔形」として扱い、
   * 輪郭をノイズで羽毛状にほぐし、枝の向きに沿った筋で葉の質感を出す。cols は RGB 配列。
   */
  function firPix(g, x, yb, yt, hw, seed, cols, o = {}) {
    const W = g.canvas.width;
    const H = g.canvas.height;
    const sc = W / 2400;
    const { tierH = 30, lightX = -1, droop = 0.35, alpha = 1, tex = 1, lean = 0 } = o;
    const Ht = yb - yt;
    if (Ht < 8 || hw < 2) return;
    const n = Math.max(4, Math.round(Ht / tierH));
    const th = Ht / n;
    const r = rng(seed);
    const T = [];
    const wid = () => (r() < 0.2 ? 0.42 : 0.55 + r() * 0.7);
    for (let i = 0; i < n; i++) {
      const tt = (i + 1) / n;
      const base = hw * Math.pow(tt, 0.85);
      const jit = (r() - 0.5) * th * 0.35;
      T.push({
        xc: x + lean * tt,
        yA: yt + th * i - (i ? th * 0.2 : 0) + jit,
        yTip: yt + th * (i + 1) + th * droop * (0.4 + r() * 0.9) + jit,
        yU: yt + th * (i + 1) - th * 0.15 + jit,
        WR: Math.max(1, base * wid()),
        WL: Math.max(1, base * wid()),
        tone: (r() - 0.5) * 0.18,
        ph: r() * 50,
      });
    }
    const bx0 = Math.max(0, Math.floor(Math.min(x, x + lean) - hw * 1.35 - 4));
    const bx1 = Math.min(W, Math.ceil(Math.max(x, x + lean) + hw * 1.35 + 4));
    const by0 = Math.max(0, Math.floor(yt - 2));
    const by1 = Math.min(H, Math.ceil(yb + th * (droop * 1.4 + 0.4) + 4));
    if (bx1 <= bx0 || by1 <= by0) return;
    const w = bx1 - bx0;
    const h = by1 - by0;
    const img = new ImageData(w, h);
    const d = img.data;
    const N = noise((seed % 997) + 3);
    const cT = cols.top;
    const cM = cols.mid;
    const cU = cols.under;
    const fe = 1 / Math.max(1.5, th * 0.22);
    const ft = 1 / (2.2 * sc);
    const fl = 1 / (11 * sc);
    const cosA = Math.cos(0.4);
    const sinA = Math.sin(0.4);
    const cand = [];
    for (let j = 0; j < h; j++) {
      const py = by0 + j + 0.5;
      cand.length = 0;
      for (let i = 0; i < n; i++) {
        const t = T[i];
        if (py >= t.yA - 1 && py <= Math.max(t.yTip, t.yU) + th * 0.3) cand.push(t);
      }
      if (!cand.length) continue;
      for (let i2 = 0; i2 < w; i2++) {
        const px = bx0 + i2 + 0.5;
        let aR = 0;
        let aG = 0;
        let aB = 0;
        let aA = 0;
        for (const t of cand) {
          const dx = px - t.xc;
          const sgn = dx >= 0 ? 1 : -1;
          const Wt = sgn > 0 ? t.WR : t.WL;
          let u = Math.abs(dx) / Wt;
          if (u > 1.35) continue;
          const u0 = clamp(u);
          u += (0.15 + 0.13 * u0) * N.n2(px * fe, py * fe * 1.4 + t.ph) + 0.07 * N.n2(px * fe * 2.9 + 3.1, py * fe * 2.9 - t.ph);
          const uu = clamp(u);
          const yTop = t.yA + (t.yTip - t.yA) * Math.pow(uu, 1.5);
          const yBot = t.yU + (t.yTip + th * 0.12 - t.yU) * Math.pow(uu, 2.2);
          let cov = clamp((1 - u) * Wt + 0.5) * clamp(py - yTop + 0.5) * clamp(yBot - py + 0.5);
          if (cov <= 0) continue;
          if (uu > 0.3) {
            // 枝と枝のすき間
            const hn = N.n2(px * fe * 0.55 + 11.3, py * fe * 0.8 + t.ph);
            cov *= sstep(0.46, 0.36, hn * (0.6 + uu * 0.5));
            if (cov <= 0) continue;
          }
          const v = clamp((py - yTop) / (yBot - yTop + 1e-3));
          let k = 0.3 + 0.5 * Math.pow(1 - v, 1.4) + 0.22 * uu + 0.14 * clamp((dx * lightX) / hw, -1, 1) + t.tone - 0.2 * (1 - uu) * (1 - uu);
          if (tex > 0) {
            const ly = py - t.yA;
            const al = sgn * dx * cosA + ly * sinA;
            const ac = -sgn * dx * sinA + ly * cosA;
            k += tex * (0.16 * N.n2(al * fl, ac * ft) + 0.08 * N.n2(al * fl * 2.3 + 7, ac * ft * 2.1));
          }
          k = clamp(k);
          const c = k < 0.5 ? mixRGB(cU, cM, k * 2) : mixRGB(cM, cT, (k - 0.5) * 2);
          const wgt = (1 - aA) * cov;
          aR += c[0] * wgt;
          aG += c[1] * wgt;
          aB += c[2] * wgt;
          aA += wgt;
          if (aA > 0.995) break;
        }
        if (aA <= 0) continue;
        const kk = (j * w + i2) * 4;
        d[kk] = aR / aA;
        d[kk + 1] = aG / aA;
        d[kk + 2] = aB / aA;
        d[kk + 3] = 255 * aA * alpha;
      }
    }
    const c = layer(w, h);
    c.getContext("2d").putImageData(img, 0, 0);
    g.drawImage(c, bx0, by0);
  }

  /** 幹の輪郭（根元が少し広がる） */
  function trunkOutline(pts, w0, w1, flare = 0.3) {
    const left = [];
    const right = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const w = (lerp(w0, w1, t) * (1 + flare * Math.exp(-t * 20))) / 2;
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      left.push([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]);
      right.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]);
    }
    const p = new Path2D();
    p.moveTo(left[0][0], left[0][1]);
    for (const q of left.slice(1)) p.lineTo(q[0], q[1]);
    for (const q of right.reverse()) p.lineTo(q[0], q[1]);
    p.closePath();
    return p;
  }

  /** 樹皮の質感を持つ幹（縦に走る筋＋光の当たる側を明るく） */
  function barkTrunk(g, x, yb, yt, w0, w1, col, seed, o = {}) {
    const { lean = 0, lightX = -1, detail = 1, flare = 0.3 } = o;
    const r = rng(seed);
    const pts = curvePts(x, yb, x + lean, yt, lean * 0.15, 16);
    const path = trunkOutline(pts, w0, w1, flare);
    const L = lightX < 0;
    const gr = g.createLinearGradient(x - w0 * 0.55, 0, x + w0 * 0.55, 0);
    gr.addColorStop(0, L ? col.mid : col.shade);
    gr.addColorStop(L ? 0.28 : 0.72, col.lit);
    gr.addColorStop(0.5, col.mid);
    gr.addColorStop(L ? 0.86 : 0.14, col.shade);
    gr.addColorStop(1, L ? col.shade : col.mid);
    g.fillStyle = gr;
    g.fill(path);
    if (detail && w0 > 6) {
      g.save();
      g.clip(path);
      const n = Math.round(5 + w0 / 4);
      for (let i = 0; i < n; i++) {
        const u = (r() - 0.5) * 1.0;
        const ph = r() * 10;
        const fq = 4 + r() * 6;
        const dark = r() < 0.7;
        g.beginPath();
        for (let k = 0; k <= 28; k++) {
          const t = k / 28;
          const p = pts[Math.round(t * (pts.length - 1))];
          const w = lerp(w0, w1, t);
          const xx = p[0] + u * w * 0.5 + Math.sin(t * fq + ph) * w * 0.025;
          const yy = lerp(yb, yt, t);
          if (k) g.lineTo(xx, yy);
          else g.moveTo(xx, yy);
        }
        g.strokeStyle = dark ? `rgba(0,0,0,${0.16 + r() * 0.22})` : `rgba(255,236,210,${0.04 + r() * 0.05})`;
        g.lineWidth = Math.max(0.6, w0 * (0.015 + r() * 0.035));
        g.stroke();
      }
      // 根元の接地影
      g.fillStyle = lg(g, 0, yb - w0 * 0.9, 0, yb, [[0, "#000", 0], [1, "#000", 0.35]]);
      g.fillRect(x - w0, yb - w0 * 0.9, w0 * 2, w0 * 0.9);
      g.restore();
    }
  }

  // ---------------------------------------------------------------- 下草
  /** シダ：弧を描く葉軸に羽片を並べる */
  function fern(g, x, y, size, o) {
    const { seed = 1, dark, mid, light, fronds = 9, spread = 1, alpha = 1, lean = 0 } = o;
    const r = rng(seed);
    const list = [];
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI / 2 + lean + (r() - 0.5) * 2.7 * spread;
      list.push({ a, L: size * (0.6 + r() * 0.5), droop: 0.25 + r() * 0.35, s: r() * 1000 });
    }
    list.sort((p, q) => Math.abs(q.a + Math.PI / 2) - Math.abs(p.a + Math.PI / 2));
    g.save();
    g.globalAlpha = alpha;
    for (const fr of list) {
      const rr = rng(fr.s);
      const dx = Math.cos(fr.a);
      const dy = Math.sin(fr.a);
      const pt = (t) => [x + dx * fr.L * t, y + dy * fr.L * t + fr.droop * fr.L * t * t];
      const n = Math.max(6, Math.min(22, Math.round(fr.L / (4 * (g.canvas.width / 2400)))));
      g.strokeStyle = css(dark, 0.9);
      g.lineWidth = Math.max(0.7, fr.L * 0.012);
      g.beginPath();
      for (let k = 0; k <= 12; k++) {
        const [px, py] = pt(k / 12);
        if (k) g.lineTo(px, py);
        else g.moveTo(px, py);
      }
      g.stroke();
      for (let k = 1; k < n; k++) {
        const t = k / n;
        const [px, py] = pt(t);
        const [qx, qy] = pt(Math.min(1, t + 0.02));
        const ang = Math.atan2(qy - py, qx - px);
        const len = fr.L * 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.7) * (0.85 + rr() * 0.3);
        if (len < 0.6) continue;
        for (const sd of [-1, 1]) {
          const a2 = ang + sd * (1.05 - t * 0.35);
          const ex = px + Math.cos(a2) * len;
          const ey = py + Math.sin(a2) * len + len * 0.15;
          const up = Math.sin(a2) < 0 ? 1 : 0;
          const col = mix(mix(dark, mid, 0.35 + t * 0.5), light, (0.15 + t * 0.55) * (up ? 1 : 0.45));
          g.fillStyle = css(col, 0.96);
          const nx = -Math.sin(a2) * len * 0.2;
          const ny = Math.cos(a2) * len * 0.2;
          g.beginPath();
          g.moveTo(px, py);
          g.quadraticCurveTo((px + ex) / 2 + nx, (py + ey) / 2 + ny, ex, ey);
          g.quadraticCurveTo((px + ex) / 2 - nx, (py + ey) / 2 - ny, px, py);
          g.fill();
        }
      }
    }
    g.restore();
  }

  /** クマザサ：茎の先に手のひら状に広がる細長い葉 */
  function sasa(g, x, y, size, o) {
    const { seed = 1, dark, mid, light, count = 22, alpha = 1, edge = null } = o;
    const r = rng(seed);
    const leaves = [];
    const culms = Math.max(3, Math.round(count / 5));
    for (let c = 0; c < culms; c++) {
      const bx = x + (r() - 0.5) * size * 0.8;
      const h = size * (0.3 + r() * 0.4);
      const tx = bx + (r() - 0.5) * size * 0.15;
      const per = 4 + Math.floor(r() * 4);
      for (let i = 0; i < per; i++) {
        const a = (i / (per - 1) - 0.5) * 2.9 + (r() - 0.5) * 0.4;
        leaves.push({ bx, tx, h, a, L: size * (0.24 + r() * 0.14), w: size * (0.045 + r() * 0.02), lit: r() });
      }
    }
    leaves.sort((p, q) => Math.abs(p.a) - Math.abs(q.a));
    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = css(dark, 0.55);
    g.lineWidth = Math.max(0.6, size * 0.006);
    for (const lf of leaves) {
      g.beginPath();
      g.moveTo(lf.bx, y);
      g.quadraticCurveTo(lf.bx, y - lf.h * 0.6, lf.tx, y - lf.h);
      g.stroke();
    }
    for (const lf of leaves) {
      const sx = lf.tx;
      const sy = y - lf.h;
      const dx = Math.sin(lf.a);
      const dy = -Math.cos(lf.a) * 0.55 + 0.42;
      const ex = sx + dx * lf.L;
      const ey = sy + dy * lf.L;
      const nx = (-(ey - sy) / lf.L) * lf.w;
      const ny = ((ex - sx) / lf.L) * lf.w;
      const gr = g.createLinearGradient(sx, sy, ex, ey);
      gr.addColorStop(0, css(mix(dark, mid, 0.4 + lf.lit * 0.3)));
      gr.addColorStop(0.6, css(mix(mid, light, lf.lit * 0.7)));
      gr.addColorStop(1, css(mix(mid, light, 0.3 + lf.lit * 0.5)));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo((sx + ex) / 2 + nx, (sy + ey) / 2 + ny, ex, ey);
      g.quadraticCurveTo((sx + ex) / 2 - nx, (sy + ey) / 2 - ny, sx, sy);
      g.fill();
      if (edge) {
        g.strokeStyle = css(edge, 0.35);
        g.lineWidth = Math.max(0.5, lf.w * 0.12);
        g.stroke();
      }
    }
    g.restore();
  }

  /** 苔むした石：不規則な輪郭の岩に、上面だけ苔がのる */
  function mossRock(g, x, y, w, h, o) {
    const { seed = 1, rock, rockDark, moss, mossLit } = o;
    const r = rng(seed);
    const N = noise((seed % 500) + 11);
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI + (i / 28) * Math.PI;
      const rr = 1 + 0.12 * N.n2(i * 0.35, 1.7) + 0.06 * (r() - 0.5);
      pts.push([x + Math.cos(a) * w * 0.5 * rr, y + Math.sin(a) * h * rr]);
    }
    const p = new Path2D();
    p.moveTo(x - w * 0.52, y + h * 0.06);
    for (const [px, py] of pts) p.lineTo(px, py);
    p.lineTo(x + w * 0.52, y + h * 0.06);
    p.closePath();
    g.save();
    g.fillStyle = lg(g, x - w * 0.5, y - h, x + w * 0.4, y, [[0, rock], [1, rockDark]]);
    g.fill(p);
    g.clip(p);
    g.fillStyle = lg(g, 0, y - h, 0, y - h * 0.35, [[0, mossLit, 0.95], [0.6, moss, 0.85], [1, moss, 0]]);
    g.fillRect(x - w, y - h * 1.2, w * 2, h * 1.2);
    g.fillStyle = lg(g, 0, y - h * 0.3, 0, y, [[0, "#000", 0], [1, "#000", 0.35]]);
    g.fillRect(x - w, y - h * 0.3, w * 2, h * 0.4);
    g.restore();
  }

  /** 下草をランダムに配置（奥行き付き） */
  function plantUnder(P, W, n, seed, skip) {
    const r = rng(seed);
    const items = [];
    for (let i = 0; i < n; i++) {
      const rz = lerp(3.4, 30, Math.pow(r(), 1.4));
      const sx = lerp(-0.06, 1.06, r()) * W;
      const [x, z] = toWorld(P, sx, rz);
      const r1 = r();
      const r2 = r();
      const r3 = r();
      if (skip(x, z)) continue;
      const type = r1 < 0.84 ? "fern" : r1 < 0.9 && rz > 9 ? "bush" : r1 < 0.9 ? "fern" : "rock";
      items.push({ x, z, rz, sx, type, size: 0.4 + r2 * 0.55, seed: (r3 * 1e6) | 0 });
    }
    return items;
  }
  function drawUnder(g, P, it, pal, fa, warm, night) {
    const [x, y] = P(it.x, 0, it.z);
    const k = P.f / it.rz;
    const tc = (c) => {
      let v = hex(c);
      if (warm > 0) v = mix(v, "#d08a46", warm * 0.6);
      return mix(v, pal.fog, fa);
    };
    const cols = { dark: tc(pal.under.dark), mid: tc(pal.under.mid), light: tc(pal.under.light) };
    const sz = it.size * k;
    if (it.type === "fern") fern(g, x, y, sz * 0.9, { seed: it.seed, ...cols, fronds: 7 + (it.seed % 5) });
    else if (it.type === "sasa") sasa(g, x, y, sz * 0.85, { seed: it.seed, ...cols, count: 18 + (it.seed % 12), edge: night ? null : "#e4e2c4" });
    else if (it.type === "bush") {
      foliage(g, {
        x, y: y - sz * 0.24, rx: sz * 0.7, ry: sz * 0.28, seed: it.seed % 9973, clusters: 12, leaf: Math.max(2, 0.03 * k),
        dark: cols.dark, mid: cols.mid, light: cols.light, lightDir: [-0.5, -0.85], spread: 0.8, clump: 0.3,
      });
    } else {
      mossRock(g, x, y, sz * 1.1, sz * 0.42, {
        seed: it.seed, rock: tc(night ? "#2a2a2c" : "#8a8780"), rockDark: tc(night ? "#0e0e10" : "#3e3c38"),
        moss: cols.mid, mossLit: cols.light,
      });
    }
  }

  // ---------------------------------------------------------------- 光芒
  function godRays(ctx, o) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { x, y, angle = 0.4, count = 8, spread = 0.25, color = "#fff1d0", alpha = 0.18, seed = 3, len = 1.5, blur = 30, width = 1 } = o;
    const r = rng(seed);
    withLayer(
      ctx,
      (g) => {
        for (let i = 0; i < count; i++) {
          const a = angle + (r() - 0.5) * spread;
          const w0 = (6 + r() * 26) * (W / 2400) * width;
          const w1 = w0 * (3 + r() * 4);
          const L = H * len * (0.6 + r() * 0.5);
          const ox = x + (r() - 0.5) * W * 0.22;
          const ex = ox + Math.sin(a) * L;
          const ey = y + Math.cos(a) * L;
          const nx = Math.cos(a);
          const ny = -Math.sin(a);
          g.fillStyle = lg(g, ox, y, ex, ey, [[0, color, 0], [0.2, color, alpha * (0.5 + r() * 0.8)], [0.75, color, alpha * 0.4], [1, color, 0]]);
          g.beginPath();
          g.moveTo(ox - nx * w0, y - ny * w0);
          g.lineTo(ox + nx * w0, y + ny * w0);
          g.lineTo(ex + nx * w1, ey + ny * w1);
          g.lineTo(ex - nx * w1, ey - ny * w1);
          g.closePath();
          g.fill();
        }
      },
      { blur, op: "screen" },
    );
  }

  // ---------------------------------------------------------------- 森（背景〜中景）
  const PAL = {
    day: {
      sky: [[0, "#a7bac0"], [0.4, "#c8d5d4"], [0.75, "#e3e8e1"], [1, "#f0efe6"]],
      fog: "#e1e6de",
      fogD: 44,
      fir: { top: "#5f7a57", mid: "#2f4637", under: "#152219" },
      crown: { top: "#58724f", mid: "#2b4031", under: "#131f18" },
      trunk: { lit: "#a28469", mid: "#614b3b", shade: "#2a211b" },
      moss: "#4a5d37", mossLit: "#7f9358", litter: "#5f4c37", stone: "#8f8c85",
      under: { dark: "#1a281a", mid: "#41582f", light: "#8ba364" },
    },
    night: {
      sky: [[0, "#02040b"], [0.45, "#060e24"], [0.8, "#112045"], [1, "#1a2c53"]],
      fog: "#18264a",
      fogD: 36,
      fir: { top: "#1a2834", mid: "#0c151d", under: "#05090d" },
      crown: { top: "#17232f", mid: "#0b131b", under: "#04070b" },
      trunk: { lit: "#35333c", mid: "#17171d", shade: "#08080b" },
      moss: "#0e1611", mossLit: "#1a281b", litter: "#14110d", stone: "#29292c",
      under: { dark: "#050806", mid: "#0f1a10", light: "#22351f" },
    },
    dusk: {
      sky: [[0, "#0b1431"], [0.45, "#26386a"], [0.78, "#5d6a9a"], [1, "#9a8fac"]],
      fog: "#4d5a86",
      fogD: 38,
      fir: { top: "#26334e", mid: "#141c2c", under: "#080b12" },
      crown: { top: "#24304a", mid: "#121a29", under: "#070a10" },
      trunk: { lit: "#4a4656", mid: "#22212b", shade: "#0c0c10" },
      moss: "#151c1c", mossLit: "#26302a", litter: "#1a1714", stone: "#3a3a3e",
      under: { dark: "#06090b", mid: "#141e1c", light: "#2b3a33" },
    },
  };

  /** 奥行きの帯ごとに木を配置（画面上で均等に散らす） */
  function plantBand(P, W, b, avoid) {
    const r = rng(b.seed);
    const cbR = b.cb || [0.36, 0.5];
    const out = [];
    let tries = 0;
    while (out.length < b.n && tries++ < b.n * 40) {
      const rz = lerp(b.rz[0], b.rz[1], r());
      const sx = lerp(-0.1, 1.1, r()) * W;
      const [x, z] = toWorld(P, sx, rz);
      const k = P.f / rz;
      if (avoid && avoid(x, z, rz, sx, k)) continue;
      if (out.some((t) => Math.abs(t.sx - sx) < 1.6 * Math.min(t.k, k) && Math.abs(t.rz - rz) < 5)) continue;
      const isFir = r() < b.firRatio;
      out.push({
        x, z, rz, sx, k,
        type: isFir ? "fir" : "cedar",
        h: isFir ? 15 + r() * 15 : 24 + r() * 9,
        wr: isFir ? 0.15 + r() * 0.07 : 0.085 + r() * 0.045,
        cb: lerp(cbR[0], cbR[1], r()),
        d: 0.42 + r() * 0.36,
        lean: (r() - 0.5) * 0.3,
        seed: (r() * 1e6) | 0,
      });
    }
    return out.sort((a, c) => c.rz - a.rz);
  }

  /** 木を 1 本描く（霧の量 fa と、夜は暖かい光 warm を色に混ぜる） */
  function drawTree(g, P, t, pal, fa, o = {}) {
    const { lightX = -1, warm = 0, warmColor = "#b8692e", shade = 0.32 } = o;
    const k = P.f / t.rz;
    const [sx, sy] = P(t.x, 0, t.z);
    const tintRGB = (c, w = 1) => {
      let v = hex(c);
      if (warm > 0) v = mix(v, warmColor, warm * w);
      return mix(v, pal.fog, fa);
    };
    const tint = (c, w = 1) => css(tintRGB(c, w));
    const sh = shade * (1 - fa);
    const fringe = k > 9 ? 1 : 0;
    const pix = k > 22;
    const trunkCols = { lit: tint(pal.trunk.lit, 1), mid: tint(pal.trunk.mid, 0.6), shade: tint(pal.trunk.shade, 0.25) };
    const tierH = 0.62 * k * (0.85 + (t.seed % 100) / 330);
    if (t.type === "fir") {
      const [, ty] = P(t.x, t.h, t.z);
      const hw = t.h * t.wr * k;
      if (pix) barkTrunk(g, sx, sy + 1, lerp(ty, sy, 0.25), 0.4 * k, 0.16 * k, trunkCols, t.seed, { lightX, detail: 0 });
      else {
        const tw = Math.max(1, 0.32 * k);
        g.fillStyle = tint(pal.trunk.shade);
        g.fillRect(sx - tw / 2, lerp(ty, sy, 0.8), tw, sy - lerp(ty, sy, 0.8) + 1);
      }
      const yb = sy - (sy - ty) * 0.06;
      if (pix) {
        firPix(g, sx, yb, ty, hw, t.seed, { top: tintRGB(pal.fir.top, 1), mid: tintRGB(pal.fir.mid, 0.5), under: tintRGB(pal.fir.under, 0.2) }, { tierH, lightX, tex: 1 - fa });
      } else {
        fir(g, sx, yb, ty, hw, t.seed, { top: tint(pal.fir.top, 1), mid: tint(pal.fir.mid, 0.5), under: tint(pal.fir.under, 0.2) }, { lightX, shade: sh, fringe });
      }
    } else {
      const [, cy0] = P(t.x, t.h * t.cb, t.z);
      const [, ty] = P(t.x, t.h, t.z);
      const d = t.d * k;
      barkTrunk(g, sx, sy + 1, lerp(ty, cy0, 0.35), d, d * 0.5, trunkCols, t.seed, { lightX, detail: d > 8 ? 1 : 0, lean: t.lean * k });
      const cx = sx + t.lean * k * 0.7;
      const hw = t.h * t.wr * k;
      if (pix) {
        firPix(g, cx, cy0, ty, hw, t.seed + 3, { top: tintRGB(pal.crown.top, 1), mid: tintRGB(pal.crown.mid, 0.5), under: tintRGB(pal.crown.under, 0.2) }, { tierH: tierH * 0.8, lightX, tex: 1 - fa, droop: 0.4 });
      } else {
        fir(g, cx, cy0, ty, hw, t.seed + 3, { top: tint(pal.crown.top, 1), mid: tint(pal.crown.mid, 0.5), under: tint(pal.crown.under, 0.2) }, { lightX, skirt: 1, shade: sh, fringe, tiersPx: 10 });
      }
    }
  }

  /**
   * 森の背景を描く：空 → 地面 → 奥の帯から順に木（帯の間に霧）。
   * cfg.split より手前の木は返り値に入れて、建物のあとに描けるようにする。
   */
  function forestBackdrop(ctx, P, pal, cfg) {
    const s = ctx.canvas.width / 2400;
    const { seed = 1, avoid, bands, ground, sky, beforeNear, split = 0 } = cfg;
    const fogAmt = (rz) => 1 - Math.exp(-Math.max(0, rz - 7) / pal.fogD);
    skyGradient(ctx, pal.sky, 0, P.cy + 40 * s);
    if (sky) sky(ctx);
    if (ground) ground(ctx, fogAmt);
    const near = [];
    bands.forEach((b, bi) => {
      const trees = plantBand(P, ctx.canvas.width, b, avoid);
      const far = trees.filter((t) => t.rz >= split);
      near.push(...trees.filter((t) => t.rz < split));
      withLayer(
        ctx,
        (g) => {
          for (const t of far) drawTree(g, P, t, pal, fogAmt(t.rz), cfg.treeOpts ? cfg.treeOpts(t) : {});
        },
        { blur: b.blur },
      );
      if (b.mist) fogLayer(ctx, { ...b.mist, seed: seed + bi * 7 });
      if (beforeNear && bi === bands.length - 2) beforeNear(ctx);
    });
    return { near, fogAmt };
  }

  /**
   * 林床（ピクセル単位）：苔と落ち葉のムラ、細かな粒、木漏れ日、霧。
   * extra(wx, wz, c, rz) で小道・飛び石・照明などを加える。
   */
  function forestFloor(ctx, P, pal, fogAmt, o = {}) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { dapple = 0, extra = null, seed = 29, fogTint = null } = o;
    const N = noise(seed);
    const M = noise(seed + 2);
    const moss = hex(pal.moss);
    const mossLit = hex(pal.mossLit);
    const litter = hex(pal.litter);
    const fogC = hex(pal.fog);
    const yTop = Math.floor(P.cy + 1);
    const clip = new Path2D();
    clip.rect(0, yTop, W, H - yTop);
    const ys = Math.sin(P.yaw);
    const yc = Math.cos(P.yaw);
    shadePlane(ctx, P, 0, clip, [0, yTop, W, H], (wx, wz) => {
      const rz = -(wx - P.pos[0]) * ys + (wz - P.pos[2]) * yc;
      const near = clamp(1 - rz / 28);
      const n1 = N.fbm(wx * 0.15, wz * 0.15, 4);
      const n2 = rz < 70 ? N.fbm(wx * 1.05 + 7.3, wz * 1.05 - 2.1, 3) : 0;
      const mossT = sstep(-0.18, 0.16, n1 + n2 * 0.3);
      let c = mixRGB(litter, moss, mossT);
      c = mixRGB(c, mossLit, clamp(0.45 + n2 * 0.9) * 0.42 * mossT);
      if (near > 0) {
        const n3 = M.n2(wx * 7.0, wz * 7.0) * 0.6 + M.n2(wx * 17, wz * 17) * 0.4;
        const k = 1 + n3 * 0.24 * near;
        c = [c[0] * k, c[1] * k, c[2] * k];
      }
      if (dapple > 0) {
        const dp = sstep(0.04, 0.22, M.fbm(wx * 0.3 + 4, wz * 0.3 - 9, 3)) * clamp(1 - rz / 42);
        c = mixRGB(c, [c[0] * 1.6 + 20, c[1] * 1.5 + 16, c[2] * 1.2 + 6], dp * dapple);
      }
      if (extra) c = extra(wx, wz, c, rz);
      const fc = fogTint ? fogTint(wx, wz, fogC) : fogC;
      c = mixRGB(c, fc, fogAmt(rz));
      return [c[0], c[1], c[2], 1];
    });
  }

  // ---------------------------------------------------------------- 別荘の形
  const CAB = { x0: 1.5, x1: 7.5, z0: 15, z1: 26, F: 0.75, eave: 3.45, ridge: 7.35, ovF: 0.75, ovS: 0.45, T: 0.24 };
  const XM = (CAB.x0 + CAB.x1) / 2;
  const SLOPE = (CAB.ridge - CAB.eave) / (XM - CAB.x0);
  const roofY = (x) => CAB.ridge - SLOPE * Math.abs(x - XM);
  const DECK = { x0: 0.25, x1: 8.8, z0: 11.7, zs: CAB.z1 + 0.5 };
  const STEPS = { x0: 2.0, x1: 3.6 };
  const STONE_N = noise(97);

  function aimCamera(W, H, pos = [-4.6, 1.6, 0], f = W * 0.6) {
    let yaw = -0.45;
    let P = null;
    for (let it = 0; it < 6; it++) {
      P = camera({ f, cx: W * 0.5, cy: H * 0.6, pos, yaw });
      const xs = [P(CAB.x0, CAB.F, CAB.z1)[0], P(CAB.x0, CAB.F, CAB.z0)[0], P(CAB.x1, CAB.F, CAB.z0)[0], P(DECK.x1, CAB.F, DECK.z0)[0]];
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      yaw -= Math.atan((mid - W * 0.5) / f);
    }
    return P;
  }

  /** 小道（ワールド座標のポリライン）と飛び石 */
  function makePath(seed) {
    const A = [-3.4, 2.0];
    const B = [-0.4, 8.9];
    const C = [2.8, DECK.z0 - 1.15];
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      pts.push([
        (1 - t) * (1 - t) * A[0] + 2 * (1 - t) * t * B[0] + t * t * C[0],
        (1 - t) * (1 - t) * A[1] + 2 * (1 - t) * t * B[1] + t * t * C[1],
      ]);
    }
    const r = rng(seed);
    const stones = [];
    let acc = 0.5;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dz = pts[i][1] - pts[i - 1][1];
      acc += Math.hypot(dx, dz);
      if (acc < 0.8) continue;
      acc = 0;
      const ang = Math.atan2(dz, dx);
      const side = (r() - 0.5) * 0.22;
      const a = ang + Math.PI / 2 + (r() - 0.5) * 0.5;
      stones.push({
        x: pts[i][0] - Math.sin(ang) * side, z: pts[i][1] + Math.cos(ang) * side,
        ca: Math.cos(a), sa: Math.sin(a), rx: 0.3 + r() * 0.09, rz: 0.2 + r() * 0.07, seed: r() * 100,
      });
    }
    let bx0 = Infinity;
    let bz0 = Infinity;
    let bx1 = -Infinity;
    let bz1 = -Infinity;
    for (const [x, z] of pts) {
      bx0 = Math.min(bx0, x);
      bz0 = Math.min(bz0, z);
      bx1 = Math.max(bx1, x);
      bz1 = Math.max(bz1, z);
    }
    const dist = (wx, wz) => {
      let dm = 1e9;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1];
        const [bx, bz] = pts[i];
        const vx = bx - ax;
        const vz = bz - az;
        const t = clamp(((wx - ax) * vx + (wz - az) * vz) / (vx * vx + vz * vz));
        const ex = ax + vx * t - wx;
        const ez = az + vz * t - wz;
        dm = Math.min(dm, ex * ex + ez * ez);
      }
      return Math.sqrt(dm);
    };
    const at = (t) => pts[Math.round(clamp(t) * (pts.length - 1))];
    return { pts, stones, bbox: [bx0 - 1.4, bz0 - 1.4, bx1 + 1.4, bz1 + 1.4], dist, at };
  }

  // ---------------------------------------------------------------- 室内（ガラス越し）
  function cabinInterior(g, P, night, s) {
    const W = g.canvas.width;
    const H = g.canvas.height;
    const { x0, x1, z0, z1, F, eave, ridge } = CAB;
    const xi0 = x0 + 0.2;
    const xi1 = x1 - 0.2;
    const zi0 = z0 + 0.15;
    const zi1 = z1 - 0.2;
    const eI = eave - 0.12;
    const rI = ridge - 0.38;
    const kz = (z) => P.f / depthOf(P, XM, z);
    g.fillStyle = night ? "#3a2212" : "#2b251f";
    g.fillRect(0, 0, W, H);

    // 奥の妻壁
    const back = [[xi0, F, zi1], [xi1, F, zi1], [xi1, eI, zi1], [XM, rI, zi1], [xi0, eI, zi1]];
    const bb = bounds(back.map((p) => P(...p)));
    const [lx, ly] = P(XM, F + 2.9, zi1);
    fill3(g, P, back, night
      ? rg(g, lx, ly, (bb[2] - bb[0]) * 0.95, [[0, "#f6cf98"], [0.45, "#c88a52"], [1, "#6a3f1e"]])
      : lg(g, 0, bb[1], 0, bb[3], [[0, "#5a4a3c"], [1, "#776552"]]));
    // 右の壁（木のスラット）
    const rw = fX(zi0, zi1, F, eI, xi1);
    const rb = bounds(rw.map((p) => P(...p)));
    fill3(g, P, rw, night
      ? lg(g, rb[0], 0, rb[2], 0, [[0, "#d29a62"], [0.6, "#a8693a"], [1, "#7a4a26"]])
      : lg(g, rb[0], 0, rb[2], 0, [[0, "#6e5846"], [1, "#4c3d31"]]));
    g.save();
    g.clip(path3(P, rw));
    for (let z = zi0; z < zi1; z += 0.11) line3(g, P, [xi1, F, z], [xi1, eI, z], night ? "rgba(70,34,12,0.35)" : "rgba(20,14,10,0.35)", 1.1 * s);
    g.restore();
    // 右の勾配天井（杉板）
    const ceil = [[xi1, eI, zi0], [xi1, eI, zi1], [XM, rI, zi1], [XM, rI, zi0]];
    const cb = bounds(ceil.map((p) => P(...p)));
    fill3(g, P, ceil, night
      ? lg(g, 0, cb[3], 0, cb[1], [[0, "#e2aa6c"], [0.6, "#b4743e"], [1, "#7a4a24"]])
      : lg(g, 0, cb[3], 0, cb[1], [[0, "#7a6250"], [1, "#4e3e32"]]));
    g.save();
    g.clip(path3(P, ceil));
    for (let u = 0.04; u < 1; u += 0.045) {
      const xa = lerp(xi1, XM, u);
      const ya = lerp(eI, rI, u);
      line3(g, P, [xa, ya, zi0], [xa, ya, zi1], night ? "rgba(90,44,14,0.4)" : "rgba(25,18,12,0.4)", 1 * s);
    }
    g.restore();
    // 床（オーク）
    const floor = fY(xi0, xi1, zi0, zi1, F);
    const fb = bounds(floor.map((p) => P(...p)));
    fill3(g, P, floor, night
      ? lg(g, 0, fb[1], 0, fb[3], [[0, "#a8703e"], [1, "#d9a46a"]])
      : lg(g, 0, fb[1], 0, fb[3], [[0, "#5a4636"], [1, "#8a7058"]]));
    g.save();
    g.clip(path3(P, floor));
    for (let x = xi0; x < xi1; x += 0.19) line3(g, P, [x, F, zi0], [x, F, zi1], night ? "rgba(90,46,16,0.3)" : "rgba(30,22,16,0.3)", 1 * s);
    g.restore();

    // ロフト下のキッチン
    box(g, P, 2.4, 6.6, F, F + 0.92, 25.1, zi1, { front: night ? "#4a2f1c" : "#2e241c", left: night ? "#3a2416" : "#251d17" });
    line3(g, P, [2.4, F + 0.92, 25.1], [6.6, F + 0.92, 25.1], night ? "#f0d2a8" : "#9a9086", 2.2 * s);
    box(g, P, 2.6, 6.4, F + 1.55, F + 1.6, 25.45, zi1, { front: night ? "#6a4426" : "#3a2e24", bottom: night ? "#ffd59a" : "#4a3c30" });
    if (night) {
      const [ux, uy] = P(4.5, F + 1.5, zi1);
      glow(g, ux, uy, 2.6 * kz(zi1), "#ffc47a", 0.55, { sy: 0.35 });
    }
    // ロフト（床スラブ＋ガラスの手すり）
    box(g, P, xi0, xi1, F + 2.55, F + 2.8, 21.4, zi1, {
      front: night ? "#8a5630" : "#3e3026",
      bottom: (pp) => {
        const b = bounds(pp);
        return night ? lg(g, 0, b[1], 0, b[3], [[0, "#f1c58e"], [1, "#b8783f"]]) : lg(g, 0, b[1], 0, b[3], [[0, "#4a3a2e"], [1, "#5e4a3a"]]);
      },
    });
    if (night) {
      for (const dx of [2.6, 4.5, 6.4]) {
        const [qx, qy] = P(dx, F + 2.55, 23.5);
        glow(g, qx, qy, 0.9 * kz(23.5), "#fff0d0", 0.7);
        glow(g, qx, qy + 0.9 * kz(23.5), 2.2 * kz(23.5), "#ffc17a", 0.28, { sy: 0.6 });
      }
    }
    fill3(g, P, fZ(xi0, xi1, F + 2.8, F + 3.75, 21.4), night ? "rgba(255,230,190,0.07)" : "rgba(220,230,225,0.06)");
    line3(g, P, [xi0, F + 3.75, 21.4], [xi1, F + 3.75, 21.4], night ? "#3a2412" : "#1e1915", 2.4 * s);
    // ラグ
    fill3(g, P, fY(4.1, 6.95, 15.9, 20.4, F + 0.004), night ? "#e4cfab" : "#867a68");
    fill3(g, P, fY(4.3, 6.75, 16.1, 20.2, F + 0.006), night ? "#d9c19a" : "#7e725f");
    // 薪ストーブ
    box(g, P, 2.25, 3.75, F, F + 0.08, 18.3, 19.9, { top: night ? "#cdbfae" : "#77716a", front: night ? "#8a7c6c" : "#4d4842", left: night ? "#7a6c5c" : "#45403b" });
    box(g, P, 2.95, 3.05, F + 0.9, F + 5.2, 19.1, 19.2, { front: "#121212", left: "#0c0c0c" });
    box(g, P, 2.65, 3.35, F + 0.08, F + 0.9, 18.8, 19.5, { front: "#141414", left: "#0d0d0d", top: "#1c1c1c" });
    const fire = fZ(2.78, 3.22, F + 0.24, F + 0.66, 18.79);
    const fbx = bounds(fire.map((p) => P(...p)));
    fill3(g, P, fire, night
      ? lg(g, 0, fbx[1], 0, fbx[3], [[0, "#ffb347"], [0.55, "#ff7a1f"], [1, "#a8330e"]])
      : lg(g, 0, fbx[1], 0, fbx[3], [[0, "#2a1810"], [1, "#5a2410"]]));
    if (night) {
      const [fx, fy] = P(3.0, F + 0.45, 18.8);
      glow(g, fx, fy, 2.6 * kz(18.8), "#ff8a3a", 0.55);
      glow(g, fx, fy + 0.4 * kz(18.8), 3.4 * kz(18.8), "#ff9a4a", 0.25, { sy: 0.3 });
    }
    // ソファ
    const so = night ? { top: "#ecd7b4", front: "#c8ac86", side: "#a88c68" } : { top: "#9e9283", front: "#7b7064", side: "#665c52" };
    box(g, P, 6.05, 7.25, F, F + 0.4, 16.3, 19.9, { top: so.top, front: so.side, left: so.front });
    box(g, P, 6.92, 7.25, F + 0.4, F + 0.84, 16.3, 19.9, { top: so.top, front: so.side, left: so.front });
    box(g, P, 6.05, 6.92, F + 0.4, F + 0.62, 16.3, 16.56, { top: so.top, front: so.side, left: so.front });
    for (const z of [17.5, 18.7]) line3(g, P, [6.05, F + 0.4, z], [6.92, F + 0.4, z], night ? "rgba(120,90,60,0.5)" : "rgba(40,34,30,0.5)", 1.2 * s);
    for (const [z, c] of [[17.0, night ? "#c0703f" : "#7a4a32"], [19.2, night ? "#8f9a74" : "#55604a"]]) {
      const [px, py] = P(6.85, F + 0.66, z);
      const kk = kz(z);
      g.fillStyle = rg(g, px - 0.06 * kk, py - 0.08 * kk, 0.3 * kk, [[0, mix(c, "#ffffff", 0.18)], [1, c]]);
      g.beginPath();
      g.ellipse(px, py, 0.14 * kk, 0.2 * kk, 0.1, 0, TAU);
      g.fill();
    }
    // ローテーブル
    g.fillStyle = night ? "#5a3820" : "#2e2219";
    g.fill(disc3(P, 5.15, F + 0.31, 18.1, 0.46));
    g.fillStyle = night ? "#b98450" : "#6a5038";
    g.fill(disc3(P, 5.15, F + 0.36, 18.1, 0.46));
    // 観葉植物（窓際のフィドルリーフ）
    box(g, P, 6.7, 7.05, F, F + 0.42, 15.6, 15.95, { front: night ? "#3a2c24" : "#2a2420", left: night ? "#2e221c" : "#221d1a", top: "#1a1512" });
    {
      const kp = kz(15.78);
      const [bx, by] = P(6.87, F + 0.42, 15.78);
      const pr = rng(33);
      const stem = curvePts(bx, by, bx - 0.08 * kp, by - 1.45 * kp, -0.05 * kp, 12);
      g.strokeStyle = night ? "#3a2616" : "#2a2018";
      g.lineWidth = 2.4 * s;
      g.beginPath();
      stem.forEach(([qx, qy], i) => (i ? g.lineTo(qx, qy) : g.moveTo(qx, qy)));
      g.stroke();
      const leaves = [];
      for (let i = 0; i < 26; i++) {
        const t = 0.25 + (i / 26) * 0.75;
        const [qx, qy] = stem[Math.round(t * (stem.length - 1))];
        const sd = i % 2 ? 1 : -1;
        const a = -Math.PI / 2 + sd * (0.5 + pr() * 0.9) * (1.1 - t * 0.5);
        const L = (0.2 + pr() * 0.1) * kp;
        leaves.push({ qx, qy, a, L, lit: pr(), back: pr() < 0.4 });
      }
      leaves.sort((p0, p1) => Number(p1.back) - Number(p0.back));
      for (const lf of leaves) {
        const ex = lf.qx + Math.cos(lf.a) * lf.L;
        const ey = lf.qy + Math.sin(lf.a) * lf.L;
        const nx = -Math.sin(lf.a) * lf.L * 0.38;
        const ny = Math.cos(lf.a) * lf.L * 0.38;
        const base = night ? (lf.back ? "#1f2a16" : "#3e5226") : lf.back ? "#18241a" : "#2c4030";
        const hi = night ? "#b8a45e" : "#5d7350";
        g.fillStyle = lg(g, lf.qx, lf.qy, ex, ey, [[0, base], [1, mix(base, hi, 0.25 + lf.lit * 0.5)]]);
        g.beginPath();
        g.moveTo(lf.qx, lf.qy);
        g.bezierCurveTo(lf.qx + nx * 0.6, lf.qy + ny * 0.6, ex + nx, ey + ny, ex, ey);
        g.bezierCurveTo(ex - nx, ey - ny, lf.qx - nx * 0.6, lf.qy - ny * 0.6, lf.qx, lf.qy);
        g.fill();
      }
    }
    // ペンダント（和紙の照明）
    const [ax, ay] = P(4.7, F + 3.05, 17.9);
    const [, ry0] = P(4.7, rI - 0.2, 17.9);
    const ka = kz(17.9);
    g.strokeStyle = night ? "#2a1a0e" : "#1a1410";
    g.lineWidth = 1.2 * s;
    g.beginPath();
    g.moveTo(ax, ry0);
    g.lineTo(ax, ay - 0.38 * ka);
    g.stroke();
    g.fillStyle = night
      ? rg(g, ax, ay, 0.4 * ka, [[0, "#fffdf6"], [0.6, "#ffeccc"], [1, "#ffcf8e"]])
      : rg(g, ax - 0.1 * ka, ay - 0.1 * ka, 0.42 * ka, [[0, "#ebe5d8"], [1, "#b9ae9c"]]);
    g.beginPath();
    g.ellipse(ax, ay, 0.32 * ka, 0.38 * ka, 0, 0, TAU);
    g.fill();
    g.strokeStyle = night ? "rgba(200,140,70,0.35)" : "rgba(90,80,66,0.35)";
    g.lineWidth = 0.8 * s;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.ellipse(ax, ay + i * 0.12 * ka, 0.32 * ka * Math.sqrt(1 - ((i * 0.12) / 0.38) ** 2), 0.03 * ka, 0, 0, TAU);
      g.stroke();
    }
    if (night) {
      glow(g, ax, ay, 3.2 * ka, "#ffd59a", 0.55);
      const [gx, gy] = P(4.9, F, 18.0);
      glow(g, gx, gy, 3.2 * ka, "#ffc27a", 0.35, { sy: 0.32 });
    } else {
      const [gx, gy] = P(5.0, F, 15.6);
      glow(g, gx, gy, 3.5 * kz(15.6), "#e8e2d4", 0.35, { sy: 0.3 });
    }
  }

  // ---------------------------------------------------------------- 別荘（外観）
  function drawCabin(ctx, P, night, s) {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const { x0, x1, z0, z1, F, eave, ridge, ovF, ovS, T } = CAB;
    const eL = x0 - ovS;
    const eR = x1 + ovS;
    const zf = z0 - ovF;
    const zb = z1 + ovF;

    // --- 側面の壁（焼杉）と横長の窓
    const side = [[x0, 0.2, z0], [x0, 0.2, z1], [x0, eave, z1], [x0, eave, z0]];
    const sb = bounds(side.map((p) => P(...p)));
    fill3(ctx, P, side, night
      ? lg(ctx, 0, sb[1], 0, sb[3], [[0, "#111216"], [1, "#0a0a0c"]])
      : lg(ctx, 0, sb[1], 0, sb[3], [[0, "#2c2d2f"], [0.6, "#222324"], [1, "#1a1a1b"]]));
    ctx.save();
    ctx.clip(path3(P, side));
    for (let z = z0 + 0.14; z < z1; z += 0.14) {
      line3(ctx, P, [x0, 0.2, z], [x0, eave, z], night ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.045)", 1.1 * s);
    }
    if (night) {
      const [ux, uy] = P(x0, 0.75, z0 + 0.6);
      glow(ctx, ux, uy, 2.6 * (P.f / depthOf(P, x0, z0 + 0.6)), "#ffb070", 0.35, { sx: 0.5, sy: 1.4 });
    }
    ctx.restore();
    const win = fX(18.2, 23.6, F + 0.5, F + 2.25, x0);
    const glassFront = [[x0 + 0.14, F + 0.06, z0], [x1 - 0.14, F + 0.06, z0], [x1 - 0.14, roofY(x1 - 0.14) - 0.2, z0], [XM, ridge - 0.26, z0], [x0 + 0.14, roofY(x0 + 0.14) - 0.2, z0]];
    const interior = layer(W, H);
    cabinInterior(interior.getContext("2d"), P, night, s);
    // 側窓
    ctx.save();
    ctx.clip(path3(P, win));
    ctx.drawImage(interior, 0, 0);
    const wb = bounds(win.map((p) => P(...p)));
    if (night) {
      ctx.fillStyle = lg(ctx, 0, wb[1], 0, wb[3], [[0, "#ffe2b0", 0.12], [1, "#000", 0]]);
    } else {
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = lg(ctx, 0, wb[1], 0, wb[3], [[0, "#d9e1dc", 0.7], [0.6, "#7c8a84", 0.45], [1, "#3a443f", 0.3]]);
    }
    ctx.fillRect(wb[0], wb[1], wb[2] - wb[0], wb[3] - wb[1]);
    ctx.restore();
    ctx.strokeStyle = night ? "#060606" : "#111111";
    ctx.lineWidth = 3 * s;
    ctx.stroke(path3(P, win));
    line3(ctx, P, [x0, F + 0.5, 20.9], [x0, F + 2.25, 20.9], night ? "#060606" : "#111", 2.4 * s);

    // --- 妻面（黒い枠＋大きなガラス）
    const gable = [[x0, F - 0.05, z0], [x1, F - 0.05, z0], [x1, eave, z0], [XM, ridge, z0], [x0, eave, z0]];
    fill3(ctx, P, gable, night ? "#0b0b0d" : "#1b1b1c");
    const gpath = path3(P, glassFront);
    ctx.save();
    ctx.clip(gpath);
    ctx.filter = `blur(${0.5 * s}px)`;
    ctx.drawImage(interior, 0, 0);
    ctx.filter = "none";
    const gb = bounds(glassFront.map((p) => P(...p)));
    if (night) {
      ctx.fillStyle = lg(ctx, 0, gb[1], 0, gb[3], [[0, "#9db4e0", 0.08], [0.35, "#9db4e0", 0.02], [1, "#000", 0]]);
      ctx.fillRect(gb[0], gb[1], gb[2] - gb[0], gb[3] - gb[1]);
    } else {
      // 空と森の映り込み
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = lg(ctx, 0, gb[1], 0, gb[3], [[0, "#e4eae5", 0.88], [0.35, "#c3cfca", 0.62], [0.7, "#64746c", 0.32], [1, "#2a332e", 0.12]]);
      ctx.fillRect(gb[0], gb[1], gb[2] - gb[0], gb[3] - gb[1]);
      ctx.globalCompositeOperation = "source-over";
      const rr = rng(77);
      withLayer(
        ctx,
        (g) => {
          for (let i = 0; i < 9; i++) {
            const x = lerp(gb[0], gb[2], rr());
            const w = (8 + rr() * 22) * s;
            g.fillStyle = lg(g, 0, gb[1], 0, gb[3], [[0, "#2c3a33", 0], [0.3, "#2c3a33", 0.35], [1, "#2c3a33", 0.5]]);
            g.fillRect(x, gb[1], w, gb[3] - gb[1]);
          }
        },
        { blur: 6 * s, alpha: 0.75 },
      );
    }
    ctx.restore();
    // 方立・無目
    const frame = night ? "#060607" : "#111112";
    for (const x of [3.0, XM, 6.0]) {
      const yTop = x === XM ? ridge - 0.26 : roofY(x) - 0.2;
      fill3(ctx, P, [[x - 0.035, F + 0.06, z0 - 0.02], [x + 0.035, F + 0.06, z0 - 0.02], [x + 0.035, yTop, z0 - 0.02], [x - 0.035, yTop, z0 - 0.02]], frame);
    }
    fill3(ctx, P, fZ(x0 + 0.14, x1 - 0.14, F + 2.42, F + 2.48, z0 - 0.02), frame);

    // --- 屋根
    const roofL = [[eL, roofY(eL) + T, zf], [XM, ridge + T, zf], [XM, ridge + T, zb], [eL, roofY(eL) + T, zb]];
    const rb = bounds(roofL.map((p) => P(...p)));
    fill3(ctx, P, roofL, night
      ? lg(ctx, 0, rb[3], 0, rb[1], [[0, "#0a0b0e"], [1, "#1a2236"]])
      : lg(ctx, 0, rb[3], 0, rb[1], [[0, "#2b2e30"], [0.7, "#4a5155"], [1, "#6a7377"]]));
    ctx.save();
    ctx.clip(path3(P, roofL));
    for (let z = zf + 0.3; z < zb; z += 0.42) {
      line3(ctx, P, [eL, roofY(eL) + T, z], [XM, ridge + T, z], night ? "rgba(160,180,220,0.06)" : "rgba(255,255,255,0.09)", 1.2 * s);
    }
    ctx.restore();
    fill3(ctx, P, fX(zf, zb, roofY(eL) - 0.06, roofY(eL) + T, eL), night ? "#08080a" : "#161718");
    // 薪ストーブの煙突
    {
      const fx0 = 2.92;
      const fx1 = 3.08;
      const fz0 = 19.07;
      const fz1 = 19.23;
      const yb0 = roofY(fx0) + T;
      const yb1 = roofY(fx1) + T;
      const yt = ridge + T + 0.5;
      fill3(ctx, P, [[fx0, yb0, fz0], [fx0, yb0, fz1], [fx0, yt, fz1], [fx0, yt, fz0]], night ? "#08090b" : "#1f2123");
      fill3(ctx, P, [[fx0, yb0, fz0], [fx1, yb1, fz0], [fx1, yt, fz0], [fx0, yt, fz0]], night ? "#101216" : "#34373a");
      box(ctx, P, fx0 - 0.05, fx1 + 0.05, yt, yt + 0.12, fz0 - 0.05, fz1 + 0.05, { front: night ? "#121418" : "#3a3d40", left: night ? "#0a0b0d" : "#26282a" });
    }
    // 軒天（右側の妻の出）
    const soff = [[XM, ridge - 0.04, zf], [XM, ridge - 0.04, z0], [eR, roofY(eR) - 0.04, z0], [eR, roofY(eR) - 0.04, zf]];
    const ob = bounds(soff.map((p) => P(...p)));
    fill3(ctx, P, soff, night
      ? lg(ctx, ob[0], 0, ob[2], 0, [[0, "#d39a62"], [1, "#7a4a28"]])
      : lg(ctx, ob[0], 0, ob[2], 0, [[0, "#8e6f55"], [1, "#6a5240"]]));
    // 破風（前面の厚い縁）
    const rake = [
      [eL, roofY(eL) - 0.06, zf], [XM, ridge - 0.06, zf], [eR, roofY(eR) - 0.06, zf],
      [eR, roofY(eR) + T, zf], [XM, ridge + T, zf], [eL, roofY(eL) + T, zf],
    ];
    fill3(ctx, P, rake, night ? "#09090b" : "#141516");
    line3(ctx, P, [eL, roofY(eL) + T, zf], [XM, ridge + T, zf], night ? "rgba(150,170,210,0.18)" : "rgba(255,255,255,0.22)", 1.2 * s);

    // --- デッキ（前面＋側面）
    const dT = F - 0.02;
    const top = [[DECK.x0, dT, DECK.z0], [DECK.x1, dT, DECK.z0], [DECK.x1, dT, z0], [x0, dT, z0], [x0, dT, DECK.zs], [DECK.x0, dT, DECK.zs]];
    const tb = bounds(top.map((p) => P(...p)));
    fill3(ctx, P, top, night
      ? lg(ctx, 0, tb[1], 0, tb[3], [[0, "#d39860"], [0.5, "#8a5a34"], [1, "#3a2414"]])
      : lg(ctx, 0, tb[1], 0, tb[3], [[0, "#8f6f52"], [1, "#b48e68"]]));
    ctx.save();
    ctx.clip(path3(P, top));
    for (let z = DECK.z0 + 0.14; z < z0; z += 0.14) line3(ctx, P, [DECK.x0, dT, z], [DECK.x1, dT, z], night ? "rgba(40,20,8,0.35)" : "rgba(50,34,22,0.3)", 1 * s);
    for (let x = DECK.x0 + 0.14; x < x0; x += 0.14) line3(ctx, P, [x, dT, z0], [x, dT, DECK.zs], night ? "rgba(40,20,8,0.35)" : "rgba(50,34,22,0.3)", 1 * s);
    if (night) {
      const [gx, gy] = P(XM, dT, z0 - 0.4);
      glow(ctx, gx, gy, 4.5 * (P.f / depthOf(P, XM, z0)), "#ffc27a", 0.45, { sy: 0.3 });
    }
    ctx.restore();
    // デッキの鼻先と影の目地
    fill3(ctx, P, fZ(DECK.x0, DECK.x1, dT - 0.17, dT, DECK.z0), night ? "#1c130c" : "#5a4330");
    fill3(ctx, P, fX(DECK.z0, DECK.zs, dT - 0.17, dT, DECK.x0), night ? "#150e09" : "#4a3727");
    const gapF = fZ(DECK.x0 + 0.2, DECK.x1 - 0.2, 0, dT - 0.17, DECK.z0 + 0.2);
    const gapS = fX(DECK.z0 + 0.2, DECK.zs - 0.2, 0, dT - 0.17, DECK.x0 + 0.2);
    for (const q of [gapF, gapS]) {
      const qb = bounds(q.map((p) => P(...p)));
      fill3(ctx, P, q, night ? lg(ctx, 0, qb[1], 0, qb[3], [[0, "#ffb860"], [0.18, "#7a4420"], [1, "#0a0807"]]) : "#0f0d0b");
    }
    if (night) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      line3(ctx, P, [DECK.x0 + 0.2, dT - 0.19, DECK.z0 + 0.19], [DECK.x1 - 0.2, dT - 0.19, DECK.z0 + 0.19], "rgba(255,214,150,0.9)", 2 * s);
      line3(ctx, P, [DECK.x0 + 0.19, dT - 0.19, DECK.z0 + 0.2], [DECK.x0 + 0.19, dT - 0.19, DECK.zs - 0.2], "rgba(255,214,150,0.8)", 2 * s);
      ctx.restore();
    }
    // 階段
    for (let i = 0; i < 3; i++) {
      const h = dT - (i + 1) * 0.18;
      const za = DECK.z0 - (i + 1) * 0.34;
      box(ctx, P, STEPS.x0, STEPS.x1, 0, h, za, za + 0.34, {
        top: night ? (i === 0 ? "#7a4e2c" : "#5a3a22") : "#9c7a58",
        front: night ? "#1a110b" : "#4a3626",
        left: night ? "#140d08" : "#3e2e21",
      });
    }
  }

  /** 細身のボラードライト（ブロンズ） */
  function lantern(ctx, P, x, z, night, y0 = 0) {
    const w = 0.075;
    box(ctx, P, x - w, x + w, y0, y0 + 0.66, z - w, z + w, {
      top: night ? "#2a2522" : "#5a524a", front: night ? "#16120f" : "#3a332d", left: night ? "#100d0b" : "#2e2823",
    });
    box(ctx, P, x - w * 1.25, x + w * 1.25, y0 + 0.66, y0 + 0.7, z - w * 1.25, z + w * 1.25, {
      top: night ? "#3a332e" : "#6a6158", front: night ? "#1c1714" : "#443c35", left: night ? "#141110" : "#38312b",
    });
    const slot = fZ(x - w * 0.7, x + w * 0.7, y0 + 0.44, y0 + 0.62, z - w - 0.002);
    const sideSlot = fX(z - w * 0.7, z + w * 0.7, y0 + 0.44, y0 + 0.62, x - w - 0.002);
    const k = P.f / depthOf(P, x, z);
    if (night) {
      for (const q of [slot, sideSlot]) {
        const sb = bounds(q.map((p) => P(...p)));
        fill3(ctx, P, q, lg(ctx, 0, sb[1], 0, sb[3], [[0, "#fff6e2"], [1, "#ffc874"]]));
      }
      const [gx, gy] = P(x, y0 + 0.53, z - w);
      glow(ctx, gx, gy, 1.1 * k, "#ffb45f", 0.6);
      const [hx, hy] = P(x, y0 + 0.02, z - 0.1);
      glow(ctx, hx, hy, 1.6 * k, "#ffa64a", 0.28, { sy: 0.3 });
    } else {
      for (const q of [slot, sideSlot]) fill3(ctx, P, q, "#c9c3b6");
    }
  }

  // ---------------------------------------------------------------- 森の別荘（昼・夜）
  function forestHero(ctx, W, H, mode) {
    const night = mode === "night";
    const pal = PAL[mode];
    const s = W / 2400;
    const P = aimCamera(W, H);
    const path = makePath(5);
    const cabPts = [
      [CAB.x0, CAB.F, CAB.z1], [CAB.x0, CAB.F, CAB.z0], [CAB.x1, CAB.F, CAB.z0], [DECK.x1, 0, DECK.z0], [DECK.x0, 0, DECK.z0], [XM, CAB.ridge, CAB.z0],
    ].map((p) => P(...p));
    const cb = bounds(cabPts);
    const cabCX = (cb[0] + cb[2]) / 2;
    const footprint = [DECK.x0, DECK.z0 - 1.1, DECK.x1, DECK.zs];
    const lanterns = [0.3, 0.6, 0.86].map((t, i) => {
      const [x, z] = path.at(t);
      const [x2, z2] = path.at(t + 0.02);
      const a = Math.atan2(z2 - z, x2 - x);
      const sd = i % 2 ? 1 : -1;
      return [x - Math.sin(a) * 0.8 * sd, z + Math.cos(a) * 0.8 * sd];
    });
    const warmOf = (x, z) => (night ? Math.exp(-((x - XM) ** 2 + (z - 18) ** 2) / 220) * 0.45 : 0);
    const treeOpts = (t) => ({ lightX: night ? (t.sx < cabCX ? 1 : -1) : -1, warm: warmOf(t.x, t.z), shade: night ? 0.25 : 0.34 });
    const avoid = (x, z, rz, sx) => {
      if (rz < 6) return true;
      if (x > DECK.x0 - 2.5 && x < DECK.x1 + 2.5 && z > DECK.z0 - 4 && z < DECK.zs + 3) return true;
      if (rz < 46 && sx > cb[0] - 60 * s && sx < cb[2] + 40 * s) return true;
      if (path.dist(x, z) < 1.8) return true;
      return false;
    };
    const fogTint = night ? (wx, wz, fc) => mixRGB(fc, [110, 72, 44], Math.exp(-((wx - XM) ** 2 + (wz - 16) ** 2) / 160) * 0.5) : null;
    const stone = hex(pal.stone);
    const litter = hex(pal.litter);
    const groundExtra = (wx, wz, c) => {
      const [bx0, bz0, bx1, bz1] = path.bbox;
      if (wx > bx0 && wx < bx1 && wz > bz0 && wz < bz1) {
        const d = path.dist(wx, wz);
        c = mixRGB(c, litter, sstep(1.0, 0.3, d) * 0.5);
        for (const st of path.stones) {
          const dx = wx - st.x;
          const dz = wz - st.z;
          if (dx * dx + dz * dz > 0.42) continue;
          const lx = dx * st.ca + dz * st.sa;
          const lz = -dx * st.sa + dz * st.ca;
          let q = Math.pow(Math.abs(lx) / st.rx, 2.4) + Math.pow(Math.abs(lz) / st.rz, 2.4);
          q += STONE_N.n2(wx * 9 + st.seed, wz * 9) * 0.14;
          if (q < 1) {
            const mott = STONE_N.fbm(wx * 4 + st.seed, wz * 4, 3);
            const k = 0.84 + 0.22 * (1 - q) + mott * 0.3;
            c = [stone[0] * k, stone[1] * k, stone[2] * k];
          } else if (q < 1.8) {
            c = mixRGB(c, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], ((1.8 - q) / 0.8) * 0.6);
          }
        }
      }
      // デッキまわりの陰
      const ddx = Math.max(DECK.x0 - wx, 0, wx - DECK.x1);
      const ddz = Math.max(DECK.z0 - wz, 0, wz - DECK.zs);
      const dd = Math.hypot(ddx, ddz);
      c = mixRGB(c, [c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], Math.exp(-dd / 0.6) * 0.75);
      if (night) {
        // ガラス面・側窓・行灯の光
        let L = 0;
        const vz = wz - CAB.z0;
        if (vz < 0) {
          const vx = wx - XM;
          const d2 = vx * vx + 9 + vz * vz;
          const dl = Math.sqrt(d2);
          L += (34 * (-vz / dl) * (3 / dl)) / (d2 + 6);
        }
        const ux = wx - CAB.x0;
        if (ux < 0) {
          const uz = wz - 20.9;
          const d2 = ux * ux + 3.6 + uz * uz;
          const dl = Math.sqrt(d2);
          L += (10 * (-ux / dl) * (1.9 / dl)) / (d2 + 2);
        }
        for (const [lx, lz] of lanterns) L += 0.85 / (1 + ((wx - lx) ** 2 + (wz - lz) ** 2) * 4.5);
        c = [c[0] + 255 * L * 0.5, c[1] + 168 * L * 0.5, c[2] + 92 * L * 0.5];
      }
      return c;
    };

    const bands = [
      { rz: [80, 160], n: 150, blur: 2.4 * s, firRatio: 0.9, seed: 11, mist: { y0: P.cy - 0.3 * H, y1: P.cy + 0.03 * H, peak: 0.75, color: pal.fog, a: night ? 0.55 : 0.75, wispy: 0.5 } },
      { rz: [50, 80], n: 80, blur: 1.6 * s, firRatio: 0.65, seed: 12, mist: { y0: P.cy - 0.22 * H, y1: P.cy + 0.04 * H, peak: 0.7, color: pal.fog, a: night ? 0.4 : 0.55, wispy: 0.6 } },
      { rz: [31, 50], n: 40, blur: 0.9 * s, firRatio: 0.35, seed: 13, mist: { y0: P.cy - 0.14 * H, y1: P.cy + 0.06 * H, peak: 0.6, color: pal.fog, a: night ? 0.28 : 0.38, wispy: 0.7 } },
      { rz: [8, 31], n: 18, blur: 0.4 * s, firRatio: 0.12, seed: 14, cb: [0.5, 0.62] },
    ];
    const res = forestBackdrop(ctx, P, pal, {
      seed: 3, avoid, bands, split: 27, treeOpts,
      sky: (c) => {
        if (night) stars(c, { seed: 77, count: 2600, maxY: P.cy - 0.05 * H });
        else glow(c, W * 0.14, -H * 0.1, W * 0.8, "#fff6df", 0.6, { k: 2.2 });
      },
      ground: (c, fogAmt) => forestFloor(c, P, pal, fogAmt, { dapple: night ? 0 : 0.7, extra: groundExtra, fogTint }),
      beforeNear: (c) => {
        if (night) {
          glow(c, cabCX, P.cy - 0.05 * H, W * 0.42, "#ff9d52", 0.16);
          glow(c, cabCX, P.cy, W * 0.2, "#ffb46a", 0.14);
        } else {
          godRays(c, { x: W * 0.12, y: -H * 0.08, angle: 0.42, count: 12, spread: 0.2, color: "#fff3d6", alpha: 0.28, seed: 5, blur: 30 * s, len: 1.4 });
        }
      },
    });

    // 下草：建物の陰になるものは先に描く
    const under = plantUnder(P, W, 190, 61, (x, z) => path.dist(x, z) < 0.75 || (x > DECK.x0 - 0.5 && x < DECK.x1 + 0.4 && z > DECK.z0 - 1.4 && z < DECK.zs + 0.5));
    const uWarm = (it) => {
      if (!night) return 0;
      let w = Math.exp(-((it.x - XM) ** 2 + (it.z - 11) ** 2) / 8) * 0.8;
      for (const [lx, lz] of lanterns) w = Math.max(w, Math.exp(-((it.x - lx) ** 2 + (it.z - lz) ** 2) / 1.6));
      return w;
    };
    const behind = [];
    const front = [];
    for (const it of under) (it.rz > rayEntry(P, it.sx, footprint) ? behind : front).push(it);
    behind.sort((a, b) => b.rz - a.rz);
    withLayer(ctx, (g) => {
      for (const it of behind) drawUnder(g, P, it, pal, res.fogAmt(it.rz), uWarm(it), night);
    });

    drawCabin(ctx, P, night, s);
    for (const [lx, lz] of lanterns) lantern(ctx, P, lx, lz, night);

    // 手前の木と下草を奥から順に
    const nearList = [...res.near.map((t) => ({ rz: t.rz, t })), ...front.map((it) => ({ rz: it.rz, it }))].sort((a, b) => b.rz - a.rz);
    withLayer(
      ctx,
      (g) => {
        for (const e of nearList) {
          if (e.t) drawTree(g, P, e.t, pal, res.fogAmt(e.rz), treeOpts(e.t));
          else drawUnder(g, P, e.it, pal, res.fogAmt(e.rz), uWarm(e.it), night);
        }
      },
      { blur: 0.4 * s },
    );
    // 地面近くの薄い霧
    fogLayer(ctx, { y0: P.cy - 0.03 * H, y1: P.cy + 0.09 * H, peak: 0.5, color: pal.fog, a: night ? 0.12 : 0.2, wispy: 0.8, seed: 41, fx: 4, fy: 30 });

    // 前景：大きな幹（ボケ）と手前のシダ
    withLayer(
      ctx,
      (g) => {
        const tc = night ? { lit: "#2a2622", mid: "#121010", shade: "#060505" } : { lit: "#6e5644", mid: "#3e3027", shade: "#1c1612" };
        barkTrunk(g, W * 0.035, H * 1.02, -H * 0.05, 250 * s, 210 * s, tc, 901, { lightX: night ? 1 : -1, flare: 0.1 });
        barkTrunk(g, W * 0.985, H * 1.02, -H * 0.05, 190 * s, 160 * s, tc, 902, { lightX: -1, flare: 0.1 });
      },
      { blur: 9 * s },
    );
    withLayer(
      ctx,
      (g) => {
        const cols = night ? { dark: "#030504", mid: "#0b120b", light: "#1d2a18" } : { dark: "#132013", mid: "#334a27", light: "#7e9a56" };
        fern(g, W * 0.1, H * 1.02, 300 * s, { seed: 501, ...cols, fronds: 11 });
        fern(g, W * 0.88, H * 1.03, 340 * s, { seed: 502, ...cols, fronds: 12 });
        fern(g, W * 0.27, H * 1.04, 220 * s, { seed: 503, ...cols, fronds: 9 });
      },
      { blur: 4 * s },
    );
    if (!night) fogLayer(ctx, { y0: 0, y1: H * 0.55, peak: 0.4, color: "#f4f1e6", a: 0.12, wispy: 0.7, seed: 8 });
    dof(ctx, H * 0.84, H, 5 * s);
    if (night) {
      bloom(ctx, { threshold: 0.55, strength: 0.75, radius: 16 * s, wide: 0.7 });
      finish(ctx, { grain: 3.6, vignette: 0.45, curve: 0.12, sat: 1.05, shadowTint: [-0.008, 0.0, 0.02], highTint: [0.024, 0.01, -0.012] });
    } else {
      bloom(ctx, { threshold: 0.82, strength: 0.32, radius: 18 * s, wide: 0.5 });
      finish(ctx, { grain: 3.0, vignette: 0.3, curve: 0.08, lift: 0.015, sat: 0.92, shadowTint: [-0.006, 0.004, 0.01], highTint: [0.02, 0.014, -0.004] });
    }
  }
  // 他のシーンファイルからも使えるように公開
  LP.forestKit = {
    fogLayer, fir, firPix, barkTrunk, fern, sasa, mossRock, plantBand, drawTree, forestBackdrop, forestFloor,
    toWorld, depthOf, rayEntry, lantern, godRays, PAL,
  };
  window.LP_SCENES["forest-day"] = (ctx, W, H) => forestHero(ctx, W, H, "day");
  window.LP_SCENES["forest-night"] = (ctx, W, H) => forestHero(ctx, W, H, "night");

  // ---------------------------------------------------------------- 湯気
  function steam(ctx, x, y, o) {
    const { seed = 1, count = 22, h = 300, drift = 80, r0 = 10, r1 = 70, color = "#d8deea", alpha = 0.16, blur = 8 } = o;
    const r = rng(seed);
    withLayer(
      ctx,
      (g) => {
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1);
          const px = x + drift * t * t + (r() - 0.5) * r1 * 0.6 * t;
          const py = y - h * t + (r() - 0.5) * r1 * 0.2;
          const rad = lerp(r0, r1, t) * (0.7 + r() * 0.6);
          const a = alpha * Math.sin(Math.PI * Math.min(1, t * 1.5 + 0.1)) * (1 - t * 0.5);
          g.fillStyle = rg(g, px, py, rad, [[0, color, a], [0.6, color, a * 0.5], [1, color, 0]]);
          g.beginPath();
          g.arc(px, py, rad, 0, TAU);
          g.fill();
        }
      },
      { blur },
    );
  }

  // ---------------------------------------------------------------- バレルサウナ（ブルーアワー）
  LP.forestKit.steam = steam;
  window.LP_SCENES.sauna = (ctx, W, H) => {
    const s = W / 2400;
    const pal = PAL.dusk;
    const P = camera({ f: W * 0.62, cx: W * 0.5, cy: H * 0.6, pos: [0, 1.3, 0], yaw: 0 });
    const th = -0.7;
    const d = [Math.sin(th), 0, Math.cos(th)];
    const u = [Math.cos(th), 0, -Math.sin(th)];
    const C0 = [0.7, 1.32, 6.6];
    const LEN = 3.2;
    const RAD = 1.08;
    const at = (t, a, rad = RAD) => [C0[0] + d[0] * t + Math.cos(a) * u[0] * rad, C0[1] + Math.sin(a) * rad, C0[2] + d[2] * t + Math.cos(a) * u[2] * rad];
    const glassC = at(0, 0, 0);
    const DY = 0.2;
    const deckRect = [-2.7, 5.0, 3.7, 10.5];
    const lamps = [[-3.15, 5.3], [4.15, 6.0]];
    const lights = [[glassC[0] + 0.6, glassC[2] - 0.9, 1.6], ...lamps.map(([x, z]) => [x, z, 0.6])];
    const avoid = (x, z, rz, sx) => {
      if (rz < 6) return true;
      if (x > -4.5 && x < 6 && z > 3.5 && z < 13) return true;
      if (rz < 30 && sx > W * 0.3 && sx < W * 0.72) return true;
      return false;
    };
    const bands = [
      { rz: [70, 150], n: 140, blur: 2.4 * s, firRatio: 0.9, seed: 21, mist: { y0: P.cy - 0.3 * H, y1: P.cy + 0.03 * H, peak: 0.75, color: pal.fog, a: 0.6, wispy: 0.5 } },
      { rz: [42, 70], n: 70, blur: 1.6 * s, firRatio: 0.7, seed: 22, mist: { y0: P.cy - 0.2 * H, y1: P.cy + 0.04 * H, peak: 0.7, color: pal.fog, a: 0.45, wispy: 0.6 } },
      { rz: [24, 42], n: 34, blur: 0.9 * s, firRatio: 0.4, seed: 23, mist: { y0: P.cy - 0.12 * H, y1: P.cy + 0.06 * H, peak: 0.6, color: pal.fog, a: 0.3, wispy: 0.7 } },
      { rz: [8, 24], n: 14, blur: 0.4 * s, firRatio: 0.2, seed: 24, cb: [0.48, 0.6] },
    ];
    const warmOf = (x, z) => Math.exp(-((x - glassC[0]) ** 2 + (z - glassC[2]) ** 2) / 120) * 0.45;
    const treeOpts = (t) => ({ lightX: t.sx < W * 0.5 ? 1 : -1, warm: warmOf(t.x, t.z), shade: 0.25 });
    const res = forestBackdrop(ctx, P, pal, {
      seed: 9, avoid, bands, split: 14, treeOpts,
      sky: (c) => {
        stars(c, { seed: 31, count: 900, maxY: P.cy - 0.22 * H, alpha: 0.6 });
        glow(c, W * 0.5, P.cy, W * 0.7, "#c9a7b0", 0.18, { sy: 0.4 });
      },
      ground: (c, fogAmt) => forestFloor(c, P, pal, fogAmt, {
        seed: 33,
        extra: (wx, wz, col) => {
          let L = 0;
          for (const [lx, lz, I] of lights) L += I / (1 + ((wx - lx) ** 2 + (wz - lz) ** 2) * (I > 1 ? 0.6 : 4.5));
          const ddx = Math.max(deckRect[0] - wx, 0, wx - deckRect[2]);
          const ddz = Math.max(deckRect[1] - wz, 0, wz - deckRect[3]);
          const ao = Math.exp(-Math.hypot(ddx, ddz) / 0.5) * 0.6;
          const c2 = [col[0] * (1 - ao), col[1] * (1 - ao), col[2] * (1 - ao)];
          return [c2[0] + 255 * L * 0.42, c2[1] + 160 * L * 0.42, c2[2] + 86 * L * 0.42];
        },
      }),
      beforeNear: (c) => {
        const [gx, gy] = P(glassC[0], glassC[1], glassC[2]);
        glow(c, gx, gy, W * 0.35, "#ff9d52", 0.14);
      },
    });
    const under = plantUnder(P, W, 200, 71, (x, z) => x > deckRect[0] - 0.4 && x < deckRect[2] + 0.4 && z > deckRect[1] - 0.6 && z < deckRect[3] + 0.4);
    const uWarm = (it) => {
      let w = Math.exp(-((it.x - glassC[0]) ** 2 + (it.z - (glassC[2] - 1.5)) ** 2) / 10) * 0.7;
      for (const [lx, lz] of lamps) w = Math.max(w, Math.exp(-((it.x - lx) ** 2 + (it.z - lz) ** 2) / 1.6));
      return w;
    };
    const behind = [];
    const front = [];
    for (const it of under) (it.rz > rayEntry(P, it.sx, deckRect) ? behind : front).push(it);
    behind.sort((a, b) => b.rz - a.rz);
    withLayer(ctx, (g) => {
      for (const it of behind) drawUnder(g, P, it, pal, res.fogAmt(it.rz), uWarm(it), true);
    });

    // ウッドデッキ（板目・扉からこぼれる光）
    const [x0d, z0d, x1d, z1d] = deckRect;
    const deck = fY(x0d, x1d, z0d, z1d, DY);
    const db = bounds(deck.map((p) => P(...p)));
    fill3(ctx, P, deck, lg(ctx, 0, db[1], 0, db[3], [[0, "#3a2618"], [0.55, "#6a452a"], [1, "#4a3020"]]));
    ctx.save();
    ctx.clip(path3(P, deck));
    const dr = rng(8);
    for (let x = x0d; x < x1d; x += 0.14) {
      line3(ctx, P, [x, DY, z0d], [x, DY, z1d], "rgba(20,11,6,0.5)", 1.1 * s);
      if (dr() < 0.5) {
        ctx.globalAlpha = 0.08;
        fill3(ctx, P, fY(x + 0.01, x + 0.13, z0d, z1d, DY), dr() < 0.5 ? "#000" : "#ffd9a8");
        ctx.globalAlpha = 1;
      }
    }
    const [lgx, lgy] = P(glassC[0] + 0.7, DY, glassC[2] - 1.0);
    glow(ctx, lgx, lgy, 4.2 * (P.f / glassC[2]), "#ffb066", 0.6, { sy: 0.32 });
    for (const [lx, lz] of lamps) {
      const [qx, qy] = P(Math.min(Math.max(lx, x0d), x1d), DY, lz);
      glow(ctx, qx, qy, 1.6 * (P.f / lz), "#ffa64a", 0.3, { sy: 0.3 });
    }
    ctx.restore();
    // 鼻先（行灯の光を受ける）
    const df = fZ(x0d, x1d, 0, DY, z0d);
    const dfb = bounds(df.map((p) => P(...p)));
    fill3(ctx, P, df, lg(ctx, dfb[0], 0, dfb[2], 0, [[0, "#5a3a22"], [0.45, "#2a1a10"], [0.8, "#3a2416"], [1, "#6a4428"]]));
    line3(ctx, P, [x0d, DY, z0d], [x1d, DY, z0d], "rgba(255,200,140,0.35)", 1.4 * s);
    fill3(ctx, P, fX(z0d, z1d, 0, DY, x0d), "#24170d");

    // 架台（樽をのせる木の受け）
    for (const t of [0.45, LEN - 0.45]) {
      const pts = [];
      for (let i = 0; i <= 12; i++) pts.push(at(t, -Math.PI / 2 - 0.75 + (i / 12) * 1.5, RAD + 0.02));
      const e0 = at(t, -Math.PI / 2 - 0.75, RAD + 0.02);
      const e1 = at(t, -Math.PI / 2 + 0.75, RAD + 0.02);
      const poly = [...pts, [e1[0], DY, e1[2]], [e0[0], DY, e0[2]]];
      fill3(ctx, P, poly, "#1e130b");
    }

    // バレル本体（板を 1 枚ずつ、空の映り込みと足元の暖かい反射）
    const cam = P.pos;
    const staves = 48;
    const L = [-0.25, 0.75, -0.6];
    const items = [];
    for (let i = 0; i < staves; i++) {
      const a0 = (i / staves) * TAU;
      const a1 = ((i + 1) / staves) * TAU;
      const am = (a0 + a1) / 2;
      const nrm = [Math.cos(am) * u[0], Math.sin(am), Math.cos(am) * u[2]];
      const mid = at(LEN / 2, am);
      const toCam = [cam[0] - mid[0], cam[1] - mid[1], cam[2] - mid[2]];
      if (nrm[0] * toCam[0] + nrm[1] * toCam[1] + nrm[2] * toCam[2] <= 0) continue;
      items.push({ a0, a1, nrm, depth: Math.hypot(...toCam) });
    }
    items.sort((p, q) => q.depth - p.depth);
    const sr = rng(5);
    for (const it of items) {
      const lam = Math.max(0, it.nrm[0] * L[0] + it.nrm[1] * L[1] + it.nrm[2] * L[2]);
      let col = mix("#1c120b", "#6e4a2c", 0.3 + 0.55 * lam);
      col = mixRGB(col, hex("#7d8bb8"), clamp(it.nrm[1]) * 0.28);
      col = mixRGB(col, hex("#c87a3e"), clamp(-it.nrm[1]) * 0.3);
      col = mixRGB(col, [0, 0, 0], sr() * 0.14);
      const pts = [at(0, it.a0), at(LEN, it.a0), at(LEN, it.a1), at(0, it.a1)];
      const [fx, fy] = P(...at(0, (it.a0 + it.a1) / 2));
      const [bx, by] = P(...at(LEN, (it.a0 + it.a1) / 2));
      fill3(ctx, P, pts, lg(ctx, fx, fy, bx, by, [[0, mix(col, "#ffb066", 0.18)], [0.25, col], [1, mixRGB(col, [0, 0, 0], 0.25)]]));
      line3(ctx, P, at(0, it.a0), at(LEN, it.a0), "rgba(12,7,3,0.55)", 1 * s);
    }
    for (const t of [0.35, LEN - 0.35]) {
      for (const it of items) {
        line3(ctx, P, at(t, it.a0, RAD + 0.012), at(t, it.a1, RAD + 0.012), "rgba(18,18,22,0.95)", 5 * s);
        if (it.nrm[1] > 0.2) line3(ctx, P, at(t + 0.03, it.a0, RAD + 0.014), at(t + 0.03, it.a1, RAD + 0.014), "rgba(150,165,200,0.25)", 1.2 * s);
      }
    }
    // 煙突と湯気
    const top = at(LEN - 0.6, Math.PI / 2, RAD);
    const [cx0, cy0] = P(...top);
    const [, cy1] = P(top[0], top[1] + 1.0, top[2]);
    const kc = P.f / depthOf(P, top[0], top[2]);
    ctx.fillStyle = lg(ctx, cx0 - 0.07 * kc, 0, cx0 + 0.07 * kc, 0, [[0, "#1a1a1c"], [0.6, "#5a5a60"], [1, "#151517"]]);
    ctx.fillRect(cx0 - 0.07 * kc, cy1, 0.14 * kc, cy0 - cy1);
    ctx.fillStyle = "#101012";
    ctx.fillRect(cx0 - 0.1 * kc, cy1 - 0.04 * kc, 0.2 * kc, 0.06 * kc);
    steam(ctx, cx0, cy1 - 0.1 * kc, { seed: 3, count: 26, h: 2.6 * kc, drift: 0.9 * kc, r0: 0.08 * kc, r1: 0.7 * kc, color: "#d9deea", alpha: 0.2, blur: 6 * s });

    // 正面（木の枠＋ガラス越しの灯り）
    const ring = [];
    const ringIn = [];
    for (let i = 0; i < 96; i++) {
      ring.push(at(0, (i / 96) * TAU, RAD * 0.998));
      ringIn.push(at(-0.012, (i / 96) * TAU, RAD * 0.86));
    }
    const rb = bounds(ring.map((p) => P(...p)));
    ctx.fillStyle = lg(ctx, rb[0], rb[1], rb[2], rb[3], [[0, "#a06a3c"], [0.5, "#7a4e2c"], [1, "#4a2e1a"]]);
    ctx.fill(path3(P, ring));
    const inner = path3(P, ringIn);
    const ib = bounds(ringIn.map((p) => P(...p)));
    const icx = (ib[0] + ib[2]) / 2;
    const icy = (ib[1] + ib[3]) / 2;
    ctx.save();
    ctx.clip(inner);
    ctx.fillStyle = rg(ctx, icx - (ib[2] - ib[0]) * 0.1, icy - (ib[3] - ib[1]) * 0.12, (ib[2] - ib[0]) * 0.75, [[0, "#ffe6bc"], [0.35, "#f6b468"], [0.75, "#b8642a"], [1, "#6a3416"]]);
    ctx.fillRect(ib[0], ib[1], ib[2] - ib[0], ib[3] - ib[1]);
    // ベンチ（2 段）とヒーター
    for (const [hy, a] of [[0.58, 0.6], [0.8, 0.75]]) {
      const yb = lerp(ib[1], ib[3], hy);
      ctx.fillStyle = lg(ctx, 0, yb - 6 * s, 0, yb + 26 * s, [[0, "#ffd9a0", a], [0.25, "#a85a26", a], [1, "#5a2a10", 0]]);
      ctx.fillRect(ib[0], yb - 6 * s, ib[2] - ib[0], 32 * s);
    }
    const hx0 = lerp(ib[0], ib[2], 0.2);
    const hy0 = lerp(ib[1], ib[3], 0.7);
    ctx.fillStyle = "rgba(40,24,14,0.85)";
    ctx.fillRect(hx0, hy0, (ib[2] - ib[0]) * 0.16, (ib[3] - ib[1]) * 0.22);
    glow(ctx, hx0 + (ib[2] - ib[0]) * 0.08, hy0, 60 * s, "#ff8a3a", 0.5);
    ctx.fillStyle = lg(ctx, ib[0], ib[1], ib[2], ib[3], [[0, "#ffffff", 0.1], [0.35, "#ffffff", 0], [1, "#ffffff", 0.05]]);
    ctx.fillRect(ib[0], ib[1], ib[2] - ib[0], ib[3] - ib[1]);
    ctx.restore();
    ctx.strokeStyle = "#2a1a0e";
    ctx.lineWidth = 4 * s;
    ctx.stroke(inner);
    line3(ctx, P, at(-0.02, Math.PI / 2, RAD * 0.86), at(-0.02, -Math.PI / 2, RAD * 0.86), "rgba(52,32,18,0.95)", 4 * s);
    const [hx, hy] = P(...at(-0.05, 0.0, RAD * 0.22));
    ctx.fillStyle = lg(ctx, hx - 4 * s, 0, hx + 4 * s, 0, [[0, "#3a2414"], [1, "#8a5a32"]]);
    ctx.fillRect(hx - 4 * s, hy - 45 * s, 8 * s, 90 * s);
    glow(ctx, icx, icy, 560 * s, "#ffab5c", 0.32);
    glow(ctx, icx, icy, 220 * s, "#ffd59a", 0.28);

    // ベンチとタオル（デッキの右）
    box(ctx, P, 2.2, 3.35, DY + 0.38, DY + 0.44, 7.6, 8.05, { top: "#6a4428", front: "#3a2414", left: "#2e1c10" });
    for (const lx of [2.3, 3.2]) box(ctx, P, lx, lx + 0.06, DY, DY + 0.38, 7.65, 8.0, { front: "#24160c", left: "#1a1008" });
    box(ctx, P, 2.5, 2.95, DY + 0.44, DY + 0.53, 7.68, 7.98, { top: "#e9e0d2", front: "#c8bca8", left: "#b0a48f" });
    for (const [lx, lz] of lamps) lantern(ctx, P, lx, lz, true);

    // 手前の木と下草
    const nearList = [...res.near.map((t) => ({ rz: t.rz, t })), ...front.map((it) => ({ rz: it.rz, it }))].sort((a, b) => b.rz - a.rz);
    withLayer(ctx, (g) => {
      for (const e of nearList) {
        if (e.t) drawTree(g, P, e.t, pal, res.fogAmt(e.rz), treeOpts(e.t));
        else drawUnder(g, P, e.it, pal, res.fogAmt(e.rz), uWarm(e.it), true);
      }
    }, { blur: 0.4 * s });
    fogLayer(ctx, { y0: P.cy - 0.02 * H, y1: P.cy + 0.08 * H, peak: 0.5, color: pal.fog, a: 0.14, wispy: 0.8, seed: 44, fx: 4, fy: 30 });
    withLayer(ctx, (g) => {
      barkTrunk(g, W * 0.03, H * 1.02, -H * 0.05, 230 * s, 200 * s, { lit: "#2a2630", mid: "#121117", shade: "#060508" }, 903, { lightX: 1, flare: 0.1 });
    }, { blur: 9 * s });
    withLayer(ctx, (g) => {
      const cols = { dark: "#030405", mid: "#0c1214", light: "#1e2a2c" };
      fern(g, W * 0.12, H * 1.02, 300 * s, { seed: 601, ...cols, fronds: 11 });
      fern(g, W * 0.9, H * 1.03, 320 * s, { seed: 602, ...cols, fronds: 12 });
    }, { blur: 4 * s });
    dof(ctx, H * 0.86, H, 5 * s);
    bloom(ctx, { threshold: 0.55, strength: 0.7, radius: 16 * s, wide: 0.6 });
    finish(ctx, { grain: 3.6, vignette: 0.42, curve: 0.12, sat: 1.04, shadowTint: [-0.008, 0.0, 0.02], highTint: [0.024, 0.01, -0.012] });
  };
})();
