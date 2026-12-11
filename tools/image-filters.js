/* Photo Filters: hand-tuned film looks with a strength mix, then fine-tune sliders.
 * Each look is a small recipe (exposure, contrast, saturation, split toning, fade, vignette, grain)
 * run per pixel. The look chips show a live thumbnail of your own photo. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('image-filters', [
    '.flt-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}',
    '.flt-chip{display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:4px 4px 5px;border:1px solid var(--line);border-radius:10px;background:var(--surface);cursor:pointer;font:500 11.5px/1.2 var(--font);color:var(--ink-2);text-align:center;transition:border-color .2s,transform .2s var(--spring),background .2s}',
    '.flt-chip:hover{border-color:var(--line-2);transform:translateY(-1px)}',
    '.flt-chip.on{border-color:var(--ink);background:var(--ink);color:var(--paper)}',
    '.flt-chip canvas{width:100%;aspect-ratio:1;border-radius:7px;display:block;background:var(--paper-2);object-fit:cover}',
    '.flt-chip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '@media (max-width:420px){.flt-grid{grid-template-columns:repeat(3,1fr)}}',
  ].join(''));

  /* Look recipes. Values are in 0..1 colour space.
   * exp: exposure multiplier, con: contrast (-1..1), sat: saturation multiplier, vib: vibrance,
   * temp / tint: white balance shift, fade: lifted blacks, crush: dimmed whites,
   * sh / hi: split-tone colours with shA / hiA amounts, mono: black and white, tone: [dark, light] for toned mono,
   * gam: per-channel gamma, mix: partial desaturation (bleach), vig: vignette, grain: film grain. */
  const LOOKS = [
    { id: 'none', label: 'Original' },
    { id: 'noir', label: 'Noir', mono: true, con: 0.45, exp: 0.95, fade: 0.02, vig: 0.35, grain: 0.035 },
    { id: 'warm', label: 'Warm', temp: 0.45, sat: 1.08, con: 0.08, hi: [1, 0.78, 0.5], hiA: 0.12 },
    { id: 'cool', label: 'Cool', temp: -0.42, tint: -0.04, sat: 0.95, con: 0.06, sh: [0.2, 0.35, 0.55], shA: 0.1 },
    { id: 'matte', label: 'Matte', fade: 0.12, crush: 0.06, con: -0.1, sat: 0.88 },
    { id: 'faded', label: 'Faded', fade: 0.18, crush: 0.05, sat: 0.6, con: -0.18, temp: 0.1 },
    { id: 'vivid', label: 'Vivid', sat: 1.35, vib: 0.35, con: 0.18, exp: 1.02 },
    { id: 'chrome', label: 'Chrome', con: 0.22, sat: 1.12, sh: [0.1, 0.22, 0.35], shA: 0.14, hi: [1, 0.93, 0.82], hiA: 0.08 },
    { id: 'sepia', label: 'Sepia', mono: true, tone: [[0.16, 0.09, 0.04], [1, 0.94, 0.8]], con: 0.06, fade: 0.04 },
    { id: 'lomo', label: 'Lomo', sat: 1.3, con: 0.35, vig: 0.6, gam: [0.92, 0.97, 1.12], sh: [0.1, 0.2, 0.45], shA: 0.1 },
    { id: 'teal-orange', label: 'Teal and orange', sh: [0, 0.5, 0.55], shA: 0.3, hi: [1, 0.6, 0.28], hiA: 0.24, con: 0.12, sat: 1.1 },
    { id: 'pastel', label: 'Pastel', fade: 0.15, sat: 0.7, exp: 1.08, con: -0.15, hi: [1, 0.82, 0.9], hiA: 0.12 },
    { id: 'golden', label: 'Golden hour', temp: 0.6, hi: [1, 0.74, 0.35], hiA: 0.2, sat: 1.12, exp: 1.04, fade: 0.03 },
    { id: 'arctic', label: 'Arctic', temp: -0.55, sat: 0.75, exp: 1.06, hi: [0.82, 0.93, 1], hiA: 0.16, fade: 0.05 },
    { id: 'velvet', label: 'Velvet', con: 0.2, sat: 1.18, sh: [0.38, 0.05, 0.28], shA: 0.2, crush: 0.03 },
    { id: 'dusk', label: 'Dusk', sh: [0.28, 0.16, 0.5], shA: 0.28, hi: [1, 0.62, 0.48], hiA: 0.18, con: 0.1, exp: 0.95 },
    { id: 'mono-punch', label: 'Mono punch', mono: true, con: 0.62, exp: 1.02, grain: 0.025 },
    { id: 'bleach', label: 'Bleach', mix: 0.55, con: 0.35, sat: 1.05, exp: 1.02 },
    { id: 'cross', label: 'Cross process', gam: [0.85, 0.92, 1.35], con: 0.2, sat: 1.15, hi: [1, 0.98, 0.6], hiA: 0.15 },
    { id: 'slide', label: 'Slide film', sat: 1.25, con: 0.24, gam: [0.96, 1, 1.05], sh: [0.08, 0.12, 0.3], shA: 0.12, vig: 0.15 },
  ];
  const BY_ID = {}; LOOKS.forEach((l) => { BY_ID[l.id] = l; });

  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  /** Filmic S-curve: steeper mids, soft ends instead of hard clipping. */
  function scurve(v, p) { v = clamp01(v); return v < 0.5 ? 0.5 * Math.pow(2 * v, p) : 1 - 0.5 * Math.pow(2 - 2 * v, p); }
  function hash(x, y, s) { let n = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }

  /** Apply a look (recipe) to one pixel. c is a Float64Array(3) in 0..1, changed in place. */
  function lookPixel(L, c, vigF, gx, gy) {
    let r = c[0], g = c[1], b = c[2];
    if (L.exp) { r *= L.exp; g *= L.exp; b *= L.exp; }
    if (L.temp) { r += L.temp * 0.08; b -= L.temp * 0.08; g += L.temp * 0.015; }
    if (L.tint) { g += L.tint * 0.08; }
    if (L.gam) { r = Math.pow(clamp01(r), L.gam[0]); g = Math.pow(clamp01(g), L.gam[1]); b = Math.pow(clamp01(b), L.gam[2]); }
    if (L.mono) {
      const y = clamp01(lum(r, g, b));
      if (L.tone) { const d = L.tone[0], li = L.tone[1]; r = d[0] + (li[0] - d[0]) * y; g = d[1] + (li[1] - d[1]) * y; b = d[2] + (li[2] - d[2]) * y; }
      else { r = g = b = y; }
    }
    if (L.mix) { const y = lum(r, g, b); r += (y - r) * L.mix; g += (y - g) * L.mix; b += (y - b) * L.mix; }
    if (L.sat != null || L.vib) {
      const y = lum(r, g, b);
      let s = L.sat == null ? 1 : L.sat;
      if (L.vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); s *= 1 + L.vib * (1 - (mx - mn)); }
      r = y + (r - y) * s; g = y + (g - y) * s; b = y + (b - y) * s;
    }
    if (L.con) {
      if (L.con > 0) { const p = 1 + L.con * 1.6; r = scurve(r, p); g = scurve(g, p); b = scurve(b, p); }
      else { const k = 1 + L.con; r = 0.5 + (r - 0.5) * k; g = 0.5 + (g - 0.5) * k; b = 0.5 + (b - 0.5) * k; }
    }
    if (L.sh || L.hi) {
      const y = clamp01(lum(r, g, b));
      if (L.sh) { const w = (1 - y) * (1 - y) * L.shA * 1.6, t = L.sh, ty = lum(t[0], t[1], t[2]); r += (t[0] - ty) * w; g += (t[1] - ty) * w; b += (t[2] - ty) * w; }
      if (L.hi) { const w = y * y * L.hiA * 1.6, t = L.hi, ty = lum(t[0], t[1], t[2]); r += (t[0] - ty) * w; g += (t[1] - ty) * w; b += (t[2] - ty) * w; }
    }
    if (L.fade || L.crush) {
      const lo = L.fade || 0, hi = 1 - (L.crush || 0);
      r = lo + clamp01(r) * (hi - lo); g = lo + clamp01(g) * (hi - lo); b = lo + clamp01(b) * (hi - lo);
    }
    if (L.vig) { const f = 1 - L.vig * vigF; r *= f; g *= f; b *= f; }
    if (L.grain) { const n = (hash(gx, gy, 7) - 0.5) * 2 * L.grain; r += n; g += n; b += n; }
    c[0] = clamp01(r); c[1] = clamp01(g); c[2] = clamp01(b);
  }

  /** Full filter: look at strength, then fine-tune and finishing. */
  function render(srcCanvas, o) {
    const id = PW.getData(srcCanvas), d = id.data, w = id.width, hh = id.height;
    const out = PW.newImageData(w, hh), od = out.data;
    const L = BY_ID[o.look] || BY_ID.none;
    const st = PW.clamp(o.strength, 0, 100) / 100;
    const bri = o.brightness / 100, con = o.contrast / 100, sat = o.saturation / 100, warm = o.warmth / 100;
    const fade = (o.fade || 0) / 100 * 0.25, grain = (o.grain || 0) / 100 * 0.12, vig = (o.vignette || 0) / 100;
    const conK = con >= 0 ? 1 + con * 1.2 : 1 + con * 0.9;
    const satK = sat >= 0 ? 1 + sat * 1.2 : 1 + sat;
    const needVig = !!(L.vig || vig);
    const cx = w / 2, cy = hh / 2;
    const c = new Float64Array(3);
    // Grain uses coordinates in the full image so preview and export look alike.
    const gs = o.__gscale || 1;
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r0 = d[i] / 255, g0 = d[i + 1] / 255, b0 = d[i + 2] / 255;
        let vf = 0;
        if (needVig) { const dd = Math.hypot((x - cx) / cx, (y - cy) / cy) * 0.7071; vf = sstep(0.35, 1.05, dd); }
        const gx = Math.floor(x / gs), gy = Math.floor(y / gs);
        let r = r0, g = g0, b = b0;
        if (L.id !== 'none' && st > 0) {
          c[0] = r0; c[1] = g0; c[2] = b0;
          lookPixel(L, c, vf, gx, gy);
          r = r0 + (c[0] - r0) * st; g = g0 + (c[1] - g0) * st; b = b0 + (c[2] - b0) * st;
        }
        // Fine-tune.
        if (warm) { r += warm * 0.1; g += warm * 0.02; b -= warm * 0.1; }
        if (bri) { if (bri > 0) { r += (1 - r) * bri * 0.6; g += (1 - g) * bri * 0.6; b += (1 - b) * bri * 0.6; } else { r *= 1 + bri * 0.7; g *= 1 + bri * 0.7; b *= 1 + bri * 0.7; } }
        if (con) { r = 0.5 + (r - 0.5) * conK; g = 0.5 + (g - 0.5) * conK; b = 0.5 + (b - 0.5) * conK; }
        if (sat) { const yy = lum(r, g, b); r = yy + (r - yy) * satK; g = yy + (g - yy) * satK; b = yy + (b - yy) * satK; }
        if (fade) { r = fade + clamp01(r) * (1 - fade); g = fade + clamp01(g) * (1 - fade); b = fade + clamp01(b) * (1 - fade); }
        if (vig) { const f = 1 - vig * 0.85 * vf; r *= f; g *= f; b *= f; }
        if (grain) { const n = (hash(gx, gy, 3) - 0.5) * 2 * grain; r += n; g += n; b += n; }
        od[i] = clamp01(r) * 255 + 0.5; od[i + 1] = clamp01(g) * 255 + 0.5; od[i + 2] = clamp01(b) * 255 + 0.5; od[i + 3] = d[i + 3];
      }
    }
    return out;
  }

  /* ---- live thumbnails on the look chips ---- */
  let thumbs = null;          // { [id]: canvas } for the currently mounted panel
  let thumbFor = null, thumbJob = 0;
  function squareThumb(srcCanvas, size) {
    const s = Math.min(srcCanvas.width, srcCanvas.height);
    const c = PW.createCanvas(size, size), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.drawImage(srcCanvas, (srcCanvas.width - s) / 2, (srcCanvas.height - s) / 2, s, s, 0, 0, size, size);
    return c;
  }
  async function paintThumbs(srcCanvas) {
    if (!thumbs) return;
    const my = ++thumbJob;
    const base = squareThumb(srcCanvas, 96);
    for (const L of LOOKS) {
      if (my !== thumbJob || !thumbs) return;
      const t = thumbs[L.id]; if (!t) continue;
      const img = render(base, Object.assign({}, DEFAULTS, { look: L.id, strength: 100, __gscale: 1 }));
      PW.ctx2d(t).putImageData(img, 0, 0);
      await PW.sleep(0);
    }
  }

  const DEFAULTS = { look: 'warm', strength: 100, brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, grain: 0, vignette: 0 };

  PW.define('image-filters', PW.simpleTool({
    title: 'Drop photos to add a film look',
    hint: 'Pick a look, set the strength, then fine-tune. Add several photos to filter them all at once.',
    multiple: true,
    defaults: DEFAULTS,
    controls: [
      { type: 'custom', key: 'look',
        render: (state, set) => {
          thumbs = {};
          const grid = h('div', { class: 'flt-grid', role: 'radiogroup', 'aria-label': 'Looks' });
          LOOKS.forEach((L) => {
            const cv = PW.createCanvas(96, 96); thumbs[L.id] = cv;
            const b = h('button', { type: 'button', class: 'flt-chip', role: 'radio', title: L.label, onClick: () => set('look', L.id) }, cv, h('span', null, L.label));
            b._v = L.id; grid.appendChild(b);
          });
          thumbFor = null;
          return h('div', { class: 'field' }, h('div', { class: 'field-label' }, h('span', null, 'Look')), grid);
        },
        sync: (el, state) => PW.$$('.flt-chip', el).forEach((b) => { const on = b._v === state.look; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }) },
      { type: 'slider', key: 'strength', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100, when: (s) => s.look !== 'none' },
      { type: 'section', label: 'Fine-tune' },
      { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'saturation', label: 'Saturation', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'warmth', label: 'Warmth', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'fade', label: 'Fade', min: 0, max: 100, reset: 0 },
      { type: 'slider', key: 'vignette', label: 'Vignette', min: 0, max: 100, reset: 0 },
      { type: 'slider', key: 'grain', label: 'Grain', min: 0, max: 100, reset: 0 },
      { type: 'button', label: 'Reset fine-tune', icon: 'rotate-ccw', onClick: (s, emit) => { Object.assign(s, { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, grain: 0, vignette: 0 }); emit('brightness'); } },
      { type: 'note', text: 'Double-click a slider to reset it. The same settings are used for every photo in the ZIP.' },
    ],
    process(src, o, ctx) {
      // Grain is sized in full-image pixels so the preview matches the export.
      const opts = Object.assign({}, o, { __gscale: ctx && ctx.scale && ctx.scale < 1 ? ctx.scale : 1 });
      return render(src.canvas, opts);
    },
    afterRender(api, out, p) {
      if (p && p.src && p.src !== thumbFor) { thumbFor = p.src; paintThumbs(p.src.canvas); }
    },
    caption: (src, out, o) => src.name + ' · ' + (BY_ID[o.look] || BY_ID.none).label + (o.look !== 'none' ? ' at ' + o.strength + '%' : ''),
    selfTest(t) {
      const def = this;
      const s = t.small('photo.jpg', 160);
      const run = (o) => PW.runProcess(def, s, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      return (async () => {
        const res = [];
        // Noir is pure black and white.
        const noir = PW.getData(await run({ look: 'noir', strength: 100 })).data;
        let grey = true; for (let i = 0; i < noir.length; i += 4) if (noir[i] !== noir[i + 1] || noir[i + 1] !== noir[i + 2]) { grey = false; break; }
        res.push({ name: 'Noir gives r = g = b', ok: grey });
        // Strength 0 with neutral fine-tune leaves the photo alone.
        res.push({ name: 'strength 0 is the original', ok: t.diff(await run({ look: 'vivid', strength: 0 }), s.canvas) < 0.003 });
        // Warm moves red up relative to blue.
        const rb = (c) => { const d = PW.getData(c).data; let r = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; b += d[i + 2]; } return (r - b) / (d.length / 4); };
        const base = rb(s.canvas), warm = rb(await run({ look: 'warm' })), cool = rb(await run({ look: 'cool' }));
        res.push({ name: 'Warm is warmer and Cool is cooler', ok: warm > base + 5 && cool < base - 5, info: base.toFixed(1) + ' warm ' + warm.toFixed(1) + ' cool ' + cool.toFixed(1) });
        // Strength 50 sits between original and full look.
        const full = await run({ look: 'teal-orange', strength: 100 }), half = await run({ look: 'teal-orange', strength: 50 });
        const dFull = t.diff(full, s.canvas), dHalf = t.diff(half, s.canvas);
        res.push({ name: 'strength 50 is about half way', ok: dHalf > dFull * 0.35 && dHalf < dFull * 0.65, info: dHalf.toFixed(4) + ' vs ' + dFull.toFixed(4) });
        // Fine-tune sliders do something.
        const m0 = t.stats(s.canvas).mean;
        res.push({ name: 'brightness slider brightens', ok: t.stats(await run({ look: 'none', brightness: 60 })).mean > m0 + 15 });
        // At least 16 distinct looks.
        const outs = [];
        for (const L of LOOKS) if (L.id !== 'none') outs.push(await run({ look: L.id }));
        let distinct = true;
        for (let a = 0; a < outs.length; a++) for (let b = a + 1; b < outs.length; b++) if (t.diff(outs[a], outs[b]) < 0.004) distinct = false;
        res.push({ name: outs.length + ' looks, all different', ok: outs.length >= 16 && distinct });
        // Batch export: ZIP with one file per photo.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        try {
          const api = def.mount(host, { meta: PW.toolMeta('image-filters') });
          await api.load([t.files['photo.jpg'], t.files['portrait.jpg']]);
          await t.sleep(300);
          const btn = Array.from(host.querySelectorAll('button')).find((b) => /ZIP/.test(b.textContent));
          const before = t.downloads.length;
          btn.click();
          for (let k = 0; k < 100 && t.downloads.length === before; k++) await t.sleep(100);
          const dl = t.downloads[t.downloads.length - 1];
          const fflate = await PW.lib('fflate');
          const z = fflate.unzipSync(await t.blobBytes(dl.blob));
          const names = Object.keys(z);
          res.push({ name: 'ZIP holds both filtered photos', ok: t.downloads.length > before && names.length === 2 && names.every((n) => /-filtered\.png$/.test(n)), info: names.join(', ') });
          const thumbsOk = PW.$$('.flt-chip canvas', host).length === LOOKS.length;
          res.push({ name: 'look chips have thumbnails', ok: thumbsOk });
        } finally { host.remove(); }
        return res;
      })();
    },
    suffix: '-filtered',
  }));
})(window.PW);
