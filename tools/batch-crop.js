/* Batch Crop to Ratio: crop many images to the same aspect ratio.
 * Ratio presets and custom W:H, a 3 x 3 anchor, crop size (zoom), optional output size,
 * and per-image framing: drag or resize the box on the preview, nudge with buttons, reset,
 * or use one image's framing for all. Output format, names, sizes and a ZIP. Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = { ratio: '1:1', ratioW: 3, ratioH: 2, anchor: 'center', fx: 0.5, fy: 0.5, zoom: 100,
    outMode: 'none', outW: 1080, outH: 1080, noEnlarge: false, view: 'frame', format: 'keep', quality: 92, suffix: '-cropped' };
  const SOCIAL = [
    { label: 'Instagram post', r: '1:1', w: 1080 }, { label: 'Instagram portrait', r: '4:5', w: 1080 }, { label: 'Story / Reel', r: '9:16', w: 1080 },
    { label: 'YouTube thumbnail', r: '16:9', w: 1280 }, { label: 'Facebook post', r: 'custom', rw: 1200, rh: 630, w: 1200 }, { label: 'Pinterest pin', r: '2:3', w: 1000 },
  ];

  let api0 = null;
  /** Position of the crop for one image: its own framing if set, else the anchor and crop size. */
  function posFor(K, it, o) {
    const own = K.state(it).pos;
    if (own) return own;
    const a = o.anchor === 'custom' ? { fx: o.fx, fy: o.fy } : K.anchorPos(o.anchor);
    return { fx: a.fx, fy: a.fy, zoom: PW.clamp(o.zoom / 100, 0.05, 1) };
  }
  /** Crop rectangle in full-size pixels (whole numbers). */
  function cropFor(K, it, o) {
    const a = K.aspectOf(o, it.width, it.height), p = posFor(K, it, o);
    return K.intRect(K.cropRect(it.width, it.height, a, p.fx, p.fy, p.zoom), it.width, it.height);
  }
  function outSize(r, o) {
    let w = r.w, hh = r.h;
    if (o.outMode === 'width' && +o.outW > 0) { w = Math.round(+o.outW); hh = Math.round(w * r.h / r.w); }
    if (o.outMode === 'height' && +o.outH > 0) { hh = Math.round(+o.outH); w = Math.round(hh * r.w / r.h); }
    if (o.noEnlarge && w > r.w) { w = r.w; hh = r.h; }
    return { w: Math.max(1, w), h: Math.max(1, hh) };
  }

  function spec(K) {
    let box = null;
    function nudge(dx, dy) {
      const api = api0, it = api && api.items[api.sel]; if (!it) return;
      const o = api.o, a = K.aspectOf(o, it.width, it.height), p = posFor(K, it, o);
      const step = Math.max(it.width, it.height) * 0.02;
      K.state(it).pos = K.dragPos(it.width, it.height, a, p, dx * step, dy * step);
      api.itemChanged(it);
    }
    const handCount = () => (api0 ? api0.items.filter((it) => K.state(it).pos).length : 0);
    return {
      id: 'batch-crop', title: 'Drop images to crop to one ratio', icon: 'square-dashed', zipName: 'cropped-images',
      hint: 'Square for a grid, 16:9 for slides, 9:16 for stories. Fine-tune any photo by dragging its frame.',
      defaults: DEFAULTS, compare: false,
      runLabel: (n) => 'Crop ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'crop', runVerb: 'Cropping',
      output: { formats: ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp'] },
      controls: () => [
        { type: 'section', label: 'Aspect ratio' },
        { type: 'chips', key: 'ratio', label: 'Ratio', options: K.RATIOS.map(([v, l]) => ({ label: l, value: v })) },
        { type: 'row', when: (s) => s.ratio === 'custom', items: [
          { type: 'number', key: 'ratioW', label: 'Width part', min: 0.1, step: 0.1 },
          { type: 'number', key: 'ratioH', label: 'Height part', min: 0.1, step: 0.1 },
        ] },
        { type: 'chips', key: '__social', label: 'Social', options: SOCIAL.map((p) => ({ label: p.label, value: p.label })),
          apply: (opt, s) => { const p = SOCIAL.find((x) => x.label === opt.value); s.ratio = p.r; if (p.rw) { s.ratioW = p.rw; s.ratioH = p.rh; } s.outMode = 'width'; s.outW = p.w; s.__social = p.label; } },
        { type: 'section', label: 'Framing' },
        K.anchorControl('anchor', 'Keep this part'),
        { type: 'note', when: (s) => s.anchor === 'custom', text: 'Using a custom position taken from one image. Pick a square above to go back to a preset.' },
        { type: 'slider', key: 'zoom', label: 'Crop size', min: 20, max: 100, unit: '%', reset: 100, hint: '100% is the largest crop that fits. Lower zooms in.' },
        { type: 'section', label: 'This image', aside: 'drag the frame on the preview' },
        { type: 'custom', render: () => h('div', { class: 'bc-nudge' },
          h('button', { type: 'button', class: 'icon-btn', title: 'Move left', onClick: () => nudge(-1, 0) }, PW.icon('arrow-left', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move up', onClick: () => nudge(0, -1) }, PW.icon('arrow-up', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move down', onClick: () => nudge(0, 1) }, PW.icon('arrow-down', 16)),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move right', onClick: () => nudge(1, 0) }, PW.icon('arrow-right', 16))) },
        { type: 'row', items: [
          { type: 'button', label: 'Reset this one', icon: 'undo-2', onClick: () => { const it = api0.items[api0.sel]; if (it) { K.state(it).pos = null; api0.itemChanged(it); } } },
          { type: 'button', label: 'Use for all', icon: 'copy-check', onClick: (s) => {
            const it = api0.items[api0.sel]; if (!it) return;
            const p = posFor(K, it, s);
            Object.assign(s, { anchor: 'custom', fx: p.fx, fy: p.fy, zoom: Math.round(p.zoom * 100) });
            api0.items.forEach((x) => { K.state(x).pos = null; K.state(x).adj++; });
            api0.changed();
          } },
        ] },
        { type: 'note', text: () => { const n = handCount(); return n ? n + (n === 1 ? ' image has' : ' images have') + ' its own framing. The rest follow the settings above.' : 'Every image follows the settings above.'; } },
        { type: 'button', label: 'Reset all hand framing', icon: 'rotate-ccw', style: 'btn-ghost', when: () => handCount() > 0,
          onClick: () => { api0.items.forEach((x) => { if (K.state(x).pos) { K.state(x).pos = null; K.state(x).adj++; } }); api0.changed(); } },
        { type: 'section', label: 'Output size' },
        { type: 'seg', key: 'outMode', label: 'Size', options: [['none', 'As cropped'], ['width', 'Set width'], ['height', 'Set height']] },
        { type: 'number', key: 'outW', label: 'Width', min: 1, unit: 'px', when: (s) => s.outMode === 'width' },
        { type: 'number', key: 'outH', label: 'Height', min: 1, unit: 'px', when: (s) => s.outMode === 'height' },
        { type: 'toggle', key: 'noEnlarge', label: "Don't enlarge small crops", when: (s) => s.outMode !== 'none' },
        { type: 'section', label: 'Preview' },
        { type: 'seg', key: 'view', label: 'Show', options: [['frame', 'Frame'], ['result', 'Result']] },
      ],
      onOption(api, key) {
        if (key === 'anchor') { const a = K.anchorPos(api.o.anchor); api.o.fx = a.fx; api.o.fy = a.fy; }
        if (key !== '__social') api.o.__social = null;
      },
      setup(api) { api0 = api; },
      size(it, o) { return outSize(cropFor(K, it, o), o); },
      process(src, it, o, ctx) {
        const r = cropFor(K, it, o), out = outSize(r, o), k = ctx.k;
        return K.resample(src, r.x * k, r.y * k, r.w * k, r.h * k, out.w * k, out.h * k);
      },
      async preview(api, it, k, src) {
        const o = api.o, r = cropFor(K, it, o), out = outSize(r, o);
        const cap = it.name + ' · crop ' + r.w + ' × ' + r.h + (out.w !== r.w ? ', saved at ' + out.w + ' × ' + out.h : '') + (K.state(it).pos ? ' · framed by hand' : '');
        if (o.view === 'result') return { canvas: spec0.process(src, it, o, { k }), before: null, caption: cap };
        return { canvas: PW.cloneCanvas(src), before: null, caption: cap + ' · drag the frame to adjust this image' };
      },
      afterShow(api, it, info) {
        if (box) { box.detach(); box = null; }
        if (api.o.view !== 'frame') return;
        const o = api.o, r = cropFor(K, it, o), kx = info.canvas.width / it.width, a = K.aspectOf(o, it.width, it.height);
        box = PW.ui.cropBox(api.stage, { x: r.x * kx, y: r.y * kx, w: r.w * kx, h: r.h * kx }, {
          aspect: a, min: 12,
          onEnd: (nr) => {
            K.state(it).pos = K.posFromRect(it.width, it.height, a, { x: nr.x / kx, y: nr.y / kx, w: nr.w / kx, h: nr.h / kx });
            api.itemChanged(it);
          },
        });
      },
      async encode(c, it, o) {
        const e = await api0.encodeDefault(c, it);
        if (K.state(it).pos) e.note = 'framed by hand';
        return e;
      },
    };
  }
  let spec0 = null;

  PW.addStyle('batch-crop', `
    .bc-nudge { display: flex; gap: 6px; }
    .bc-nudge .icon-btn { border: 1px solid var(--line); border-radius: 9px; }
  `);

  PW.define('batch-crop', {
    testFiles: ['photo.jpg', 'portrait.jpg'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, (spec0 = spec(PW.batchKit))));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      await PW.loadScript('tools/_batch-kit.js');
      const K = PW.batchKit, W = t.window;
      // crop maths
      const c1 = K.cropRect(1600, 1067, 1, 0.5, 0.5, 1);
      const c2 = K.cropRect(1600, 900, 9 / 16, 0, 0, 0.5);
      const p0 = { fx: 0.5, fy: 0.5, zoom: 1 };
      const moved = K.dragPos(1600, 1067, 1, p0, 100, 0), movedR = K.cropRect(1600, 1067, 1, moved.fx, moved.fy, moved.zoom);
      const far = K.dragPos(1600, 1067, 1, p0, 5000, 0);
      const back = K.posFromRect(1600, 1067, 1, K.cropRect(1600, 1067, 1, 0.2, 0.5, 0.6));
      // an 8 x 4 card: red left, blue right
      const card = PW.createCanvas(8, 4), cx = PW.ctx2d(card);
      cx.fillStyle = '#ff0000'; cx.fillRect(0, 0, 4, 4); cx.fillStyle = '#0000ff'; cx.fillRect(4, 0, 4, 4);
      const cardFile = new W.File([await PW.encode(card, 'png')], 'card.png', { type: 'image/png' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([cardFile, t.files['photo.jpg'], t.files['portrait.jpg']]);
      const [C, A, P] = api.items;
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const mean = async (blob) => { const s = await PW.readImage(blob), d = PW.getData(s.canvas).data; let r = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; b += d[i + 2]; } return [r / (d.length / 4), b / (d.length / 4)]; };
      const left = await run({ ratio: '1:1', anchor: 'left', zoom: 100, outMode: 'none', format: 'png' });
      const ml = await mean(left[0].blob);
      const right = await run({ anchor: 'right' });
      const mr = await mean(right[0].blob);
      const wide = await run({ ratio: '16:9', anchor: 'center' });
      const plain = await run({ ratio: '1:1', anchor: 'left' });
      K.state(C).pos = K.dragPos(8, 4, 1, { fx: 0, fy: 0.5, zoom: 1 }, 4, 0); api.itemChanged(C);
      const hand = await api.processAll();
      const mh = await mean(hand[0].blob);
      const sized = await run({ ratio: '4:5', outMode: 'width', outW: 400, noEnlarge: false });
      Object.assign(api.o, { ratio: '9:16', outMode: 'none', format: 'jpeg', naming: 'suffix', suffix: '-story' }); api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const files = fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob)), names = Object.keys(files).sort();
      const story = await PW.readImage(new W.File([files['photo-story.jpg']], 'x.jpg', { type: 'image/jpeg' }));
      host.remove();
      return [
        { name: 'cropRect: centred square and zoomed 9:16', ok: c1.w === 1067 && c1.h === 1067 && c1.x === 266.5 && c1.y === 0 && Math.abs(c2.h - 450) < 1e-6 && c2.x === 0, info: JSON.stringify(c1) },
        { name: 'dragging moves the frame and stops at the edge', ok: Math.abs(movedR.x - 366.5) < 1e-6 && far.fx === 1 && Math.abs(back.fx - 0.2) < 1e-9 && Math.abs(back.zoom - 0.6) < 1e-9, info: movedR.x + ' ' + far.fx },
        { name: 'anchor left keeps the red half, right keeps the blue half', ok: left[0].w === 4 && left[0].h === 4 && ml[0] > 250 && ml[1] < 5 && mr[1] > 250 && mr[0] < 5, info: ml.join(',') + ' / ' + mr.join(',') },
        { name: '16:9 on every image', ok: Math.abs(wide[1].w / wide[1].h - 16 / 9) < 0.01 && wide[2].w === P.width && Math.abs(wide[2].w / wide[2].h - 16 / 9) < 0.01, info: wide.map((r) => r.w + 'x' + r.h).join(' ') },
        { name: 'hand framing changes only that image', ok: mh[1] > 250 && mh[0] < 5 && hand[1].blob.size === plain[1].blob.size, info: mh.join(',') },
        { name: 'output width 400 at 4:5 gives 400x500', ok: sized[1].w === 400 && sized[1].h === 500 && sized[2].w === 400, info: sized[1].w + 'x' + sized[1].h },
        { name: 'ZIP holds 9:16 JPG files with the suffix', ok: names.join(',') === 'card-story.jpg,photo-story.jpg,portrait-story.jpg' && Math.abs(story.width / story.height - 9 / 16) < 0.01 && story.height === A.height, info: names.join(',') + ' ' + story.width + 'x' + story.height },
      ];
    },
  });
})(window.PW);
