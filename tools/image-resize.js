/* Image Resizer: by pixels, percent, longest or shortest side, or a preset size.
 * Aspect lock, fit modes for a fixed box (stretch, fit with padding, fill and crop),
 * smooth or pixelated resampling, "don't enlarge", batch with ZIP. */
(function (PW) {
  'use strict';

  const SCREENS = [
    { label: '4K', w: 3840, h: 2160 }, { label: '1440p', w: 2560, h: 1440 }, { label: 'Full HD', w: 1920, h: 1080 },
    { label: 'HD', w: 1280, h: 720 }, { label: '1024 × 768', w: 1024, h: 768 }, { label: '800 × 600', w: 800, h: 600 },
    { label: 'Phone', w: 1170, h: 2532 }, { label: 'Tablet', w: 2048, h: 2732 },
  ];
  const SOCIAL = [
    { label: 'Instagram square', w: 1080, h: 1080 }, { label: 'Instagram portrait', w: 1080, h: 1350 },
    { label: 'Story / Reel', w: 1080, h: 1920 }, { label: 'YouTube thumbnail', w: 1280, h: 720 },
    { label: 'X post', w: 1600, h: 900 }, { label: 'X header', w: 1500, h: 500 },
    { label: 'Facebook cover', w: 820, h: 312 }, { label: 'LinkedIn banner', w: 1584, h: 396 },
    { label: 'Open Graph', w: 1200, h: 630 }, { label: 'Pinterest pin', w: 1000, h: 1500 },
  ];
  const POS = [['center', 'Centre'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right'],
    ['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']];
  const MAX_SIDE = 20000, MAX_AREA = 150e6;

  /** Work out the output canvas and where the whole image is drawn on it. */
  function plan(sw, sh, o) {
    let s = 1, box = null;
    if (o.mode === 'percent') s = Math.max(0.1, +o.percent || 100) / 100;
    else if (o.mode === 'long') s = (+o.long || Math.max(sw, sh)) / Math.max(sw, sh);
    else if (o.mode === 'short') s = (+o.short || Math.min(sw, sh)) / Math.min(sw, sh);
    else {
      const W = Math.round(+o.width || 0), H = Math.round(+o.height || 0);
      if (o.lock) s = o.anchor === 'h' && H ? H / sh : W ? W / sw : H ? H / sh : 1;
      else if (W && H) box = { W, H };
      else s = W ? W / sw : H ? H / sh : 1;
    }
    let r;
    if (!box) {
      if (o.noEnlarge) s = Math.min(s, 1);
      const cw = Math.max(1, Math.round(sw * s)), ch = Math.max(1, Math.round(sh * s));
      r = { cw, ch, dx: 0, dy: 0, dw: cw, dh: ch, pad: false };
    } else {
      let { W, H } = box;
      const pos = o.pos || 'center';
      const ax = /left/.test(pos) ? 0 : /right/.test(pos) ? 1 : 0.5, ay = /top/.test(pos) ? 0 : /bottom/.test(pos) ? 1 : 0.5;
      if (o.fit === 'stretch') {
        if (o.noEnlarge) { W = Math.min(W, sw); H = Math.min(H, sh); }
        r = { cw: W, ch: H, dx: 0, dy: 0, dw: W, dh: H, pad: false };
      } else if (o.fit === 'cover') {
        let k = Math.max(W / sw, H / sh);
        if (o.noEnlarge && k > 1) { W = Math.max(1, Math.round(W / k)); H = Math.max(1, Math.round(H / k)); k = 1; }
        const dw = sw * k, dh = sh * k;
        r = { cw: W, ch: H, dx: (W - dw) * ax, dy: (H - dh) * ay, dw, dh, pad: false };
      } else {
        let k = Math.min(W / sw, H / sh);
        if (o.noEnlarge) k = Math.min(k, 1);
        const dw = Math.max(1, Math.round(sw * k)), dh = Math.max(1, Math.round(sh * k));
        r = { cw: W, ch: H, dx: Math.round((W - dw) * ax), dy: Math.round((H - dh) * ay), dw, dh, pad: true };
      }
    }
    // keep within what a browser canvas can hold
    let k = Math.min(1, MAX_SIDE / r.cw, MAX_SIDE / r.ch, Math.sqrt(MAX_AREA / (r.cw * r.ch)));
    if (k < 1) r = scalePlan(r, k);
    return r;
  }
  function scalePlan(r, k) {
    return { cw: Math.max(1, Math.round(r.cw * k)), ch: Math.max(1, Math.round(r.ch * k)), dx: r.dx * k, dy: r.dy * k, dw: r.dw * k, dh: r.dh * k, pad: r.pad };
  }

  /** Draw `src` (canvas) into the plan. Smooth uses repeated halving for big reductions. */
  function render(src, r, o) {
    const c = PW.createCanvas(r.cw, r.ch), x = PW.ctx2d(c);
    if (r.pad && !o.padTransparent) { x.fillStyle = o.padColor || '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
    if (o.resample === 'pixel') {
      x.imageSmoothingEnabled = false;
      x.drawImage(src, r.dx, r.dy, r.dw, r.dh);
      return c;
    }
    let cur = src, cw = src.width, ch = src.height;
    while (cw / 2 >= r.dw && ch / 2 >= r.dh && cw > 2 && ch > 2) { cw = Math.round(cw / 2); ch = Math.round(ch / 2); cur = PW.cloneCanvas(cur, cw, ch); }
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(cur, r.dx, r.dy, r.dw, r.dh);
    return c;
  }

  function ratioText(w, hh) {
    const g = (a, b) => (b ? g(b, a % b) : a), d = g(w, hh);
    const a = w / d, b = hh / d;
    return a <= 50 && b <= 50 ? a + ':' + b : (w / hh).toFixed(2) + ':1';
  }

  const presetApply = (list) => (opt, s) => {
    const p = list.find((x) => x.label === opt.value);
    Object.assign(s, { mode: 'px', width: p.w, height: p.h, lock: false, fit: s.fit === 'stretch' ? 'cover' : s.fit });
    s.__size = p.label;
  };

  const tool = PW.simpleTool({
    title: 'Drop images to resize',
    hint: 'One photo or a whole batch. JPG, PNG, WebP, AVIF, GIF and more.',
    multiple: true,
    compare: false,
    previewMax: 4000,
    suffix: '-resized',
    formats: ['source', 'png', 'jpeg', 'webp', 'avif', 'bmp'],
    format: 'source',
    quality: 90,
    defaults: { mode: 'px', width: 1280, height: 853, lock: true, anchor: 'w', percent: 50, long: 1600, short: 1080,
      fit: 'contain', padTransparent: false, padColor: '#ffffff', pos: 'center', resample: 'smooth', noEnlarge: false },
    controls: [
      { type: 'seg', key: 'mode', label: 'Resize by', options: [['px', 'Pixels'], ['percent', 'Percent'], ['long', 'Long side'], ['short', 'Short side']] },
      { type: 'row', when: (s) => s.mode === 'px', items: [
        { type: 'number', key: 'width', label: 'Width', min: 0, unit: 'px' },
        { type: 'number', key: 'height', label: 'Height', min: 0, unit: 'px' },
      ] },
      { type: 'toggle', key: 'lock', label: 'Lock aspect ratio', hint: 'Change one side and the other follows.', when: (s) => s.mode === 'px' },
      { type: 'button', label: 'Swap width and height', icon: 'arrow-down-up', when: (s) => s.mode === 'px' && !s.lock,
        onClick: (s, emit) => { const w = s.width; s.width = s.height; s.height = w; emit('height'); } },
      { type: 'note', when: (s) => s.mode === 'px' && !s.lock && (!s.width || !s.height), text: 'Leave one side at 0 and it follows the image shape.' },
      { type: 'slider', key: 'percent', label: 'Scale', min: 1, max: 400, unit: '%', reset: 50, when: (s) => s.mode === 'percent' },
      { type: 'number', key: 'long', label: 'Longest side', min: 1, unit: 'px', when: (s) => s.mode === 'long' },
      { type: 'number', key: 'short', label: 'Shortest side', min: 1, unit: 'px', when: (s) => s.mode === 'short' },
      { type: 'section', label: 'Fit into the size', aside: 'width and height', when: (s) => s.mode === 'px' && !s.lock && s.width > 0 && s.height > 0 },
      { type: 'seg', key: 'fit', label: 'Fit', when: (s) => s.mode === 'px' && !s.lock && s.width > 0 && s.height > 0,
        options: [['stretch', 'Stretch'], ['contain', 'Fit inside'], ['cover', 'Fill and crop']] },
      { type: 'toggle', key: 'padTransparent', label: 'Transparent padding', hint: 'JPG fills it with white.', when: (s) => s.mode === 'px' && !s.lock && s.width > 0 && s.height > 0 && s.fit === 'contain' },
      { type: 'color', key: 'padColor', label: 'Padding colour', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e9e5de'],
        when: (s) => s.mode === 'px' && !s.lock && s.width > 0 && s.height > 0 && s.fit === 'contain' && !s.padTransparent },
      { type: 'select', key: 'pos', label: 'Position', options: POS, when: (s) => s.mode === 'px' && !s.lock && s.width > 0 && s.height > 0 && s.fit !== 'stretch' },
      { type: 'section', label: 'Size presets' },
      { type: 'chips', key: '__size', label: 'Screens', options: SCREENS.map((p) => ({ label: p.label, value: p.label })), apply: presetApply(SCREENS) },
      { type: 'chips', key: '__size', label: 'Social', options: SOCIAL.map((p) => ({ label: p.label, value: p.label })), apply: presetApply(SOCIAL) },
      { type: 'section', label: 'Quality' },
      { type: 'seg', key: 'resample', label: 'Resampling', options: [['smooth', 'Smooth'], ['pixel', 'Pixelated']] },
      { type: 'note', when: (s) => s.resample === 'pixel', text: 'Nearest neighbour keeps hard edges. Best for pixel art at whole-number scales like 200% or 400%.' },
      { type: 'toggle', key: 'noEnlarge', label: "Don't enlarge", hint: 'Images smaller than the target keep their size.' },
    ],
    process(src, o, ctx) {
      const full = src.full || src;
      let r = plan(full.width, full.height, o);
      if (!ctx.final) { const k = Math.min(1, 1600 / Math.max(r.cw, r.ch)); if (k < 1) r = scalePlan(r, k); }
      return render(full.canvas, r, o);
    },
    caption(src, out, o) {
      const r = plan(src.width, src.height, o);
      return src.name + ' · ' + src.width + ' × ' + src.height + ' → ' + r.cw + ' × ' + r.ch + ' (' + ratioText(r.cw, r.ch) + ')';
    },
    onLoad(api) {
      const s = api.sources[api.selected];
      if (s && api.sources.length === 1 && api.opts.lock) {
        // start from the image's own size
        api.opts.width = s.width; api.opts.height = s.height; api.opts.anchor = 'w';
        if (api.panel) api.panel.refresh();
      }
    },
    onOption(api, k) {
      const o = api.opts, s = api.sources[api.selected];
      if (k === 'width') o.anchor = 'w';
      if (k === 'height') o.anchor = 'h';
      if (k !== '__size' && k !== 'pos' && k !== 'fit') o.__size = null;
      if (s && o.lock && (k === 'width' || k === 'height' || k === 'lock')) {
        if (o.anchor === 'h' && o.height) o.width = Math.max(1, Math.round(o.height * s.width / s.height));
        else if (o.width) o.height = Math.max(1, Math.round(o.width * s.height / s.width));
        api.panel.refresh();
      }
    },
    selfTest(t) {
      const PW = t.PW, s = t.small('photo.jpg', 400);
      const run = (x) => PW.runProcess(this, s, Object.assign({}, this.defaults, x), { scale: 1, final: true });
      // 2x2 pixel art for the nearest-neighbour check
      const px = PW.createCanvas(2, 2), pd = PW.getData(px);
      [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]].forEach((c, i) => { pd.data.set([c[0], c[1], c[2], 255], i * 4); });
      PW.putData(pd, px);
      const art = PW.makeSource(px, 'art.png');
      return (async () => {
        const half = await run({ mode: 'percent', percent: 50 });
        const lockW = await run({ mode: 'px', lock: true, anchor: 'w', width: 200 });
        const fitIn = await run({ mode: 'px', lock: false, width: 300, height: 300, fit: 'contain', padTransparent: true });
        const cover = await run({ mode: 'px', lock: false, width: 300, height: 300, fit: 'cover' });
        const stretch = await run({ mode: 'px', lock: false, width: 120, height: 300, fit: 'stretch' });
        const big = await run({ mode: 'long', long: 900, noEnlarge: true });
        const shortSide = await run({ mode: 'short', short: 100 });
        const nn = await PW.runProcess(this, art, Object.assign({}, this.defaults, { mode: 'percent', percent: 400, resample: 'pixel' }), { scale: 1, final: true });
        const nd = PW.getData(nn).data, at = (x, y) => Array.from(nd.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 3)).join(',');
        const fs = t.stats(fitIn), cs = t.stats(cover);
        return [
          { name: '50% halves both sides', ok: half.width === 200 && half.height === Math.round(s.height / 2), info: half.width + 'x' + half.height },
          { name: 'locked width keeps the aspect ratio', ok: lockW.width === 200 && lockW.height === Math.round(200 * s.height / s.width), info: lockW.width + 'x' + lockW.height },
          { name: 'fit inside pads with transparency', ok: fitIn.width === 300 && fitIn.height === 300 && fs.transparent > 0.2 && fs.transparent < 0.5, info: fs.transparent.toFixed(2) },
          { name: 'fill and crop covers the box', ok: cover.width === 300 && cover.height === 300 && cs.transparent === 0 },
          { name: 'stretch uses the exact size', ok: stretch.width === 120 && stretch.height === 300 },
          { name: "don't enlarge keeps small images", ok: big.width === 400 && big.height === s.height },
          { name: 'short side target', ok: Math.min(shortSide.width, shortSide.height) === 100 },
          { name: 'pixelated keeps hard edges', ok: nn.width === 8 && at(0, 0) === '255,0,0' && at(3, 3) === '255,0,0' && at(4, 0) === '0,255,0' && at(7, 7) === '255,255,255' && at(0, 4) === '0,0,255' },
        ];
      })();
    },
  });
  tool.plan = plan;
  PW.define('image-resize', tool);
})(window.PW);
