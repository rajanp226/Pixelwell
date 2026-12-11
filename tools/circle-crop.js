/* Avatar Crop: crop a photo to a circle or another shape for profile pictures.
 * Drag and resize a square box to position and zoom, pick an output size, add a solid or
 * gradient ring with a gap, and save a PNG with a transparent (or coloured) background. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------- shapes (centre cx,cy, half-size r) ---------- */
  let HEART = null;
  function heartPoints() {
    if (HEART) return HEART;
    const pts = [];
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * Math.PI * 2;
      pts.push([16 * Math.pow(Math.sin(t), 3), -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = 2 / Math.max(x1 - x0, y1 - y0);
    HEART = pts.map(([x, y]) => [(x - (x0 + x1) / 2) * s, (y - (y0 + y1) / 2) * s]);
    return HEART;
  }
  function shapePath(x, shape, cx, cy, r) {
    x.beginPath();
    if (shape === 'circle') { x.arc(cx, cy, r, 0, Math.PI * 2); }
    else if (shape === 'rounded') { PW.roundRect(x, cx - r, cy - r, r * 2, r * 2, r * 0.44); return; }
    else if (shape === 'squircle') {
      const n = 4.5, p = 2 / n;
      for (let i = 0; i <= 144; i++) {
        const t = (i / 144) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        const px = cx + r * Math.sign(c) * Math.pow(Math.abs(c), p), py = cy + r * Math.sign(s) * Math.pow(Math.abs(s), p);
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      }
    } else if (shape === 'hexagon') {
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 3; const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a); if (i) x.lineTo(px, py); else x.moveTo(px, py); }
    } else if (shape === 'star') {
      const dy = r * (1 - Math.cos(Math.PI / 5)) / 2; // centre the star vertically
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.5 : r; const px = cx + rr * Math.cos(a), py = cy + dy + rr * Math.sin(a); if (i) x.lineTo(px, py); else x.moveTo(px, py); }
    } else if (shape === 'heart') {
      heartPoints().forEach(([px, py], i) => { if (i) x.lineTo(cx + px * r, cy + py * r); else x.moveTo(cx + px * r, cy + py * r); });
    }
    x.closePath();
  }

  /** Square crop in source pixels from centre (fractions) and zoom (100 = largest square). */
  function cropOf(src, o) {
    const side = Math.max(4, (Math.min(src.width, src.height) * 100) / PW.clamp(+o.zoom || 100, 100, 2000));
    const x = PW.clamp(o.cx * src.width - side / 2, 0, src.width - side), y = PW.clamp(o.cy * src.height - side / 2, 0, src.height - side);
    return { x, y, s: side };
  }

  /** Draw the avatar at N × N from a square crop of `canvas`. */
  function renderAvatar(canvas, crop, N, o) {
    const c = PW.createCanvas(N, N), x = PW.ctx2d(c), R = N / 2;
    x.imageSmoothingQuality = 'high';
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, N, N); }
    const ring = o.ring > 0 ? Math.max(0.5, (o.ring / 100) * N) : 0, gap = o.ring > 0 ? Math.max(0, (o.gap / 100) * N) : 0;
    if (ring) {
      if (o.ringStyle === 'gradient') {
        const a = ((+o.ringAngle || 0) * Math.PI) / 180, g = x.createLinearGradient(R - Math.cos(a) * R, R - Math.sin(a) * R, R + Math.cos(a) * R, R + Math.sin(a) * R);
        g.addColorStop(0, o.ringColor); g.addColorStop(1, o.ringColor2); x.fillStyle = g;
      } else x.fillStyle = o.ringColor;
      shapePath(x, o.shape, R, R, R); x.fill();
      // hollow out the ring: the inside shows the background
      shapePath(x, o.shape, R, R, Math.max(0, R - ring));
      if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fill(); }
      else { x.save(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.fill(); x.restore(); }
    }
    const pr = Math.max(1, R - ring - gap);
    x.save();
    shapePath(x, o.shape, R, R, pr); x.clip();
    x.drawImage(canvas, crop.x, crop.y, crop.s, crop.s, R - pr, R - pr, pr * 2, pr * 2);
    x.restore();
    return c;
  }

  const RADIUS = { circle: '50%', rounded: '22%', squircle: '30%' };
  let liveHost = null;

  const tool = PW.simpleTool({
    title: 'Drop a photo for your avatar',
    hint: 'Then drag the box to frame your face.',
    compare: false,
    previewMax: 1600,
    suffix: '-avatar',
    formats: ['png', 'webp'],
    defaults: { shape: 'circle', cx: 0.5, cy: 0.5, zoom: 100, size: 512, ring: 0, ringStyle: 'solid', ringColor: '#e0552e', ringColor2: '#f2b134', ringAngle: 45, gap: 0, bgMode: 'transparent', bg: '#ffffff' },
    presets: [
      { label: 'Plain circle', values: { shape: 'circle', ring: 0, gap: 0, bgMode: 'transparent' } },
      { label: 'Story ring', values: { shape: 'circle', ring: 4, gap: 2.5, ringStyle: 'gradient', ringColor: '#f9ce34', ringColor2: '#d6249f', ringAngle: 45, bgMode: 'transparent' } },
      { label: 'Badge', values: { shape: 'circle', ring: 6, gap: 0, ringStyle: 'solid', ringColor: '#ffffff', bgMode: 'transparent' } },
      { label: 'App style', values: { shape: 'squircle', ring: 0, gap: 0, bgMode: 'transparent' } },
    ],
    controls: [
      { type: 'chips', key: 'shape', label: 'Shape', options: [
        { label: 'Circle', value: 'circle', icon: 'circle' }, { label: 'Rounded', value: 'rounded', icon: 'square' }, { label: 'Squircle', value: 'squircle', icon: 'squircle' },
        { label: 'Hexagon', value: 'hexagon', icon: 'hexagon' }, { label: 'Star', value: 'star', icon: 'star' }, { label: 'Heart', value: 'heart', icon: 'heart' }] },
      { type: 'custom', render: () => (liveHost = h('div', { class: 'cc-live' })) },
      { type: 'slider', key: 'zoom', label: 'Zoom', min: 100, max: 800, unit: '%', reset: 100, hint: 'Or drag the corners of the box. Drag inside it to move.' },
      { type: 'button', label: 'Centre the box', icon: 'crosshair', onClick: (s, emit) => { s.cx = 0.5; s.cy = 0.5; emit('cx'); } },
      { type: 'select', key: 'size', label: 'Output size', options: [[128, '128 × 128'], [256, '256 × 256'], [512, '512 × 512'], [1024, '1024 × 1024'], [0, 'Original pixels']] },
      { type: 'section', label: 'Ring' },
      { type: 'slider', key: 'ring', label: 'Ring width', min: 0, max: 20, step: 0.5, unit: '%', reset: 0, hint: 'Percent of the avatar size.' },
      { type: 'seg', key: 'ringStyle', label: 'Ring fill', when: (s) => s.ring > 0, options: [['solid', 'Solid'], ['gradient', 'Gradient']] },
      { type: 'row', when: (s) => s.ring > 0, items: [
        { type: 'color', key: 'ringColor', label: 'Colour' },
        { type: 'color', key: 'ringColor2', label: 'End colour', when: (s) => s.ringStyle === 'gradient' },
      ] },
      { type: 'slider', key: 'ringAngle', label: 'Gradient angle', min: 0, max: 360, unit: '°', reset: 45, when: (s) => s.ring > 0 && s.ringStyle === 'gradient' },
      { type: 'slider', key: 'gap', label: 'Gap to the photo', min: 0, max: 15, step: 0.5, unit: '%', reset: 0, when: (s) => s.ring > 0 },
      { type: 'section', label: 'Background' },
      { type: 'seg', key: 'bgMode', label: 'Outside the shape', options: [['transparent', 'Transparent'], ['color', 'Colour']] },
      { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#e9eef5', '#fde7dc'] },
    ],
    process(src, o, ctx) {
      if (!ctx.final) return src.canvas; // the stage shows the whole photo with the crop box on top
      const full = src.full || src, crop = cropOf(full, o);
      const N = +o.size ? +o.size : Math.max(1, Math.round(crop.s));
      return renderAvatar(full.canvas, crop, N, o);
    },
    caption(src, out, o) {
      const c = cropOf(src, o), N = +o.size || Math.round(c.s);
      return 'Crop ' + Math.round(c.s) + ' × ' + Math.round(c.s) + ' px · saved at ' + N + ' × ' + N;
    },
    onLoad(api) { Object.assign(api.opts, { cx: 0.5, cy: 0.5, zoom: 100 }); },
    setup(api) {
      let box = null;
      const o = api.opts;
      const src = () => api.sources[api.selected];
      const toBox = () => {
        const c = api.stage.current(), s = src(), k = c.width / s.width, r = cropOf(s, o);
        return { x: r.x * k, y: r.y * k, w: r.s * k, h: r.s * k };
      };
      const live = () => {
        if (!liveHost || !src()) return;
        const s = src(), cur = api.stage.current(), k = cur ? cur.width / s.width : 1, r = cropOf(s, o);
        const c = renderAvatar(cur || s.canvas, { x: r.x * k, y: r.y * k, s: r.s * k }, 160, o);
        c.className = 'cc-live-img';
        PW.clear(liveHost).append(c, h('span', { class: 'tiny' }, 'Preview'));
        api.stage.caption(tool.caption(s, null, o));
      };
      api.__sync = () => {
        const c = api.stage.current(); if (!c || !src()) return;
        if (!box || !box.el.isConnected) {
          box = PW.ui.cropBox(api.stage, toBox(), {
            aspect: 1, grid: false, round: true,
            onChange: (r) => {
              const s = src(), k = s.width / c.width;
              o.cx = ((r.x + r.w / 2) * k) / s.width; o.cy = ((r.y + r.h / 2) * k) / s.height;
              o.zoom = Math.round(PW.clamp((Math.min(s.width, s.height) / (r.w * k)) * 100, 100, 2000));
              api.panel.refresh(); live();
            },
            onEnd: () => api.exportBar.estimate(),
          });
        } else box.set(toBox());
        box.el.style.borderRadius = RADIUS[o.shape] || '0';
        live();
      };
      api.__onOpt = (k) => { if (box && (k === 'zoom' || k === 'cx' || k === 'cy' || k === '__preset')) box.set(toBox()); };
    },
    afterRender(api) { if (api.__sync) api.__sync(); },
    onOption(api, k) { if (api.__onOpt) api.__onOpt(k); },
    selfTest(t) {
      const s = t.small('portrait.jpg', 400);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const P = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
      return (async () => {
        const circ = await run({ size: 256 });
        const ring = await run({ size: 256, ring: 10, gap: 5, ringColor: '#ff0000' });
        const star = await run({ size: 256, shape: 'star' });
        const heart = await run({ size: 256, shape: 'heart' });
        const hex = await run({ size: 256, shape: 'hexagon' });
        const orig = await run({ size: 0, zoom: 200 });
        const bg = await run({ size: 128, bgMode: 'color', bg: '#00ff00' });
        const grad = await run({ size: 256, ring: 10, ringStyle: 'gradient', ringColor: '#ff0000', ringColor2: '#0000ff', ringAngle: 0 });
        const ang = (deg, f) => [Math.round(128 + 128 * f * Math.cos((deg * Math.PI) / 180)), Math.round(128 + 128 * f * Math.sin((deg * Math.PI) / 180))];
        const between = ang(-54, 0.8);
        return [
          { name: 'circle: corners transparent, centre opaque, 256 px', ok: circ.width === 256 && circ.height === 256 && P(circ, 0, 0)[3] === 0 && P(circ, 255, 255)[3] === 0 && P(circ, 128, 128)[3] === 255 && P(circ, 128, 2)[3] === 255 },
          { name: 'ring colour at the edge, transparent gap inside it', ok: near(P(ring, 128, 6), [255, 0, 0, 255]) && P(ring, 128, Math.round(25.6 + 6.4))[3] === 0 && P(ring, 128, 128)[3] === 255 },
          { name: 'star: transparent between the points', ok: P(star, between[0], between[1])[3] === 0 && P(star, 128, 18)[3] === 255 && P(star, 128, 128)[3] === 255, info: between.join(',') },
          { name: 'heart: dip at the top is transparent', ok: P(heart, 128, 40)[3] === 0 && P(heart, 128, 150)[3] === 255 && P(heart, 60, 60)[3] === 255 },
          { name: 'hexagon: left and right edges cut', ok: P(hex, 6, 128)[3] === 0 && P(hex, 128, 4)[3] === 255 },
          { name: 'original size = crop size (zoom 200%)', ok: orig.width === Math.round(Math.min(s.width, s.height) / 2), info: orig.width + ' px' },
          { name: 'background colour fills the corners', ok: near(P(bg, 0, 0), [0, 255, 0, 255]) },
          { name: 'gradient ring goes from red to blue', ok: P(grad, 4, 128)[0] > 200 && P(grad, 251, 128)[2] > 200 },
          { name: 'crop follows the centre', ok: (() => { const a = cropOf(s, { cx: 0, cy: 0, zoom: 200 }); const b = cropOf(s, { cx: 1, cy: 1, zoom: 200 }); return a.x === 0 && a.y === 0 && Math.round(b.x + b.s) === s.width && Math.round(b.y + b.s) === s.height; })() },
        ];
      })();
    },
  });

  PW.addStyle('circle-crop', `
    .cc-live { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: var(--r); background: var(--paper-2);
      background-image: conic-gradient(#e9e5de 25%, #fff 0 50%, #e9e5de 0 75%, #fff 0); background-size: 16px 16px; }
    .cc-live:empty { display: none; }
    .cc-live-img { width: 96px; height: 96px; }
    .cc-live .tiny { color: var(--muted); background: var(--surface); padding: 2px 8px; border-radius: 999px; }
  `);
  PW.define('circle-crop', tool);
})(window.PW);
