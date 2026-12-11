/* Signature Extractor: lift ink off paper as a clean transparent PNG.
 * Automatic (Otsu) or manual threshold, smooth alpha from ink darkness, speck removal by connected
 * components, thinner or bolder strokes, ink recolouring, auto-crop with padding and a fixed output height. */
(function (PW) {
  'use strict';

  function morph(a, w, h, r, grow) {
    const n = w * h, t = new Float32Array(n), ti = new Int32Array(n), o = new Float32Array(n), oi = new Int32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let best = a[i], bi = i;
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) { const v = a[y * w + k]; if (grow ? v > best : v < best) { best = v; bi = y * w + k; } }
      t[i] = best; ti[i] = bi;
    }
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const i = y * w + x; let best = t[i], bi = ti[i];
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) { const v = t[k * w + x]; if (grow ? v > best : v < best) { best = v; bi = ti[k * w + x]; } }
      o[i] = best; oi[i] = bi;
    }
    return { a: o, from: oi };
  }

  /** Otsu's method on a 256-bin histogram: the level that best separates dark ink from light paper. */
  function otsu(hist) {
    let total = 0, sum = 0;
    for (let i = 0; i < 256; i++) { total += hist[i]; sum += i * hist[i]; }
    let wB = 0, sumB = 0, best = -1, first = 128, last = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best * (1 + 1e-9)) { best = between; first = last = t; }
      else if (between >= best * (1 - 1e-9)) last = t;
    }
    // Several levels can split equally well (empty bins between ink and paper): take the middle one.
    return Math.round((first + last) / 2);
  }

  const INKS = { black: '#111111', blue: '#1a2a6c' };
  let lastInfo = null;

  function run(src, o, ctx) {
    const scale = (ctx && ctx.scale) || 1;
    const w = src.width, h = src.height, n = w * h;
    const s = PW.getData(src.canvas).data;
    const L = new Float32Array(n), hist = new Uint32Array(256);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      // Transparent input pixels count as paper.
      const al = s[p + 3] / 255, l = PW.luma(s[p], s[p + 1], s[p + 2]) * al + 255 * (1 - al);
      L[i] = l; hist[Math.round(l)]++;
    }
    const T = o.mode === 'auto' ? otsu(hist) : o.threshold;
    const width = 1 + o.smoothing * 0.8, hi = T + width / 2;
    let a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = PW.clamp((hi - L[i]) / width, 0, 1);

    // Paper colour: the average of pixels that are clearly paper.
    let pr = 0, pg = 0, pb = 0, pk = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) if (L[i] >= hi) { pr += s[p]; pg += s[p + 1]; pb += s[p + 2]; pk++; }
    const P = pk ? [pr / pk, pg / pk, pb / pk] : [255, 255, 255];

    // Remove specks: connected groups of ink smaller than the limit.
    const minArea = Math.round(o.specks * scale * scale);
    if (minArea > 1) {
      const label = new Int32Array(n), stack = new Int32Array(n), members = [];
      for (let start = 0; start < n; start++) {
        if (a[start] <= 0 || label[start]) continue;
        let sp = 0; stack[sp++] = start; label[start] = 1; members.length = 0;
        while (sp) {
          const i = stack[--sp]; members.push(i);
          const x = i % w, y = (i - x) / w;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = yy * w + xx; if (a[j] > 0 && !label[j]) { label[j] = 1; stack[sp++] = j; }
          }
        }
        if (members.length < minArea) for (const i of members) a[i] = 0;
      }
    }

    // Ink colour per pixel (before any thickening, so grown pixels can borrow from their source).
    const fixed = o.ink === 'original' ? null : PW.hexToRgb(o.ink === 'custom' ? o.inkColor : INKS[o.ink]);
    const rgb = new Uint8ClampedArray(n * 3);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      if (fixed) { rgb[i * 3] = fixed.r; rgb[i * 3 + 1] = fixed.g; rgb[i * 3 + 2] = fixed.b; continue; }
      const al = Math.max(a[i], 0.05);
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (s[p + c] - (1 - al) * P[c]) / al;
    }
    if (o.weight) {
      const r = Math.max(1, Math.round(Math.abs(o.weight) * scale));
      const m = morph(a, w, h, r, o.weight > 0); a = m.a;
      if (o.weight > 0 && !fixed) {
        const c2 = new Uint8ClampedArray(rgb);
        for (let i = 0; i < n; i++) { const f = m.from[i]; if (f !== i) { c2[i * 3] = rgb[f * 3]; c2[i * 3 + 1] = rgb[f * 3 + 1]; c2[i * 3 + 2] = rgb[f * 3 + 2]; } }
        rgb.set(c2);
      }
    }

    const img = PW.newImageData(w, h), d = img.data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      d[p] = rgb[i * 3]; d[p + 1] = rgb[i * 3 + 1]; d[p + 2] = rgb[i * 3 + 2]; d[p + 3] = Math.round(a[i] * 255);
      if (a[i] > 0.05) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    let canvas = PW.putData(img);
    if (o.crop && x1 >= 0) {
      const pad = Math.round(o.padding * scale);
      const c = PW.createCanvas(x1 - x0 + 1 + pad * 2, y1 - y0 + 1 + pad * 2);
      PW.ctx2d(c).drawImage(canvas, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1);
      canvas = c;
    }
    if (o.height > 0) {
      const th = Math.max(1, Math.round(o.height * scale));
      canvas = PW.cloneCanvas(canvas, Math.max(1, Math.round((canvas.width * th) / canvas.height)), th);
    }
    if (o.background === 'white') canvas = PW.flatten(canvas, '#ffffff');
    if (!(ctx && ctx.final)) lastInfo = { T, found: x1 >= 0 };
    return canvas;
  }

  const tool = PW.simpleTool({
    title: 'Drop a photo or scan of a signature',
    hint: 'Sign on plain paper, snap a photo in good light, and drop it here.',
    suffix: '-signature',
    formats: ['png', 'webp', 'jpeg'],
    defaults: { mode: 'auto', threshold: 150, smoothing: 35, specks: 20, weight: 0, ink: 'original', inkColor: '#0b3d91', crop: true, padding: 12, height: 0, background: 'transparent' },
    presets: [
      { label: 'Clean scan', values: { mode: 'auto', smoothing: 30, specks: 12, weight: 0 } },
      { label: 'Phone photo', values: { mode: 'auto', smoothing: 45, specks: 40, weight: 0 } },
      { label: 'Faint pencil', values: { mode: 'manual', threshold: 200, smoothing: 50, specks: 30, weight: 1 } },
      { label: 'Documents (black)', values: { ink: 'black', weight: 0, height: 150 } },
    ],
    controls: [
      { type: 'section', label: 'Pick up the ink' },
      { type: 'seg', key: 'mode', label: 'Threshold', options: [['auto', 'Automatic'], ['manual', 'Manual']] },
      { type: 'slider', key: 'threshold', label: 'Level', min: 0, max: 255, reset: 150, when: (s) => s.mode === 'manual', hint: 'Raise it until the paper disappears and the strokes stay whole.' },
      { type: 'custom', render: () => PW.h('p', { class: 'panel-note' }), sync: (el, s) => { el.hidden = s.mode !== 'auto'; el.textContent = lastInfo ? 'Automatic level: ' + lastInfo.T + (lastInfo.found ? '.' : '. No ink found, try Manual.') : ''; } },
      { type: 'slider', key: 'smoothing', label: 'Smooth edges', min: 0, max: 100, unit: '%', reset: 35, hint: 'Soft, anti-aliased strokes. 0 gives a hard cut.' },
      { type: 'slider', key: 'specks', label: 'Remove specks under', min: 0, max: 400, unit: ' px', reset: 20 },
      { type: 'slider', key: 'weight', label: 'Stroke weight', min: -3, max: 3, reset: 0, fmt: (v) => (v === 0 ? 'As drawn' : v < 0 ? 'Thinner ' + -v : 'Bolder ' + v) },
      { type: 'section', label: 'Ink colour' },
      { type: 'seg', key: 'ink', options: [['original', 'Original'], ['black', 'Black'], ['blue', 'Dark blue'], ['custom', 'Custom']] },
      { type: 'color', key: 'inkColor', label: 'Custom ink', when: (s) => s.ink === 'custom', swatches: ['#0b3d91', '#111111', '#7a1020', '#1f6b5c', '#4b2a7a'] },
      { type: 'section', label: 'Output' },
      { type: 'toggle', key: 'crop', label: 'Crop to the signature' },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 200, unit: ' px', reset: 12, when: (s) => s.crop },
      { type: 'number', key: 'height', label: 'Output height', min: 0, max: 4000, unit: 'px', hint: '0 keeps the size. 100 to 200 px suits most documents.' },
      { type: 'seg', key: 'background', label: 'Background', options: [['transparent', 'Transparent'], ['white', 'White']] },
    ],
    process: run,
    caption: (src, out, o) => src.name + ' · ' + (lastInfo ? 'level ' + lastInfo.T + ' · ' : '') + out.width + ' × ' + out.height,
    afterRender(api) { api.panel.refresh(); },
    otsu,
    selfTest(t) {
      const s = t.small('signature.jpg', 600);
      const def = this;
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      return (async () => {
        const out = await run(s, { ink: 'custom', inkColor: '#c01050' });
        const d = PW.getData(out).data;
        let strong = 0, wrong = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { strong++; if (Math.abs(d[i] - 0xc0) > 2 || Math.abs(d[i + 1] - 0x10) > 2 || Math.abs(d[i + 2] - 0x50) > 2) wrong++; }
        const full = await run(s, { crop: false });
        const fs = t.stats(full);
        // Specks: one long stroke and one tiny dot.
        const c = PW.createCanvas(200, 100), x = PW.ctx2d(c); x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 200, 100);
        x.fillStyle = '#202020'; x.fillRect(20, 40, 120, 6); x.fillRect(170, 70, 2, 2);
        const dots = PW.makeSource(c, 'dots.png');
        const keep = await run(dots, { specks: 0, crop: false }), clean = await run(dots, { specks: 10, crop: false });
        const dotA = (cv) => PW.ctx2d(cv, true).getImageData(170, 70, 1, 1).data[3];
        const alphaSum = (cv) => { const e = PW.getData(cv).data; let k = 0; for (let i = 3; i < e.length; i += 4) k += e[i]; return k; };
        const thin = alphaSum(await run(dots, { weight: -1, crop: false })), bold = alphaSum(await run(dots, { weight: 2, crop: false }));
        const sized = await run(s, { height: 120 });
        const hist = new Uint32Array(256); hist[40] = 100; hist[230] = 900;
        const T = otsu(hist);
        return [
          { name: 'auto-crop makes the output smaller than the input', ok: out.width < s.width && out.height < s.height, info: out.width + 'x' + out.height + ' from ' + s.width + 'x' + s.height },
          { name: 'strong pixels use only the chosen ink colour', ok: strong > 200 && wrong === 0, info: strong + ' strong, ' + wrong + ' off-colour' },
          { name: 'paper becomes transparent', ok: fs.transparent > 0.8, info: (fs.transparent * 100).toFixed(1) + '%' },
          { name: 'speck removal drops a tiny dot but keeps the stroke', ok: dotA(keep) > 200 && dotA(clean) === 0 && PW.ctx2d(clean, true).getImageData(60, 43, 1, 1).data[3] > 200 },
          { name: 'bolder strokes hold more ink than thinner', ok: bold > thin * 1.5, info: thin + ' vs ' + bold },
          { name: 'output height is applied', ok: sized.height === 120 },
          { name: 'Otsu splits ink from paper', ok: T >= 40 && T < 230, info: 'level ' + T },
        ];
      })();
    },
  });

  PW.define('signature-extractor', Object.assign(tool, { testSample: 'signature.jpg' }));
})(window.PW);
