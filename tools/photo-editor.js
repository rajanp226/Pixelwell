/* Photo Editor: adjust, filter, crop, rotate, straighten, fix perspective, draw, shapes, text,
 * image layers and frames, with undo and redo.
 * The edit is kept as data (a document of settings plus a list of objects in image coordinates),
 * and one renderer draws both the live preview and the full-resolution export. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const PREVIEW_MAX = 1600;
  const TAU = Math.PI * 2;
  const ID = 'photo-editor';

  /* ================================================================== *
   * Settings schema
   * ================================================================== */
  const ADJ_GROUPS = [
    ['Light', [['exposure', 'Exposure'], ['brightness', 'Brightness'], ['contrast', 'Contrast'], ['highlights', 'Highlights'],
      ['shadows', 'Shadows'], ['whites', 'Whites'], ['blacks', 'Blacks']]],
    ['Colour', [['saturation', 'Saturation'], ['vibrance', 'Vibrance'], ['temperature', 'Temperature'], ['tint', 'Tint']]],
    ['Detail', [['clarity', 'Clarity'], ['sharpness', 'Sharpness']]],
    ['Effects', [['vignette', 'Vignette'], ['grain', 'Grain']]],
  ];
  const ADJ_POSITIVE = { sharpness: 1, grain: 1 };
  const ADJ_KEYS = ADJ_GROUPS.reduce((a, g) => a.concat(g[1].map((x) => x[0])), []);

  /* Looks: mono, sepia, sat, con (contrast), bri, gamma/lift/gain per channel, fade (lifted blacks),
   * sh / hi (split toning offsets for shadows and highlights). All original. */
  const LOOKS = [
    { id: 'none', name: 'Original' },
    { id: 'golden', name: 'Golden', sat: 1.08, con: 1.08, gain: [1.06, 1.0, 0.86], lift: [0.03, 0.01, 0], fade: 0.02 },
    { id: 'harbor', name: 'Harbor', sat: 0.95, con: 1.12, sh: [-0.05, 0.02, 0.06], hi: [0.05, 0.02, -0.04] },
    { id: 'fern', name: 'Fern', sat: 0.85, con: 1.04, gain: [0.95, 1.03, 0.93], lift: [0.02, 0.04, 0.02], fade: 0.04 },
    { id: 'velvet', name: 'Velvet', sat: 1.25, con: 1.18, gain: [1.03, 0.97, 1.03], gamma: [1, 0.96, 1] },
    { id: 'chalk', name: 'Chalk', sat: 0.7, con: 0.86, fade: 0.12, bri: 1.04 },
    { id: 'ember', name: 'Ember', sat: 1.15, con: 1.2, gain: [1.1, 0.98, 0.82], sh: [0.04, -0.01, -0.03] },
    { id: 'frost', name: 'Frost', sat: 0.8, con: 0.96, bri: 1.06, gain: [0.92, 0.99, 1.08], lift: [0, 0.02, 0.05] },
    { id: 'noir', name: 'Noir', mono: true, con: 1.35, gamma: [0.94, 0.94, 0.94] },
    { id: 'silver', name: 'Silver', mono: true, con: 0.92, fade: 0.08, bri: 1.03 },
    { id: 'umber', name: 'Umber', sepia: 0.9, con: 1.05, fade: 0.04 },
    { id: 'dusk', name: 'Dusk', sat: 0.95, con: 1.06, sh: [0.04, -0.03, 0.08], hi: [0.06, 0.01, 0.02] },
    { id: 'pop', name: 'Pop', sat: 1.45, con: 1.15 },
    { id: 'glacier', name: 'Glacier', sat: 0.9, con: 1.1, gain: [0.88, 1.0, 1.1], sh: [-0.03, 0, 0.05] },
    { id: 'retro', name: 'Retro', sat: 0.85, con: 0.95, fade: 0.1, sh: [-0.02, 0.04, 0.02], hi: [0.06, 0.04, -0.06] },
    { id: 'bloom', name: 'Bloom', sat: 0.9, con: 0.88, bri: 1.08, fade: 0.06, hi: [0.03, 0, 0.03] },
    { id: 'mono', name: 'Mono', mono: true },
  ];
  const LOOK_MAP = {}; LOOKS.forEach((l) => { LOOK_MAP[l.id] = l; });

  const BLENDS = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'],
    ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'], ['hard-light', 'Hard light'],
    ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'],
    ['color', 'Colour'], ['luminosity', 'Luminosity']];
  const ASPECTS = [['free', 'Free'], ['original', 'Original'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:4', '3:4'], ['3:2', '3:2'], ['2:3', '2:3'],
    ['16:9', '16:9'], ['9:16', '9:16'], ['4:5', '4:5'], ['5:4', '5:4']];
  const FRAME_PRESETS = [
    { label: 'None', v: { border: 0, radius: 0, padding: 0, shadow: 0 } },
    { label: 'Thin white', v: { border: 1.5, borderColor: '#ffffff', radius: 0, padding: 0, shadow: 0 } },
    { label: 'Gallery mat', v: { border: 0.4, borderColor: '#2a2622', radius: 0, padding: 8, bg: '#f6f2ea', transparent: false, shadow: 0 } },
    { label: 'Rounded', v: { border: 0, radius: 12, padding: 0, shadow: 0 } },
    { label: 'Card', v: { border: 0, radius: 6, padding: 7, bg: '#ece6dc', transparent: false, shadow: 60 } },
    { label: 'Dark mat', v: { border: 0.6, borderColor: '#ffffff', radius: 0, padding: 7, bg: '#1d1b19', transparent: false, shadow: 0 } },
    { label: 'Floating', v: { border: 0, radius: 3, padding: 8, bg: '#ffffff', transparent: false, shadow: 75 } },
  ];
  const SWATCHES = ['#ffffff', '#111111', '#e8453c', '#f2a33a', '#ffe14d', '#3fae6a', '#2f7fd8', '#8a4fd6', '#ff6fa8'];

  function newDoc() {
    const adj = {}; ADJ_KEYS.forEach((k) => { adj[k] = 0; });
    return {
      adj, levels: null,
      filter: { id: 'none', amount: 100 },
      geo: { rot: 0, flipH: false, flipV: false, straighten: 0, keyV: 0, keyH: 0, crop: { x: 0, y: 0, w: 1, h: 1 } },
      objects: [],
      frame: { border: 0, borderColor: '#ffffff', radius: 0, padding: 0, bg: '#f4efe6', transparent: false, shadow: 0 },
      nextId: 1,
    };
  }

  /* ================================================================== *
   * Geometry
   * ================================================================== */
  function workDims(doc, env) { return doc.geo.rot % 180 ? [env.H0, env.W0] : [env.W0, env.H0]; }

  /** Zoom that makes an image rotated by th fully cover its own W x H frame (no empty corners). */
  function coverScale(th, W, H) {
    const a = Math.abs(th); if (!a) return 1;
    const c = Math.cos(a), s = Math.sin(a);
    return Math.max(c + (H / W) * s, c + (W / H) * s) * (1 + 3 / Math.max(1, Math.min(W, H)));
  }
  /** Source quad (TL, TR, BR, BL) for the keystone sliders. It always lies inside the image, so nothing goes empty. */
  function keystoneQuad(kv, kh, W, H) {
    const q = [0, 0, W, 0, W, H, 0, H];
    const dv = Math.abs(kv) / 100 * 0.3 * W, dh = Math.abs(kh) / 100 * 0.3 * H;
    if (kv > 0) { q[0] += dv; q[2] -= dv; } else if (kv < 0) { q[6] += dv; q[4] -= dv; }
    if (kh > 0) { q[3] += dh; q[5] -= dh; } else if (kh < 0) { q[1] += dh; q[7] -= dh; }
    return q;
  }
  /** Projective map from the unit square to a quad (Heckbert). */
  function sq2quad(q) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) return { a: x1 - x0, b: x3 - x0, c: x0, d: y1 - y0, e: y3 - y0, f: y0, g: 0, h: 0 };
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den;
    return { a: x1 - x0 + g * x1, b: x3 - x0 + hh * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + hh * y3, f: y0, g, h: hh };
  }

  /** Draw the rotated / flipped source into ctx, filling a SW x SH work frame. */
  function orientDraw(ctx, img, g, SW, SH) {
    ctx.translate(SW / 2, SH / 2);
    ctx.rotate(g.rot * Math.PI / 180);
    ctx.scale(g.flipH ? -1 : 1, g.flipV ? -1 : 1);
    const dw = g.rot % 180 ? SH : SW, dh = g.rot % 180 ? SW : SH;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  }

  /** Geometry stage: orientation, perspective and straighten, cut to the region reg (all in scaled work pixels). */
  function geometry(img, g, SW, SH, reg, fast, cache) {
    const c = PW.createCanvas(reg.w, reg.h), x = PW.ctx2d(c);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const th = g.straighten * Math.PI / 180, k = coverScale(th, SW, SH);
    if (!g.keyV && !g.keyH) {
      x.translate(-reg.x, -reg.y);
      if (th) { x.translate(SW / 2, SH / 2); x.rotate(th); x.scale(k, k); x.translate(-SW / 2, -SH / 2); }
      orientDraw(x, img, g, SW, SH);
      return c;
    }
    // Perspective: a true per-pixel projective warp with bilinear sampling (straighten folded in).
    const oKey = [g.rot, g.flipH, g.flipV, SW, SH, img.width, img.height].join();
    let sd = cache && cache.orientKey === oKey ? cache.orient : null;
    if (!sd) {
      const o = PW.createCanvas(SW, SH), ox = PW.ctx2d(o);
      ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'high';
      orientDraw(ox, img, g, SW, SH);
      sd = PW.getData(o).data;
      if (cache) { cache.orientKey = oKey; cache.orient = sd; }
    }
    // While a slider is moving, the warp runs at half resolution and is scaled up; the final pass is exact.
    const f = fast ? 2 : 1, ow = Math.ceil(reg.w / f), oh = Math.ceil(reg.h / f);
    const out = PW.newImageData(ow, oh), od = out.data;
    const M = sq2quad(keystoneQuad(g.keyV, g.keyH, SW, SH));
    const cs = Math.cos(-th) / k, sn = Math.sin(-th) / k, hx = SW / 2, hy = SH / 2, maxX = SW - 1, maxY = SH - 1;
    let j = 0;
    for (let y = 0; y < oh; y++) {
      const Y = reg.y + (y + 0.5) * f - hy;
      for (let xx = 0; xx < ow; xx++, j += 4) {
        const X = reg.x + (xx + 0.5) * f - hx;
        const u = (hx + X * cs - Y * sn) / SW, v = (hy + X * sn + Y * cs) / SH;
        const den = M.g * u + M.h * v + 1;
        let fx = (M.a * u + M.b * v + M.c) / den - 0.5, fy = (M.d * u + M.e * v + M.f) / den - 0.5;
        fx = fx < 0 ? 0 : fx > maxX ? maxX : fx; fy = fy < 0 ? 0 : fy > maxY ? maxY : fy;
        const x0 = fx | 0, y0 = fy | 0, x1 = x0 < maxX ? x0 + 1 : x0, y1 = y0 < maxY ? y0 + 1 : y0, ax = fx - x0, ay = fy - y0;
        const i00 = (y0 * SW + x0) * 4, i10 = (y0 * SW + x1) * 4, i01 = (y1 * SW + x0) * 4, i11 = (y1 * SW + x1) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const t = sd[i00 + ch] + (sd[i10 + ch] - sd[i00 + ch]) * ax, b = sd[i01 + ch] + (sd[i11 + ch] - sd[i01 + ch]) * ax;
          od[j + ch] = t + (b - t) * ay;
        }
      }
    }
    if (f === 1) { x.putImageData(out, 0, 0); return c; }
    x.drawImage(PW.putData(out), 0, 0, ow * f, oh * f);
    return c;
  }

  /** Map a work-space point through a 90 degree turn or a flip (keeps objects attached to the picture). */
  function pointMap(op, W, H) {
    if (op === 'cw') return (x, y) => [H - y, x];
    if (op === 'ccw') return (x, y) => [y, W - x];
    if (op === 'h') return (x, y) => [W - x, y];
    return (x, y) => [x, H - y];
  }

  /* ================================================================== *
   * Tone, colour, looks, detail, effects
   * ================================================================== */
  function bell(x, c, w) { const u = (x - c) / w; return Math.exp(-u * u); }
  function smooth(x) { return x * x * (3 - 2 * x); }

  function toneLUTs(a, lv) {
    const t = a.temperature / 100, ti = a.tint / 100;
    const gains = [1 + 0.16 * t + 0.05 * ti, 1 + 0.01 * t - 0.11 * ti, 1 - 0.18 * t + 0.05 * ti];
    const ex = Math.pow(2, (a.exposure / 100) * 2);
    const bg = Math.pow(2, (-a.brightness / 100) * 0.9);
    const luts = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    for (let i = 0; i < 256; i++) {
      let x = i / 255;
      if (lv) x = Math.pow(clamp((x - lv.lo) / Math.max(1e-3, lv.hi - lv.lo), 0, 1), lv.gamma);
      if (ex !== 1) x = Math.pow(Math.min(1, Math.pow(x, 2.2) * ex), 1 / 2.2);
      if (a.contrast > 0) { const k = (a.contrast / 100) * 1.5; x = clamp(x + (smooth(x) - x) * k, 0, 1); }
      else if (a.contrast < 0) x = 0.5 + (x - 0.5) * (1 + (a.contrast / 100) * 0.85);
      if (bg !== 1) x = Math.pow(clamp(x, 0, 1), bg);
      if (a.highlights) x += (a.highlights / 100) * 0.25 * bell(x, 0.8, 0.25);
      if (a.shadows) x += (a.shadows / 100) * 0.25 * bell(x, 0.2, 0.25);
      x = clamp(x, 0, 1);
      if (a.whites) x += (a.whites / 100) * 0.25 * x * x * x;
      if (a.blacks) { const r = 1 - x; x += (a.blacks / 100) * 0.2 * r * r * r; }
      x = clamp(x, 0, 1);
      for (let c = 0; c < 3; c++) luts[c][i] = x * gains[c] * 255;
    }
    return luts;
  }

  function compileLook(L) {
    if (!L || L.id === 'none') return null;
    const luts = [0, 1, 2].map((c) => {
      const lut = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        let x = i / 255;
        if (L.con) x = 0.5 + (x - 0.5) * L.con;
        if (L.bri) x *= L.bri;
        x = clamp(x, 0, 1);
        if (L.gamma) x = Math.pow(x, L.gamma[c]);
        const lift = L.lift ? L.lift[c] : 0, gain = L.gain ? L.gain[c] : 1;
        x = lift + x * (gain - lift);
        if (L.fade) x = L.fade + x * (1 - L.fade);
        lut[i] = clamp(x, 0, 1) * 255;
      }
      return lut;
    });
    return { L, luts };
  }

  function isNeutral(doc) {
    if (doc.levels || (doc.filter.id !== 'none' && doc.filter.amount > 0)) return false;
    for (const k of ADJ_KEYS) if (doc.adj[k]) return false;
    return true;
  }

  function boxSizes(sigma) {
    const n = 3, wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    const out = []; for (let i = 0; i < n; i++) out.push(i < m ? wl : wu);
    return out;
  }
  function boxPass(src, dst, w, h, r, horiz) {
    const iarr = 1 / (r + r + 1), outer = horiz ? h : w, len = horiz ? w : h, step = horiz ? 1 : w;
    for (let o = 0; o < outer; o++) {
      const base = horiz ? o * w : o; let acc = 0;
      for (let k = -r - 1; k < r; k++) acc += src[base + clamp(k, 0, len - 1) * step];
      for (let k = 0; k < len; k++) {
        acc += src[base + Math.min(k + r, len - 1) * step] - src[base + Math.max(k - r - 1, 0) * step];
        dst[base + k * step] = acc * iarr;
      }
    }
  }
  /** Gaussian blur of one float channel (three box passes). */
  function blur1(src, w, h, sigma) {
    const a = Float32Array.from(src), b = new Float32Array(a.length);
    for (const bx of boxSizes(Math.max(0.8, sigma))) { const r = (bx - 1) >> 1; if (!r) continue; boxPass(a, b, w, h, r, true); boxPass(b, a, w, h, r, false); }
    return a;
  }
  function hash2(x, y) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  /**
   * Apply every adjustment and the look to a canvas. s is the render scale (for radius-based effects),
   * so the preview and the full-size export look the same.
   */
  function adjustCanvas(src, doc, s) {
    if (isNeutral(doc)) return src;
    const a = doc.adj, img = PW.getData(src), d = img.data, w = img.width, hh = img.height;
    const [lr, lg, lb] = toneLUTs(a, doc.levels);
    const look = compileLook(LOOK_MAP[doc.filter.id]), amt = doc.filter.amount / 100;
    const sat = a.saturation / 100, vib = a.vibrance / 100;
    const L = look && look.L, ll = look && look.luts;
    // Pass 1: tone, colour, look
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      let r = lr[d[i]], g = lg[d[i + 1]], b = lb[d[i + 2]];
      if (sat || vib) {
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        let f = 1 + sat;
        if (vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), cur = (mx - mn) / 255; f += vib * (vib > 0 ? (1 - cur) * 1.2 : 1); }
        if (f < 0) f = 0;
        r = y + (r - y) * f; g = y + (g - y) * f; b = y + (b - y) * f;
      }
      if (look && amt > 0) {
        let fr = r, fg = g, fb = b;
        if (L.mono) { const y = 0.25 * fr + 0.65 * fg + 0.1 * fb; fr = fg = fb = y; }
        if (L.sepia) {
          const sr = 0.393 * fr + 0.769 * fg + 0.189 * fb, sg = 0.349 * fr + 0.686 * fg + 0.168 * fb, sb = 0.272 * fr + 0.534 * fg + 0.131 * fb;
          fr += (sr - fr) * L.sepia; fg += (sg - fg) * L.sepia; fb += (sb - fb) * L.sepia;
        }
        if (L.sat && L.sat !== 1) { const y = 0.2126 * fr + 0.7152 * fg + 0.0722 * fb; fr = y + (fr - y) * L.sat; fg = y + (fg - y) * L.sat; fb = y + (fb - y) * L.sat; }
        fr = ll[0][fr < 0 ? 0 : fr > 255 ? 255 : (fr + 0.5) | 0];
        fg = ll[1][fg < 0 ? 0 : fg > 255 ? 255 : (fg + 0.5) | 0];
        fb = ll[2][fb < 0 ? 0 : fb > 255 ? 255 : (fb + 0.5) | 0];
        if (L.sh || L.hi) {
          const y = (0.2126 * fr + 0.7152 * fg + 0.0722 * fb) / 255, ws = (1 - y) * (1 - y) * 255, wh = y * y * 255;
          const sh = L.sh || [0, 0, 0], hi = L.hi || [0, 0, 0];
          fr += sh[0] * ws + hi[0] * wh; fg += sh[1] * ws + hi[1] * wh; fb += sh[2] * ws + hi[2] * wh;
        }
        r += (fr - r) * amt; g += (fg - g) * amt; b += (fb - b) * amt;
      }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    // Pass 2: clarity (large-radius local contrast) and sharpness (small-radius unsharp mask), on luminance
    if (a.clarity || a.sharpness) {
      const n = w * hh, Y = new Float32Array(n), delta = new Float32Array(n);
      for (let p = 0, i = 0; p < n; p++, i += 4) Y[p] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      if (a.clarity) {
        const B = blur1(Y, w, hh, Math.max(1, Math.min(w, hh) * 0.02)), k = (a.clarity / 100) * (a.clarity > 0 ? 0.9 : 0.5);
        for (let p = 0; p < n; p++) { const m = 2 * Y[p] / 255 - 1; delta[p] += (Y[p] - B[p]) * k * (1 - 0.7 * m * m); }
      }
      if (a.sharpness) {
        const B = blur1(Y, w, hh, Math.max(0.8, 1.1 * s)), k = (a.sharpness / 100) * 1.8;
        for (let p = 0; p < n; p++) delta[p] += (Y[p] - B[p]) * k;
      }
      for (let p = 0, i = 0; p < n; p++, i += 4) { const dl = delta[p]; if (dl) { d[i] += dl; d[i + 1] += dl; d[i + 2] += dl; } }
    }
    // Pass 3: vignette (fitted to the frame) and film grain
    if (a.vignette || a.grain) {
      const v = a.vignette / 100, gr = a.grain / 100, cx = w / 2, cy = hh / 2;
      const cell = Math.max(1, Math.round(Math.max(1, Math.min(w, hh) / s / 1500) * s));
      for (let y = 0; y < hh; y++) {
        const dy = (y + 0.5 - cy) / cy, dy2 = dy * dy;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4; if (d[i + 3] === 0) continue;
          let r = d[i], g = d[i + 1], b = d[i + 2];
          if (v) {
            const dx = (x + 0.5 - cx) / cx, dist = Math.sqrt((dx * dx + dy2) / 2);
            let f = clamp((dist - 0.3) / 0.75, 0, 1); f = smooth(f);
            if (v > 0) { const m = 1 - v * 0.82 * f; r *= m; g *= m; b *= m; }
            else { const m = -v * 0.75 * f; r += (255 - r) * m; g += (255 - g) * m; b += (255 - b) * m; }
          }
          if (gr) {
            const gx = (x / cell) | 0, gy = (y / cell) | 0;
            const nz = hash2(gx, gy) + hash2(gx + 7919, gy + 104729) - 1;
            const y2 = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, amp = gr * 46 * (0.35 + 0.65 * (1 - Math.abs(2 * y2 - 1)));
            r += nz * amp; g += nz * amp; b += nz * amp;
          }
          d[i] = r; d[i + 1] = g; d[i + 2] = b;
        }
      }
    }
    return PW.putData(img);
  }

  /** Simple auto levels from the luminance histogram: black point, white point and a midtone gamma. */
  function autoLevels(canvas) {
    const d = PW.getData(canvas).data, hist = new Uint32Array(256); let n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 8) continue; hist[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++; n++; }
    if (!n) return null;
    const pick = (p) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= p * n) return i; } return 255; };
    const lo = pick(0.005) / 255, hi = Math.max(lo + 0.05, pick(0.995) / 255);
    let mean = 0; for (let i = 0; i < 256; i++) mean += hist[i] * clamp((i / 255 - lo) / (hi - lo), 0, 1);
    mean /= n;
    const gamma = mean > 0.02 && mean < 0.98 ? clamp(Math.log(0.47) / Math.log(mean), 0.6, 1.6) : 1;
    return { lo: +lo.toFixed(4), hi: +hi.toFixed(4), gamma: +gamma.toFixed(3) };
  }

  /* ================================================================== *
   * Objects
   * ================================================================== */
  const MC = { ctx: null };
  function mctx() { if (!MC.ctx) MC.ctx = PW.ctx2d(PW.createCanvas(4, 4)); return MC.ctx; }
  function fontStr(o, size) { return (o.italic ? 'italic ' : '') + (o.weight || 400) + ' ' + (size || o.size) + 'px "' + o.font + '", sans-serif'; }
  function textMetrics(o) {
    const x = mctx(); x.font = fontStr(o);
    const lines = String(o.text == null ? '' : o.text).split('\n');
    const widths = lines.map((l) => x.measureText(l).width);
    return { lines, widths, w: Math.max(o.size * 0.4, ...widths), lh: o.size * 1.25, h: lines.length * o.size * 1.25 };
  }
  function bbox(o) {
    if (o.type === 'line' || o.type === 'arrow') return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
    if (o.type === 'text') { const m = textMetrics(o); return { x: o.x, y: o.y, w: m.w, h: m.h }; }
    return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
  function hexA(hex, a) { const c = PW.hexToRgb(hex || '#000000'); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; }
  function objName(o) {
    if (o.type === 'text') { const t = String(o.text || '').replace(/\s+/g, ' ').trim(); return t ? (t.length > 22 ? t.slice(0, 21) + '…' : t) : 'Empty text'; }
    return o.name || { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow', image: 'Image', draw: 'Drawing' }[o.type] || o.type;
  }
  const OBJ_ICON = { rect: 'square', ellipse: 'circle', line: 'minus', arrow: 'move-up-right', text: 'type', image: 'image', draw: 'brush' };

  function smoothPath(ctx, pts) {
    ctx.beginPath();
    const n = pts.length / 2;
    ctx.moveTo(pts[0], pts[1]);
    if (n === 1) { ctx.lineTo(pts[0] + 0.01, pts[1]); return; }
    for (let i = 1; i < n - 1; i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1], nx = pts[i * 2 + 2], ny = pts[i * 2 + 3];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(pts[n * 2 - 2], pts[n * 2 - 1]);
  }

  /** Render the drawing layer (brush, highlighter, eraser strokes) into its own canvas. */
  function renderDrawLayer(o, W, H, s, ox, oy) {
    const layer = PW.createCanvas(W, H), lx = PW.ctx2d(layer);
    for (const st of o.strokes || []) {
      if (!st.pts || !st.pts.length) continue;
      const hard = clamp((st.hardness == null ? 100 : st.hardness) / 100, 0, 1), blurPx = st.size * s * (1 - hard) * 0.3;
      const soft = blurPx >= 0.5, er = st.tool === 'eraser', alpha = clamp((st.opacity == null ? 100 : st.opacity) / 100, 0, 1);
      const style = (c) => {
        c.lineCap = st.tool === 'hl' ? 'square' : 'round'; c.lineJoin = 'round';
        c.strokeStyle = er ? '#000' : st.color; c.lineWidth = st.size * (soft ? 0.4 + 0.6 * hard : 1);
      };
      const direct = !soft && alpha >= 1;
      if (direct) {
        lx.save(); lx.globalCompositeOperation = er ? 'destination-out' : st.tool === 'hl' ? 'multiply' : 'source-over';
        lx.setTransform(s, 0, 0, s, -ox, -oy); style(lx); smoothPath(lx, st.pts); lx.stroke(); lx.restore();
        continue;
      }
      // Stroke bounds in output pixels, so the temporary canvas stays small.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < st.pts.length; i += 2) { x0 = Math.min(x0, st.pts[i]); x1 = Math.max(x1, st.pts[i]); y0 = Math.min(y0, st.pts[i + 1]); y1 = Math.max(y1, st.pts[i + 1]); }
      const pad = st.size * s + blurPx * 2 + 4;
      const bx = Math.max(0, Math.floor(x0 * s - ox - pad)), by = Math.max(0, Math.floor(y0 * s - oy - pad));
      const bw = Math.min(W, Math.ceil(x1 * s - ox + pad)) - bx, bh = Math.min(H, Math.ceil(y1 * s - oy + pad)) - by;
      if (bw <= 0 || bh <= 0) continue;
      const tmp = PW.createCanvas(bw, bh), tx = PW.ctx2d(tmp);
      style(tx);
      if (soft) {
        const off = bw + bh + 200;
        tx.shadowColor = er ? '#000' : st.color; tx.shadowBlur = blurPx; tx.shadowOffsetX = off;
        tx.setTransform(s, 0, 0, s, -ox - bx - off, -oy - by);
      } else tx.setTransform(s, 0, 0, s, -ox - bx, -oy - by);
      smoothPath(tx, st.pts); tx.stroke();
      lx.save(); lx.globalAlpha = alpha; lx.globalCompositeOperation = er ? 'destination-out' : st.tool === 'hl' ? 'multiply' : 'source-over';
      lx.drawImage(tmp, bx, by); lx.restore();
    }
    return layer;
  }

  function drawText(ctx, o, s) {
    const m = textMetrics(o);
    ctx.font = fontStr(o);
    ctx.textBaseline = 'middle';
    ctx.textAlign = o.align || 'left';
    if (o.bg) {
      const pad = o.size * 0.3;
      ctx.fillStyle = hexA(o.bgColor, (o.bgOpacity == null ? 100 : o.bgOpacity) / 100);
      PW.roundRect(ctx, o.x - pad, o.y - pad * 0.6, m.w + pad * 2, m.h + pad * 1.2, o.size * 0.22); ctx.fill();
    }
    const ax = o.align === 'center' ? o.x + m.w / 2 : o.align === 'right' ? o.x + m.w : o.x;
    const shadow = (on) => {
      if (on && o.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = o.size * 0.14 * s; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = o.size * 0.05 * s; }
      else { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    };
    m.lines.forEach((line, i) => {
      const ly = o.y + i * m.lh + m.lh / 2;
      const ow = o.outline ? o.size * (o.outlineWidth || 8) / 100 * 2 : 0;
      if (ow > 0) {
        shadow(true); ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = ow; ctx.strokeStyle = o.outlineColor || '#000';
        ctx.strokeText(line, ax, ly); shadow(false);
      } else shadow(true);
      ctx.fillStyle = o.color; ctx.fillText(line, ax, ly);
      shadow(false);
    });
  }

  function drawArrowHead(ctx, x1, y1, x2, y2, L) {
    const a = Math.atan2(y2 - y1, x2 - x1), w = L * 0.55;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(a) * L - Math.sin(a) * w, y2 - Math.sin(a) * L + Math.cos(a) * w);
    ctx.lineTo(x2 - Math.cos(a) * L * 0.78, y2 - Math.sin(a) * L * 0.78);
    ctx.lineTo(x2 - Math.cos(a) * L + Math.sin(a) * w, y2 - Math.sin(a) * L - Math.cos(a) * w);
    ctx.closePath(); ctx.fill();
  }

  function drawShape(ctx, o, env, s) {
    const sw = o.strokeWidth || 0;
    const dash = (c) => { if (o.dashed && sw) c.setLineDash([sw * 2.6, sw * 1.8]); else c.setLineDash([]); };
    if (o.type === 'rect' || o.type === 'ellipse') {
      ctx.beginPath();
      if (o.type === 'rect') { const r = Math.min(o.radius || 0, o.w / 2, o.h / 2); if (r > 0) PW.roundRect(ctx, o.x, o.y, o.w, o.h, r); else ctx.rect(o.x, o.y, o.w, o.h); }
      else ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, Math.max(0.1, o.w / 2), Math.max(0.1, o.h / 2), 0, 0, TAU);
      if (o.fill) { ctx.fillStyle = o.fillColor; ctx.fill(); }
      if (sw > 0) { ctx.lineWidth = sw; ctx.strokeStyle = o.stroke; ctx.lineJoin = o.radius ? 'round' : 'miter'; dash(ctx); ctx.stroke(); }
    } else if (o.type === 'line' || o.type === 'arrow') {
      const w = Math.max(0.5, sw);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = w; ctx.strokeStyle = o.stroke; ctx.fillStyle = o.stroke; dash(ctx);
      let x1 = o.x1, y1 = o.y1, x2 = o.x2, y2 = o.y2;
      const len = Math.hypot(x2 - x1, y2 - y1) || 1, L = Math.min(Math.max(w * 3.4, 8), len * 0.6), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      if (o.type === 'arrow') { x2 -= ux * L * 0.7; y2 -= uy * L * 0.7; if (o.both) { x1 += ux * L * 0.7; y1 += uy * L * 0.7; } }
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (o.type === 'arrow') { ctx.setLineDash([]); drawArrowHead(ctx, o.x1, o.y1, o.x2, o.y2, L); if (o.both) drawArrowHead(ctx, o.x2, o.y2, o.x1, o.y1, L); }
    } else if (o.type === 'text') {
      drawText(ctx, o, s);
    } else if (o.type === 'image') {
      const im = env.images.get(o.img); if (!im) return;
      const pick = im.prev && o.w * s <= im.prev.width * 1.05 ? im.prev : im.full;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(pick, o.x, o.y, o.w, o.h);
    }
  }

  /** Draw every object onto ctx (canvas covers work region starting at ox, oy in scaled pixels). */
  function drawObjects(ctx, env, doc, s, ox, oy) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    let tmp = null;
    for (const o of doc.objects) {
      if (o.hidden) continue;
      const alpha = clamp((o.opacity == null ? 100 : o.opacity) / 100, 0, 1);
      if (alpha <= 0) continue;
      const blend = o.blend && o.blend !== 'normal' ? o.blend : 'source-over';
      if (o.type === 'draw') {
        if (!o.strokes || !o.strokes.length) continue;
        const layer = renderDrawLayer(o, W, H, s, ox, oy);
        ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = blend; ctx.drawImage(layer, 0, 0); ctx.restore();
        continue;
      }
      // Shapes and text with parts that overlap are flattened first, so opacity looks even.
      const isolate = alpha < 1 && o.type !== 'image' && o.type !== 'line';
      if (isolate) {
        if (!tmp) tmp = PW.createCanvas(W, H);
        const tx = PW.ctx2d(tmp); tx.setTransform(1, 0, 0, 1, 0, 0); tx.clearRect(0, 0, W, H);
        tx.save(); tx.setTransform(s, 0, 0, s, -ox, -oy); drawShape(tx, o, env, s); tx.restore();
        ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = blend; ctx.drawImage(tmp, 0, 0); ctx.restore();
      } else {
        ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = blend;
        ctx.setTransform(s, 0, 0, s, -ox, -oy); drawShape(ctx, o, env, s); ctx.restore();
      }
    }
  }

  /* ================================================================== *
   * Frame
   * ================================================================== */
  function frameSizes(f, w, hh) {
    const m = Math.min(w, hh);
    return { b: Math.round((f.border / 100) * m), p: Math.round((f.padding / 100) * m), r: (f.radius / 100) * (m / 2), m };
  }
  function applyFrame(res, f) {
    if (!f.border && !f.radius && !f.padding && !f.shadow) return;
    const img = res.canvas, w = img.width, hh = img.height, z = frameSizes(f, w, hh);
    const W2 = w + 2 * (z.b + z.p), H2 = hh + 2 * (z.b + z.p);
    const c = PW.createCanvas(W2, H2), x = PW.ctx2d(c);
    if (z.p > 0 && !f.transparent) { x.fillStyle = f.bg; x.fillRect(0, 0, W2, H2); }
    let photo = img;
    if (z.r > 0) {
      photo = PW.createCanvas(w, hh); const px = PW.ctx2d(photo);
      PW.roundRect(px, 0, 0, w, hh, z.r); px.clip(); px.drawImage(img, 0, 0);
    }
    const shadow = () => {
      if (f.shadow > 0) {
        const k = f.shadow / 100;
        x.shadowColor = 'rgba(20,16,12,' + (0.18 + 0.32 * k).toFixed(3) + ')'; x.shadowBlur = z.m * 0.05 * k; x.shadowOffsetY = z.m * 0.018 * k;
      }
    };
    x.save();
    if (z.b > 0) {
      shadow(); x.fillStyle = f.borderColor;
      PW.roundRect(x, z.p, z.p, w + 2 * z.b, hh + 2 * z.b, z.r > 0 ? z.r + z.b : 0); x.fill();
      x.restore(); x.save();
    } else shadow();
    x.drawImage(photo, z.p + z.b, z.p + z.b);
    x.restore();
    res.canvas = c; res.ox = z.p + z.b; res.oy = z.p + z.b;
  }

  /* ================================================================== *
   * The renderer (shared by preview, thumbnails and export)
   * ================================================================== */
  function cropPx(c, SW, SH) {
    const x = clamp(Math.round(c.x * SW), 0, SW - 1), y = clamp(Math.round(c.y * SH), 0, SH - 1);
    return { x, y, w: clamp(Math.round(c.w * SW), 1, SW - x), h: clamp(Math.round(c.h * SH), 1, SH - y) };
  }
  /**
   * renderDoc(env, doc, { scale, full, crop, frame, objects, cache }) ->
   *   { canvas, s, rx, ry, ox, oy, SW, SH }  (rx, ry: region origin in scaled work pixels; ox, oy: frame offset)
   */
  function renderDoc(env, doc, o) {
    const [W, H] = workDims(doc, env), s = o.scale;
    const SW = Math.max(1, Math.round(W * s)), SH = Math.max(1, Math.round(H * s));
    const reg = o.crop === false ? { x: 0, y: 0, w: SW, h: SH } : cropPx(doc.geo.crop, SW, SH);
    const useFull = o.full || s > env.ps + 1e-9;
    const img = useFull ? env.src.canvas : env.prev;
    const g = doc.geo;
    let base;
    if (o.cache) {
      const fast = !!(o.fast && (g.keyV || g.keyH));
      const geoKey = JSON.stringify([g.rot, g.flipH, g.flipV, g.straighten, g.keyV, g.keyH, SW, SH, reg, useFull, fast]);
      if (env.cache.geoKey !== geoKey) { env.cache.geo = geometry(img, g, SW, SH, reg, fast, env.cache); env.cache.geoKey = geoKey; env.cache.adjKey = null; }
      const adjKey = geoKey + JSON.stringify([doc.adj, doc.levels, doc.filter]);
      if (env.cache.adjKey !== adjKey) { env.cache.adj = adjustCanvas(env.cache.geo, doc, s); env.cache.adjKey = adjKey; }
      base = env.cache.adj;
    } else base = adjustCanvas(geometry(img, g, SW, SH, reg), doc, s);
    const out = PW.createCanvas(reg.w, reg.h), ctx = PW.ctx2d(out);
    ctx.drawImage(base, 0, 0);
    if (o.objects !== false && doc.objects.length) drawObjects(ctx, env, doc, s, reg.x, reg.y);
    const res = { canvas: out, s, rx: reg.x, ry: reg.y, ox: 0, oy: 0, SW, SH };
    if (o.frame !== false) applyFrame(res, doc.frame);
    return res;
  }

  /* ================================================================== *
   * Styles
   * ================================================================== */
  PW.addStyle(ID, `
    .pe-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .pe-tabs { display: flex; gap: 3px; padding: 4px; background: var(--paper-2); border: 1px solid var(--line); border-radius: 14px; overflow-x: auto; scrollbar-width: none; max-width: 100%; }
    .pe-tabs::-webkit-scrollbar { display: none; }
    .pe-tab { display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px; border: 0; border-radius: 10px; background: transparent; color: var(--ink-2); font: inherit; font-size: 13px; font-weight: 550; cursor: pointer; white-space: nowrap; transition: background .2s var(--ease), color .2s, box-shadow .2s; }
    .pe-tab:hover { color: var(--ink); }
    .pe-tab.on { background: #fff; color: var(--ink); box-shadow: var(--sh-1), 0 0 0 1px var(--line); }
    .pe-tab.on .pw-icon { color: var(--persimmon); }
    .pe-acts { display: flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
    .pe-acts .icon-btn:disabled { opacity: .32; cursor: default; }
    .pe-acts .sep { width: 1px; height: 20px; background: var(--line); margin: 0 3px; }
    .pe-acts .icon-btn.on { background: var(--ink); color: var(--paper); }
    .pe-ix { position: absolute; inset: 0; touch-action: none; }
    .pe-ix.draw { cursor: none; } .pe-ix.create { cursor: crosshair; } .pe-ix.texting { cursor: text; } .pe-ix.over { cursor: move; } .pe-ix.dragging { cursor: grabbing; }
    .pe-sel { position: absolute; border: 1.5px solid var(--persimmon); box-shadow: 0 0 0 1px rgba(255,255,255,.75); pointer-events: none !important; border-radius: 2px; }
    .pe-sel .ov-handle { pointer-events: auto; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 4px; }
    .pe-pt { pointer-events: auto; position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px var(--persimmon), var(--sh-2); cursor: move; touch-action: none; }
    .pe-brush { position: absolute; border-radius: 50%; border: 1.5px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.5), inset 0 0 0 1px rgba(0,0,0,.25); transform: translate(-50%, -50%); pointer-events: none !important; }
    .pe-stage.comparing .stage-overlay { visibility: hidden; }
    .pe-looks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .pe-look { display: flex; flex-direction: column; gap: 5px; padding: 4px 4px 6px; border: 1px solid var(--line); border-radius: 12px; background: #fff; cursor: pointer; font: inherit; font-size: 12px; font-weight: 550; color: var(--ink-2); transition: border-color .2s, transform .2s var(--spring), box-shadow .2s; }
    .pe-look canvas { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; background: var(--paper-2); display: block; }
    .pe-look:hover { transform: translateY(-1px); border-color: var(--line-2); }
    .pe-look.on { border-color: var(--ink); box-shadow: 0 0 0 1.5px var(--ink); color: var(--ink); }
    .pe-iconrow { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
    .pe-iconrow .btn { justify-content: center; padding: 8px 4px; }
    .pe-btnrow { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
    .pe-btnrow .btn { justify-content: center; }
    .pe-layers { display: flex; flex-direction: column; gap: 4px; }
    .pe-layer { display: flex; align-items: center; gap: 8px; padding: 5px 5px 5px 6px; border: 1px solid var(--line); border-radius: 10px; background: #fff; cursor: pointer; font-size: 13px; transition: border-color .15s; }
    .pe-layer:hover { border-color: var(--line-2); }
    .pe-layer.on { border-color: var(--persimmon); box-shadow: 0 0 0 1px var(--persimmon); }
    .pe-layer.off .pe-lname { opacity: .45; }
    .pe-layer .pe-lname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pe-layer .icon-btn { width: 26px; height: 26px; border-radius: 7px; }
    .pe-layer.base { cursor: default; background: var(--paper-2); }
    .pe-lthumb { width: 30px; height: 30px; border-radius: 7px; display: grid; place-items: center; background: var(--paper-2); color: var(--ink-2); flex: none; overflow: hidden; }
    .pe-lthumb canvas { width: 100%; height: 100%; object-fit: cover; }
    .pe-dims { font-family: var(--mono); font-size: 12px; color: var(--muted); margin: 2px 0 10px; }
    .pe-autoline { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; }
  `);

  /* ================================================================== *
   * The tool
   * ================================================================== */
  const TABS = [
    ['adjust', 'Adjust', 'sliders-horizontal'], ['filters', 'Filters', 'sparkles'], ['crop', 'Crop & rotate', 'crop'],
    ['draw', 'Draw', 'brush'], ['shapes', 'Shapes', 'shapes'], ['text', 'Text', 'type'], ['layers', 'Layers', 'layers'], ['frame', 'Frame', 'frame'],
  ];

  function defaultPrefs() {
    return {
      draw: { tool: 'brush', brush: { color: '#e8453c', opacity: 100, hardness: 85 }, hl: { color: '#ffe14d', opacity: 45, hardness: 100 }, eraser: { opacity: 100, hardness: 85 } },
      shape: { tool: 'rect', stroke: '#e8453c', fill: false, fillColor: '#ffe14d', dashed: false, both: false, opacity: 100, radius: 0 },
      text: { font: 'Instrument Sans', weight: 700, italic: false, color: '#ffffff', align: 'left', outline: false, outlineWidth: 8, outlineColor: '#111111', shadow: true, bg: false, bgColor: '#111111', bgOpacity: 70 },
      aspect: 'free',
    };
  }
  function mergePrefs(a, b) {
    for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') mergePrefs(a[k], b[k]); else if (k in a) a[k] = b[k]; }
    return a;
  }

  PW.define(ID, {
    mount(root) {
      let env = null, doc = newDoc(), sel = null, tab = 'adjust';
      let hist = [], hIdx = -1, lastKey = null, lastT = 0, version = 0;
      let view = null, disp = null, stage = null, panelHost = null, bar = null, dimsEl = null;
      let ix = null, selEl = null, brushEl = null, cropBox = null, comparing = false, drag = null, hoverHandle = false;
      let undoBtn = null, redoBtn = null, tabBtns = {}, fullCache = null, lookThumbs = null, thumbTimer = 0;
      const loadedFonts = new Set();
      const prefs = mergePrefs(defaultPrefs(), PW.store.get('prefs:' + ID, {}));
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:' + ID, {}), { size: 1 });
      if (![0.5, 1, 2].includes(ex.size)) ex.size = 1;
      const savePrefs = PW.debounce(() => { PW.store.set('prefs:' + ID, prefs); PW.store.set('export:' + ID, { format: ex.format, quality: ex.quality }); }, 500);

      const sh = PW.shell(root, {
        title: 'Drop a photo to edit', icon: 'wand-sparkles',
        hint: 'JPG, PNG, WebP, AVIF, GIF, SVG and more. Edits stay on this device, and export is at full resolution.',
        wide: true, panelTitle: 'Edit',
        onReady: build,
        onLoad: (items) => start(items[0]),
        onReset: () => { env = null; sel = null; cropBox = null; },
      });

      /* ---------------- sizes relative to the photo ---------------- */
      const minSide = () => { const [W, H] = workDims(doc, env); return Math.min(W, H); };
      const cropMin = () => { const [W, H] = workDims(doc, env); return Math.min(W * doc.geo.crop.w, H * doc.geo.crop.h); };
      const sizeFor = (k) => Math.max(1, Math.round(minSide() * k));

      /* ---------------- history ---------------- */
      function snapshot() { return JSON.stringify(doc); }
      function resetHistory() { hist = [snapshot()]; hIdx = 0; lastKey = null; syncUndo(); }
      function commit(key) {
        const snap = snapshot(), now = Date.now();
        if (snap === hist[hIdx]) return;
        if (key && key === lastKey && now - lastT < 1500 && hIdx > 0 && hIdx === hist.length - 1) hist[hIdx] = snap;
        else { hist.length = hIdx + 1; hist.push(snap); hIdx++; if (hist.length > 150) { hist.shift(); hIdx--; } }
        lastKey = key || null; lastT = now; syncUndo();
      }
      function restore(i) {
        if (i < 0 || i >= hist.length) return;
        hIdx = i; doc = JSON.parse(hist[i]); lastKey = null;
        if (sel && !findObj(sel)) sel = null;
        version++; fullCache = null; syncUndo(); buildPanel(); schedule(); estimateSoon(); resetCropBox();
      }
      const undo = () => restore(hIdx - 1), redo = () => restore(hIdx + 1);
      function syncUndo() { if (undoBtn) { undoBtn.disabled = hIdx <= 0; redoBtn.disabled = hIdx >= hist.length - 1; } }

      /** Something in doc changed: repaint, record, refresh export estimate. */
      function changed(key, opts) {
        version++; fullCache = null;
        if (!opts || opts.commit !== false) commit(key);
        schedule(); estimateSoon();
        if (opts && opts.panel) buildPanel();
        else if (tab === 'layers') refreshLayerList();
      }
      const estimateSoon = PW.debounce(() => {
        if (!bar || !env) return;
        if (env.W0 * env.H0 * ex.size * ex.size <= 9e6) bar.estimate();
      }, 900);

      /* ---------------- objects ---------------- */
      const findObj = (id) => doc.objects.find((o) => o.id === id) || null;
      const selected = () => (sel ? findObj(sel) : null);
      function addObject(o, select) {
        o.id = 'o' + doc.nextId++;
        if (o.opacity == null) o.opacity = 100;
        if (!o.blend) o.blend = 'normal';
        doc.objects.push(o);
        if (select !== false) sel = o.id;
        if (o.type === 'text' && o.font) ensureFont(o);
        return o;
      }
      function deleteSelected() {
        const o = selected(); if (!o) return;
        doc.objects = doc.objects.filter((x) => x.id !== o.id); sel = null;
        changed('delete', { panel: true });
      }
      function duplicateSelected() {
        const o = selected(); if (!o || o.type === 'draw') return;
        const c = JSON.parse(JSON.stringify(o)), d = sizeFor(0.03);
        if ('x1' in c) { c.x1 += d; c.y1 += d; c.x2 += d; c.y2 += d; } else { c.x += d; c.y += d; }
        addObject(c); changed('dup', { panel: true });
      }
      function ensureDrawLayer() {
        let o = doc.objects.find((x) => x.type === 'draw');
        if (!o) o = addObject({ type: 'draw', strokes: [] }, false);
        return o;
      }
      function ensureFont(o) {
        const f = fontStr(o, 48);
        if (loadedFonts.has(f)) return;
        loadedFonts.add(f);
        PW.fontsReady(f).then(() => { MC.ctx = null; fullCache = null; schedule(); });
      }
      async function fontsForExport() {
        for (const o of doc.objects) if (o.type === 'text') await PW.fontsReady(fontStr(o, 48));
      }

      async function addImageLayer(src) {
        const id = 'img' + (env.images.size + 1) + '-' + Date.now().toString(36);
        const full = src.canvas, f = PW.fit(full.width, full.height, PREVIEW_MAX, PREVIEW_MAX);
        env.images.set(id, { full, prev: f.scale < 1 ? PW.cloneCanvas(full, f.width, f.height) : null });
        const [W, H] = workDims(doc, env), c = doc.geo.crop;
        const cw = W * c.w, ch = H * c.h, k = Math.min((cw * 0.45) / full.width, (ch * 0.45) / full.height);
        const w = full.width * k, hh = full.height * k;
        addObject({ type: 'image', img: id, name: src.name || 'Image', x: W * c.x + (cw - w) / 2, y: H * c.y + (ch - hh) / 2, w, h: hh, opacity: 100, blend: 'normal' });
        changed('image', { panel: true });
      }
      async function pickImageLayer() {
        const files = await PW.ui.pickFiles({ accept: 'image/*' });
        if (!files.length) return;
        try { await addImageLayer(await PW.readImage(files[0])); } catch (e) { PW.toast(e.message || String(e), 'error'); }
      }

      /* ---------------- geometry ops ---------------- */
      function transformAll(op) {
        const [W, H] = workDims(doc, env), f = pointMap(op, W, H), turn = op === 'cw' || op === 'ccw';
        for (const o of doc.objects) {
          if (o.type === 'draw') { for (const st of o.strokes) for (let i = 0; i < st.pts.length; i += 2) { const p = f(st.pts[i], st.pts[i + 1]); st.pts[i] = p[0]; st.pts[i + 1] = p[1]; } }
          else if ('x1' in o) { const a = f(o.x1, o.y1), b = f(o.x2, o.y2); o.x1 = a[0]; o.y1 = a[1]; o.x2 = b[0]; o.y2 = b[1]; }
          else {
            const bb = bbox(o), c = f(bb.x + bb.w / 2, bb.y + bb.h / 2);
            let w = bb.w, hh = bb.h;
            if (turn && (o.type === 'rect' || o.type === 'ellipse')) { o.w = hh; o.h = w; w = o.w; hh = o.h; }
            o.x = c[0] - w / 2; o.y = c[1] - hh / 2;
          }
        }
        const g = doc.geo, r = g.crop;
        if (op === 'cw') { g.crop = { x: 1 - (r.y + r.h), y: r.x, w: r.h, h: r.w }; const kv = g.keyV; g.keyV = -g.keyH; g.keyH = kv; g.rot = (g.rot + 90) % 360; }
        else if (op === 'ccw') { g.crop = { x: r.y, y: 1 - (r.x + r.w), w: r.h, h: r.w }; const kv = g.keyV; g.keyV = g.keyH; g.keyH = -kv; g.rot = (g.rot + 270) % 360; }
        else if (op === 'h') { g.crop = { x: 1 - r.x - r.w, y: r.y, w: r.w, h: r.h }; g.flipH = !g.flipH; g.rot = (360 - g.rot) % 360; g.straighten = -g.straighten; g.keyH = -g.keyH; }
        else { g.crop = { x: r.x, y: 1 - r.y - r.h, w: r.w, h: r.h }; g.flipV = !g.flipV; g.rot = (360 - g.rot) % 360; g.straighten = -g.straighten; g.keyV = -g.keyV; }
        if (turn && /^\d+:\d+$/.test(prefs.aspect)) { const [a, b] = prefs.aspect.split(':'); const inv = b + ':' + a; prefs.aspect = ASPECTS.some((x) => x[0] === inv) ? inv : 'free'; }
        changed(null, { panel: tab === 'crop' });
        paint(); resetCropBox();
      }
      const rotate = (dir) => transformAll(dir > 0 ? 'cw' : 'ccw');
      const flip = (axis) => transformAll(axis === 'v' ? 'v' : 'h');
      function aspectValue() {
        const a = prefs.aspect;
        if (a === 'free') return 0;
        if (a === 'original') { const [W, H] = workDims(doc, env); return W / H; }
        const [p, q] = a.split(':').map(Number); return p / q;
      }

      /* ---------------- preview ---------------- */
      function previewScale() {
        const [W, H] = workDims(doc, env), c = doc.geo.crop, crop = tab !== 'crop';
        return Math.min(1, PREVIEW_MAX / Math.max(crop ? W * c.w : W, crop ? H * c.h : H));
      }
      function paint() {
        if (!env || !stage) return;
        let src;
        if (comparing) {
          src = { canvas: env.prev };
          view = null;
        } else {
          const cropMode = tab === 'crop';
          const fast = Date.now() < fastUntil;
          src = renderDoc(env, doc, { scale: previewScale(), full: false, crop: !cropMode, frame: !cropMode, objects: true, cache: true, fast });
          if (fast) refine();
        }
        const c = src.canvas, resized = disp.width !== c.width || disp.height !== c.height;
        if (resized) { disp.width = c.width; disp.height = c.height; }
        const x = PW.ctx2d(disp); x.clearRect(0, 0, disp.width, disp.height); x.drawImage(c, 0, 0);
        if (!comparing) view = { s: src.s, rx: src.rx, ry: src.ry, ox: src.ox, oy: src.oy, w: disp.width, h: disp.height };
        if (resized) stage.layout();
        stage.classList.toggle('comparing', comparing);
        caption();
        updateOverlay();
      }
      const schedule = PW.rafThrottle(paint);
      let fastUntil = 0;
      const refine = PW.debounce(() => { fastUntil = 0; paint(); }, 260);

      function caption() {
        if (!env) return;
        if (comparing) { stage.caption('Original · ' + env.W0 + ' × ' + env.H0); return; }
        const d = outputDims(1);
        stage.caption((tab === 'crop' ? 'Drag the corners to crop · ' : '') + 'Output ' + d.w + ' × ' + d.h + (hIdx > 0 ? ' · ' + hIdx + ' edit' + (hIdx === 1 ? '' : 's') : ''));
        if (dimsEl) { const e = outputDims(ex.size); dimsEl.textContent = 'Saves at ' + e.w + ' × ' + e.h + ' px'; }
      }
      function outputDims(k) {
        const [W, H] = workDims(doc, env), c = doc.geo.crop;
        const w = Math.max(1, Math.round(W * c.w)), hh = Math.max(1, Math.round(H * c.h)), f = doc.frame;
        let fw = w, fh = hh;
        if (f.border || f.padding) { const z = frameSizes(f, w, hh); fw += 2 * (z.b + z.p); fh += 2 * (z.b + z.p); }
        return { w: Math.round(fw * k), h: Math.round(fh * k) };
      }

      /* ---------------- coordinates ---------------- */
      function toWork(e) { const p = stage.toImage(e); return { x: (p.x - view.ox + view.rx) / view.s, y: (p.y - view.oy + view.ry) / view.s }; }
      function toPct(X, Y) { return { x: ((X * view.s - view.rx + view.ox) / view.w) * 100, y: ((Y * view.s - view.ry + view.oy) / view.h) * 100 }; }
      function screenScale() { const r = stage.inner.getBoundingClientRect(); return r.width && view ? r.width / view.w : 1; }
      const tolWork = (px) => px / ((view ? view.s : 1) * screenScale());

      function hitTest(p) {
        const tol = tolWork(7);
        for (let i = doc.objects.length - 1; i >= 0; i--) {
          const o = doc.objects[i];
          if (o.hidden || o.type === 'draw') continue;
          if (o.type === 'line' || o.type === 'arrow') {
            const dx = o.x2 - o.x1, dy = o.y2 - o.y1, L2 = dx * dx + dy * dy || 1;
            const t = clamp(((p.x - o.x1) * dx + (p.y - o.y1) * dy) / L2, 0, 1);
            if (Math.hypot(p.x - (o.x1 + t * dx), p.y - (o.y1 + t * dy)) <= Math.max(o.strokeWidth / 2, tol)) return o;
            continue;
          }
          const b = bbox(o), pad = o.type === 'text' ? tol + o.size * 0.3 : tol;
          if (p.x < b.x - pad || p.y < b.y - pad || p.x > b.x + b.w + pad || p.y > b.y + b.h + pad) continue;
          if (o.type === 'ellipse') {
            const rx = b.w / 2 + pad, ry = b.h / 2 + pad, u = (p.x - b.x - b.w / 2) / rx, v = (p.y - b.y - b.h / 2) / ry;
            if (u * u + v * v > 1) continue;
          }
          return o;
        }
        return null;
      }

      /* ---------------- overlay: selection, handles, brush, crop ---------------- */
      function updateOverlay() {
        if (!ix) return;
        const cropMode = tab === 'crop';
        ix.hidden = cropMode || comparing || !view;
        if (cropMode && !comparing) { if (!cropBox) makeCropBox(); else cropBox.set(cropRectPx()); }
        else if (cropBox) { cropBox.detach(); cropBox = null; }
        ix.className = 'pe-ix' + (tab === 'draw' ? ' draw' : (tab === 'shapes' && prefs.shape.tool !== 'select') ? ' create' : tab === 'text' ? ' texting' : '') + (drag && drag.mode === 'move' ? ' dragging' : '');
        PW.clear(selEl);
        const o = selected();
        selEl.hidden = !o || cropMode || comparing || !view || o.type === 'draw' || o.hidden;
        if (selEl.hidden) return;
        if (o.type === 'line' || o.type === 'arrow') {
          ['p1', 'p2'].forEach((k) => {
            const q = toPct(k === 'p1' ? o.x1 : o.x2, k === 'p1' ? o.y1 : o.y2);
            selEl.appendChild(h('span', { class: 'pe-pt', dataset: { h: k }, style: { left: q.x + '%', top: q.y + '%' } }));
          });
          return;
        }
        const b = bbox(o), a = toPct(b.x, b.y), z = toPct(b.x + b.w, b.y + b.h);
        const box = h('div', { class: 'pe-sel', style: { left: a.x + '%', top: a.y + '%', width: Math.max(0.2, z.x - a.x) + '%', height: Math.max(0.2, z.y - a.y) + '%' } });
        (o.type === 'text' ? ['nw', 'ne', 'se', 'sw'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']).forEach((k) => box.appendChild(h('span', { class: 'ov-handle', dataset: { h: k } })));
        selEl.appendChild(box);
      }
      function cropRectPx() { const c = doc.geo.crop; return { x: c.x * view.w, y: c.y * view.h, w: c.w * view.w, h: c.h * view.h }; }
      function cropLabel() {
        if (!cropBox) return;
        const lab = cropBox.el.querySelector('.ov-size'), [W, H] = workDims(doc, env), c = doc.geo.crop;
        if (lab) lab.textContent = Math.round(c.w * W) + ' × ' + Math.round(c.h * H);
      }
      function makeCropBox() {
        if (cropBox) cropBox.detach();
        if (!view || tab !== 'crop') { cropBox = null; return; }
        cropBox = PW.ui.cropBox(stage, cropRectPx(), {
          aspect: aspectValue(), min: 12,
          onChange: (r) => { doc.geo.crop = { x: r.x / view.w, y: r.y / view.h, w: r.w / view.w, h: r.h / view.h }; cropLabel(); caption(); },
          onEnd: () => changed('crop'),
        });
        cropLabel();
      }
      function resetCropBox() { if (tab === 'crop' && view) makeCropBox(); }

      /* ---------------- pointer interaction ---------------- */
      function onDown(e) {
        if (!view || e.button > 0) return;
        e.preventDefault();
        const p = toWork(e), handle = e.target.dataset && e.target.dataset.h;
        const o = selected();
        if (tab === 'draw') return startStroke(e, p);
        if (handle && o) return startDrag(e, { mode: 'resize', k: handle, p0: p, o0: JSON.parse(JSON.stringify(o)), bb0: bbox(o) });
        const hit = hitTest(p);
        if (hit) {
          if (sel !== hit.id) { sel = hit.id; onSelect(); }
          return startDrag(e, { mode: 'move', p0: p, o0: JSON.parse(JSON.stringify(hit)) });
        }
        if (tab === 'shapes' && prefs.shape.tool !== 'select') return startCreate(e, p);
        if (tab === 'text') { addText(p); return; }
        if (sel) { sel = null; onSelect(); }
      }
      function startDrag(e, d) {
        drag = d; drag.moved = false;
        const move = (ev) => onDragMove(ev), up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
          const dd = drag; drag = null;
          if (dd.end) dd.end(); else if (dd.moved) changed(dd.mode, { panel: dd.mode === 'resize' && tab === 'text' });
          updateOverlay();
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        updateOverlay();
      }
      function onDragMove(e) {
        if (!drag || !view) return;
        const p = toWork(e);
        if (drag.onMove) { drag.onMove(p, e); return; }
        const o = selected(); if (!o) return;
        const dx = p.x - drag.p0.x, dy = p.y - drag.p0.y, o0 = drag.o0;
        drag.moved = true;
        if (drag.mode === 'move') {
          if ('x1' in o) { o.x1 = o0.x1 + dx; o.y1 = o0.y1 + dy; o.x2 = o0.x2 + dx; o.y2 = o0.y2 + dy; }
          else { o.x = o0.x + dx; o.y = o0.y + dy; }
        } else if (drag.k === 'p1' || drag.k === 'p2') {
          const a = drag.k === 'p1' ? [o0.x2, o0.y2] : [o0.x1, o0.y1];
          const q = e.shiftKey ? snap45(a[0], a[1], p.x, p.y) : p;
          if (drag.k === 'p1') { o.x1 = q.x; o.y1 = q.y; } else { o.x2 = q.x; o.y2 = q.y; }
        } else if (o.type === 'text') {
          const b = drag.bb0, k = drag.k;
          const nw = Math.max(b.w * 0.05, k.includes('e') ? b.w + dx : b.w - dx), f = nw / b.w;
          o.size = clamp(o0.size * f, 4, 4000);
          const nb = bbox(o);
          o.x = k.includes('w') ? b.x + b.w - nb.w : b.x;
          o.y = k.includes('n') ? b.y + b.h - nb.h : b.y;
        } else {
          const b = drag.bb0, k = drag.k, min = tolWork(6);
          let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
          if (k.includes('w')) x1 = Math.min(b.x + dx, x2 - min);
          if (k.includes('e')) x2 = Math.max(b.x + b.w + dx, x1 + min);
          if (k.includes('n')) y1 = Math.min(b.y + dy, y2 - min);
          if (k.includes('s')) y2 = Math.max(b.y + b.h + dy, y1 + min);
          const lock = k.length === 2 && (o.type === 'image' ? !e.shiftKey : e.shiftKey);
          if (lock && b.w > 0 && b.h > 0) {
            const ratio = b.w / b.h; let w = x2 - x1, hh = y2 - y1;
            if (w / hh > ratio) hh = w / ratio; else w = hh * ratio;
            if (k.includes('w')) x1 = x2 - w; else x2 = x1 + w;
            if (k.includes('n')) y1 = y2 - hh; else y2 = y1 + hh;
          }
          o.x = x1; o.y = y1; o.w = x2 - x1; o.h = y2 - y1;
        }
        schedule();
      }
      function snap45(ax, ay, x, y) {
        const a = Math.round(Math.atan2(y - ay, x - ax) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(x - ax, y - ay);
        return { x: ax + Math.cos(a) * L, y: ay + Math.sin(a) * L };
      }
      function startCreate(e, p0) {
        const t = prefs.shape.tool, sw = shapeDefaults().strokeWidth;
        const base = { type: t, stroke: prefs.shape.stroke, strokeWidth: sw, opacity: prefs.shape.opacity, dashed: prefs.shape.dashed, blend: 'normal' };
        const o = t === 'line' || t === 'arrow'
          ? addObject(Object.assign(base, { x1: p0.x, y1: p0.y, x2: p0.x, y2: p0.y, both: prefs.shape.both }))
          : addObject(Object.assign(base, { x: p0.x, y: p0.y, w: 0, h: 0, fill: prefs.shape.fill, fillColor: prefs.shape.fillColor, radius: t === 'rect' ? shapeDefaults().radius : 0 }));
        startDrag(e, {
          mode: 'create', p0,
          onMove: (p, ev) => {
            if ('x1' in o) { const q = ev.shiftKey ? snap45(p0.x, p0.y, p.x, p.y) : p; o.x2 = q.x; o.y2 = q.y; }
            else {
              let w = p.x - p0.x, hh = p.y - p0.y;
              if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
              o.x = Math.min(p0.x, p0.x + w); o.y = Math.min(p0.y, p0.y + hh); o.w = Math.abs(w); o.h = Math.abs(hh);
            }
            schedule();
          },
          end: () => {
            const small = tolWork(4);
            if ('x1' in o ? Math.hypot(o.x2 - o.x1, o.y2 - o.y1) < small : o.w < small || o.h < small) {
              const d = cropMin() * 0.18;
              if ('x1' in o) { o.x1 = p0.x - d / 2; o.y1 = p0.y + d / 4; o.x2 = p0.x + d / 2; o.y2 = p0.y - d / 4; }
              else { o.w = d; o.h = d * (t === 'ellipse' ? 1 : 0.7); o.x = p0.x - o.w / 2; o.y = p0.y - o.h / 2; }
            }
            sel = o.id; changed('create', { panel: true });
          },
        });
        sel = o.id;
      }
      function startStroke(e, p) {
        const d = prefs.draw, tool = d.tool, t = d[tool];
        const layer = ensureDrawLayer();
        const st = { tool, color: t.color || '#000000', size: drawSize(), opacity: t.opacity, hardness: t.hardness, pts: [r1(p.x), r1(p.y)] };
        layer.strokes.push(st);
        schedule();
        const minD = tolWork(1.5);
        startDrag(e, {
          mode: 'draw', p0: p,
          onMove: (q, ev) => {
            const n = st.pts.length, lx = st.pts[n - 2], ly = st.pts[n - 1];
            if (ev.shiftKey && n >= 2) { st.pts.length = 2; st.pts.push(r1(q.x), r1(q.y)); }
            else if (Math.hypot(q.x - lx, q.y - ly) >= minD) st.pts.push(r1(q.x), r1(q.y));
            moveBrush(ev); schedule();
          },
          end: () => changed('draw', { panel: tab === 'layers' }),
        });
      }
      const r1 = (v) => Math.round(v * 10) / 10;
      function drawSize() { return prefs.draw.sizes && prefs.draw.sizes[prefs.draw.tool] || sizeFor(prefs.draw.tool === 'hl' ? 0.035 : 0.012); }
      function moveBrush(e) {
        if (!brushEl) return;
        if (tab !== 'draw' || !view || comparing) { brushEl.hidden = true; return; }
        const p = toWork(e), q = toPct(p.x, p.y), d = (drawSize() * view.s / view.w) * 100;
        Object.assign(brushEl.style, { left: q.x + '%', top: q.y + '%', width: d + '%', height: (drawSize() * view.s / view.h) * 100 + '%' });
        brushEl.hidden = false;
      }
      function onHover(e) {
        if (drag || !view) return;
        if (tab === 'draw') { moveBrush(e); return; }
        const over = !!hitTest(toWork(e));
        ix.classList.toggle('over', over);
      }
      function onDouble(e) {
        if (!view || tab === 'draw') return;
        const o = hitTest(toWork(e));
        if (o && o.type === 'text') {
          sel = o.id; setTab('text');
          setTimeout(() => { const ta = panelHost.querySelector('textarea'); if (ta) { ta.focus(); ta.select(); } }, 30);
        }
      }

      /* ---------------- keyboard ---------------- */
      function onKey(e) {
        if (!document.body.contains(root)) { document.removeEventListener('keydown', onKey); return; }
        if (!env || !stage) return;
        const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
        const texty = t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && /^(text|number|search|email|url)$/i.test(t.type)));
        const mod = e.ctrlKey || e.metaKey, k = String(e.key || '').toLowerCase();
        if (mod && k === 'z' && !texty) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (mod && k === 'y' && !texty) { e.preventDefault(); redo(); return; }
        if (typing) return;
        if (mod && k === 'd' && selected()) { e.preventDefault(); duplicateSelected(); return; }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); deleteSelected(); return; }
        if (e.key === 'Escape' && sel) { sel = null; onSelect(); return; }
        const o = selected();
        if (o && o.type !== 'draw' && /^Arrow/.test(e.key)) {
          e.preventDefault();
          const step = tolWork(e.shiftKey ? 10 : 1), dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          if ('x1' in o) { o.x1 += dx; o.x2 += dx; o.y1 += dy; o.y2 += dy; } else { o.x += dx; o.y += dy; }
          changed('nudge');
        }
      }
      document.addEventListener('keydown', onKey);

      /* ---------------- build UI ---------------- */
      function build(shell) {
        stage = shell.stage; stage.classList.add('pe-stage');
        disp = PW.createCanvas(2, 2);
        stage.show(disp);
        ix = h('div', { class: 'pe-ix' });
        selEl = h('div', { style: { position: 'absolute', inset: '0', pointerEvents: 'none' } });
        brushEl = h('div', { class: 'pe-brush', hidden: true });
        ix.addEventListener('pointerdown', onDown);
        ix.addEventListener('pointermove', onHover);
        ix.addEventListener('pointerleave', () => { if (!drag && brushEl) brushEl.hidden = true; });
        ix.addEventListener('dblclick', onDouble);
        selEl.addEventListener('pointerdown', (e) => { if (e.target.dataset && e.target.dataset.h) onDown(e); });
        stage.overlay.appendChild(ix); stage.overlay.appendChild(selEl); stage.overlay.appendChild(brushEl);
        selEl.style.pointerEvents = 'none';
        // tabs and actions above the stage
        const tabs = h('div', { class: 'pe-tabs', role: 'tablist' }, TABS.map(([id, label, icon]) => {
          const b = h('button', { type: 'button', class: 'pe-tab', role: 'tab', title: label, onClick: () => setTab(id) }, PW.icon(icon, 16), h('span', null, label));
          tabBtns[id] = b; return b;
        }));
        undoBtn = h('button', { type: 'button', class: 'icon-btn', title: 'Undo (Ctrl+Z)', onClick: undo }, PW.icon('undo-2', 17));
        redoBtn = h('button', { type: 'button', class: 'icon-btn', title: 'Redo (Shift+Ctrl+Z)', onClick: redo }, PW.icon('redo-2', 17));
        const cmp = h('button', { type: 'button', class: 'icon-btn', title: 'Hold to see the original' }, PW.icon('split', 17));
        const hold = (on) => { if (comparing === on || !env) return; comparing = on; cmp.classList.toggle('on', on); paint(); };
        cmp.addEventListener('pointerdown', (e) => { e.preventDefault(); hold(true); });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => cmp.addEventListener(ev, () => hold(false)));
        cmp.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } });
        cmp.addEventListener('keyup', () => hold(false));
        const resetAll = h('button', { type: 'button', class: 'icon-btn', title: 'Reset all edits', onClick: () => {
          const keep = doc.nextId; doc = newDoc(); doc.nextId = keep; sel = null; changed('reset', { panel: true }); paint(); resetCropBox();
        } }, PW.icon('refresh-ccw', 17));
        const acts = h('div', { class: 'pe-acts' }, undoBtn, redoBtn, h('span', { class: 'sep' }), cmp, resetAll);
        shell.main.insertBefore(h('div', { class: 'pe-top' }, tabs, acts), stage);
        // panel and export
        panelHost = h('div'); shell.panelBody.appendChild(panelHost);
        dimsEl = h('p', { class: 'pe-dims' });
        const sizePanel = PW.ui.panel([{ type: 'seg', key: 'size', label: 'Export size', options: [[0.5, '0.5×'], [1, '1×'], [2, '2×']] }], ex, () => { caption(); bar.estimate(); });
        bar = PW.ui.exportBar({
          state: ex, formats: ['png', 'jpeg', 'webp', 'avif'], format: ex.format, quality: true,
          getCanvas: () => exportCanvas(),
          filename: () => (env ? env.src.base : 'photo') + '-edited',
          onChange: () => savePrefs(),
        });
        shell.footer.appendChild(sizePanel); shell.footer.appendChild(dimsEl); shell.footer.appendChild(bar);
        setTab(tab);
      }

      async function exportCanvas() {
        if (!env) return null;
        const key = version + ':' + ex.size;
        if (fullCache && fullCache.key === key) return fullCache.canvas;
        const od = outputDims(ex.size);
        if (od.w * od.h > 120e6 || Math.max(od.w, od.h) > 16384) throw new Error('At ' + od.w + ' × ' + od.h + ' px this export is too large for the browser. Try a smaller export size.');
        stage && stage.busy(true);
        try {
          await fontsForExport();
          const r = renderDoc(env, doc, { scale: ex.size, full: true, crop: true, frame: true, objects: true });
          fullCache = { key, canvas: r.canvas };
          return r.canvas;
        } finally { stage && stage.busy(false); }
      }

      function start(src) {
        const f = PW.fit(src.width, src.height, PREVIEW_MAX, PREVIEW_MAX);
        env = { src, W0: src.width, H0: src.height, ps: f.scale, prev: f.scale < 1 ? PW.cloneCanvas(src.canvas, f.width, f.height) : src.canvas, images: new Map(), cache: {} };
        doc = newDoc(); sel = null; version++; fullCache = null; lookThumbs = null;
        prefs.draw.sizes = null; prefs.shape.strokeWidthPx = null; prefs.shape.radiusPx = 0;
        resetHistory();
        buildPanel();
        paint();
        resetCropBox();
        if (bar) bar.estimate();
      }

      function setTab(id) {
        tab = id;
        Object.keys(tabBtns).forEach((k) => { tabBtns[k].classList.toggle('on', k === id); tabBtns[k].setAttribute('aria-selected', k === id); });
        if (id === 'draw' && sel) sel = null;
        buildPanel();
        paint();
        if (brushEl && id !== 'draw') brushEl.hidden = true;
      }
      function onSelect() {
        const o = selected();
        if (o && tab !== 'layers' && tab !== 'draw') {
          const want = o.type === 'text' ? 'text' : (o.type === 'image' || o.type === 'draw') ? 'layers' : 'shapes';
          if (want !== tab && (tab === 'shapes' || tab === 'text')) { setTab(want); return; }
        }
        buildPanel(); updateOverlay();
      }

      /* ---------------- panels ---------------- */
      function buildPanel() {
        if (!panelHost) return;
        PW.clear(panelHost);
        if (!env) return;
        const fn = { adjust: panelAdjust, filters: panelFilters, crop: panelCrop, draw: panelDraw, shapes: panelShapes, text: panelText, layers: panelLayers, frame: panelFrame }[tab];
        panelHost.appendChild(fn());
      }
      const btn = (label, icon, onClick, cls, title) => h('button', { type: 'button', class: 'btn ' + (cls || 'btn-soft') + ' btn-sm', title: title || label, onClick }, icon ? PW.icon(icon, 16) : null, label ? h('span', null, label) : null);
      const signed = (v) => (v > 0 ? '+' : '') + Math.round(v);

      function panelAdjust() {
        const st = Object.assign({}, doc.adj);
        const schema = [
          { type: 'custom', render: () => h('div', { class: 'pe-btnrow' },
            btn('Auto', 'wand-sparkles', () => { const g = renderDoc(env, Object.assign({}, doc, { adj: newDoc().adj, levels: null, filter: { id: 'none', amount: 0 }, objects: [] }), { scale: Math.min(1, 600 / Math.max(env.W0, env.H0)), full: false, frame: false, objects: false }); doc.levels = autoLevels(g.canvas); changed('auto', { panel: true }); }, 'btn-soft', 'Auto levels: set the black point, white point and midtones'),
            btn('Reset', 'rotate-ccw', () => { doc.adj = newDoc().adj; doc.levels = null; changed('adj-reset', { panel: true }); })) },
        ];
        if (doc.levels) schema.push({ type: 'custom', render: () => h('div', { class: 'pe-autoline' }, h('span', { class: 'tag good' }, PW.icon('wand-sparkles', 13), 'Auto levels on'),
          h('button', { type: 'button', class: 'link-btn', onClick: () => { doc.levels = null; changed('auto-off', { panel: true }); } }, 'Turn off')) });
        ADJ_GROUPS.forEach(([g, items]) => {
          schema.push({ type: 'section', label: g });
          items.forEach(([k, l]) => schema.push({ type: 'slider', key: k, label: l, min: ADJ_POSITIVE[k] ? 0 : -100, max: 100, reset: 0, fmt: ADJ_POSITIVE[k] ? (v) => String(Math.round(v)) : signed }));
        });
        schema.push({ type: 'note', text: 'Double-click a slider to reset it.' });
        return PW.ui.panel(schema, st, (k) => { if (ADJ_KEYS.includes(k)) { doc.adj[k] = st[k]; changed('adj:' + k); } });
      }

      function panelFilters() {
        const st = { amount: doc.filter.amount };
        const grid = h('div', { class: 'pe-looks' });
        const cells = LOOKS.map((L) => {
          const cv = PW.createCanvas(4, 3);
          const b = h('button', { type: 'button', class: 'pe-look' + (doc.filter.id === L.id ? ' on' : ''), title: L.name, onClick: () => {
            doc.filter.id = L.id; if (L.id !== 'none' && !doc.filter.amount) doc.filter.amount = 100;
            changed('filter', { panel: true });
          } }, cv, h('span', null, L.name));
          grid.appendChild(b); return { L, cv };
        });
        const fill = () => {
          if (!lookThumbs) return;
          cells.forEach(({ L, cv }) => { const t = lookThumbs[L.id]; if (t) { cv.width = t.width; cv.height = t.height; PW.ctx2d(cv).drawImage(t, 0, 0); } });
        };
        const key = JSON.stringify([doc.geo, doc.adj, doc.levels]);
        if (lookThumbs && lookThumbs.key === key) fill();
        else {
          clearTimeout(thumbTimer);
          thumbTimer = setTimeout(() => {
            if (!env) return;
            const [W, H] = workDims(doc, env), c = doc.geo.crop, s = Math.min(1, 150 / Math.max(W * c.w, H * c.h));
            const base = renderDoc(env, Object.assign({}, doc, { adj: newDoc().adj, levels: null, filter: { id: 'none', amount: 0 } }), { scale: s, full: false, frame: false, objects: false }).canvas;
            const out = { key };
            LOOKS.forEach((L) => { out[L.id] = adjustCanvas(base, Object.assign({}, doc, { filter: { id: L.id, amount: 100 } }), s); });
            lookThumbs = out; fill();
          }, 30);
        }
        const schema = [
          { type: 'custom', render: () => grid },
          { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100, when: () => doc.filter.id !== 'none' },
          { type: 'note', text: 'Filters sit on top of your adjustments. Lower the strength for a lighter touch.' },
        ];
        return PW.ui.panel(schema, st, (k) => { if (k === 'amount') { doc.filter.amount = st.amount; changed('filter-amount'); } });
      }

      function panelCrop() {
        const g = doc.geo, st = { aspect: prefs.aspect, straighten: g.straighten, keyV: g.keyV, keyH: g.keyH };
        const iconBtn = (icon, title, fn) => h('button', { type: 'button', class: 'btn btn-soft btn-sm', title, onClick: fn }, PW.icon(icon, 17));
        const schema = [
          { type: 'chips', key: 'aspect', label: 'Aspect ratio', options: ASPECTS.map(([v, l]) => ({ label: l, value: v })) },
          { type: 'section', label: 'Rotate and flip' },
          { type: 'custom', render: () => h('div', { class: 'pe-iconrow' },
            iconBtn('rotate-ccw', 'Rotate left 90°', () => rotate(-1)), iconBtn('rotate-cw', 'Rotate right 90°', () => rotate(1)),
            iconBtn('flip-horizontal-2', 'Flip horizontally', () => flip('h')), iconBtn('flip-vertical-2', 'Flip vertically', () => flip('v'))) },
          { type: 'slider', key: 'straighten', label: 'Straighten', min: -45, max: 45, step: 0.1, reset: 0, fmt: (v) => (v > 0 ? '+' : '') + (+v).toFixed(1) + '°' },
          { type: 'section', label: 'Perspective' },
          { type: 'slider', key: 'keyV', label: 'Vertical', min: -100, max: 100, reset: 0, fmt: signed },
          { type: 'slider', key: 'keyH', label: 'Horizontal', min: -100, max: 100, reset: 0, fmt: signed },
          { type: 'note', text: 'Straighten and perspective zoom in just enough to keep the corners filled.' },
          { type: 'custom', render: () => h('div', { class: 'pe-btnrow' },
            btn('Reset crop', 'scan', () => { g.crop = { x: 0, y: 0, w: 1, h: 1 }; changed('crop-reset'); resetCropBox(); }),
            btn('Reset all', 'rotate-ccw', () => { doc.geo = newDoc().geo; prefs.aspect = 'free'; changed('geo-reset', { panel: true }); paint(); resetCropBox(); })) },
        ];
        return PW.ui.panel(schema, st, (k) => {
          if (k === 'aspect') { prefs.aspect = st.aspect; savePrefs(); if (cropBox) { cropBox.setAspect(aspectValue()); changed('crop'); } return; }
          g[k] = st[k];
          if (g.keyV || g.keyH) fastUntil = Date.now() + 250;
          changed('geo:' + k);
        });
      }

      function panelDraw() {
        const d = prefs.draw;
        if (!d.sizes) d.sizes = { brush: sizeFor(0.012), hl: sizeFor(0.035), eraser: sizeFor(0.02) };
        const maxSize = Math.max(20, Math.round(minSide() * 0.25));
        const st = Object.assign({ tool: d.tool, size: d.sizes[d.tool] }, d[d.tool]);
        const layer = doc.objects.find((o) => o.type === 'draw');
        const schema = [
          { type: 'seg', key: 'tool', label: 'Tool', options: [['brush', 'Brush', 'paintbrush'], ['hl', 'Highlighter', 'highlighter'], ['eraser', 'Eraser', 'eraser']] },
          { type: 'color', key: 'color', label: 'Colour', when: (s) => s.tool !== 'eraser', swatches: SWATCHES },
          { type: 'slider', key: 'size', label: 'Size', min: 1, max: maxSize, unit: ' px' },
          { type: 'slider', key: 'opacity', label: 'Opacity', min: 1, max: 100, unit: '%', reset: 100 },
          { type: 'slider', key: 'hardness', label: 'Hardness', min: 0, max: 100, unit: '%', reset: 85 },
          { type: 'note', text: (s) => s.tool === 'eraser' ? 'The eraser only removes drawing. Your photo, shapes and text stay put.' : 'Draw on the photo. Hold Shift for a straight line.' },
        ];
        if (layer && layer.strokes.length) schema.push({ type: 'custom', render: () => h('div', { class: 'pe-btnrow' },
          btn('Undo stroke', 'undo-2', () => { layer.strokes.pop(); changed('stroke-undo', { panel: true }); }),
          btn('Clear drawing', 'trash-2', () => { layer.strokes = []; changed('draw-clear', { panel: true }); })) });
        return PW.ui.panel(schema, st, (k) => {
          if (k === 'tool') { d.tool = st.tool; savePrefs(); buildPanel(); return; }
          if (k === 'size') d.sizes[d.tool] = st.size; else d[d.tool][k] = st[k];
          savePrefs();
        });
      }

      function shapeDefaults() {
        const s = prefs.shape;
        if (!s.strokeWidthPx) s.strokeWidthPx = Math.max(2, sizeFor(0.006));
        return { strokeWidth: s.strokeWidthPx, radius: s.radiusPx || 0 };
      }
      function panelShapes() {
        const o = selected(), isShape = o && ['rect', 'ellipse', 'line', 'arrow'].includes(o.type);
        const sd = shapeDefaults(), P = prefs.shape;
        const st = isShape ? { tool: P.tool, type: o.type, stroke: o.stroke, strokeWidth: o.strokeWidth, fill: !!o.fill, fillColor: o.fillColor || P.fillColor, radius: o.radius || 0, dashed: !!o.dashed, both: !!o.both, opacity: o.opacity }
          : { tool: P.tool, type: P.tool, stroke: P.stroke, strokeWidth: sd.strokeWidth, fill: P.fill, fillColor: P.fillColor, radius: sd.radius, dashed: P.dashed, both: P.both, opacity: P.opacity };
        const maxW = Math.max(20, Math.round(minSide() * 0.08));
        const boxy = (s) => s.type === 'rect' || s.type === 'ellipse';
        const schema = [
          { type: 'seg', key: 'tool', label: 'Tool', iconOnly: true, options: [['select', 'Select and move', 'mouse-pointer-2'], ['rect', 'Rectangle', 'square'], ['ellipse', 'Ellipse', 'circle'], ['line', 'Line', 'minus'], ['arrow', 'Arrow', 'move-up-right']] },
          { type: 'note', text: isShape ? 'Editing the selected ' + objName(o).toLowerCase() + '.' : (P.tool === 'select' ? 'Click a shape to select it. Drag to move, use the handles to resize.' : 'Drag on the photo to draw. Hold Shift for squares, circles and 45° angles.') },
          { type: 'color', key: 'stroke', label: 'Stroke colour', swatches: SWATCHES },
          { type: 'slider', key: 'strokeWidth', label: 'Stroke width', min: boxy(st) ? 0 : 1, max: maxW, unit: ' px' },
          { type: 'toggle', key: 'fill', label: 'Fill', when: boxy },
          { type: 'color', key: 'fillColor', label: 'Fill colour', when: (s) => boxy(s) && s.fill, swatches: SWATCHES },
          { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: Math.round(minSide() * 0.2), unit: ' px', when: (s) => s.type === 'rect' },
          { type: 'toggle', key: 'both', label: 'Arrowheads on both ends', when: (s) => s.type === 'arrow' },
          { type: 'toggle', key: 'dashed', label: 'Dashed' },
          { type: 'slider', key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 100 },
        ];
        if (isShape) schema.push({ type: 'custom', render: () => h('div', { class: 'pe-btnrow' }, btn('Duplicate', 'copy-plus', duplicateSelected), btn('Delete', 'trash-2', deleteSelected)) });
        return PW.ui.panel(schema, st, (k) => {
          if (k === 'tool') { P.tool = st.tool; savePrefs(); if (!isShape) st.type = st.tool; if (st.tool !== 'select' && sel) { sel = null; } buildPanel(); updateOverlay(); return; }
          if (k === 'strokeWidth') P.strokeWidthPx = st.strokeWidth; else if (k === 'radius') P.radiusPx = st.radius; else if (k in P) P[k] = st[k];
          savePrefs();
          const cur = selected();
          if (cur && isShape && cur.id === o.id) { cur[k] = st[k]; changed('shape:' + k + ':' + cur.id); }
        });
      }

      function addText(p) {
        const T = prefs.text, size = Math.max(8, Math.round(cropMin() * 0.08));
        const o = { type: 'text', text: 'Your text', size, font: T.font, weight: T.weight, italic: T.italic, color: T.color, align: T.align,
          outline: T.outline, outlineWidth: T.outlineWidth, outlineColor: T.outlineColor, shadow: T.shadow, bg: T.bg, bgColor: T.bgColor, bgOpacity: T.bgOpacity, opacity: 100, x: 0, y: 0 };
        const m = textMetrics(o);
        if (p) { o.x = p.x - m.w / 2; o.y = p.y - m.h / 2; }
        else { const [W, H] = workDims(doc, env), c = doc.geo.crop; o.x = W * (c.x + c.w / 2) - m.w / 2; o.y = H * (c.y + c.h / 2) - m.h / 2; }
        addObject(o);
        if (tab !== 'text') setTab('text');
        changed('text-add', { panel: true });
        setTimeout(() => { const ta = panelHost && panelHost.querySelector('textarea'); if (ta) { ta.focus(); ta.select(); } }, 30);
        return o;
      }
      function panelText() {
        const o = selected(), isText = o && o.type === 'text', T = prefs.text;
        const st = Object.assign({}, T, isText ? o : {}, { size: isText ? Math.round(o.size) : Math.max(8, Math.round(cropMin() * 0.08)) });
        const schema = [
          { type: 'button', label: 'Add text', icon: 'text-cursor-input', style: 'btn-primary', onClick: () => addText(null) },
          { type: 'note', text: isText ? 'Drag the text to move it. Pull a corner to resize. Double-click text on the photo to edit it.' : 'Add a text box, or click the photo where you want it. Click existing text to edit it.' },
        ];
        if (isText) schema.push({ type: 'textarea', key: 'text', label: 'Text', rows: 3, placeholder: 'Type something' });
        schema.push(
          { type: 'select', key: 'font', label: 'Font', options: PW.FONTS },
          { type: 'slider', key: 'size', label: 'Size', min: 6, max: Math.max(60, Math.round(minSide() * 0.5)), unit: ' px' },
          { type: 'seg', key: 'weight', label: 'Weight', options: [[400, 'Regular'], [600, 'Semibold'], [700, 'Bold'], [900, 'Black']] },
          { type: 'row', items: [
            { type: 'seg', key: 'align', label: 'Align', iconOnly: true, options: [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']] },
            { type: 'seg', key: 'italic', label: 'Style', iconOnly: true, options: [[false, 'Upright', 'type'], [true, 'Italic', 'italic']] },
          ] },
          { type: 'color', key: 'color', label: 'Colour', swatches: SWATCHES },
          { type: 'section', label: 'Effects' },
          { type: 'toggle', key: 'outline', label: 'Outline' },
          { type: 'slider', key: 'outlineWidth', label: 'Outline width', min: 1, max: 30, unit: '%', reset: 8, when: (s) => s.outline },
          { type: 'color', key: 'outlineColor', label: 'Outline colour', when: (s) => s.outline, swatches: SWATCHES },
          { type: 'toggle', key: 'shadow', label: 'Shadow' },
          { type: 'toggle', key: 'bg', label: 'Background box' },
          { type: 'color', key: 'bgColor', label: 'Box colour', when: (s) => s.bg, swatches: SWATCHES },
          { type: 'slider', key: 'bgOpacity', label: 'Box opacity', min: 5, max: 100, unit: '%', when: (s) => s.bg, reset: 70 },
          { type: 'slider', key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 100, when: () => isText },
        );
        if (isText) schema.push({ type: 'custom', render: () => h('div', { class: 'pe-btnrow' }, btn('Duplicate', 'copy-plus', duplicateSelected), btn('Delete', 'trash-2', deleteSelected)) });
        return PW.ui.panel(schema, st, (k) => {
          if (k !== 'text' && k !== 'size' && k !== 'opacity' && k in T) { T[k] = st[k]; savePrefs(); }
          const cur = selected();
          if (cur && isText && cur.id === o.id) {
            if (k === 'size') {
              const b0 = bbox(cur), cx = b0.x + b0.w / 2, cy = b0.y + b0.h / 2; cur.size = st.size;
              const b1 = bbox(cur); cur.x = cx - b1.w / 2; cur.y = cy - b1.h / 2;
            } else cur[k] = st[k];
            if (k === 'font' || k === 'weight' || k === 'italic') ensureFont(cur);
            changed('text:' + k + ':' + cur.id);
          }
        });
      }

      let layerListEl = null;
      function layerThumb(o) {
        if (o.type === 'image') { const im = env.images.get(o.img); if (im) { const src = im.prev || im.full, f = PW.fit(src.width, src.height, 60, 60); return PW.cloneCanvas(src, f.width, f.height); } }
        if (o.type === 'rect' || o.type === 'ellipse' || o.type === 'line' || o.type === 'arrow') return h('span', { style: { color: o.stroke } }, PW.icon(OBJ_ICON[o.type], 16));
        if (o.type === 'text') return h('span', { style: { color: o.color === '#ffffff' ? 'var(--ink-2)' : o.color } }, PW.icon('type', 16));
        return PW.icon(OBJ_ICON[o.type] || 'image', 16);
      }
      function refreshLayerList() {
        if (!layerListEl || !env) return;
        PW.clear(layerListEl);
        const list = doc.objects.slice().reverse();
        list.forEach((o) => {
          const i = doc.objects.indexOf(o);
          const ib = (icon, title, fn, dis) => h('button', { type: 'button', class: 'icon-btn', title, disabled: !!dis, onClick: (e) => { e.stopPropagation(); fn(); } }, PW.icon(icon, 15));
          const row = h('div', { class: 'pe-layer' + (o.id === sel ? ' on' : '') + (o.hidden ? ' off' : ''), onClick: () => { sel = o.id; onSelect(); } },
            h('span', { class: 'pe-lthumb' }, layerThumb(o)),
            h('span', { class: 'pe-lname', title: objName(o) }, objName(o)),
            ib(o.hidden ? 'eye-off' : 'eye', o.hidden ? 'Show' : 'Hide', () => { o.hidden = !o.hidden; changed('vis'); }),
            ib('chevron-up', 'Move up', () => { doc.objects.splice(i, 1); doc.objects.splice(i + 1, 0, o); changed('order'); }, i === doc.objects.length - 1),
            ib('chevron-down', 'Move down', () => { doc.objects.splice(i, 1); doc.objects.splice(i - 1, 0, o); changed('order'); }, i === 0),
            ib('trash-2', 'Delete', () => { doc.objects = doc.objects.filter((x) => x !== o); if (sel === o.id) sel = null; changed('delete', { panel: true }); }));
          layerListEl.appendChild(row);
        });
        const thumb = PW.cloneCanvas(env.prev, ...Object.values(PW.fit(env.prev.width, env.prev.height, 60, 60)).slice(0, 2));
        layerListEl.appendChild(h('div', { class: 'pe-layer base' }, h('span', { class: 'pe-lthumb' }, thumb), h('span', { class: 'pe-lname' }, 'Photo'), h('span', { class: 'tag' }, 'Base')));
      }
      function panelLayers() {
        layerListEl = h('div', { class: 'pe-layers' });
        refreshLayerList();
        const o = selected();
        const schema = [
          { type: 'button', label: 'Add image layer', icon: 'image-plus', style: 'btn-primary', onClick: pickImageLayer },
          { type: 'section', label: 'Layers', aside: doc.objects.length ? doc.objects.length + ' on top of the photo' : '' },
          { type: 'custom', render: () => layerListEl },
        ];
        if (!doc.objects.length) schema.push({ type: 'note', text: 'Shapes, text, drawings and images you add show up here, top layer first.' });
        if (o) {
          const st = { opacity: o.opacity, blend: o.blend || 'normal' };
          schema.push({ type: 'section', label: objName(o) },
            { type: 'slider', key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 100 },
            { type: 'select', key: 'blend', label: 'Blend mode', options: BLENDS });
          if (o.type === 'image') schema.push({ type: 'custom', render: () => h('div', { class: 'pe-btnrow' },
            btn('Fit', 'scan', () => fitImage(o, false)), btn('Fill', 'maximize', () => fitImage(o, true)), btn('Duplicate', 'copy-plus', duplicateSelected)) },
            { type: 'note', text: 'Drag to move. Corner handles keep the shape, hold Shift to stretch freely.' });
          return PW.ui.panel(schema, st, (k) => { const cur = selected(); if (cur) { cur[k] = st[k]; changed('layer:' + k + ':' + cur.id); } });
        }
        return PW.ui.panel(schema, {}, () => {});
      }
      function fitImage(o, cover) {
        const im = env.images.get(o.img); if (!im) return;
        const [W, H] = workDims(doc, env), c = doc.geo.crop, cw = W * c.w, ch = H * c.h;
        const k = (cover ? Math.max : Math.min)(cw / im.full.width, ch / im.full.height);
        o.w = im.full.width * k; o.h = im.full.height * k; o.x = W * c.x + (cw - o.w) / 2; o.y = H * c.y + (ch - o.h) / 2;
        changed('fit');
      }

      function panelFrame() {
        const f = doc.frame, st = Object.assign({}, f);
        const schema = [
          { type: 'chips', key: '__preset', label: 'Presets', options: FRAME_PRESETS.map((p) => ({ label: p.label, value: p.label })),
            apply: (opt) => { const p = FRAME_PRESETS.find((x) => x.label === opt.value); Object.assign(doc.frame, p.v); changed('frame-preset', { panel: true }); } },
          { type: 'section', label: 'Border' },
          { type: 'slider', key: 'border', label: 'Width', min: 0, max: 15, step: 0.1, unit: '%', reset: 0 },
          { type: 'color', key: 'borderColor', label: 'Colour', when: (s) => s.border > 0, swatches: SWATCHES },
          { type: 'slider', key: 'radius', label: 'Rounded corners', min: 0, max: 100, unit: '%', reset: 0 },
          { type: 'section', label: 'Mat' },
          { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 30, step: 0.5, unit: '%', reset: 0 },
          { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'JPEG fills transparent areas with white.' },
          { type: 'color', key: 'bg', label: 'Background', when: (s) => !s.transparent, swatches: ['#ffffff', '#f4efe6', '#ece6dc', '#d9d2c5', '#1d1b19', '#111111', '#2f3e4f', '#6b2b2b'] },
          { type: 'slider', key: 'shadow', label: 'Shadow', min: 0, max: 100, unit: '%', reset: 0 },
          { type: 'note', text: (s) => s.shadow > 0 && !s.padding ? 'Add some padding so the shadow has room to show.' : 'Sizes are a share of the photo’s shorter side, so they look the same at any export size.' },
        ];
        return PW.ui.panel(schema, st, (k) => { if (k in f) { f[k] = st[k]; changed('frame:' + k); } });
      }

      /* ---------------- api for tests and other callers ---------------- */
      return {
        load: sh.load,
        get doc() { return doc; },
        get env() { return env; },
        edit(fn, key) { fn(doc); changed(key || null); },
        render(scale) { return renderDoc(env, doc, { scale: scale || 1, full: true, crop: true, frame: true, objects: true }).canvas; },
        exportCanvas, undo, redo, rotate, flip, addImageLayer, addText, setTab, deleteSelected,
        addObject(o) { const r = addObject(o); changed('add'); return r; },
        select(id) { sel = id; onSelect(); },
        auto() { const g = renderDoc(env, doc, { scale: 0.5, full: false, frame: false, objects: false }); doc.levels = autoLevels(g.canvas); changed('auto'); },
        exportBlob(format) { ex.format = format; return bar.makeBlob(); },
        setExportSize(k) { ex.size = k; caption(); },
        history: () => ({ length: hist.length, index: hIdx }),
      };
    },

    /* ================================================================ *
     * Self test: render at full resolution and check real effects
     * ================================================================ */
    selfTest(t) {
      const def = this;
      return (async () => {
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host);
        const src = t.small('photo.jpg', 400);
        await api.load(null, src);
        await t.sleep(50);
        const out = [];
        const px = (c, x, y) => { const d = PW.ctx2d(c, true).getImageData(Math.round(x), Math.round(y), 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
        const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= (tol || 6));
        const W = src.width, H = src.height;

        const base = api.render();
        out.push({ name: 'untouched render matches the photo at full size', ok: base.width === W && base.height === H && t.diff(base, src.canvas) < 0.004, info: base.width + 'x' + base.height });

        api.edit((d) => { d.adj.exposure = 80; });
        const bright = t.stats(api.render()), m0 = t.stats(base).mean;
        out.push({ name: 'exposure raises mean brightness', ok: bright.mean > m0 + 15, info: m0.toFixed(1) + ' -> ' + bright.mean.toFixed(1) });
        api.undo();
        out.push({ name: 'undo restores the previous state', ok: t.diff(api.render(), base) < 0.002 && api.doc.adj.exposure === 0 });
        api.redo();
        out.push({ name: 'redo brings the edit back', ok: api.doc.adj.exposure === 80 && t.stats(api.render()).mean > m0 + 15 });
        api.undo();

        // every adjustment does something, and nothing leaves the 0..255 range transparent
        const adjFail = [];
        for (const k of ADJ_KEYS) {
          api.edit((d) => { d.adj[k] = ADJ_POSITIVE[k] ? 80 : -70; });
          const c = api.render();
          if (t.diff(c, base) < 0.002) adjFail.push(k);
          api.undo();
        }
        out.push({ name: 'every adjustment slider changes the image', ok: !adjFail.length, info: adjFail.join(', ') });

        api.edit((d) => { d.adj.vignette = 80; });
        const vg = api.render();
        const corner = px(vg, 2, 2), cornerBase = px(base, 2, 2);
        out.push({ name: 'vignette darkens the corners', ok: corner[0] + corner[1] + corner[2] < (cornerBase[0] + cornerBase[1] + cornerBase[2]) * 0.6 });
        api.undo();

        api.edit((d) => { d.filter = { id: 'noir', amount: 100 }; });
        const noir = api.render(), np = px(noir, W / 2, H / 3);
        api.edit((d) => { d.filter.amount = 0; });
        const noir0 = api.render();
        out.push({ name: 'mono filter makes grey pixels, strength 0 is the original', ok: Math.abs(np[0] - np[1]) < 3 && Math.abs(np[1] - np[2]) < 3 && t.diff(noir0, base) < 0.002, info: np.join(',') });
        api.edit((d) => { d.filter = { id: 'none', amount: 100 }; });
        out.push({ name: 'there are at least 12 filters', ok: LOOKS.length - 1 >= 12, info: String(LOOKS.length - 1) });

        api.edit((d) => { d.levels = null; });
        api.auto();
        out.push({ name: 'auto sets levels', ok: !!api.doc.levels && api.doc.levels.hi > api.doc.levels.lo });
        api.edit((d) => { d.levels = null; });

        const rx = Math.round(W * 0.1), ry = Math.round(H * 0.1);
        api.addObject({ type: 'rect', x: rx, y: ry, w: 60, h: 40, fill: true, fillColor: '#ff0000', stroke: '#ff0000', strokeWidth: 0, opacity: 100 });
        const withRect = api.render();
        out.push({ name: 'a filled red rectangle shows red pixels at its position', ok: near(px(withRect, rx + 30, ry + 20), [255, 0, 0, 255], 2) && !near(px(withRect, rx + 90, ry + 20), [255, 0, 0, 255], 40), info: px(withRect, rx + 30, ry + 20).join(',') });
        const rectId = api.doc.objects[api.doc.objects.length - 1].id;

        // flip moves a known pixel (the red rectangle) to the mirrored position
        api.flip('h');
        const fl = api.render();
        out.push({ name: 'flip moves a known pixel to the mirrored spot', ok: near(px(fl, W - 1 - (rx + 30), ry + 20), [255, 0, 0, 255], 2) && near(px(fl, W - 1 - 200, 150), px(withRect, 200, 150), 10) });
        api.undo();

        api.rotate(1);
        const rot = api.render();
        const ro = api.doc.objects.find((o) => o.id === rectId);
        out.push({ name: 'rotate 90 swaps width and height and keeps objects attached', ok: rot.width === H && rot.height === W && near(px(rot, ro.x + ro.w / 2, ro.y + ro.h / 2), [255, 0, 0, 255], 2), info: rot.width + 'x' + rot.height });
        api.undo();

        api.edit((d) => { d.geo.crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }; });
        const cr = api.render();
        out.push({ name: 'crop changes the dimensions', ok: cr.width === Math.round(W / 2) && cr.height === Math.round(H / 2), info: cr.width + 'x' + cr.height });
        api.undo();

        api.edit((d) => { d.geo.straighten = 12; });
        const stc = api.render(), sts = t.stats(stc);
        out.push({ name: 'straighten fills the corners (no empty pixels)', ok: sts.transparent === 0 && t.diff(stc, withRect) > 0.01 && stc.width === W });
        api.undo();

        api.edit((d) => { d.geo.keyV = 60; d.geo.keyH = -30; });
        const ks = api.render();
        out.push({ name: 'perspective warps the image with no empty pixels', ok: t.stats(ks).transparent === 0 && t.diff(ks, withRect) > 0.01 });
        api.undo();

        // drawing and eraser: the eraser only affects the drawing layer
        api.edit((d) => {
          const id = 'o' + d.nextId++;
          d.objects.push({ id, type: 'draw', opacity: 100, blend: 'normal', strokes: [
            { tool: 'brush', color: '#00ff00', size: 20, opacity: 100, hardness: 100, pts: [W * 0.5, H * 0.7, W * 0.9, H * 0.7] },
            { tool: 'eraser', size: 30, opacity: 100, hardness: 100, pts: [W * 0.8, H * 0.5, W * 0.8, H * 0.9] },
          ] });
        });
        const dr = api.render();
        out.push({ name: 'brush paints and the eraser removes only the drawing', ok: near(px(dr, W * 0.6, H * 0.7), [0, 255, 0, 255], 3) && near(px(dr, W * 0.8, H * 0.7), px(withRect, W * 0.8, H * 0.7), 3) });

        // text
        const beforeText = api.render();
        api.addText({ x: W * 0.5, y: H * 0.35 });
        const tx = api.render();
        out.push({ name: 'text draws on the photo', ok: t.diff(tx, beforeText) > 0.0005 && api.doc.objects.some((o) => o.type === 'text') });

        // image layer with opacity and blend
        const logo = t.small('logo.png', 120);
        await api.addImageLayer(logo);
        const il = api.doc.objects[api.doc.objects.length - 1];
        api.edit(() => { il.x = 0; il.y = 0; il.w = 120; il.h = Math.round(120 * logo.height / logo.width); il.opacity = 100; });
        const full = api.render();
        api.edit(() => { il.opacity = 30; });
        const faded = api.render();
        api.edit(() => { il.hidden = true; });
        const hidden = api.render();
        out.push({ name: 'image layer draws, opacity and hide work', ok: t.diff(full, hidden) > t.diff(faded, hidden) && t.diff(faded, hidden) > 0 && t.diff(hidden, tx) < 0.0005 });

        // frame
        api.edit((d) => { d.frame.border = 5; d.frame.borderColor = '#0000ff'; });
        const fr = api.render(), b = Math.round(0.05 * Math.min(W, H));
        out.push({ name: 'frame border adds blue edges and grows the canvas', ok: fr.width === W + 2 * b && near(px(fr, 1, fr.height / 2), [0, 0, 255, 255], 2) });
        api.edit((d) => { d.frame.border = 0; d.frame.radius = 60; });
        const rounded = api.render();
        out.push({ name: 'rounded corners leave transparent corners in PNG', ok: px(rounded, 1, 1)[3] === 0 });
        const blob = await api.exportBlob('jpeg');
        const bytes = await t.blobBytes(blob);
        const jimg = await PW.loadImageElement(blob), jc = PW.cloneCanvas(jimg);
        out.push({ name: 'JPEG export flattens transparency to white', ok: bytes[0] === 0xff && bytes[1] === 0xd8 && near(px(jc, 1, 1), [255, 255, 255, 255], 8), info: px(jc, 1, 1).join(',') });
        const pblob = await api.exportBlob('png'), pb = await t.blobBytes(pblob);
        out.push({ name: 'PNG export is a real PNG at full size', ok: pb[0] === 0x89 && pb[1] === 0x50 && (await PW.loadImageElement(pblob)).width === W });

        // export size 2x renders at double resolution
        api.setExportSize(2);
        const big = await api.exportCanvas();
        api.setExportSize(1);
        out.push({ name: '2x export size renders at double resolution', ok: big.width === W * 2 && big.height === H * 2, info: big.width + 'x' + big.height });
        const hist = api.history();
        out.push({ name: 'history records each step', ok: hist.length > 10 && hist.index === hist.length - 1, info: hist.length + ' steps' });
        host.remove();
        return out;
      })();
    },
  });
})(window.PW);
