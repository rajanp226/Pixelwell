/* Rounded Corners: round the corners of one or many images, with transparency.
 * Radius in px or % (50% makes a circle or pill), per-corner radii, squircle smoothing
 * (superellipse corners), an optional border stroke and drop shadow, and a transparent or
 * coloured background. Batch with a ZIP download. */
(function (PW) {
  'use strict';

  /** Path with four corner radii [tl, tr, br, bl]. smooth 0..100 turns arcs into superellipse corners. */
  function shapePath(x, X, Y, W, H, radii, smooth) {
    const half = Math.min(W, H) / 2;
    const k = PW.clamp((+smooth || 0) / 100, 0, 1);
    if (k === 0) { PW.roundRect(x, X, Y, W, H, radii.map((r) => Math.min(Math.max(0, r), half))); return; }
    const n = 2 + 3 * k, p = 2 / n, steps = 28;
    // A squircle corner of the same radius looks smaller, so it reaches a little further along the edge.
    const e = radii.map((r) => Math.min(Math.max(0, r) * (1 + 0.6 * k), half));
    const pw = (v) => Math.pow(Math.max(0, v), p);
    const corners = [
      [X + e[0], Y + e[0], e[0], (t) => [-pw(Math.cos(t)), -pw(Math.sin(t))]],
      [X + W - e[1], Y + e[1], e[1], (t) => [pw(Math.sin(t)), -pw(Math.cos(t))]],
      [X + W - e[2], Y + H - e[2], e[2], (t) => [pw(Math.cos(t)), pw(Math.sin(t))]],
      [X + e[3], Y + H - e[3], e[3], (t) => [-pw(Math.sin(t)), pw(Math.cos(t))]],
    ];
    x.beginPath();
    corners.forEach(([cx, cy, r, f], ci) => {
      for (let i = 0; i <= steps; i++) {
        const v = f((i / steps) * Math.PI / 2), px = cx + v[0] * r, py = cy + v[1] * r;
        if (ci === 0 && i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
    });
    x.closePath();
  }
  function rgba(hex, a) { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + PW.clamp(a, 0, 1) + ')'; }

  function radiiOf(o, w, h, k) {
    const S = Math.min(w, h);
    const R = (v) => (o.unit === '%' ? (Math.max(0, +v || 0) / 100) * S : Math.max(0, +v || 0) * k);
    return o.perCorner ? [o.tl, o.tr, o.br, o.bl].map(R) : new Array(4).fill(R(o.unit === '%' ? o.radiusPct : o.radius));
  }

  function process(src, o, ctx) {
    const k = (ctx && ctx.scale) || 1, w = src.width, h = src.height;
    const radii = radiiOf(o, w, h, k);
    // The image with its corners cut (and the stroke drawn inside the edge).
    const cut = PW.createCanvas(w, h), cx = PW.ctx2d(cut);
    cx.save(); shapePath(cx, 0, 0, w, h, radii, o.smooth); cx.clip();
    cx.drawImage(src.canvas, 0, 0, w, h);
    if (o.stroke && o.strokeWidth > 0) { cx.lineWidth = Math.max(0.5, o.strokeWidth * k) * 2; cx.strokeStyle = o.strokeColor; cx.lineJoin = 'round'; cx.stroke(); }
    cx.restore();
    const pad = o.shadow ? Math.round(Math.max(0, +o.pad || 0) * k) : 0;
    const out = PW.createCanvas(w + pad * 2, h + pad * 2), x = PW.ctx2d(out);
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, out.width, out.height); }
    if (o.shadow) {
      x.save();
      x.shadowColor = rgba(o.shadowColor, o.shadowOpacity / 100);
      x.shadowBlur = Math.max(0, o.shadowBlur * k); x.shadowOffsetX = o.shadowX * k; x.shadowOffsetY = o.shadowY * k;
      x.drawImage(cut, pad, pad);
      x.restore();
    } else x.drawImage(cut, pad, pad);
    return out;
  }

  const tool = PW.simpleTool({
    title: 'Drop images to round their corners',
    hint: 'Add one or many. Save as PNG or WebP to keep the corners transparent.',
    multiple: true,
    compare: false,
    suffix: '-rounded',
    formats: ['png', 'webp', 'avif', 'jpeg'],
    defaults: { unit: 'px', radius: 40, radiusPct: 12, perCorner: false, tl: 40, tr: 40, br: 40, bl: 40, smooth: 0,
      stroke: false, strokeWidth: 4, strokeColor: '#ffffff', shadow: false, shadowBlur: 30, shadowX: 0, shadowY: 12, shadowColor: '#000000', shadowOpacity: 35, pad: 40,
      bgMode: 'transparent', bg: '#ffffff' },
    presets: [
      { label: 'Circle or pill', values: { unit: '%', radiusPct: 50, perCorner: false, smooth: 0 } },
      { label: 'App icon squircle', values: { unit: '%', radiusPct: 22, perCorner: false, smooth: 70 } },
      { label: 'Subtle', values: { unit: 'px', radius: 16, perCorner: false, smooth: 0 } },
      { label: 'Floating card', values: { unit: 'px', radius: 28, perCorner: false, smooth: 30, shadow: true, shadowBlur: 40, shadowY: 18, shadowOpacity: 30, pad: 60 } },
      { label: 'Top corners only', values: { perCorner: true, unit: 'px', tl: 48, tr: 48, br: 0, bl: 0 } },
    ],
    controls: [
      { type: 'seg', key: 'unit', label: 'Measure radius in', options: [['px', 'Pixels'], ['%', 'Percent of short side']] },
      { type: 'slider', key: 'radius', label: 'Radius', min: 0, max: 1000, unit: ' px', reset: 40, when: (s) => !s.perCorner && s.unit === 'px' },
      { type: 'slider', key: 'radiusPct', label: 'Radius', min: 0, max: 50, step: 0.5, unit: '%', reset: 12, when: (s) => !s.perCorner && s.unit === '%', hint: '50% gives a circle on a square image, or a pill on a long one.' },
      { type: 'toggle', key: 'perCorner', label: 'Set each corner' },
      { type: 'row', when: (s) => s.perCorner, items: [
        { type: 'number', key: 'tl', label: 'Top left', min: 0 },
        { type: 'number', key: 'tr', label: 'Top right', min: 0 },
      ] },
      { type: 'row', when: (s) => s.perCorner, items: [
        { type: 'number', key: 'bl', label: 'Bottom left', min: 0 },
        { type: 'number', key: 'br', label: 'Bottom right', min: 0 },
      ] },
      { type: 'slider', key: 'smooth', label: 'Squircle smoothing', min: 0, max: 100, unit: '%', reset: 0, hint: '0 is a plain arc. Higher values blend the curve into the edges, like app icons.' },
      { type: 'section', label: 'Border' },
      { type: 'toggle', key: 'stroke', label: 'Border along the edge' },
      { type: 'row', when: (s) => s.stroke, items: [
        { type: 'slider', key: 'strokeWidth', label: 'Width', min: 1, max: 60, unit: ' px', reset: 4 },
        { type: 'color', key: 'strokeColor', label: 'Colour' },
      ] },
      { type: 'section', label: 'Shadow' },
      { type: 'toggle', key: 'shadow', label: 'Drop shadow', hint: 'Adds space around the image so the shadow fits.' },
      { type: 'slider', key: 'shadowBlur', label: 'Blur', min: 0, max: 200, unit: ' px', reset: 30, when: (s) => s.shadow },
      { type: 'row', when: (s) => s.shadow, items: [
        { type: 'slider', key: 'shadowX', label: 'Offset X', min: -100, max: 100, unit: ' px', reset: 0 },
        { type: 'slider', key: 'shadowY', label: 'Offset Y', min: -100, max: 100, unit: ' px', reset: 12 },
      ] },
      { type: 'row', when: (s) => s.shadow, items: [
        { type: 'color', key: 'shadowColor', label: 'Shadow colour' },
        { type: 'slider', key: 'shadowOpacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 35 },
      ] },
      { type: 'slider', key: 'pad', label: 'Space around', min: 0, max: 300, unit: ' px', reset: 40, when: (s) => s.shadow },
      { type: 'section', label: 'Background' },
      { type: 'seg', key: 'bgMode', label: 'Outside the corners', options: [['transparent', 'Transparent'], ['color', 'Colour']] },
      { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e9eef5'] },
      { type: 'note', text: (s) => (s.bgMode === 'transparent' ? 'JPG has no transparency, so the corners turn white there. Use PNG, WebP or AVIF.' : 'The background colour fills the corners and the space around.') },
    ],
    process,
    caption: (src, out, o) => src.name + ' · ' + out.width + ' × ' + out.height + (o.smooth ? ' · squircle ' + o.smooth + '%' : ''),
    selfTest(t) {
      const s = t.small('photo.jpg', 360);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const A = (c, x, y) => PW.ctx2d(c).getImageData(x, y, 1, 1).data;
      return (async () => {
        const r = await run({ radius: 40 });
        const pill = await run({ unit: '%', radiusPct: 50 });
        const per = await run({ perCorner: true, tl: 60, tr: 0, br: 0, bl: 0 });
        const sq = await run({ radius: 60, smooth: 100 }), ar = await run({ radius: 60, smooth: 0 });
        const sh = await run({ radius: 30, shadow: true, pad: 40, shadowY: 20, shadowBlur: 10, shadowOpacity: 80 });
        const st = await run({ radius: 30, stroke: true, strokeWidth: 6, strokeColor: '#00ff00' });
        const bg = await run({ radius: 40, bgMode: 'color', bg: '#ff0000' });
        const H = s.height, W = s.width;
        return [
          { name: 'corner pixels transparent, centre and edges opaque', ok: A(r, 0, 0)[3] === 0 && A(r, W - 1, H - 1)[3] === 0 && A(r, W >> 1, H >> 1)[3] === 255 && A(r, W >> 1, 0)[3] === 255 && r.width === W },
          { name: '50% makes a pill: rounded ends, straight middle', ok: A(pill, 3, 3)[3] === 0 && A(pill, 1, H >> 1)[3] > 200 && A(pill, W >> 1, 1)[3] === 255 && A(pill, Math.round(H * 0.1), Math.round(H * 0.1))[3] === 0 },
          { name: 'per corner: only the top left is round', ok: A(per, 2, 2)[3] === 0 && A(per, W - 1, 0)[3] === 255 && A(per, 0, H - 1)[3] === 255 },
          { name: 'squircle differs from a plain arc', ok: t.diff(sq, ar) > 0.0005 && A(sq, 0, 0)[3] === 0 && A(sq, W >> 1, H >> 1)[3] === 255 },
          { name: 'shadow adds space and a shadow below', ok: sh.width === W + 80 && sh.height === H + 80 && A(sh, (W >> 1) + 40, H + 40 + 12)[3] > 20 && A(sh, 2, 2)[3] === 0 },
          { name: 'border colour on the edge', ok: A(st, W >> 1, 2).join() === '0,255,0,255' },
          { name: 'background colour fills the corners', ok: A(bg, 0, 0).join() === '255,0,0,255' },
        ];
      })();
    },
  });

  PW.define('rounded-corners', tool);
})(window.PW);
