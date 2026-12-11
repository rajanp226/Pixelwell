/* Batch Resize: resize a whole set of images the same way.
 * By width, height, both (fit inside, pad, fill and crop, stretch), percent, longest or shortest side,
 * keep ratio, don't enlarge, social and screen presets, smooth or pixelated resampling,
 * output format and quality, file names, per-file sizes and a ZIP. Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';

  const PRESETS = [
    { label: 'Instagram square', w: 1080, h: 1080 }, { label: 'Instagram portrait', w: 1080, h: 1350 },
    { label: 'Story / Reel', w: 1080, h: 1920 }, { label: 'Facebook post', w: 1200, h: 630 },
    { label: 'Facebook cover', w: 820, h: 312 }, { label: 'X post', w: 1600, h: 900 }, { label: 'X header', w: 1500, h: 500 },
    { label: 'LinkedIn post', w: 1200, h: 627 }, { label: 'LinkedIn banner', w: 1584, h: 396 },
    { label: 'YouTube thumbnail', w: 1280, h: 720 }, { label: 'Pinterest pin', w: 1000, h: 1500 }, { label: 'Open Graph', w: 1200, h: 630 },
  ];
  const SCREENS = [
    { label: '4K', w: 3840, h: 2160 }, { label: 'Full HD', w: 1920, h: 1080 }, { label: 'HD', w: 1280, h: 720 },
    { label: 'Web large', long: 2048 }, { label: 'Web medium', long: 1200 }, { label: 'Email', long: 800 }, { label: 'Thumbnail', long: 300 },
  ];
  const POS = [['center', 'Centre'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right'],
    ['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']];
  const MAX_SIDE = 16384, MAX_AREA = 120e6;

  const DEFAULTS = {
    mode: 'width', width: 1200, height: 800, keepRatio: true, fit: 'inside', pos: 'center',
    padTransparent: false, padColor: '#ffffff', percent: 50, long: 1600, short: 1080,
    noEnlarge: true, resample: 'smooth', format: 'keep', quality: 90, suffix: '-resized',
  };

  /** Where the image goes: output size, the source region and where it lands. All in full-size pixels. */
  function plan(W, H, o) {
    const full = { sx: 0, sy: 0, sw: W, sh: H };
    const simple = (w, hh) => {
      w = Math.max(1, Math.round(w)); hh = Math.max(1, Math.round(hh));
      return Object.assign({ cw: w, ch: hh, dx: 0, dy: 0, dw: w, dh: hh, pad: false }, full);
    };
    const cap = (s) => (o.noEnlarge ? Math.min(1, s) : s);
    let r;
    if (o.mode === 'percent') { const s = cap(Math.max(1, +o.percent || 100) / 100); r = simple(W * s, H * s); }
    else if (o.mode === 'long') { const s = cap((+o.long || Math.max(W, H)) / Math.max(W, H)); r = simple(W * s, H * s); }
    else if (o.mode === 'short') { const s = cap((+o.short || Math.min(W, H)) / Math.min(W, H)); r = simple(W * s, H * s); }
    else if (o.mode === 'width') {
      const s = cap((+o.width || W) / W);
      r = simple(W * s, o.keepRatio ? H * s : H);
    } else if (o.mode === 'height') {
      const s = cap((+o.height || H) / H);
      r = simple(o.keepRatio ? W * s : W, H * s);
    } else {
      let bw = Math.round(+o.width || W), bh = Math.round(+o.height || H);
      const pos = o.pos || 'center';
      const ax = /left/.test(pos) ? 0 : /right/.test(pos) ? 1 : 0.5, ay = /top/.test(pos) ? 0 : /bottom/.test(pos) ? 1 : 0.5;
      if (o.fit === 'stretch') {
        if (o.noEnlarge) { bw = Math.min(bw, W); bh = Math.min(bh, H); }
        r = simple(bw, bh);
      } else if (o.fit === 'inside') {
        const s = cap(Math.min(bw / W, bh / H)); r = simple(W * s, H * s);
      } else if (o.fit === 'cover') {
        let k = Math.max(bw / W, bh / H);
        if (o.noEnlarge && k > 1) { bw = Math.max(1, Math.round(bw / k)); bh = Math.max(1, Math.round(bh / k)); k = 1; }
        const sw = Math.min(W, bw / k), sh = Math.min(H, bh / k);
        r = { cw: bw, ch: bh, sx: (W - sw) * ax, sy: (H - sh) * ay, sw, sh, dx: 0, dy: 0, dw: bw, dh: bh, pad: false };
      } else { // pad: fit inside, then fill the rest of the box
        const k = cap(Math.min(bw / W, bh / H));
        const dw = Math.max(1, Math.round(W * k)), dh = Math.max(1, Math.round(H * k));
        r = Object.assign({ cw: bw, ch: bh, dx: Math.round((bw - dw) * ax), dy: Math.round((bh - dh) * ay), dw, dh, pad: true }, full);
      }
    }
    const k = Math.min(1, MAX_SIDE / r.cw, MAX_SIDE / r.ch, Math.sqrt(MAX_AREA / (r.cw * r.ch)));
    if (k < 1) {
      r.cw = Math.max(1, Math.round(r.cw * k)); r.ch = Math.max(1, Math.round(r.ch * k));
      r.dx = Math.round(r.dx * k); r.dy = Math.round(r.dy * k);
      r.dw = Math.max(1, Math.round(r.dw * k)); r.dh = Math.max(1, Math.round(r.dh * k));
    }
    return r;
  }

  function render(K, src, r, o, k) {
    const c = PW.createCanvas(r.cw * k, r.ch * k), x = PW.ctx2d(c);
    if (r.pad && !o.padTransparent) { x.fillStyle = o.padColor || '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
    const piece = K.resample(src, r.sx * k, r.sy * k, r.sw * k, r.sh * k, r.dw * k, r.dh * k, o.resample === 'pixel');
    x.drawImage(piece, Math.round(r.dx * k), Math.round(r.dy * k));
    return c;
  }

  const both = (s) => s.mode === 'both';
  function spec(K) {
    const presetApply = (list) => (opt, s) => {
      const p = list.find((x) => x.label === opt.value);
      if (p.long) Object.assign(s, { mode: 'long', long: p.long });
      else Object.assign(s, { mode: 'both', width: p.w, height: p.h, fit: s.fit === 'inside' || s.fit === 'stretch' ? 'cover' : s.fit });
      s.__preset = p.label;
    };
    return {
      id: 'batch-resize', title: 'Drop images to resize', icon: 'maximize-2', zipName: 'resized-images',
      hint: 'Add as many as you like. Every image gets the same new size, and nothing leaves your device.',
      defaults: DEFAULTS, suffix: '-resized', runLabel: (n) => 'Resize ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'maximize-2', runVerb: 'Resizing',
      output: { formats: ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp'] },
      controls: () => [
        { type: 'section', label: 'New size' },
        { type: 'select', key: 'mode', label: 'Resize by', options: [['width', 'Width'], ['height', 'Height'], ['both', 'Width and height'], ['percent', 'Percent'], ['long', 'Longest side'], ['short', 'Shortest side']] },
        { type: 'number', key: 'width', label: 'Width', min: 1, unit: 'px', when: (s) => s.mode === 'width' },
        { type: 'number', key: 'height', label: 'Height', min: 1, unit: 'px', when: (s) => s.mode === 'height' },
        { type: 'row', when: both, items: [
          { type: 'number', key: 'width', label: 'Width', min: 1, unit: 'px' },
          { type: 'number', key: 'height', label: 'Height', min: 1, unit: 'px' },
        ] },
        { type: 'button', label: 'Swap width and height', icon: 'arrow-down-up', when: both, onClick: (s, emit) => { const w = s.width; s.width = s.height; s.height = w; emit('height'); } },
        { type: 'toggle', key: 'keepRatio', label: 'Keep aspect ratio', hint: 'Off changes only the side you set.', when: (s) => s.mode === 'width' || s.mode === 'height' },
        { type: 'seg', key: 'fit', label: 'Fit', when: both, options: [['inside', 'Fit inside'], ['pad', 'Pad'], ['cover', 'Fill and crop'], ['stretch', 'Stretch']] },
        { type: 'note', when: both, text: (s) => ({
          inside: 'Keeps the shape. Each image fits within the box, so sizes can differ.',
          pad: 'Keeps the shape and pads to the exact box size.',
          cover: 'Fills the exact box and trims what sticks out.',
          stretch: 'Uses the exact box size and may squash the image.' })[s.fit] },
        { type: 'select', key: 'pos', label: 'Position', options: POS, when: (s) => both(s) && (s.fit === 'pad' || s.fit === 'cover') },
        { type: 'toggle', key: 'padTransparent', label: 'Transparent padding', hint: 'JPG and BMP use the fill colour below instead.', when: (s) => both(s) && s.fit === 'pad' },
        { type: 'color', key: 'padColor', label: 'Padding colour', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e9e5de'], when: (s) => both(s) && s.fit === 'pad' && !s.padTransparent },
        { type: 'slider', key: 'percent', label: 'Scale', min: 1, max: 400, unit: '%', reset: 50, when: (s) => s.mode === 'percent' },
        { type: 'number', key: 'long', label: 'Longest side', min: 1, unit: 'px', when: (s) => s.mode === 'long' },
        { type: 'number', key: 'short', label: 'Shortest side', min: 1, unit: 'px', when: (s) => s.mode === 'short' },
        { type: 'toggle', key: 'noEnlarge', label: "Don't enlarge", hint: 'Images already smaller than the target keep their size.' },
        { type: 'section', label: 'Presets' },
        { type: 'chips', key: '__preset', label: 'Social', options: PRESETS.map((p) => ({ label: p.label, value: p.label })), apply: presetApply(PRESETS) },
        { type: 'chips', key: '__preset', label: 'Screens and web', options: SCREENS.map((p) => ({ label: p.label, value: p.label })), apply: presetApply(SCREENS) },
        { type: 'section', label: 'Resampling' },
        { type: 'seg', key: 'resample', label: 'Method', options: [['smooth', 'Smooth'], ['pixel', 'Pixelated']] },
        { type: 'note', when: (s) => s.resample === 'pixel', text: 'Keeps hard edges. Best for pixel art at whole-number scales.' },
      ],
      onOption: (api, key) => { if (key !== '__preset') api.o.__preset = null; },
      size: (it, o) => { const r = plan(it.width, it.height, o); return { w: r.cw, h: r.ch }; },
      process: (src, it, o, ctx) => render(K, src, plan(it.width, it.height, o), o, ctx.k),
    };
  }

  PW.define('batch-resize', {
    testFiles: ['photo.jpg', 'portrait.jpg'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, spec(PW.batchKit)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    plan,
    async selfTest(t) {
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([t.files['photo.jpg'], t.files['portrait.jpg'], t.files['logo.png']]);
      const [A, B, L] = api.items;
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const w300 = await run({ mode: 'width', width: 300, keepRatio: true, format: 'keep', noEnlarge: true });
      const cover = await run({ mode: 'both', width: 200, height: 200, fit: 'cover', format: 'png' });
      const coverImg = await PW.readImage(cover[0].blob);
      const pad = await run({ mode: 'both', width: 300, height: 300, fit: 'pad', padTransparent: true, format: 'png' });
      const padImg = await PW.readImage(pad[0].blob);
      const big = await run({ mode: 'long', long: 6000, noEnlarge: true, format: 'keep' });
      const half = await run({ mode: 'percent', percent: 50, noEnlarge: true });
      const stretch = await run({ mode: 'both', width: 120, height: 333, fit: 'stretch' });
      Object.assign(api.o, { mode: 'long', long: 400, format: 'jpeg', quality: 80, naming: 'numbered', prefix: 'img-', start: 1, pad: 2 });
      api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const files = fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob));
      const names = Object.keys(files).sort();
      const first = await PW.readImage(new t.window.File([files['img-01.jpg']], 'a.jpg', { type: 'image/jpeg' }));
      host.remove();
      const ps = t.stats(padImg.canvas), cs = t.stats(coverImg.canvas);
      return [
        { name: 'width 300 keeps the aspect ratio', ok: w300[0].w === 300 && w300[0].h === Math.round(300 * A.height / A.width) && w300[1].w === 300, info: w300.map((r) => r.w + 'x' + r.h).join(' ') },
        { name: 'keep format keeps JPG and PNG', ok: w300[0].fmt === 'jpeg' && w300[2].fmt === 'png' && w300[2].blob.type === 'image/png' },
        { name: 'fill and crop gives the exact box with no gaps', ok: coverImg.width === 200 && coverImg.height === 200 && cs.transparent === 0 && cover[1].w === 200, info: coverImg.width + 'x' + coverImg.height },
        { name: 'pad leaves transparent bars', ok: padImg.width === 300 && padImg.height === 300 && ps.transparent > 0.15, info: ps.transparent.toFixed(2) },
        { name: "don't enlarge keeps small images", ok: big[0].w === A.width && big[0].h === A.height && big[2].w === L.width },
        { name: '50 percent halves both sides', ok: half[1].w === Math.round(B.width / 2) && half[1].h === Math.round(B.height / 2), info: half[1].w + 'x' + half[1].h },
        { name: 'stretch uses the exact size', ok: stretch.every((r) => r && r.w === 120 && r.h === 333) },
        { name: 'ZIP has numbered JPG files at the new size', ok: names.join(',') === 'img-01.jpg,img-02.jpg,img-03.jpg' && files['img-01.jpg'][0] === 0xff && Math.max(first.width, first.height) === 400, info: names.join(',') + ' ' + first.width + 'x' + first.height },
      ];
    },
  });
})(window.PW);
