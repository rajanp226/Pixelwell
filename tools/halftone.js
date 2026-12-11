/* Halftone: print-style dot screens. Mono (one ink on paper), CMYK (four inks at their own screen
 * angles, mixed subtractively) or RGB (additive light). Dot sizes are solved so the inked area of each
 * cell matches the tone, for every dot shape. The cell size is in source pixels and the export is
 * rendered at full resolution. */
(function (PW) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SQ2 = Math.SQRT2;

  /* Distance metrics in cell units (dx, dy in -0.5..0.5). A dot is the set where dist < r. */
  const SHAPES = {
    circle: (dx, dy) => Math.sqrt(dx * dx + dy * dy),
    square: (dx, dy) => Math.max(Math.abs(dx), Math.abs(dy)),
    diamond: (dx, dy) => (Math.abs(dx) + Math.abs(dy)) / SQ2,
    line: (dx, dy) => Math.abs(dy),
    cross: (dx, dy) => Math.min(Math.abs(dx), Math.abs(dy)),
    ellipse: (dx, dy) => Math.sqrt(dx * dx * 0.55 + dy * dy * 1.6),
  };
  /* Radius for a given ink coverage: the coverage quantile of the distance values over one cell,
   * so the inked area of a cell equals the coverage exactly (clipped to the cell). */
  const radiusCache = {};
  function radiusLUT(shape) {
    if (radiusCache[shape]) return radiusCache[shape];
    const f = SHAPES[shape], G = 200, vals = new Float32Array(G * G);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) vals[y * G + x] = f((x + 0.5) / G - 0.5, (y + 0.5) / G - 0.5);
    vals.sort();
    const N = 1024, lut = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) lut[i] = i === 0 ? 0 : vals[Math.min(vals.length - 1, Math.round((i / N) * (vals.length - 1)))];
    return (radiusCache[shape] = lut);
  }

  /** In-place blur of a float plane: two box passes each way (close to a gaussian). */
  function blurPlane(a, w, h, r) {
    r = Math.round(r); if (r < 1) return a;
    const tmp = new Float32Array(a.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < h; y++) {
        const row = y * w; let acc = 0;
        for (let x = -r; x <= r; x++) acc += a[row + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) { tmp[row + x] = acc / (2 * r + 1); acc += a[row + Math.min(x + r + 1, w - 1)] - a[row + Math.max(x - r, 0)]; }
      }
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = acc / (2 * r + 1); acc += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x]; }
      }
    }
    return a;
  }

  function toneLUT(o) {
    const lut = new Float32Array(256), k = o.contrast / 100, b = o.brightness / 100;
    const cf = k >= 0 ? 1 + k * 2 : 1 + k;
    for (let v = 0; v < 256; v++) lut[v] = clamp((v / 255 - 0.5) * cf + 0.5 + b * 0.5, 0, 1);
    return lut;
  }

  /** Screen one coverage plane at the given angle and return per-pixel ink alpha (0..1). */
  function screen(cov, w, h, cell, angleDeg, shape, dotScale, aa) {
    const out = new Float32Array(w * h);
    const t = (angleDeg * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), inv = 1 / cell;
    const lut = radiusLUT(shape), f = SHAPES[shape], N = lut.length - 1, px = inv * (shape === 'ellipse' ? 1.1 : 1);
    for (let y = 0; y < h; y++) {
      const py = y + 0.5;
      for (let x = 0; x < w; x++) {
        const pxx = x + 0.5;
        const u = (pxx * ca + py * sa) * inv, v = (-pxx * sa + py * ca) * inv;
        const cu = Math.floor(u) + 0.5, cv = Math.floor(v) + 0.5;
        // Cell centre back in image space; sample the (blurred) coverage there.
        const X = clamp(Math.round((cu * ca - cv * sa) * cell - 0.5), 0, w - 1), Y = clamp(Math.round((cu * sa + cv * ca) * cell - 0.5), 0, h - 1);
        const c = cov[Y * w + X];
        let a;
        if (c <= 0.002) a = 0;
        else if (c >= 0.998 && dotScale >= 1) a = 1;
        else {
          const r = lut[Math.round(clamp(c, 0, 1) * N)] * dotScale, d = f(u - cu, v - cv);
          a = aa ? clamp((r - d) / px + 0.5, 0, 1) : d < r ? 1 : 0;
        }
        out[y * w + x] = a;
      }
    }
    return out;
  }

  function render(srcCanvas, o, scale) {
    const w = srcCanvas.width, h = srcCanvas.height, d = PW.getData(srcCanvas).data, n = w * h;
    const cell = Math.max(1.5, o.cell * scale), tone = toneLUT(o), dot = o.dotScale / 100, aa = !!o.antialias;
    const blurR = Math.max(0, cell * 0.35);
    // Flatten transparency onto white paper so empty areas take no ink.
    const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      const i = p * 4, al = d[i + 3] / 255;
      A[p] = al;
      R[p] = tone[Math.round(d[i] * al + 255 * (1 - al))]; G[p] = tone[Math.round(d[i + 1] * al + 255 * (1 - al))]; B[p] = tone[Math.round(d[i + 2] * al + 255 * (1 - al))];
    }
    const out = PW.newImageData(w, h), od = out.data;
    const ang = +o.angle;
    if (o.mode === 'mono') {
      const cov = new Float32Array(n);
      for (let p = 0; p < n; p++) { const l = 0.2126 * R[p] + 0.7152 * G[p] + 0.0722 * B[p]; cov[p] = o.invert ? l : 1 - l; }
      blurPlane(cov, w, h, blurR);
      const a = screen(cov, w, h, cell, ang, o.shape, dot, aa);
      const ink = PW.hexToRgb(o.ink), pap = PW.hexToRgb(o.paper);
      for (let p = 0; p < n; p++) {
        const i = p * 4, k = a[p];
        if (o.transparentPaper) { od[i] = ink.r; od[i + 1] = ink.g; od[i + 2] = ink.b; od[i + 3] = Math.round(k * 255); }
        else { od[i] = pap.r + (ink.r - pap.r) * k; od[i + 1] = pap.g + (ink.g - pap.g) * k; od[i + 2] = pap.b + (ink.b - pap.b) * k; od[i + 3] = 255; }
      }
      return out;
    }
    if (o.mode === 'cmyk') {
      const C = new Float32Array(n), M = new Float32Array(n), Y = new Float32Array(n), K = new Float32Array(n), gcr = o.gcr / 100;
      for (let p = 0; p < n; p++) {
        const c = 1 - R[p], m = 1 - G[p], y = 1 - B[p], k = Math.min(c, m, y) * gcr, dk = 1 - k;
        C[p] = dk > 1e-4 ? (c - k) / dk : 0; M[p] = dk > 1e-4 ? (m - k) / dk : 0; Y[p] = dk > 1e-4 ? (y - k) / dk : 0; K[p] = k;
      }
      const inks = [[C, 15, [0, 174, 239]], [M, 75, [236, 0, 140]], [Y, 0, [255, 241, 0]], [K, 45, [28, 26, 30]]];
      const pap = PW.hexToRgb(o.paper);
      const fr = new Float32Array(n).fill(pap.r / 255), fg = new Float32Array(n).fill(pap.g / 255), fb = new Float32Array(n).fill(pap.b / 255);
      for (const [plane, base, col] of inks) {
        blurPlane(plane, w, h, blurR);
        const a = screen(plane, w, h, cell, ang + base, o.shape, dot, aa);
        const tr = 1 - col[0] / 255, tg = 1 - col[1] / 255, tb = 1 - col[2] / 255;
        for (let p = 0; p < n; p++) { const k = a[p]; if (k) { fr[p] *= 1 - k * tr; fg[p] *= 1 - k * tg; fb[p] *= 1 - k * tb; } }
      }
      for (let p = 0; p < n; p++) { const i = p * 4; od[i] = fr[p] * 255; od[i + 1] = fg[p] * 255; od[i + 2] = fb[p] * 255; od[i + 3] = 255; }
      return out;
    }
    // RGB: additive light dots on black.
    const planes = [[R, 15, 0], [G, 75, 1], [B, 45, 2]];
    for (let p = 0; p < n; p++) od[p * 4 + 3] = 255;
    for (const [plane, base, ch] of planes) {
      blurPlane(plane, w, h, blurR);
      const a = screen(plane, w, h, cell, ang + base, o.shape, dot, aa);
      for (let p = 0; p < n; p++) od[p * 4 + ch] = a[p] * 255;
    }
    return out;
  }

  PW.define('halftone', PW.simpleTool({
    title: 'Drop an image to make a halftone',
    hint: 'Comic dots, newspaper screens and CMYK print looks. The download is rendered at full size.',
    defaults: { mode: 'mono', shape: 'circle', cell: 10, angle: 45, dotScale: 100, contrast: 0, brightness: 0, ink: '#161616', paper: '#f7f3ea', antialias: true, transparentPaper: false, invert: false, gcr: 80 },
    presets: [
      { label: 'Newspaper', values: { mode: 'mono', shape: 'circle', cell: 8, angle: 45, ink: '#1a1a1a', paper: '#efe9dc', contrast: 15, dotScale: 100 } },
      { label: 'Comic CMYK', values: { mode: 'cmyk', shape: 'circle', cell: 12, angle: 0, paper: '#fffaf0', contrast: 20, dotScale: 100 } },
      { label: 'Pop art', values: { mode: 'mono', shape: 'circle', cell: 18, angle: 45, ink: '#d7263d', paper: '#ffe066', contrast: 35 } },
      { label: 'Engraving', values: { mode: 'mono', shape: 'line', cell: 6, angle: 30, ink: '#1f2a44', paper: '#f4efe4', contrast: 10 } },
      { label: 'Screen RGB', values: { mode: 'rgb', shape: 'circle', cell: 9, angle: 0, contrast: 10 } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Mode', options: [['mono', 'Mono'], ['cmyk', 'CMYK'], ['rgb', 'RGB']] },
      { type: 'select', key: 'shape', label: 'Dot shape', options: [['circle', 'Circle'], ['square', 'Square'], ['diamond', 'Diamond'], ['ellipse', 'Ellipse'], ['line', 'Line'], ['cross', 'Cross']] },
      { type: 'slider', key: 'cell', label: 'Cell size', min: 3, max: 80, unit: ' px', reset: 10, hint: 'Measured in pixels of the original image.' },
      { type: 'slider', key: 'angle', label: 'Screen angle', min: 0, max: 90, unit: '°', reset: 45, hint: 'CMYK and RGB add their own offsets to this angle for each ink.' },
      { type: 'slider', key: 'dotScale', label: 'Dot scale', min: 40, max: 160, unit: '%', reset: 100 },
      { type: 'row', when: (s) => s.mode === 'mono', items: [
        { type: 'color', key: 'ink', label: 'Ink', swatches: ['#161616', '#1f2a44', '#d7263d', '#0b6e4f', '#3d2b8f'] },
        { type: 'color', key: 'paper', label: 'Paper', swatches: ['#ffffff', '#f7f3ea', '#efe9dc', '#ffe066', '#bde0fe'] }] },
      { type: 'color', key: 'paper', label: 'Paper', when: (s) => s.mode === 'cmyk', swatches: ['#ffffff', '#fffaf0', '#f7f3ea', '#efe9dc'] },
      { type: 'toggle', key: 'transparentPaper', label: 'Transparent paper', hint: 'Keep only the ink (PNG).', when: (s) => s.mode === 'mono' },
      { type: 'toggle', key: 'invert', label: 'Invert', hint: 'Bigger dots in the light areas.', when: (s) => s.mode === 'mono' },
      { type: 'slider', key: 'gcr', label: 'Black generation', min: 0, max: 100, unit: '%', reset: 80, when: (s) => s.mode === 'cmyk', hint: 'How much of the shared darkness goes to the black ink.' },
      { type: 'section', label: 'Before screening' },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
      { type: 'toggle', key: 'antialias', label: 'Smooth dot edges', hint: 'Off gives pure ink and paper pixels only.' },
      { type: 'note', text: (s) => s.mode === 'rgb' ? 'RGB adds red, green and blue light dots on black, like a screen seen up close.' : 'Zoom in to 1:1 to see the dots as they will print.' },
    ],
    process(src, o, ctx) { return render(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1); },
    suffix: '-halftone',
    caption: (src, out, o) => src.name + ' · ' + o.mode.toUpperCase() + ' ' + o.shape + ' dots, ' + o.cell + ' px cells' + ((src.full && src.full.width) ? ' · download is ' + src.full.width + ' × ' + src.full.height : ''),
    selfTest(t) {
      const def = this;
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const flat = (v, w, hh) => { const c = PW.createCanvas(w || 200, hh || 200), x = PW.ctx2d(c); x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(0, 0, c.width, c.height); return PW.makeSource(c, 'flat.png'); };
      return (async () => {
        const res = [];
        const s = t.small('photo.jpg', 240);
        const ink = [22, 22, 22], pap = [247, 243, 234];
        const isInk = (d, i) => d[i] === ink[0] && d[i + 1] === ink[1] && d[i + 2] === ink[2];
        const isPap = (d, i) => d[i] === pap[0] && d[i + 1] === pap[1] && d[i + 2] === pap[2];
        // Hard edges: only ink and paper colours, for every shape.
        let only = true;
        for (const sh of Object.keys(SHAPES)) { const d = PW.getData(await run(s, { antialias: false, shape: sh })).data; for (let i = 0; i < d.length; i += 4) if (!isInk(d, i) && !isPap(d, i)) { only = false; break; } }
        res.push({ name: 'mono without smoothing uses only ink and paper', ok: only });
        // Smoothed: in-between colours appear only along dot edges (a small share of pixels).
        const da = PW.getData(await run(s, { antialias: true, cell: 12 })).data; let mid = 0;
        for (let i = 0; i < da.length; i += 4) if (!isInk(da, i) && !isPap(da, i)) mid++;
        const midShare = mid / (da.length / 4);
        res.push({ name: 'smoothing only touches dot edges', ok: midShare > 0.01 && midShare < 0.35, info: (midShare * 100).toFixed(1) + '% edge pixels' });
        // Ink area matches the tone: a 25% grey gets about 75% paper... checked for each shape.
        const errs = [];
        for (const sh of Object.keys(SHAPES)) {
          for (const g of [64, 191]) {
            const d = PW.getData(await run(flat(g), { antialias: false, shape: sh, cell: 16, angle: 0 })).data; let k = 0;
            for (let i = 0; i < d.length; i += 4) if (isInk(d, i)) k++;
            const want = 1 - (0.2126 + 0.7152 + 0.0722) * g / 255, got = k / (d.length / 4);
            if (Math.abs(got - want) > 0.06) errs.push(sh + '@' + g + ': ' + got.toFixed(2) + ' vs ' + want.toFixed(2));
          }
        }
        res.push({ name: 'ink area matches the tone for every dot shape', ok: !errs.length, info: errs.join('; ') });
        // White -> all paper, black -> all ink.
        const wd = PW.getData(await run(flat(255), { antialias: true })).data, bd = PW.getData(await run(flat(0), { antialias: true })).data;
        let allP = true, allI = true; for (let i = 0; i < wd.length; i += 4) { if (!isPap(wd, i)) allP = false; if (!isInk(bd, i)) allI = false; }
        res.push({ name: 'white is bare paper and black is solid ink', ok: allP && allI });
        // CMYK: subtractive mix of a red patch gives reddish output with no cyan cast; full size out.
        const red = PW.createCanvas(160, 120), rx = PW.ctx2d(red); rx.fillStyle = '#e01010'; rx.fillRect(0, 0, 160, 120);
        const cm = await run(PW.makeSource(red, 'red.png'), { mode: 'cmyk', paper: '#ffffff', cell: 8 });
        const cd = PW.getData(cm).data; let r = 0, g = 0, b = 0; for (let i = 0; i < cd.length; i += 4) { r += cd[i]; g += cd[i + 1]; b += cd[i + 2]; }
        res.push({ name: 'CMYK mixes inks subtractively (red stays red)', ok: r > g * 1.6 && r > b * 1.6 && cm.width === 160 && cm.height === 120, info: [r, g, b].map((v) => Math.round(v / (cd.length / 4))).join(',') });
        // Transparent paper keeps only ink.
        const tp = PW.getData(await run(flat(255), { transparentPaper: true })).data; let clear = true; for (let i = 3; i < tp.length; i += 4) if (tp[i] !== 0) { clear = false; break; }
        res.push({ name: 'transparent paper has no paper pixels', ok: clear });
        // Export is full resolution, with the cell size in source pixels.
        const big = t.sources['photo.jpg'];
        const full = await run(big, { cell: 20 });
        res.push({ name: 'export renders at full resolution', ok: full.width === big.width && full.height === big.height, info: full.width + '×' + full.height });
        return res;
      })();
    },
  }));
})(window.PW);
