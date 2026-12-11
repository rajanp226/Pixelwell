/* Green Screen Remover: chroma key in YCbCr space.
 * Green, blue or a picked key colour, similarity and smoothness, spill suppression, edge shrink and feather,
 * and a new background: transparent, a colour, your own image (cover fit, optional blur) or the blurred original. */
(function (PW) {
  'use strict';

  /* ---------- small pixel helpers (local to this tool) ---------- */
  function gaussBoxes(sigma) {
    const n = 3, ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let lo = Math.floor(ideal); if (lo % 2 === 0) lo--;
    const m = Math.round((12 * sigma * sigma - n * lo * lo - 4 * n * lo - 3 * n) / (-4 * lo - 4));
    const out = []; for (let i = 0; i < n; i++) out.push(i < m ? lo : lo + 2);
    return out;
  }
  function boxPass(src, dst, w, h, r, horizontal) {
    const len = horizontal ? w : h, lines = horizontal ? h : w, inv = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const at = (k) => (horizontal ? l * w + PW.clamp(k, 0, len - 1) : PW.clamp(k, 0, len - 1) * w + l);
      let acc = 0;
      for (let k = -r - 1; k < r; k++) acc += src[at(k)];
      for (let k = 0; k < len; k++) { acc += src[at(k + r)] - src[at(k - r - 1)]; dst[at(k)] = acc * inv; }
    }
  }
  function blur1(a, w, h, sigma) {
    if (sigma < 0.3) return a;
    const tmp = new Float32Array(a.length);
    gaussBoxes(sigma).forEach((b) => { const r = (b - 1) >> 1; if (r < 1) return; boxPass(a, tmp, w, h, r, true); boxPass(tmp, a, w, h, r, false); });
    return a;
  }
  function erode(a, w, h, r) {
    const n = w * h, t = new Float32Array(n), o = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = 1; for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) { const v = a[y * w + k]; if (v < m) m = v; }
      t[y * w + x] = m;
    }
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      let m = 1; for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) { const v = t[k * w + x]; if (v < m) m = v; }
      o[y * w + x] = m;
    }
    return o;
  }

  const cbOf = (r, g, b) => -0.168736 * r - 0.331264 * g + 0.5 * b;
  const crOf = (r, g, b) => 0.5 * r - 0.418688 * g - 0.081312 * b;

  /** Average chroma of the pixels where the wanted channel clearly dominates. */
  function findKey(d, w, h, mode) {
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
    let sr = 0, sg = 0, sb = 0, k = 0;
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      if (d[i + 3] < 128) continue;
      const ok = mode === 'blue' ? b > r * 1.2 + 12 && b > g * 1.1 + 12 : g > r * 1.2 + 12 && g > b * 1.2 + 12;
      if (ok) { sr += r; sg += g; sb += b; k++; }
    }
    if (k < 20) return mode === 'blue' ? { r: 0, g: 71, b: 187 } : { r: 0, g: 177, b: 64 };
    return { r: Math.round(sr / k), g: Math.round(sg / k), b: Math.round(sb / k) };
  }
  function keyColour(o, d, w, h) {
    return o.key === 'custom' ? PW.hexToRgb(o.keyColor) : findKey(d, w, h, o.key);
  }

  function coverDraw(ctx, img, w, h) {
    const iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }

  let lastKey = null;

  function run(src, o, ctx) {
    const scale = (ctx && ctx.scale) || 1;
    const w = src.width, h = src.height, n = w * h;
    const data = PW.getData(src.canvas), s = data.data;
    const key = keyColour(o, s, w, h);
    if (!(ctx && ctx.final)) lastKey = key;
    const kcb = cbOf(key.r, key.g, key.b), kcr = crOf(key.r, key.g, key.b);
    const klen = Math.hypot(kcb, kcr) || 1, ux = kcb / klen, uy = kcr / klen;
    const simU = o.similarity * 0.9, smU = 0.5 + o.smoothness * 0.6;
    let alpha = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const cb = cbOf(s[p], s[p + 1], s[p + 2]), cr = crOf(s[p], s[p + 1], s[p + 2]);
      alpha[i] = PW.clamp((Math.hypot(cb - kcb, cr - kcr) - simU) / smU, 0, 1);
    }
    if (o.shrink > 0) alpha = erode(alpha, w, h, Math.max(1, Math.round(o.shrink * scale)));
    if (o.feather > 0) blur1(alpha, w, h, o.feather * scale * 0.6);
    for (let i = 0; i < n; i++) alpha[i] *= s[i * 4 + 3] / 255;

    // Spill: remove the part of each pixel's chroma that points towards the key colour, keeping its brightness.
    const fg = new Uint8ClampedArray(s.length), amt = o.spill / 100;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      let r = s[p], g = s[p + 1], b = s[p + 2];
      if (amt > 0 && alpha[i] > 0) {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        let cb = cbOf(r, g, b), cr = crOf(r, g, b);
        const proj = cb * ux + cr * uy;
        if (proj > 0) { cb -= amt * proj * ux; cr -= amt * proj * uy; }
        r = y + 1.402 * cr; g = y - 0.344136 * cb - 0.714136 * cr; b = y + 1.772 * cb;
      }
      fg[p] = r; fg[p + 1] = g; fg[p + 2] = b;
    }

    const out = PW.newImageData(w, h), od = out.data;
    if (o.view === 'matte') {
      for (let i = 0, p = 0; i < n; i++, p += 4) { const v = Math.round(alpha[i] * 255); od[p] = od[p + 1] = od[p + 2] = v; od[p + 3] = 255; }
      return out;
    }
    let bgd = null;
    if (o.bg === 'color' || (o.bg === 'image' && o.bgImage) || o.bg === 'blur') {
      const c = PW.createCanvas(w, h), x = PW.ctx2d(c, true);
      if (o.bg === 'color') { x.fillStyle = o.bgColor; x.fillRect(0, 0, w, h); bgd = x.getImageData(0, 0, w, h); }
      else {
        if (o.bg === 'image') { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); coverDraw(x, o.bgImage.canvas, w, h); }
        else x.drawImage(src.canvas, 0, 0);
        bgd = x.getImageData(0, 0, w, h);
        const radius = o.bgBlur * scale;
        if (radius >= 0.5) bgd = PW.px.blur(bgd, radius);
      }
    }
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const a = alpha[i];
      if (!bgd) { od[p] = fg[p]; od[p + 1] = fg[p + 1]; od[p + 2] = fg[p + 2]; od[p + 3] = Math.round(a * 255); continue; }
      const b = bgd.data;
      od[p] = fg[p] * a + b[p] * (1 - a); od[p + 1] = fg[p + 1] * a + b[p + 1] * (1 - a); od[p + 2] = fg[p + 2] * a + b[p + 2] * (1 - a); od[p + 3] = 255;
    }
    return out;
  }

  const tool = PW.simpleTool({
    title: 'Drop a green screen photo',
    hint: 'Green or blue backdrops, or any even colour you pick.',
    suffix: '-keyed',
    formats: ['png', 'webp', 'avif', 'jpeg'],
    defaults: { key: 'green', keyColor: '#00b140', similarity: 35, smoothness: 15, spill: 60, shrink: 0, feather: 0, bg: 'transparent', bgColor: '#ffffff', bgImage: null, bgBlur: 0, view: 'result' },
    presets: [
      { label: 'Green screen', values: { key: 'green', similarity: 35, smoothness: 15, spill: 60, shrink: 0, feather: 0 } },
      { label: 'Blue screen', values: { key: 'blue', similarity: 35, smoothness: 15, spill: 60, shrink: 0, feather: 0 } },
      { label: 'Soft hair', values: { similarity: 28, smoothness: 35, spill: 80, shrink: 0, feather: 0.5 } },
      { label: 'Tight edges', values: { similarity: 42, smoothness: 8, spill: 70, shrink: 1, feather: 0.5 } },
    ],
    controls: [
      { type: 'section', label: 'Key colour' },
      { type: 'seg', key: 'key', options: [['green', 'Green'], ['blue', 'Blue'], ['custom', 'Picked', 'pipette']] },
      { type: 'color', key: 'keyColor', label: 'Picked colour', when: (s) => s.key === 'custom', swatches: ['#00b140', '#16c440', '#0047bb', '#1e90ff', '#ff00ff'] },
      { type: 'custom', render: () => PW.h('p', { class: 'panel-note gs-found' }), sync: (el) => {
        const hex = lastKey ? PW.rgbToHex(lastKey.r, lastKey.g, lastKey.b) : null;
        PW.clear(el).append(hex ? PW.h('span', { class: 'gs-dot', style: { background: hex } }) : '', (hex ? 'Keying ' + hex + '. ' : '') + 'Click the backdrop to pick the exact colour.');
      } },
      { type: 'slider', key: 'similarity', label: 'Similarity', min: 0, max: 100, unit: '%', reset: 35, hint: 'Higher removes more shades of the key colour.' },
      { type: 'slider', key: 'smoothness', label: 'Smoothness', min: 0, max: 100, unit: '%', reset: 15, hint: 'Softens the edge between subject and backdrop.' },
      { type: 'slider', key: 'spill', label: 'Spill suppression', min: 0, max: 100, unit: '%', reset: 60, hint: 'Removes the green or blue glow on hair and edges.' },
      { type: 'section', label: 'Edges' },
      { type: 'slider', key: 'shrink', label: 'Shrink edge', min: 0, max: 5, unit: ' px', reset: 0 },
      { type: 'slider', key: 'feather', label: 'Feather', min: 0, max: 10, step: 0.5, unit: ' px', reset: 0 },
      { type: 'section', label: 'New background' },
      { type: 'seg', key: 'bg', options: [['transparent', 'None'], ['color', 'Colour'], ['image', 'Image'], ['blur', 'Blurred']] },
      { type: 'color', key: 'bgColor', label: 'Background colour', when: (s) => s.bg === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#2f6fa8', '#e0552e', '#1f6b5c'] },
      { type: 'file', key: 'bgImage', label: 'Background image', button: 'Choose image', when: (s) => s.bg === 'image', hint: 'Fills the frame, cropped to fit.' },
      { type: 'slider', key: 'bgBlur', label: 'Background blur', min: 0, max: 40, unit: ' px', reset: 0, when: (s) => s.bg === 'image' || s.bg === 'blur' },
      { type: 'note', text: 'Blurred uses a soft copy of the original photo behind the subject.', when: (s) => s.bg === 'blur' },
      { type: 'section', label: 'View' },
      { type: 'seg', key: 'view', options: [['result', 'Result', 'image'], ['matte', 'Matte', 'eye']], hint: 'The matte view is saved as a black and white matte.' },
    ],
    process: run,
    caption: (src, out, o) => src.name + ' · ' + (o.view === 'matte' ? 'matte' : o.bg === 'transparent' ? 'transparent background' : o.bg + ' background') + ' · ' + out.width + ' × ' + out.height,
    onOption(api, k) { if (k === 'bg' && api.opts.bg === 'blur' && !api.opts.bgBlur) { api.opts.bgBlur = 16; api.panel.refresh(); } },
    afterRender(api, out, prev) { api.__prev = prev; api.panel.refresh(); },
    setup(api) {
      const st = api.stage;
      st.view.classList.add('gs-pick');
      st.view.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.compare-handle,.stage-tools')) return;
        const prev = api.__prev; if (!prev) return;
        const p = st.toImage(e), c = prev.src.canvas;
        const x = Math.round(p.x), y = Math.round(p.y); if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
        const x0 = Math.max(0, x - 2), y0 = Math.max(0, y - 2);
        const d = PW.ctx2d(c, true).getImageData(x0, y0, Math.min(5, c.width - x0), Math.min(5, c.height - y0)).data;
        let r = 0, g = 0, b = 0, k = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
        api.opts.key = 'custom'; api.opts.keyColor = PW.rgbToHex(r / k, g / k, b / k);
        api.panel.refresh(); api.render();
      });
    },
    selfTest(t) {
      const s = t.small('greenscreen.jpg', 500);
      const def = this;
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => PW.ctx2d(c, true).getImageData(Math.round(x), Math.round(y), 1, 1).data;
      const swatch = (cols) => {
        const c = PW.createCanvas(90, 30), x = PW.ctx2d(c);
        cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(i * 30, 0, 30, 30); });
        return PW.makeSource(c, 'swatch.png');
      };
      return (async () => {
        const out = await run(s, {});
        const W = s.width, H = s.height;
        const sw = swatch(['#00ff00', '#e02020', '#2050e0']);
        const g = await run(sw, {}), b = await run(sw, { key: 'blue' });
        const spillSrc = swatch(['#00b140', '#a0c070', '#00b140']);
        const s0 = px(await run(spillSrc, { spill: 0 }), 45, 15), s1 = px(await run(spillSrc, { spill: 100 }), 45, 15);
        const col = await run(s, { bg: 'color', bgColor: '#ff0000' });
        const matte = await run(s, { view: 'matte' });
        const base = t.stats(out).transparent, wide = t.stats(await run(s, { similarity: 100 })).transparent;
        return [
          { name: 'backdrop corners turn transparent', ok: px(out, 3, 3)[3] === 0 && px(out, W - 3, 3)[3] === 0 },
          { name: 'face stays opaque', ok: px(out, W / 2, H * 0.4)[3] === 255, info: 'alpha ' + px(out, W / 2, H * 0.4)[3] },
          { name: 'pure green keyed, red and blue kept', ok: px(g, 15, 15)[3] === 0 && px(g, 45, 15)[3] === 255 && px(g, 75, 15)[3] === 255 },
          { name: 'blue key removes blue and keeps green', ok: px(b, 75, 15)[3] === 0 && px(b, 15, 15)[3] === 255 },
          { name: 'spill suppression lowers green on a greenish subject', ok: s1[1] < s0[1] - 10, info: s0[1] + ' -> ' + s1[1] },
          { name: 'colour background fills the keyed area', ok: px(col, 3, 3)[0] > 250 && px(col, 3, 3)[1] < 10 && px(col, 3, 3)[3] === 255 },
          { name: 'matte view is black and white', ok: px(matte, 3, 3)[0] === 0 && px(matte, W / 2, H * 0.4)[0] === 255 },
          { name: 'similarity changes how much is removed', ok: wide > base + 0.05, info: base.toFixed(2) + ' vs ' + wide.toFixed(2) },
        ];
      })();
    },
  });

  PW.addStyle('green-screen', `
    .gs-pick .stage-canvas { cursor: crosshair; }
    .gs-found { display: flex; align-items: center; gap: 8px; }
    .gs-dot { flex: none; width: 14px; height: 14px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .2); }
  `);
  PW.define('green-screen', Object.assign(tool, { testSample: 'greenscreen.jpg' }));
})(window.PW);
