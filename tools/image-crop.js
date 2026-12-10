/* Image Cropper: drag handles, aspect presets, social sizes, exact pixel values, optional output size. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const RATIOS = [['free', 'Free'], ['original', 'Original'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:4', '3:4'], ['3:2', '3:2'], ['2:3', '2:3'],
    ['16:9', '16:9'], ['9:16', '9:16'], ['4:5', '4:5'], ['5:4', '5:4'], ['21:9', '21:9'], ['custom', 'Custom']];
  const SOCIAL = [
    { label: 'Instagram post', w: 1080, h: 1080 }, { label: 'Instagram portrait', w: 1080, h: 1350 },
    { label: 'Story / Reel', w: 1080, h: 1920 }, { label: 'YouTube thumbnail', w: 1280, h: 720 },
    { label: 'X header', w: 1500, h: 500 }, { label: 'Facebook cover', w: 820, h: 312 },
    { label: 'LinkedIn banner', w: 1584, h: 396 }, { label: 'Open Graph', w: 1200, h: 630 },
  ];

  function aspectOf(o, src) {
    if (o.aspect === 'free') return 0;
    if (o.aspect === 'original') return src.width / src.height;
    if (o.aspect === 'custom') return Math.max(0.01, o.customW) / Math.max(0.01, o.customH);
    const [a, b] = o.aspect.split(':').map(Number); return a / b;
  }
  /** Largest centred rect of the given aspect covering `cover` of the image. */
  function centred(src, a, cover) {
    let w = src.width * cover, hh = src.height * cover;
    if (a) { if (w / hh > a) w = hh * a; else hh = w / a; }
    return { rx: (1 - w / src.width) / 2, ry: (1 - hh / src.height) / 2, rw: w / src.width, rh: hh / src.height };
  }
  function fullOf(api) { const s = api.sources[api.selected]; return s; }

  const tool = PW.simpleTool({
    title: 'Drop an image to crop',
    compare: false,
    previewMax: 1600,
    suffix: '-cropped',
    formats: ['png', 'jpeg', 'webp', 'avif'],
    defaults: { aspect: 'free', customW: 16, customH: 9, rx: 0.1, ry: 0.1, rw: 0.8, rh: 0.8, outW: 0, outH: 0, grid: true },
    controls: [
      { type: 'chips', key: 'aspect', label: 'Aspect ratio', options: RATIOS.map(([v, l]) => ({ label: l, value: v })) },
      { type: 'row', when: (s) => s.aspect === 'custom', items: [
        { type: 'number', key: 'customW', label: 'Width part', min: 0.1, step: 0.1 },
        { type: 'number', key: 'customH', label: 'Height part', min: 0.1, step: 0.1 },
      ] },
      { type: 'chips', key: '__social', label: 'Social sizes', options: SOCIAL.map((p) => ({ label: p.label, value: p.label })),
        apply: (o, s) => { const p = SOCIAL.find((x) => x.label === o.value); s.aspect = 'custom'; s.customW = p.w; s.customH = p.h; s.outW = p.w; s.outH = p.h; s.__social = p.label; } },
      { type: 'section', label: 'Crop area', aside: 'pixels' },
      { type: 'custom', render: (s) => h('div', { class: 'crop-nums', id: 'crop-nums' }) },
      { type: 'row', items: [
        { type: 'button', label: 'Centre', icon: 'crosshair', onClick: (s, emit) => { s.__cmd = 'centre'; emit('__cmd'); } },
        { type: 'button', label: 'Select all', icon: 'maximize', onClick: (s, emit) => { s.__cmd = 'all'; emit('__cmd'); } },
      ] },
      { type: 'toggle', key: 'grid', label: 'Rule-of-thirds grid' },
      { type: 'section', label: 'Output size' },
      { type: 'row', items: [
        { type: 'number', key: 'outW', label: 'Width', min: 0, unit: 'px' },
        { type: 'number', key: 'outH', label: 'Height', min: 0, unit: 'px' },
      ] },
      { type: 'note', text: 'Leave the output size at 0 to keep the cropped pixels as they are.' },
    ],
    process(src, o, ctx) {
      const full = src.full || src;
      if (!ctx.final) return src.canvas; // preview shows the whole image with the crop box on top
      const x = Math.round(o.rx * full.width), y = Math.round(o.ry * full.height);
      const w = Math.max(1, Math.round(o.rw * full.width)), hh = Math.max(1, Math.round(o.rh * full.height));
      let ow = Math.round(o.outW) || 0, oh = Math.round(o.outH) || 0;
      if (ow && !oh) oh = Math.round(ow * hh / w);
      if (oh && !ow) ow = Math.round(oh * w / hh);
      const c = PW.createCanvas(ow || w, oh || hh), cx = PW.ctx2d(c);
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(full.canvas, x, y, w, hh, 0, 0, c.width, c.height);
      return c;
    },
    caption(src, out, o) {
      const w = Math.round(o.rw * src.width), hh = Math.round(o.rh * src.height);
      return 'Crop ' + w + ' × ' + hh + (o.outW || o.outH ? ', saved at ' + (o.outW || '?') + ' × ' + (o.outH || '?') : '') + ' · from ' + src.width + ' × ' + src.height;
    },
    onLoad(api) {
      const src = fullOf(api); if (!src) return;
      Object.assign(api.opts, centred(src, aspectOf(api.opts, src), api.opts.aspect === 'free' ? 0.8 : 0.9));
    },
    setup(api) {
      let box = null, nums = null;
      const o = api.opts;
      const toBox = () => { const c = api.stage.current(); return { x: o.rx * c.width, y: o.ry * c.height, w: o.rw * c.width, h: o.rh * c.height }; };
      const fromBox = (r) => { const c = api.stage.current(); o.rx = r.x / c.width; o.ry = r.y / c.height; o.rw = r.w / c.width; o.rh = r.h / c.height; };
      const caption = () => { const s = fullOf(api); api.stage.caption(tool.caption(s, null, o)); };
      function buildNums() {
        const host = document.getElementById('crop-nums'); if (!host || nums) return;
        const mk = (k, label) => {
          const inp = h('input', { type: 'number', class: 'input', min: 0, step: 1 });
          inp.addEventListener('change', () => {
            const s = fullOf(api), v = Math.max(0, +inp.value || 0);
            if (k === 'x') o.rx = v / s.width; if (k === 'y') o.ry = v / s.height;
            if (k === 'w') { o.rw = Math.max(8, v) / s.width; const a = aspectOf(o, s); if (a) o.rh = (o.rw * s.width / a) / s.height; }
            if (k === 'h') { o.rh = Math.max(8, v) / s.height; const a = aspectOf(o, s); if (a) o.rw = (o.rh * s.height * a) / s.width; }
            o.rw = Math.min(o.rw, 1); o.rh = Math.min(o.rh, 1); o.rx = PW.clamp(o.rx, 0, 1 - o.rw); o.ry = PW.clamp(o.ry, 0, 1 - o.rh);
            if (box) box.set(toBox()); fill(); caption(); api.exportBar.estimate();
          });
          return { k, inp, el: h('label', { class: 'crop-num' }, h('span', null, label), inp) };
        };
        nums = [mk('x', 'X'), mk('y', 'Y'), mk('w', 'W'), mk('h', 'H')];
        nums.forEach((n) => host.appendChild(n.el));
      }
      function fill() {
        const s = fullOf(api); if (!nums || !s) return;
        const v = { x: o.rx * s.width, y: o.ry * s.height, w: o.rw * s.width, h: o.rh * s.height };
        nums.forEach((n) => { if (document.activeElement !== n.inp) n.inp.value = Math.round(v[n.k]); });
      }
      api.__sync = () => {
        const c = api.stage.current(); if (!c) return;
        buildNums();
        if (!box) {
          box = PW.ui.cropBox(api.stage, toBox(), {
            aspect: aspectOf(o, fullOf(api)), grid: o.grid,
            onChange: (r) => { fromBox(r); fill(); caption(); },
            onEnd: () => api.exportBar.estimate(),
          });
        } else box.set(toBox());
        box.el.classList.toggle('no-grid', !o.grid);
        fill();
      };
      api.__onOpt = (k) => {
        const s = fullOf(api); if (!s || !box) return;
        if (k === 'aspect' || k === 'customW' || k === 'customH' || k === '__social') {
          box.setAspect(aspectOf(o, s)); fromBox(box.get());
        }
        if (k === '__cmd') {
          if (o.__cmd === 'all') Object.assign(o, centred(s, aspectOf(o, s), 1));
          else { o.rx = (1 - o.rw) / 2; o.ry = (1 - o.rh) / 2; }
          box.set(toBox());
        }
        fill();
      };
    },
    afterRender(api) { if (api.__sync) api.__sync(); },
    onOption(api, k) { if (api.__onOpt) api.__onOpt(k); },
    selfTest(t) {
      const s = t.small('photo.jpg', 400);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      return (async () => {
        const half = await run({ rx: 0.25, ry: 0.25, rw: 0.5, rh: 0.5 });
        const out = await run({ rx: 0, ry: 0, rw: 1, rh: 1, outW: 100, outH: 0 });
        const r = centred({ width: 400, height: 267 }, 1, 1);
        return [
          { name: 'crops to the chosen rectangle', ok: half.width === Math.round(s.width / 2) && half.height === Math.round(s.height / 2), info: half.width + 'x' + half.height },
          { name: 'output width keeps the aspect', ok: out.width === 100 && out.height === Math.round(100 * s.height / s.width) },
          { name: 'square preset makes a square', ok: Math.abs(r.rw * 400 - r.rh * 267) < 1 },
          { name: 'centre region is not shifted', ok: t.diff(PW.cloneCanvas(half), (() => { const c = PW.createCanvas(half.width, half.height); PW.ctx2d(c).drawImage(s.canvas, Math.round(s.width / 4), Math.round(s.height / 4), half.width, half.height, 0, 0, half.width, half.height); return c; })()) < 0.01 },
        ];
      })();
    },
  });

  PW.addStyle('image-crop', `
    .crop-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .crop-num { display: grid; gap: 4px; font-size: 12px; color: var(--ink-2); }
    .crop-num .input { padding: 6px 8px; font-family: var(--mono); font-size: 13px; }
    .ov-box.no-grid .ov-grid { display: none; }
  `);
  PW.define('image-crop', tool);
})(window.PW);
