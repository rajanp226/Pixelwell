/* Threshold: pure two-colour output at a cut-off you choose, found automatically (Otsu), or worked
 * out locally for unevenly lit scans (adaptive). Live histogram with the cut, channel choice, invert,
 * custom dark and light colours, transparent light or dark areas, smoothing and dithering. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('threshold-image', [
    '.thr-hist{position:relative;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);overflow:hidden;cursor:ew-resize;touch-action:none}',
    '.thr-hist canvas{display:block;width:100%;height:84px}',
    '.thr-hist .thr-bar{height:8px;background:linear-gradient(90deg,#000,#fff)}',
    '.thr-hist-meta{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font:500 12px/1.3 var(--font);color:var(--muted)}',
    '.thr-hist-meta b{font-family:var(--mono);color:var(--ink)}',
  ].join(''));

  const METHODS = [['luma', 'Brightness (luminance)'], ['average', 'Average of R, G, B'], ['max', 'Brightest channel'], ['red', 'Red channel'], ['green', 'Green channel'], ['blue', 'Blue channel']];

  function grayOf(method) {
    switch (method) {
      case 'average': return (r, g, b) => (r + g + b) / 3;
      case 'max': return (r, g, b) => Math.max(r, g, b);
      case 'red': return (r) => r;
      case 'green': return (r, g) => g;
      case 'blue': return (r, g, b) => b;
      default: return (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }

  /** Gray plane (Float32, 0..255) of an ImageData, plus its 256-bin histogram (opaque-ish pixels only). */
  function grayPlane(id, method) {
    const d = id.data, n = id.width * id.height, g = new Float32Array(n), hist = new Uint32Array(256), f = grayOf(method);
    for (let p = 0; p < n; p++) {
      const i = p * 4, v = f(d[i], d[i + 1], d[i + 2]);
      g[p] = v;
      if (d[i + 3] > 16) hist[Math.round(v)]++;
    }
    return { g, hist };
  }

  /** Otsu's method: the cut that best separates the histogram into two classes. Returns 0..255. */
  function otsu(hist) {
    let total = 0, sum = 0;
    for (let i = 0; i < 256; i++) { total += hist[i]; sum += i * hist[i]; }
    if (!total) return 128;
    let wB = 0, sumB = 0, best = -1, cut = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; cut = t; }
    }
    // Pixels at or below the class boundary are dark, so the cut sits just above it.
    return cut + 1;
  }

  const BAYER = (function () {
    let m = [[0]];
    while (m.length < 8) {
      const n = m.length, o = [];
      for (let y = 0; y < n * 2; y++) { o.push([]); for (let x = 0; x < n * 2; x++) o[y].push(4 * m[y % n][x % n] + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]); }
      m = o;
    }
    const f = new Float32Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) f[y * 8 + x] = (m[y][x] + 0.5) / 64;
    return f;
  })();

  /** Returns { id, cut, hist }: id is the two-colour image. */
  function render(canvas, o, scale) {
    const orig = PW.getData(canvas);
    let work = orig;
    const sm = (o.smooth || 0) * scale;
    if (sm >= 0.5) work = PW.px.blur(orig, sm);
    const w = orig.width, hh = orig.height, n = w * hh;
    const { g, hist } = grayPlane(work, o.method);
    const isDark = new Uint8Array(n);
    let cut = o.threshold;
    if (o.mode === 'otsu') cut = otsu(hist);

    if (o.mode === 'adaptive') {
      // Local mean with a separable running box (rows, then columns); memory stays at two float planes.
      // A pixel is dark when it is darker than its surroundings by more than the offset.
      const r = Math.max(1, Math.round(o.radius * scale));
      const tmp = new Float32Array(n), mean = new Float32Array(n);
      for (let y = 0; y < hh; y++) {
        const row = y * w; let acc = 0;
        for (let x = 0; x <= Math.min(w - 1, r); x++) acc += g[row + x];
        for (let x = 0; x < w; x++) {
          const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
          tmp[row + x] = acc / (x1 - x0 + 1);
          if (x + r + 1 < w) acc += g[row + x + r + 1];
          if (x - r >= 0) acc -= g[row + x - r];
        }
      }
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = 0; y <= Math.min(hh - 1, r); y++) acc += tmp[y * w + x];
        for (let y = 0; y < hh; y++) {
          const y0 = Math.max(0, y - r), y1 = Math.min(hh - 1, y + r);
          mean[y * w + x] = acc / (y1 - y0 + 1);
          if (y + r + 1 < hh) acc += tmp[(y + r + 1) * w + x];
          if (y - r >= 0) acc -= tmp[(y - r) * w + x];
        }
      }
      for (let p = 0; p < n; p++) isDark[p] = g[p] < mean[p] - o.offset ? 1 : 0;
    } else if (o.dither === 'bayer') {
      // Shift tones so the cut lands at mid gray, then compare against the ordered pattern.
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const p = y * w + x, v = PW.clamp(g[p] - cut + 128, 0, 255) / 255;
        isDark[p] = v < BAYER[(y & 7) * 8 + (x & 7)] ? 1 : 0;
      }
    } else if (o.dither === 'fs' || o.dither === 'atkinson') {
      const buf = new Float32Array(n);
      for (let p = 0; p < n; p++) buf[p] = PW.clamp(g[p] - cut + 128, 0, 255);
      const fs = o.dither === 'fs';
      for (let y = 0; y < hh; y++) {
        const ltr = y % 2 === 0, dir = ltr ? 1 : -1;
        for (let xi = 0; xi < w; xi++) {
          const x = ltr ? xi : w - 1 - xi, p = y * w + x, old = buf[p], nv = old < 128 ? 0 : 255;
          isDark[p] = nv === 0 ? 1 : 0;
          const e = old - nv;
          const add = (xx, yy, k) => { if (xx >= 0 && xx < w && yy < hh) buf[yy * w + xx] += e * k; };
          if (fs) { add(x + dir, y, 7 / 16); add(x - dir, y + 1, 3 / 16); add(x, y + 1, 5 / 16); add(x + dir, y + 1, 1 / 16); }
          else { add(x + dir, y, 1 / 8); add(x + 2 * dir, y, 1 / 8); add(x - dir, y + 1, 1 / 8); add(x, y + 1, 1 / 8); add(x + dir, y + 1, 1 / 8); add(x, y + 2, 1 / 8); }
        }
      }
    } else {
      for (let p = 0; p < n; p++) isDark[p] = g[p] < cut ? 1 : 0;
    }

    const dc = PW.hexToRgb(o.dark), lc = PW.hexToRgb(o.light);
    const out = PW.newImageData(w, hh), od = out.data, sd = orig.data;
    for (let p = 0; p < n; p++) {
      let dark = isDark[p];
      if (o.invert) dark = 1 - dark;
      const c = dark ? dc : lc, i = p * 4;
      od[i] = c.r; od[i + 1] = c.g; od[i + 2] = c.b;
      const clear = (o.clear === 'light' && !dark) || (o.clear === 'dark' && dark);
      od[i + 3] = clear ? 0 : sd[i + 3];
    }
    return { id: out, cut, hist };
  }

  // Histogram widget state (one tool page at a time).
  let hist = null, cutShown = 128, histEl = null;

  function drawHist(state) {
    if (!histEl) return;
    const c = histEl._canvas, x = PW.ctx2d(c), W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    const css = (typeof getComputedStyle === 'function' && document.documentElement) ? getComputedStyle(document.documentElement) : null;
    const ink = (css && css.getPropertyValue('--ink').trim()) || '#1f1c18';
    const accent = (css && css.getPropertyValue('--persimmon').trim()) || '#e4572e';
    const cut = state.mode === 'fixed' ? state.threshold : cutShown;
    if (hist) {
      let mx = 0; for (let i = 0; i < 256; i++) mx = Math.max(mx, hist[i]);
      const lg = Math.log(1 + mx) || 1;
      for (let i = 0; i < 256; i++) {
        const v = hist[i] ? Math.log(1 + hist[i]) / lg : 0, bh = v * (H - 4);
        const isDarkSide = state.invert ? i >= cut : i < cut;
        x.fillStyle = isDarkSide ? ink : 'rgba(127,127,127,.45)';
        x.globalAlpha = isDarkSide ? 0.85 : 1;
        x.fillRect((i / 256) * W, H - bh, W / 256 + 0.6, bh);
      }
      x.globalAlpha = 1;
    }
    if (state.mode !== 'adaptive') {
      const cx = Math.round((cut / 256) * W) + 0.5;
      x.fillStyle = accent; x.fillRect(cx - 1, 0, 2, H);
    }
    histEl._value.textContent = state.mode === 'adaptive' ? 'local' : String(Math.round(cut));
    histEl._mode.textContent = state.mode === 'otsu' ? 'Auto cut' : state.mode === 'adaptive' ? 'Cut changes across the image' : 'Cut';
  }

  function histControl(state, set) {
    const c = PW.createCanvas(512, 168);
    const value = h('b', null, '128'), mode = h('span', null, 'Cut');
    const box = h('div', { class: 'thr-hist', title: 'Click or drag to set the cut' }, c, h('div', { class: 'thr-bar' }));
    const el = h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Histogram')), box,
      h('div', { class: 'thr-hist-meta' }, h('span', null, 'Left of the line turns dark'), h('span', null, mode, ' ', value)));
    el._canvas = c; el._value = value; el._mode = mode;
    let down = false;
    const pick = (e) => {
      const r = box.getBoundingClientRect(); if (!r.width) return;
      const v = Math.round(PW.clamp((e.clientX - r.left) / r.width, 0, 1) * 255);
      if (state.mode !== 'fixed') state.mode = 'fixed';
      set('threshold', v);
    };
    box.addEventListener('pointerdown', (e) => { down = true; try { box.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } pick(e); });
    box.addEventListener('pointermove', (e) => { if (down) pick(e); });
    box.addEventListener('pointerup', () => { down = false; });
    histEl = el;
    return el;
  }

  PW.define('threshold-image', PW.simpleTool({
    title: 'Drop images to turn them pure black and white',
    hint: 'Great for scans, stencils and signatures. Add a whole batch and save them all as a ZIP.',
    multiple: true,
    defaults: { mode: 'fixed', threshold: 128, radius: 20, offset: 10, method: 'luma', invert: false, dark: '#000000', light: '#ffffff', clear: 'none', dither: 'none', smooth: 0 },
    presets: [
      { label: 'Auto', values: { mode: 'otsu', dither: 'none', invert: false, clear: 'none', smooth: 0 } },
      { label: 'Clean scan', values: { mode: 'adaptive', radius: 25, offset: 12, smooth: 0.5, invert: false, dark: '#000000', light: '#ffffff', clear: 'none' } },
      { label: 'Ink on clear', values: { mode: 'adaptive', radius: 25, offset: 12, smooth: 0.5, invert: false, dark: '#000000', clear: 'light' } },
      { label: 'Stencil', values: { mode: 'otsu', smooth: 3, dither: 'none', invert: false, clear: 'none' } },
      { label: '1-bit dither', values: { mode: 'fixed', threshold: 128, dither: 'fs', smooth: 0, clear: 'none' } },
      { label: 'Blueprint', values: { mode: 'otsu', dither: 'none', invert: true, dark: '#123a7a', light: '#e8f0ff', clear: 'none', smooth: 1 } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Cut-off', options: [['fixed', 'Manual'], ['otsu', 'Auto'], ['adaptive', 'Adaptive']] },
      { type: 'slider', key: 'threshold', label: 'Threshold', min: 0, max: 255, reset: 128, when: (s) => s.mode === 'fixed', hint: 'Pixels darker than this turn dark. The rest turn light.' },
      { type: 'note', text: 'Auto finds the cut that best splits dark from light (Otsu\'s method), separately for each image.', when: (s) => s.mode === 'otsu' },
      { type: 'note', text: 'Adaptive compares each pixel with its neighbourhood, so shadows and uneven lighting on scans and photos of paper do not turn into black patches.', when: (s) => s.mode === 'adaptive' },
      { type: 'slider', key: 'radius', label: 'Neighbourhood', min: 2, max: 150, unit: ' px', reset: 20, when: (s) => s.mode === 'adaptive', hint: 'A bit larger than your text strokes works well.' },
      { type: 'slider', key: 'offset', label: 'Sensitivity offset', min: -30, max: 60, reset: 10, when: (s) => s.mode === 'adaptive', hint: 'Higher keeps paper texture and noise out.' },
      { type: 'custom', render: (s, set) => histControl(s, set), sync: (el, s) => drawHist(s) },
      { type: 'select', key: 'method', label: 'Measure', options: METHODS, hint: 'A colour channel picks out ink of a certain colour, like a red stamp on blue lines.' },
      { type: 'slider', key: 'smooth', label: 'Smooth first', min: 0, max: 10, step: 0.5, unit: ' px', reset: 0, hint: 'Cleans up speckles and grain before the cut.' },
      { type: 'select', key: 'dither', label: 'Dithering', options: [['none', 'None (hard cut)'], ['bayer', 'Ordered pattern'], ['fs', 'Floyd-Steinberg'], ['atkinson', 'Atkinson']], when: (s) => s.mode !== 'adaptive',
        hint: 'Dots of dark and light that keep the shading.' },
      { type: 'toggle', key: 'invert', label: 'Invert', hint: 'Swap which side turns dark.' },
      { type: 'section', label: 'Colours' },
      { type: 'row', items: [
        { type: 'color', key: 'dark', label: 'Dark', swatches: ['#000000', '#1d2b45', '#123a7a', '#6b1f2a', '#2b1d12'] },
        { type: 'color', key: 'light', label: 'Light', swatches: ['#ffffff', '#f4e3c3', '#e8f0ff', '#ffe066', '#ff5fa2'] },
      ] },
      { type: 'seg', key: 'clear', label: 'Transparent', options: [['none', 'Nothing'], ['light', 'Light areas'], ['dark', 'Dark areas']],
        hint: 'Transparent light areas lift ink, signatures and line art off the paper. Save as PNG to keep it.' },
    ],
    formats: ['png', 'webp', 'avif', 'jpeg', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-threshold',
    process(src, o, ctx) {
      const r = render(src.canvas, o, (ctx && ctx.scale) || 1);
      if (ctx && !ctx.final) { hist = r.hist; cutShown = r.cut; }
      return r.id;
    },
    afterRender(api) { drawHist(api.opts); },
    caption: (src, out, o) => src.name + ' · ' + (o.mode === 'adaptive' ? 'adaptive cut' : (o.mode === 'otsu' ? 'auto cut at ' + Math.round(cutShown) : 'cut at ' + o.threshold)) + (o.clear !== 'none' ? ', ' + o.clear + ' areas transparent' : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const colours = (c) => { const d = PW.getData(c).data, set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return set; };
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      return (async () => {
        const s = t.small('photo.jpg', 220);
        const out = await run(s, {});
        const cols = colours(out);
        // Bimodal test image: left half gray 60, right half gray 190
        const bc = PW.createCanvas(40, 20), bx = PW.ctx2d(bc);
        bx.fillStyle = 'rgb(60,60,60)'; bx.fillRect(0, 0, 20, 20); bx.fillStyle = 'rgb(190,190,190)'; bx.fillRect(20, 0, 20, 20);
        const bimodal = PW.makeSource(bc, 'b.png');
        const auto = render(bc, Object.assign({}, this.defaults, { mode: 'otsu' }), 1);
        const clear = await run(bimodal, { mode: 'otsu', clear: 'light' });
        const coloured = await run(bimodal, { mode: 'otsu', dark: '#123a7a', light: '#ffe066', invert: true });
        // Uneven lighting: gradient paper with darker text strokes; adaptive should find the strokes everywhere
        const ac = PW.createCanvas(120, 40), ax = PW.ctx2d(ac);
        const grd = ax.createLinearGradient(0, 0, 120, 0); grd.addColorStop(0, 'rgb(70,70,70)'); grd.addColorStop(1, 'rgb(250,250,250)');
        ax.fillStyle = grd; ax.fillRect(0, 0, 120, 40);
        ax.fillStyle = 'rgba(0,0,0,0.35)'; ax.fillRect(10, 18, 100, 4);
        const ad = await run(PW.makeSource(ac, 'a.png'), { mode: 'adaptive', radius: 10, offset: 8 });
        const fs = await run(s, { dither: 'fs' });
        return [
          { name: 'output has exactly two colours', ok: cols.size === 2 && cols.has('0,0,0') && cols.has('255,255,255'), info: [...cols].slice(0, 4).join(' | ') },
          { name: 'Otsu cut falls between the two gray levels', ok: auto.cut > 60 && auto.cut <= 190, info: String(auto.cut) },
          { name: 'light areas can be made transparent', ok: px(clear, 30, 10)[3] === 0 && px(clear, 5, 10)[3] === 255 },
          { name: 'custom colours and invert swap the sides', ok: px(coloured, 5, 10).slice(0, 3).join() === '255,224,102' && px(coloured, 30, 10).slice(0, 3).join() === '18,58,122' },
          { name: 'adaptive finds the stroke in shadow and in light', ok: px(ad, 15, 20)[0] === 0 && px(ad, 105, 20)[0] === 0 && px(ad, 15, 5)[0] === 255 && px(ad, 105, 5)[0] === 255 },
          { name: 'dithered output is still two colours', ok: colours(fs).size === 2 },
        ];
      })();
    },
  }));
})(window.PW);
