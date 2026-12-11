/* Rotate, Flip & Crop: one pass for one image or many, always in the order rotate, flip, crop.
 * Quarter turns, a fine straighten angle (crop to fill, grow canvas or keep size, fill colour or transparent),
 * flips, crop to a ratio with a 3 x 3 anchor and crop size, or a free crop box,
 * per-image framing on the live preview, optional output size, format, names, sizes and a ZIP.
 * Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = { turn: 0, angle: 0, fit: 'trim', transparent: false, fill: '#ffffff', flipH: false, flipV: false,
    crop: 'ratio', ratio: '1:1', ratioW: 3, ratioH: 2, anchor: 'center', fx: 0.5, fy: 0.5, zoom: 100,
    freeX: 0.1, freeY: 0.1, freeW: 0.8, freeH: 0.8,
    outMode: 'none', outW: 1200, outH: 1200, noEnlarge: false, view: 'frame', format: 'keep', quality: 92, suffix: '-edited' };

  let api0 = null, spec0 = null;

  /** Size after the quarter turn and the straighten step. */
  function stage1Size(K, it, o) {
    const odd = o.turn === 90 || o.turn === 270;
    const tw = odd ? it.height : it.width, th = odd ? it.width : it.height;
    return K.rotatedSize(tw, th, +o.angle || 0, o.fit);
  }
  /** Step 1 and 2: rotate (turn, then straighten), then flip. Works at any preview scale. */
  function rotateFlip(K, src, o) {
    const turned = o.turn ? K.rotate(src, o.turn, {}) : src;
    return K.rotate(turned, +o.angle || 0, { mode: o.fit, fill: o.transparent ? null : o.fill, flipH: o.flipH, flipV: o.flipV });
  }
  function posFor(K, it, o) {
    const own = K.state(it).pos; if (own) return own;
    const a = o.anchor === 'custom' ? { fx: o.fx, fy: o.fy } : K.anchorPos(o.anchor);
    return { fx: a.fx, fy: a.fy, zoom: PW.clamp(o.zoom / 100, 0.05, 1) };
  }
  function freeFor(K, it, o) { return K.state(it).free || { x: o.freeX, y: o.freeY, w: o.freeW, h: o.freeH }; }
  /** Step 3: the crop rectangle in the rotated image (full-size pixels). */
  function cropFor(K, it, o) {
    const s = stage1Size(K, it, o);
    if (o.crop === 'ratio') {
      const p = posFor(K, it, o);
      return K.intRect(K.cropRect(s.w, s.h, K.aspectOf(o, s.w, s.h), p.fx, p.fy, p.zoom), s.w, s.h);
    }
    if (o.crop === 'free') {
      const f = freeFor(K, it, o);
      return K.intRect({ x: f.x * s.w, y: f.y * s.h, w: f.w * s.w, h: f.h * s.h }, s.w, s.h);
    }
    return { x: 0, y: 0, w: s.w, h: s.h };
  }
  function outSize(r, o) {
    let w = r.w, hh = r.h;
    if (o.outMode === 'width' && +o.outW > 0) { w = Math.round(+o.outW); hh = Math.round(w * r.h / r.w); }
    if (o.outMode === 'height' && +o.outH > 0) { hh = Math.round(+o.outH); w = Math.round(hh * r.w / r.h); }
    if (o.noEnlarge && w > r.w) { w = r.w; hh = r.h; }
    return { w: Math.max(1, w), h: Math.max(1, hh) };
  }
  function describe(o) {
    const b = [];
    if (o.turn) b.push('turned ' + o.turn + '°');
    if (+o.angle) b.push('straightened ' + (o.angle > 0 ? '+' : '') + o.angle + '°');
    if (o.flipH) b.push('flipped across');
    if (o.flipV) b.push('flipped upside down');
    if (o.crop !== 'none') b.push(o.crop === 'free' ? 'free crop' : 'cropped ' + (o.ratio === 'custom' ? o.ratioW + ':' + o.ratioH : o.ratio));
    return b.join(', ');
  }

  function spec(K) {
    let box = null;
    const cropOn = (s) => s.crop !== 'none';
    const handCount = () => (api0 ? api0.items.filter((it) => K.state(it).pos || K.state(it).free).length : 0);
    function nudge(dx, dy) {
      const api = api0, it = api && api.items[api.sel], o = api && api.o; if (!it || o.crop === 'none') return;
      const s = stage1Size(K, it, o), step = Math.max(s.w, s.h) * 0.02;
      if (o.crop === 'ratio') K.state(it).pos = K.dragPos(s.w, s.h, K.aspectOf(o, s.w, s.h), posFor(K, it, o), dx * step, dy * step);
      else {
        const f = Object.assign({}, freeFor(K, it, o));
        f.x = PW.clamp(f.x + (dx * step) / s.w, 0, 1 - f.w); f.y = PW.clamp(f.y + (dy * step) / s.h, 0, 1 - f.h);
        K.state(it).free = f;
      }
      api.itemChanged(it);
    }
    const turnBy = (d) => (s, emit) => { s.turn = (s.turn + d + 360) % 360; emit('turn'); };
    return {
      id: 'image-transform', title: 'Drop images to rotate, flip and crop', icon: 'square-stack', zipName: 'transformed-images',
      hint: 'One photo or hundreds. Each one is turned, then flipped, then cropped, in that order.',
      defaults: DEFAULTS, compare: false,
      runLabel: (n) => 'Apply to ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'square-stack', runVerb: 'Working on',
      output: { formats: ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp'] },
      controls: () => [
        { type: 'section', label: '1. Rotate' },
        { type: 'seg', key: 'turn', label: 'Turn clockwise', options: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']] },
        { type: 'row', items: [
          { type: 'button', label: 'Left', icon: 'rotate-ccw', onClick: turnBy(-90) },
          { type: 'button', label: 'Right', icon: 'rotate-cw', onClick: turnBy(90) },
        ] },
        { type: 'slider', key: 'angle', label: 'Straighten', min: -45, max: 45, step: 0.1, unit: '°', reset: 0, hint: 'Fine angle on top of the turn. Double-click to reset.' },
        { type: 'seg', key: 'fit', label: 'Corners', when: (s) => +s.angle !== 0, options: [['trim', 'Crop to fill'], ['expand', 'Grow canvas'], ['keep', 'Keep size']] },
        { type: 'toggle', key: 'transparent', label: 'Transparent corners', hint: 'JPG and BMP use the fill colour.', when: (s) => +s.angle !== 0 && s.fit !== 'trim' },
        { type: 'color', key: 'fill', label: 'Corner colour', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18'], when: (s) => +s.angle !== 0 && s.fit !== 'trim' && !s.transparent },
        { type: 'section', label: '2. Flip' },
        { type: 'row', items: [{ type: 'toggle', key: 'flipH', label: 'Horizontal' }, { type: 'toggle', key: 'flipV', label: 'Vertical' }] },
        { type: 'section', label: '3. Crop' },
        { type: 'seg', key: 'crop', label: 'Crop', options: [['none', 'None'], ['ratio', 'To a ratio'], ['free', 'Free box']] },
        { type: 'chips', key: 'ratio', label: 'Ratio', when: (s) => s.crop === 'ratio', options: K.RATIOS.map(([v, l]) => ({ label: l, value: v })) },
        { type: 'row', when: (s) => s.crop === 'ratio' && s.ratio === 'custom', items: [
          { type: 'number', key: 'ratioW', label: 'Width part', min: 0.1, step: 0.1 },
          { type: 'number', key: 'ratioH', label: 'Height part', min: 0.1, step: 0.1 },
        ] },
        Object.assign(K.anchorControl('anchor', 'Frame on'), { when: (s) => s.crop === 'ratio' }),
        { type: 'slider', key: 'zoom', label: 'Crop size', min: 20, max: 100, unit: '%', reset: 100, when: (s) => s.crop === 'ratio', hint: '100% is the largest crop that fits.' },
        { type: 'note', when: (s) => s.crop === 'free', text: 'Draw the box on the preview. Its position and size are kept as a share of each image, so it fits every size.' },
        { type: 'custom', render: () => h('div', { class: 'bc-nudge' },
          h('button', { type: 'button', class: 'icon-btn', title: 'Move left', onClick: () => nudge(-1, 0) }, PW.icon('arrow-left', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move up', onClick: () => nudge(0, -1) }, PW.icon('arrow-up', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move down', onClick: () => nudge(0, 1) }, PW.icon('arrow-down', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move right', onClick: () => nudge(1, 0) }, PW.icon('arrow-right', 16))),
          sync: (el, s) => { el.hidden = s.crop === 'none'; } },
        { type: 'row', when: cropOn, items: [
          { type: 'button', label: 'Reset this one', icon: 'undo-2', onClick: () => { const it = api0.items[api0.sel]; if (it) { K.state(it).pos = null; K.state(it).free = null; api0.itemChanged(it); } } },
          { type: 'button', label: 'Use for all', icon: 'copy-check', onClick: (s) => {
            const it = api0.items[api0.sel]; if (!it) return;
            if (s.crop === 'ratio') { const p = posFor(K, it, s); Object.assign(s, { anchor: 'custom', fx: p.fx, fy: p.fy, zoom: Math.round(p.zoom * 100) }); }
            else { const f = freeFor(K, it, s); Object.assign(s, { freeX: f.x, freeY: f.y, freeW: f.w, freeH: f.h }); }
            api0.items.forEach((x) => { K.state(x).pos = null; K.state(x).free = null; K.state(x).adj++; });
            api0.changed();
          } },
        ] },
        { type: 'note', when: cropOn, text: () => { const n = handCount(); return n ? n + (n === 1 ? ' image has' : ' images have') + ' its own crop. Drag the box on the preview to change the selected one.' : 'Drag the box on the preview to adjust the selected image only.'; } },
        { type: 'section', label: 'Output size' },
        { type: 'seg', key: 'outMode', label: 'Size', options: [['none', 'As is'], ['width', 'Set width'], ['height', 'Set height']] },
        { type: 'number', key: 'outW', label: 'Width', min: 1, unit: 'px', when: (s) => s.outMode === 'width' },
        { type: 'number', key: 'outH', label: 'Height', min: 1, unit: 'px', when: (s) => s.outMode === 'height' },
        { type: 'toggle', key: 'noEnlarge', label: "Don't enlarge", when: (s) => s.outMode !== 'none' },
        { type: 'section', label: 'Preview' },
        { type: 'seg', key: 'view', label: 'Show', options: [['frame', 'Rotated with crop box'], ['result', 'Result']] },
      ],
      onOption(api, key) { if (key === 'anchor') { const a = K.anchorPos(api.o.anchor); api.o.fx = a.fx; api.o.fy = a.fy; } },
      setup(api) { api0 = api; },
      size(it, o) { return outSize(cropFor(K, it, o), o); },
      process(src, it, o) {
        const s1 = rotateFlip(K, src, o), full = stage1Size(K, it, o), kx = s1.width / full.w;
        const r = cropFor(K, it, o), out = outSize(r, o);
        if (o.crop === 'none' && out.w === r.w && out.h === r.h) return s1;
        return K.resample(s1, r.x * kx, r.y * kx, r.w * kx, r.h * kx, out.w * kx, out.h * kx);
      },
      async preview(api, it, k, src) {
        const o = api.o, r = cropFor(K, it, o), out = outSize(r, o), d = describe(o);
        const cap = it.name + ' · ' + (d || 'no changes yet') + ' · ' + out.w + ' × ' + out.h;
        if (o.view === 'result' || o.crop === 'none') return { canvas: spec0.process(src, it, o, { k }), before: null, caption: cap };
        return { canvas: PW.cloneCanvas(rotateFlip(K, src, o)), before: null, caption: cap };
      },
      afterShow(api, it, info) {
        if (box) { box.detach(); box = null; }
        const o = api.o;
        if (o.view !== 'frame' || o.crop === 'none') return;
        const s = stage1Size(K, it, o), kx = info.canvas.width / s.w, r = cropFor(K, it, o);
        const aspect = o.crop === 'ratio' ? K.aspectOf(o, s.w, s.h) : 0;
        box = PW.ui.cropBox(api.stage, { x: r.x * kx, y: r.y * kx, w: r.w * kx, h: r.h * kx }, {
          aspect, min: 12,
          onEnd: (nr) => {
            const f = { x: nr.x / kx, y: nr.y / kx, w: nr.w / kx, h: nr.h / kx };
            if (o.crop === 'ratio') K.state(it).pos = K.posFromRect(s.w, s.h, aspect, f);
            else K.state(it).free = { x: f.x / s.w, y: f.y / s.h, w: f.w / s.w, h: f.h / s.h };
            api.itemChanged(it);
          },
        });
      },
      async encode(c, it, o) {
        const e = await api0.encodeDefault(c, it);
        e.note = describe(o) + (K.state(it).pos || K.state(it).free ? ', own crop' : '');
        return e;
      },
    };
  }

  PW.addStyle('image-transform', `
    .bc-nudge { display: flex; gap: 6px; }
    .bc-nudge .icon-btn { border: 1px solid var(--line); border-radius: 9px; }
  `);

  PW.define('image-transform', {
    testFiles: ['photo.jpg', 'portrait.jpg'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, (spec0 = spec(PW.batchKit))));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      await PW.loadScript('tools/_batch-kit.js');
      const K = PW.batchKit, W = t.window;
      // a 6 x 4 card: red left half, blue right half, green pixel at (0, 0)
      const card = PW.createCanvas(6, 4), cx = PW.ctx2d(card);
      cx.fillStyle = '#ff0000'; cx.fillRect(0, 0, 3, 4); cx.fillStyle = '#0000ff'; cx.fillRect(3, 0, 3, 4); cx.fillStyle = '#00ff00'; cx.fillRect(0, 0, 1, 1);
      const cardFile = new W.File([await PW.encode(card, 'png')], 'card.png', { type: 'image/png' });
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([cardFile, t.files['photo.jpg'], t.files['portrait.jpg']]);
      const [, A, P] = api.items;
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const px = async (blob) => { const s = await PW.readImage(blob); return { s, d: PW.getData(s.canvas).data, w: s.width }; };
      const at = (p, x, y) => Array.from(p.d.slice((y * p.w + x) * 4, (y * p.w + x) * 4 + 4)).join(',');

      const tf = await run({ turn: 90, angle: 0, flipH: true, flipV: false, crop: 'none', outMode: 'none', format: 'png' });
      const ptf = await px(tf[0].blob);
      const sq = await run({ turn: 90, flipH: false, crop: 'ratio', ratio: '1:1', anchor: 'center', zoom: 100 });
      const orig = await run({ ratio: 'original' });
      const free = await run({ turn: 0, crop: 'free', freeX: 0.25, freeY: 0.25, freeW: 0.5, freeH: 0.5 });
      K.state(A).free = { x: 0, y: 0, w: 0.25, h: 0.25 }; api.itemChanged(A);
      const own = await api.processAll();
      K.state(A).free = null; api.itemChanged(A);
      const str = await run({ angle: 8, fit: 'trim', crop: 'none' });
      const pst = await px(str[1].blob);
      Object.assign(api.o, { angle: 0, turn: 180, crop: 'ratio', ratio: '16:9', outMode: 'width', outW: 640, format: 'jpeg', naming: 'numbered', prefix: 'shot-', start: 1, pad: 3 }); api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const files = fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob)), names = Object.keys(files).sort();
      const z2 = await PW.readImage(new W.File([files['shot-002.jpg']], 'x.jpg', { type: 'image/jpeg' }));
      host.remove();
      return [
        { name: 'rotate 90 then flip gives a transpose (rotate runs first)', ok: tf[0].w === 4 && tf[0].h === 6 && at(ptf, 0, 0) === '0,255,0,255' && at(ptf, 0, 5) === '0,0,255,255' && at(ptf, 3, 0) === '255,0,0,255', info: at(ptf, 0, 0) + ' ' + at(ptf, 0, 5) },
        { name: 'crop 1:1 after a 90° turn', ok: sq[1].w === A.height && sq[1].h === A.height && orig[1].w === A.height && orig[1].h === A.width, info: sq[1].w + 'x' + sq[1].h + ' ' + orig[1].w + 'x' + orig[1].h },
        { name: 'free crop keeps the middle half', ok: free[1].w === Math.round(A.width / 2) && Math.abs(free[1].h - A.height / 2) <= 1 && Math.abs(free[2].w - P.width / 2) <= 1, info: free[1].w + 'x' + free[1].h },
        { name: 'own crop changes only that image', ok: own[1].w === Math.round(A.width / 4) && own[2].w === free[2].w && own[2].blob.size === free[2].blob.size },
        { name: 'straighten with crop to fill leaves no empty corners', ok: t.stats(pst.s.canvas).transparent === 0 && str[1].w < A.width && Math.abs(str[1].w / str[1].h - A.width / A.height) < 0.01, info: str[1].w + 'x' + str[1].h },
        { name: 'ZIP: numbered 16:9 JPGs at 640 wide', ok: names.join(',') === 'shot-001.jpg,shot-002.jpg,shot-003.jpg' && z2.width === 640 && z2.height === 360, info: names.join(',') + ' ' + z2.width + 'x' + z2.height },
      ];
    },
  });
})(window.PW);
