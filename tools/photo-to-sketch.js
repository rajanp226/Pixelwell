/* Photo to Sketch: pencil (colour dodge of an inverted blur), charcoal, coloured pencil,
 * ink outline (difference of gaussians) and cross-hatch, with an optional paper texture. */
(function (PW) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function hash(x, y, s) { let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  /** Smooth value noise on a lattice (fx, fy are lattice coordinates). */
  function vnoise(fx, fy, s) {
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = hash(x0, y0, s), b = hash(x0 + 1, y0, s), c = hash(x0, y0 + 1, s), d = hash(x0 + 1, y0 + 1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }

  /** Gaussian blur of a float plane: an exact kernel for small sigma, three box passes for large. */
  function blurPlane(src, w, h, sigma) {
    const a = Float32Array.from(src);
    if (sigma < 0.3) return a;
    const tmp = new Float32Array(a.length);
    if (sigma <= 4) {
      const R = Math.ceil(sigma * 3), k = new Float32Array(2 * R + 1); let sum = 0;
      for (let i = -R; i <= R; i++) { k[i + R] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + R]; }
      for (let i = 0; i < k.length; i++) k[i] /= sum;
      for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) { let acc = 0; for (let i = -R; i <= R; i++) acc += a[row + clamp(x + i, 0, w - 1)] * k[i + R]; tmp[row + x] = acc; } }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let acc = 0; for (let i = -R; i <= R; i++) acc += tmp[clamp(y + i, 0, h - 1) * w + x] * k[i + R]; a[y * w + x] = acc; }
      return a;
    }
    const r = Math.max(1, Math.round((Math.sqrt((12 * sigma * sigma) / 3 + 1) - 1) / 2));
    const kk = 1 / (2 * r + 1);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) {
        const row = y * w; let acc = 0;
        for (let x = -r; x <= r; x++) acc += a[row + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) { tmp[row + x] = acc * kk; acc += a[row + Math.min(x + r + 1, w - 1)] - a[row + Math.max(x - r, 0)]; }
      }
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = acc * kk; acc += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x]; }
      }
    }
    return a;
  }

  function contrastLUT(c) {
    const lut = new Float32Array(256), k = c / 100;
    for (let v = 0; v < 256; v++) {
      let t = v / 255;
      if (k > 0) { const p = 1 + k * 2.5; t = t < 0.5 ? 0.5 * Math.pow(2 * t, p) : 1 - 0.5 * Math.pow(2 - 2 * t, p); }
      else t = 0.5 + (t - 0.5) * (1 + k * 0.8);
      lut[v] = clamp(t, 0, 1) * 255;
    }
    return lut;
  }

  /** Colour dodge of the grey image with its own blurred negative: the classic pencil sketch. 0..1 */
  function dodge(G, w, h, sigma) {
    const n = w * h, inv = new Float32Array(n);
    for (let p = 0; p < n; p++) inv[p] = 255 - G[p];
    const b = blurPlane(inv, w, h, sigma), out = new Float32Array(n);
    for (let p = 0; p < n; p++) { const den = 255 - b[p]; out[p] = den <= 0.5 ? 1 : Math.min(1, G[p] / den); }
    return out;
  }

  function render(srcCanvas, o, scale) {
    const w = srcCanvas.width, h = srcCanvas.height, n = w * h, d = PW.getData(srcCanvas).data;
    const cl = contrastLUT(o.contrast);
    const G = new Float32Array(n), A = new Uint8ClampedArray(n);
    for (let p = 0; p < n; p++) {
      const i = p * 4, al = d[i + 3] / 255;
      A[p] = 255;
      G[p] = cl[Math.round(lum(d[i], d[i + 1], d[i + 2]) * al + 255 * (1 - al))];
    }
    const sigma = Math.max(0.5, o.detail * scale);
    const dark = 1 + (o.darkness / 100) * 5; // exponent on the 0..1 sketch tone
    const tone = new Float32Array(n); // 0 = full ink, 1 = paper
    let tint = null; // optional per-pixel colour for coloured pencil

    if (o.style === 'pencil') {
      const s = dodge(G, w, h, sigma);
      for (let p = 0; p < n; p++) tone[p] = Math.pow(s[p], dark);
    } else if (o.style === 'charcoal') {
      const s = dodge(G, w, h, sigma * 1.6), shade = blurPlane(G, w, h, sigma * 2);
      for (let p = 0; p < n; p++) {
        const x = p % w, y = (p / w) | 0, gx = Math.floor(x / scale), gy = Math.floor(y / scale);
        const stroke = Math.pow(s[p], dark * 1.6);
        const shading = 0.35 + 0.65 * sstep(0.05, 0.95, shade[p] / 255);
        // Charcoal skips over the paper tooth, leaving small light specks in dark strokes.
        const tooth = vnoise(gx / 1.6, gy / 1.6, 11) > 0.72 ? 0.25 : 0;
        const v = stroke * shading;
        tone[p] = clamp(v + (1 - v) * tooth * (1 - v), 0, 1);
      }
      const sm = blurPlane(tone, w, h, 0.8 * scale + 0.3); tone.set(sm);
    } else if (o.style === 'colored') {
      const s = dodge(G, w, h, sigma);
      tint = new Float32Array(n * 3);
      const amt = o.colorAmount / 100;
      const soft = PW.newImageData(w, h); soft.data.set(d);
      const col = PW.px.blur(soft, Math.max(0.5, sigma * 0.5)).data;
      for (let p = 0; p < n; p++) {
        const i = p * 4, r = col[i], g = col[i + 1], b = col[i + 2], y = lum(r, g, b);
        // Saturate the local colour a little, as pencil pigment reads stronger than a photo.
        const sr = clamp(y + (r - y) * 1.35, 0, 255), sg = clamp(y + (g - y) * 1.35, 0, 255), sb = clamp(y + (b - y) * 1.35, 0, 255);
        const line = 1 - Math.pow(s[p], dark);                     // line weight 0..1
        const wash = 0.45 * amt;                                    // light colour wash on the paper
        const lineCol = [60 + (sr * 0.62 - 60) * amt, 60 + (sg * 0.62 - 60) * amt, 60 + (sb * 0.62 - 60) * amt];
        const paperCol = [255 + (sr - 255) * wash * (1 - y / 400), 255 + (sg - 255) * wash * (1 - y / 400), 255 + (sb - 255) * wash * (1 - y / 400)];
        for (let c = 0; c < 3; c++) tint[p * 3 + c] = paperCol[c] + (lineCol[c] - paperCol[c]) * line;
        tone[p] = 1;
      }
    } else if (o.style === 'ink') {
      // Difference of gaussians: the darker side of every edge becomes an ink line.
      const s1 = Math.max(0.6, sigma * 0.18);
      const g1 = blurPlane(G, w, h, s1), g2 = blurPlane(G, w, h, s1 * 1.7);
      const eps = 0.55 - (o.darkness / 100) * 0.5;
      for (let p = 0; p < n; p++) {
        const e = ((g2[p] - g1[p]) / 255) * 32;
        tone[p] = 1 - sstep(eps, eps + 0.3, e);
      }
    } else { // cross-hatch
      const sp = Math.max(2.5, o.hatch * scale), lw = Math.max(0.55, sp * 0.13);
      const t = blurPlane(G, w, h, sp * 0.4), s = dodge(G, w, h, sigma);
      const lineD = (v) => { const m = ((v % sp) + sp) % sp; return Math.min(m, sp - m); };
      const ink = (dist) => clamp(lw - dist + 0.5, 0, 1);
      const shift = (o.darkness / 100 - 0.5) * 0.25;
      for (let p = 0; p < n; p++) {
        const x = p % w, y = (p / w) | 0, l = t[p] / 255 - shift;
        // A slight wobble keeps the hatching from looking machine-made.
        const wob = (vnoise(x / (sp * 6), y / (sp * 6), 3) - 0.5) * sp * 0.6;
        let cov = 0;
        if (l < 0.85) cov = Math.max(cov, ink(lineD(x + y + wob) * 0.7071));
        if (l < 0.62) cov = Math.max(cov, ink(lineD(x - y - wob) * 0.7071));
        if (l < 0.4) cov = Math.max(cov, ink(lineD(y + sp / 2 + wob * 0.5)));
        if (l < 0.2) cov = Math.max(cov, ink(lineD(x + sp / 2 - wob * 0.5)));
        tone[p] = Math.min(1 - cov * 0.85, Math.pow(s[p], dark));
      }
    }

    // Paper colour and texture.
    const pap = PW.hexToRgb(o.paperColor);
    const out = PW.newImageData(w, h), od = out.data;
    const inkCol = o.style === 'charcoal' ? [24, 22, 22] : o.style === 'ink' ? [18, 18, 22] : [34, 34, 36];
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      let tex = 1;
      if (o.paper) {
        const x = p % w, y = (p / w) | 0, fx = x / scale, fy = y / scale;
        tex = 1 - 0.055 * vnoise(fx / 2.2, fy / 2.2, 5) - 0.035 * vnoise(fx / 45, fy / 1.6, 9) - 0.03 * vnoise(fx / 90, fy / 90, 2);
      }
      let r, g, b;
      if (tint) { r = tint[p * 3]; g = tint[p * 3 + 1]; b = tint[p * 3 + 2]; }
      else { const v = tone[p]; r = inkCol[0] + (255 - inkCol[0]) * v; g = inkCol[1] + (255 - inkCol[1]) * v; b = inkCol[2] + (255 - inkCol[2]) * v; }
      od[i] = (r * pap.r / 255) * tex; od[i + 1] = (g * pap.g / 255) * tex; od[i + 2] = (b * pap.b / 255) * tex; od[i + 3] = A[p];
    }
    return out;
  }

  PW.define('photo-to-sketch', PW.simpleTool({
    title: 'Drop a photo to turn it into a sketch',
    hint: 'Pencil, charcoal, coloured pencil, ink or cross-hatch. Works best on photos with clear shapes.',
    defaults: { style: 'pencil', darkness: 35, detail: 8, contrast: 0, paper: true, paperColor: '#ffffff', colorAmount: 70, hatch: 7 },
    presets: [
      { label: 'Soft graphite', values: { style: 'pencil', darkness: 20, detail: 12, contrast: -10, paper: true } },
      { label: 'Bold pencil', values: { style: 'pencil', darkness: 70, detail: 6, contrast: 25 } },
      { label: 'Charcoal study', values: { style: 'charcoal', darkness: 45, detail: 10, paperColor: '#f3ede2' } },
      { label: 'Crayon', values: { style: 'colored', darkness: 40, detail: 8, colorAmount: 100, paperColor: '#fffdf8' } },
      { label: 'Comic ink', values: { style: 'ink', darkness: 60, detail: 6, contrast: 20, paper: false } },
    ],
    controls: [
      { type: 'chips', key: 'style', label: 'Style', options: [
        { label: 'Pencil', value: 'pencil', icon: 'pencil' }, { label: 'Charcoal', value: 'charcoal', icon: 'brush' },
        { label: 'Coloured pencil', value: 'colored', icon: 'palette' }, { label: 'Ink outline', value: 'ink', icon: 'pen-tool' },
        { label: 'Cross-hatch', value: 'hatch', icon: 'hash' }] },
      { type: 'slider', key: 'darkness', label: 'Line darkness', min: 0, max: 100, unit: '%', reset: 35 },
      { type: 'slider', key: 'detail', label: 'Detail (blur radius)', min: 1, max: 40, unit: ' px', reset: 8, hint: 'Smaller picks out fine detail. Larger gives broader, softer strokes.' },
      { type: 'slider', key: 'hatch', label: 'Hatch spacing', min: 3, max: 24, unit: ' px', reset: 7, when: (s) => s.style === 'hatch' },
      { type: 'slider', key: 'colorAmount', label: 'Colour amount', min: 0, max: 100, unit: '%', reset: 70, when: (s) => s.style === 'colored' },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
      { type: 'section', label: 'Paper' },
      { type: 'toggle', key: 'paper', label: 'Paper texture' },
      { type: 'color', key: 'paperColor', label: 'Paper colour', swatches: ['#ffffff', '#fffdf8', '#f3ede2', '#efe6d2', '#e8eef5'] },
    ],
    process(src, o, ctx) { return render(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1); },
    suffix: '-sketch',
    caption: (src, out, o) => src.name + ' · ' + ({ pencil: 'Pencil', charcoal: 'Charcoal', colored: 'Coloured pencil', ink: 'Ink outline', hatch: 'Cross-hatch' })[o.style],
    selfTest(t) {
      const def = this;
      const s = t.small('photo.jpg', 200);
      const run = (o, src) => PW.runProcess(def, src || s, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const flat = () => { const c = PW.createCanvas(80, 80), x = PW.ctx2d(c); x.fillStyle = '#6a7a8a'; x.fillRect(0, 0, 80, 80); return PW.makeSource(c, 'flat.png'); };
      const edge = () => { const c = PW.createCanvas(120, 80), x = PW.ctx2d(c); x.fillStyle = '#fff'; x.fillRect(0, 0, 120, 80); x.fillStyle = '#222'; x.fillRect(60, 0, 60, 80); return PW.makeSource(c, 'edge.png'); };
      return (async () => {
        const res = [];
        // Pencil (colour dodge) turns a flat area into blank paper.
        const fl = PW.getData(await run({ style: 'pencil', paper: false }, flat())).data;
        let white = true; for (let i = 0; i < fl.length; i += 4) if (fl[i] < 250) { white = false; break; }
        res.push({ name: 'pencil dodge leaves flat areas as white paper', ok: white });
        // Pencil output is grey.
        const pd = PW.getData(await run({ style: 'pencil', paper: false })).data; let grey = true;
        for (let i = 0; i < pd.length; i += 4) if (Math.abs(pd[i] - pd[i + 1]) > 3 || Math.abs(pd[i + 1] - pd[i + 2]) > 3) { grey = false; break; }
        res.push({ name: 'pencil sketch is grey', ok: grey });
        // Darker lines lower the mean.
        const light = t.stats(await run({ style: 'pencil', darkness: 0 })).mean, darkM = t.stats(await run({ style: 'pencil', darkness: 100 })).mean;
        res.push({ name: 'line darkness darkens the sketch', ok: darkM < light - 5, info: light.toFixed(1) + ' -> ' + darkM.toFixed(1) });
        // Colour amount controls chroma in coloured pencil.
        const chroma = (c) => { const d = PW.getData(c).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return sum / (d.length / 4); };
        const c0 = chroma(await run({ style: 'colored', colorAmount: 0, paper: false })), c1 = chroma(await run({ style: 'colored', colorAmount: 100, paper: false }));
        res.push({ name: 'colour amount adds colour to coloured pencil', ok: c0 < 2 && c1 > 10, info: c0.toFixed(1) + ' -> ' + c1.toFixed(1) });
        // Ink outline: a line along the hard edge, nothing on flat areas.
        const ed = PW.getData(await run({ style: 'ink', paper: false, darkness: 60, detail: 6 }, edge())).data;
        const at = (x, y) => ed[(y * 120 + x) * 4];
        let nearEdge = 255; for (let x = 52; x < 68; x++) nearEdge = Math.min(nearEdge, at(x, 40));
        res.push({ name: 'ink outline draws the edge and leaves flat areas blank', ok: nearEdge < 120 && at(10, 40) > 245 && at(110, 40) > 245, info: 'edge ' + nearEdge + ', flat ' + at(10, 40) + '/' + at(110, 40) });
        // Paper texture and colour change the result.
        res.push({ name: 'paper texture and colour apply', ok: t.diff(await run({ paper: true }), await run({ paper: false })) > 0.005 && t.diff(await run({ paperColor: '#f3ede2' }), await run({})) > 0.01 });
        return res;
      })();
    },
  }));
})(window.PW);
