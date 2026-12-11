/* Browser Mockup: a screenshot inside a browser window with tabs, an address bar and toolbar,
 * in three browser looks, light or dark, with shadow, 3D tilt and background.
 * Backgrounds and tilt reuse PW.tools['window-frame'].lib. */
(function (PW) {
  'use strict';
  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Instrument Sans", Helvetica, Arial, sans-serif';

  /* ------------------------------------------------------------------ *
   * Around the frame: shadow, tilt, background and canvas.
   * The same block is used by the Pixelwell frame and mockup pages.
   * Backgrounds, gradients and the 3D tilt reuse PW.tools['window-frame'].lib.
   * ------------------------------------------------------------------ */
  let KIT = null;
  async function kit() {
    if (KIT) return KIT;
    if (!PW.tools['window-frame'] || !PW.tools['window-frame'].lib) await PW.loadScript('tools/window-frame.js');
    KIT = PW.tools['window-frame'].lib;
    return KIT;
  }
  const GRADS = [
    { id: 'peach', label: 'Peach', angle: 135, stops: ['#ffd3a5', '#fd6585'] }, { id: 'ocean', label: 'Ocean', angle: 135, stops: ['#5ee7df', '#3a7bd5'] },
    { id: 'violet', label: 'Violet', angle: 135, stops: ['#a18cd1', '#5b5bd6'] }, { id: 'sunset', label: 'Sunset', angle: 120, stops: ['#ff9a5a', '#ff5e62', '#7b2ff7'] },
    { id: 'mint', label: 'Mint', angle: 135, stops: ['#d4fc79', '#43c6ac'] }, { id: 'candy', label: 'Candy', angle: 135, stops: ['#fbc2eb', '#a6c1ee'] },
    { id: 'dusk', label: 'Dusk', angle: 160, stops: ['#2b2d5c', '#7a5a8c', '#e7a58a'] }, { id: 'forest', label: 'Forest', angle: 135, stops: ['#2f5d54', '#9bb3a2'] },
    { id: 'citrus', label: 'Citrus', angle: 135, stops: ['#f6d365', '#fda085'] }, { id: 'night', label: 'Night', angle: 135, stops: ['#0f2027', '#203a43', '#2c5364'] },
    { id: 'blush', label: 'Blush', angle: 135, stops: ['#ffecd2', '#fcb69f'] }, { id: 'aurora', label: 'Aurora', angle: 120, stops: ['#00c9a7', '#845ec2'] },
    { id: 'steel', label: 'Steel', angle: 135, stops: ['#e0e5ec', '#9aa5b8'] }, { id: 'ember', label: 'Ember', angle: 135, stops: ['#f83600', '#f9d423'] },
    { id: 'lagoon', label: 'Lagoon', angle: 135, stops: ['#43e97b', '#38f9d7'] }, { id: 'ink', label: 'Ink', angle: 135, stops: ['#232526', '#414345'] },
  ];
  const MESHES = [
    { id: 'm-pastel', label: 'Pastel', base: '#f6eefe', colors: ['#ffc8dd', '#bde0fe', '#cdb4db', '#a2d2ff', '#ffafcc'] },
    { id: 'm-sunrise', label: 'Sunrise', base: '#ffe5c2', colors: ['#ff8fab', '#ffb347', '#ffd166', '#f78c6b', '#ffcad4'] },
    { id: 'm-lagoon', label: 'Lagoon', base: '#d8f3f0', colors: ['#48cae4', '#90e0ef', '#06d6a0', '#a9def9', '#00b4d8'] },
    { id: 'm-grape', label: 'Grape', base: '#2a1747', colors: ['#7b2ff7', '#f107a3', '#4361ee', '#b5179e', '#3a0ca3'] },
    { id: 'm-forest', label: 'Moss', base: '#e3ecd9', colors: ['#95d5b2', '#52b788', '#d8f3dc', '#b7e4c7', '#74c69d'] },
    { id: 'm-ember', label: 'Ember', base: '#2b0f0e', colors: ['#f94144', '#f3722c', '#f8961e', '#9d0208', '#ffba08'] },
    { id: 'm-mono', label: 'Fog', base: '#eceff3', colors: ['#cfd8e3', '#ffffff', '#b8c4d4', '#e4e9f0', '#a9b6c8'] },
    { id: 'm-midnight', label: 'Midnight', base: '#0b1026', colors: ['#3a86ff', '#8338ec', '#06d6a0', '#1b263b', '#4cc9f0'] },
  ];
  const gradCss = (g) => 'linear-gradient(' + g.angle + 'deg, ' + g.stops.join(', ') + ')';
  const meshCss = (m) => 'radial-gradient(at 20% 25%, ' + m.colors[0] + ', transparent 60%), radial-gradient(at 80% 30%, ' + m.colors[1] + ', transparent 60%), radial-gradient(at 50% 90%, ' + m.colors[2] + ', transparent 65%), ' + m.base;
  const SHADOWS = [
    { label: 'None', v: { shOpacity: 0 } },
    { label: 'Subtle', v: { shOpacity: 18, shBlur: 18, shSpread: 0, shX: 0, shY: 6 } },
    { label: 'Soft', v: { shOpacity: 28, shBlur: 50, shSpread: 0, shX: 0, shY: 20 } },
    { label: 'Medium', v: { shOpacity: 38, shBlur: 70, shSpread: 0, shX: 0, shY: 30 } },
    { label: 'Deep', v: { shOpacity: 52, shBlur: 110, shSpread: 0, shX: 0, shY: 55 } },
    { label: 'Floating', v: { shOpacity: 34, shBlur: 90, shSpread: -24, shX: 0, shY: 80 } },
    { label: 'Hard', v: { shOpacity: 85, shBlur: 0, shSpread: 0, shX: 16, shY: 16 } },
    { label: 'Glow', v: { shOpacity: 55, shBlur: 80, shSpread: 12, shX: 0, shY: 0 } },
  ];
  const TILTS = [{ label: 'Flat', rx: 0, ry: 0 }, { label: 'Turn left', rx: 0, ry: 22 }, { label: 'Turn right', rx: 0, ry: -22 }, { label: 'Lean back', rx: 20, ry: 0 }, { label: 'Hero left', rx: 12, ry: 18 }, { label: 'Hero right', rx: 12, ry: -18 }];
  const ASPECTS = { auto: 0, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '2:1': 2, '4:5': 4 / 5, '3:4': 3 / 4, '9:16': 9 / 16 };

  function surroundDefaults(over) {
    return Object.assign({
      shOpacity: 38, shBlur: 70, shSpread: 0, shX: 0, shY: 30, shColor: '#000000',
      rx: 0, ry: 0,
      bg: 'gradient', c1: '#a18cd1', c2: '#5b5bd6', angle: 135, bgColor: '#f4f1ea', mesh: 'm-pastel', meshSeed: 1, bgImage: null, bgBlur: 12, bgDim: 0,
      padding: 64, canvas: 'auto',
    }, over || {});
  }

  function surroundControls(cfg) {
    cfg = cfg || {};
    const sh = (s) => s.shOpacity > 0;
    const list = [
      { type: 'section', label: 'Shadow' },
      { type: 'chips', key: '__shadow', label: 'Quick shadow', options: SHADOWS.map((s) => ({ label: s.label, value: s.label })),
        apply: (opt, s) => { Object.assign(s, SHADOWS.find((x) => x.label === opt.value).v); s.__shadow = opt.value; } },
      { type: 'slider', key: 'shOpacity', label: 'Strength', min: 0, max: 100, unit: '%', reset: 38 },
      { type: 'row', when: sh, items: [
        { type: 'slider', key: 'shBlur', label: 'Softness', min: 0, max: 200, unit: ' px', reset: 70 },
        { type: 'slider', key: 'shSpread', label: 'Size', min: -80, max: 120, unit: ' px', reset: 0 },
      ] },
      { type: 'row', when: sh, items: [
        { type: 'slider', key: 'shX', label: 'Offset X', min: -150, max: 150, unit: ' px', reset: 0 },
        { type: 'slider', key: 'shY', label: 'Offset Y', min: -150, max: 200, unit: ' px', reset: 30 },
      ] },
      { type: 'color', key: 'shColor', label: 'Shadow colour', when: sh, swatches: ['#000000', '#1d2b45', '#3b1f4a', '#5a2d0c', '#0b3d2e', '#ffffff'] },
    ];
    if (cfg.tilt !== false) list.push(
      { type: 'section', label: '3D tilt' },
      { type: 'chips', key: '__tilt', label: 'Quick tilt', options: TILTS.map((t) => ({ label: t.label, value: t.label })),
        apply: (opt, s) => { const t = TILTS.find((x) => x.label === opt.value); s.rx = t.rx; s.ry = t.ry; s.__tilt = t.label; } },
      { type: 'row', items: [
        { type: 'slider', key: 'rx', label: 'Lean', min: -40, max: 40, unit: '°', reset: 0 },
        { type: 'slider', key: 'ry', label: 'Turn', min: -40, max: 40, unit: '°', reset: 0 },
      ] });
    list.push(
      { type: 'section', label: 'Background' },
      { type: 'seg', key: 'bg', label: 'Fill', options: [['gradient', 'Gradient'], ['mesh', 'Mesh'], ['solid', 'Colour'], ['image', 'Image'], ['transparent', 'None']] },
      { type: 'chips', key: '__grad', label: 'Gradients', when: (s) => s.bg === 'gradient', options: GRADS.map((g) => ({ label: g.label, value: g.id, swatch: gradCss(g) })),
        apply: (opt, s) => { const g = GRADS.find((x) => x.id === opt.value); s.c1 = g.stops[0]; s.c2 = g.stops[g.stops.length - 1]; s.angle = g.angle; s.__grad = g.id; } },
      { type: 'row', when: (s) => s.bg === 'gradient', items: [{ type: 'color', key: 'c1', label: 'From' }, { type: 'color', key: 'c2', label: 'To' }] },
      { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.bg === 'gradient' },
      { type: 'chips', key: 'mesh', label: 'Mesh colours', when: (s) => s.bg === 'mesh', options: MESHES.map((m) => ({ label: m.label, value: m.id, swatch: meshCss(m) })) },
      { type: 'button', label: 'Shuffle the blobs', icon: 'shuffle', when: (s) => s.bg === 'mesh', onClick: (s, emit) => { s.meshSeed = (s.meshSeed || 1) + 1; emit('meshSeed'); } },
      { type: 'color', key: 'bgColor', label: 'Colour', when: (s) => s.bg === 'solid' || (s.bg === 'image' && !s.bgImage), swatches: ['#ffffff', '#f4f1ea', '#e9e5de', '#dfe7f2', '#1f1c18', '#0b1026', '#ffd3a5', '#bde0fe'] },
      { type: 'file', key: 'bgImage', label: 'Background image', when: (s) => s.bg === 'image', button: 'Choose image' },
      { type: 'note', when: (s) => s.bg === 'image' && !s.bgImage, text: 'Pick a photo to fill the background. Until then the colour above is used.' },
      { type: 'row', when: (s) => s.bg === 'image', items: [
        { type: 'slider', key: 'bgBlur', label: 'Blur', min: 0, max: 60, unit: ' px', reset: 12 },
        { type: 'slider', key: 'bgDim', label: 'Darken', min: 0, max: 80, unit: '%', reset: 0 },
      ] },
      { type: 'section', label: 'Canvas' },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: cfg.padMax || 300, unit: ' px', reset: cfg.padReset != null ? cfg.padReset : 64 },
      { type: 'select', key: 'canvas', label: 'Canvas shape', hint: 'Fixed shapes centre the frame and add extra background.', options: [['auto', 'Fit the frame'], ['1:1', 'Square 1:1'], ['4:3', '4:3'], ['3:2', '3:2'], ['16:9', 'Wide 16:9'], ['2:1', 'Banner 2:1'], ['4:5', 'Portrait 4:5'], ['3:4', 'Portrait 3:4'], ['9:16', 'Story 9:16']] },
      { type: 'note', text: 'With no background the shadow stays see-through in PNG and WebP. JPG fills it with white.' });
    return list;
  }

  function bgSpec(o, k) {
    if (o.bg === 'transparent') return { type: 'transparent' };
    if (o.bg === 'gradient') return { type: 'gradient', angle: +o.angle || 0, stops: [o.c1, o.c2] };
    if (o.bg === 'mesh') return { type: 'mesh', mesh: MESHES.find((m) => m.id === o.mesh) || MESHES[0], seed: o.meshSeed || 1 };
    if (o.bg === 'image' && o.bgImage && o.bgImage.canvas) return { type: 'image', image: o.bgImage.canvas, blur: (+o.bgBlur || 0) * k, dim: (+o.bgDim || 0) / 100 };
    return { type: 'solid', color: o.bgColor || '#ffffff' };
  }

  /** Two shadow passes (a main shadow and a tighter contact shadow) cast by the element's own shape. */
  function castShadow(x, el, X, Y, o, k) {
    const a = PW.clamp((+o.shOpacity || 0) / 100, 0, 1); if (a <= 0) return;
    const col = PW.hexToRgb(o.shColor || '#000000');
    const sp = (+o.shSpread || 0) * k, blur = Math.max(0, (+o.shBlur || 0) * k), ox = (+o.shX || 0) * k, oy = (+o.shY || 0) * k;
    const w = Math.max(1, el.width + 2 * sp), h = Math.max(1, el.height + 2 * sp);
    const layers = [{ a, blur, ox, oy }];
    if (blur > 8 * k) layers.push({ a: a * 0.45, blur: blur * 0.22, ox: ox * 0.2, oy: oy * 0.2 });
    layers.forEach((L) => {
      x.save();
      x.shadowColor = 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',' + L.a + ')';
      x.shadowBlur = L.blur;
      // Draw the shape far to the left and push only its shadow back into place.
      const far = Math.ceil(X + w + Math.abs(L.ox) + L.blur * 3 + 64);
      x.shadowOffsetX = L.ox + far; x.shadowOffsetY = L.oy;
      x.drawImage(el, X - sp - far, Y - sp, w, h);
      x.restore();
    });
  }

  /**
   * Put an element on its background. Returns { canvas, x, y, H } where (x, y) is where the
   * (possibly tilted) element sits and H maps element pixels to output pixels when tilted.
   */
  function surround(L, el, o, k) {
    let body = el, H = null;
    if (o.rx || o.ry) { const w = L.warp(el, +o.rx || 0, +o.ry || 0, 2.6); body = w.canvas; H = w.H; }
    const pad = Math.max(0, Math.round((+o.padding || 0) * k));
    let W = body.width + pad * 2, Hh = body.height + pad * 2;
    const ar = ASPECTS[o.canvas] || 0;
    if (ar) { if (W / Hh < ar) W = Math.round(Hh * ar); else Hh = Math.round(W / ar); }
    const out = PW.createCanvas(W, Hh), x = PW.ctx2d(out);
    L.paintBg(x, W, Hh, bgSpec(o, k));
    const bx = Math.round((W - body.width) / 2), by = Math.round((Hh - body.height) / 2);
    castShadow(x, body, bx, by, o, k);
    x.drawImage(body, bx, by);
    return { canvas: out, x: bx, y: by, H };
  }

  /** Show the full-size output dimensions instead of encoding a full render after every change. */
  function sizeEstimate(api, max) {
    const bar = api.exportBar, est = bar && bar.querySelector('.est');
    if (!bar || !est) return;
    bar.estimate = () => {
      const last = api.last, src = api.sources[api.selected]; if (!last || !src) return;
      const f = src.width / PW.fit(src.width, src.height, max, max).width;
      est.textContent = '≈ ' + Math.round(last.width * f) + ' × ' + Math.round(last.height * f) + ' px';
    };
  }

  /* ------------------------------------------------------------------ *
   * Browser chrome
   * ------------------------------------------------------------------ */
  const THEMES = {
    chrome: { light: { strip: '#dee1e6', tab: '#ffffff', bar: '#ffffff', box: '#f1f3f4', text: '#202124', dim: '#5f6368', line: '#dadce0', body: '#ffffff' },
      dark: { strip: '#202124', tab: '#35363a', bar: '#35363a', box: '#202124', text: '#e8eaed', dim: '#9aa0a6', line: '#121212', body: '#202124' } },
    safari: { light: { bar: '#f6f6f6', strip: '#e3e3e5', tab: '#f6f6f6', box: '#e5e5e7', text: '#1d1d1f', dim: '#7a7a7e', line: '#d2d2d4', body: '#ffffff' },
      dark: { bar: '#2b2b2d', strip: '#1f1f21', tab: '#2b2b2d', box: '#3b3b3e', text: '#f2f2f4', dim: '#9d9da1', line: '#141414', body: '#1c1c1e' } },
    minimal: { light: { bar: '#f2f2f2', box: '#ffffff', text: '#3a3a3a', dim: '#8b8b8b', line: '#e0e0e0', body: '#ffffff' },
      dark: { bar: '#262626', box: '#3a3a3a', text: '#dddddd', dim: '#9a9a9a', line: '#111111', body: '#1b1b1b' } },
  };
  const MORE_TABS = ['New Tab', 'Docs', 'Inbox', 'Search', 'Notes'];
  const MARKS = ['Home', 'Docs', 'News', 'Design', 'Reading list'];

  function text(x, str, X, Y, size, color, weight, align, max) {
    x.save(); x.font = (weight || 400) + ' ' + size + 'px ' + SANS; x.fillStyle = color; x.textAlign = align || 'left'; x.textBaseline = 'middle';
    let s = String(str == null ? '' : str);
    if (max != null) { if (max <= 4) { x.restore(); return 0; } s = KIT.ellipsize(x, s, max); }
    x.fillText(s, X, Y); const w = x.measureText(s).width; x.restore(); return w;
  }
  function measure(str, size, weight) {
    const c = measure.c || (measure.c = PW.ctx2d(PW.createCanvas(4, 4)));
    c.font = (weight || 400) + ' ' + size + 'px ' + SANS; return c.measureText(String(str || '')).width;
  }
  function pen(x, color, w, fn, fill) { x.save(); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); fn(); if (fill) x.fill(); else x.stroke(); x.restore(); }
  function lights(x, X, Y, u) {
    [['#ff5f57', '#e0443e'], ['#febc2e', '#dea123'], ['#28c840', '#1aab29']].forEach(([f, s], i) => {
      x.beginPath(); x.arc(X + i * 20 * u, Y, 6 * u, 0, Math.PI * 2); x.fillStyle = f; x.fill();
      x.lineWidth = Math.max(0.5, 0.6 * u); x.strokeStyle = s; x.stroke();
    });
  }
  function winButtons(x, W, h, u, color) {
    const bw = 46 * u, cy = h / 2, s = 5 * u;
    x.save(); x.strokeStyle = color; x.lineWidth = Math.max(1, u);
    const c0 = W - bw * 2.5, c1 = W - bw * 1.5, c2 = W - bw * 0.5;
    x.beginPath(); x.moveTo(c0 - s, cy + 0.5); x.lineTo(c0 + s, cy + 0.5); x.stroke();
    PW.roundRect(x, c1 - s, cy - s, s * 2, s * 2, 1.5 * u); x.stroke();
    x.beginPath(); x.moveTo(c2 - s, cy - s); x.lineTo(c2 + s, cy + s); x.moveTo(c2 + s, cy - s); x.lineTo(c2 - s, cy + s); x.stroke();
    x.restore();
  }
  function favicon(x, X, Y, r, dark, hue) {
    x.save(); x.beginPath(); x.arc(X, Y, r, 0, Math.PI * 2); x.fillStyle = hue || (dark ? '#8ab4f8' : '#4c8bf5'); x.fill();
    x.strokeStyle = dark ? '#35363a' : '#ffffff'; x.lineWidth = r * 0.16;
    x.beginPath(); x.ellipse(X, Y, r * 0.43, r, 0, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(X - r, Y); x.lineTo(X + r, Y); x.stroke(); x.restore();
  }
  function lock(x, X, Y, u, color) {
    x.save(); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 1.2 * u;
    PW.roundRect(x, X - 4 * u, Y - 1 * u, 8 * u, 6.5 * u, 1.2 * u); x.fill();
    x.beginPath(); x.arc(X, Y - 1.5 * u, 2.6 * u, Math.PI, 0); x.stroke(); x.restore();
  }
  function arrow(x, X, Y, u, color, dir) { pen(x, color, 1.6 * u, () => { x.moveTo(X + 6 * u * dir, Y); x.lineTo(X - 6 * u * dir, Y); x.moveTo(X - 1 * u * dir, Y - 5 * u); x.lineTo(X - 6 * u * dir, Y); x.lineTo(X - 1 * u * dir, Y + 5 * u); }); }
  function chevron(x, X, Y, u, color, dir) { pen(x, color, 1.7 * u, () => { x.moveTo(X + 3 * u * dir, Y - 6 * u); x.lineTo(X - 3 * u * dir, Y); x.lineTo(X + 3 * u * dir, Y + 6 * u); }); }
  function reload(x, X, Y, u, color) {
    pen(x, color, 1.6 * u, () => x.arc(X, Y, 5.5 * u, -Math.PI * 0.35, Math.PI * 1.45));
    const ax = X + 5.5 * u * Math.cos(-Math.PI * 0.35), ay = Y + 5.5 * u * Math.sin(-Math.PI * 0.35);
    pen(x, color, 1, () => { x.moveTo(ax + 3 * u, ay - 3.2 * u); x.lineTo(ax + 3 * u, ay + 1 * u); x.lineTo(ax - 1.2 * u, ay + 0.6 * u); x.closePath(); }, true);
  }
  function dots(x, X, Y, u, color) { x.save(); x.fillStyle = color; [-5, 0, 5].forEach((d) => { x.beginPath(); x.arc(X, Y + d * u, 1.6 * u, 0, Math.PI * 2); x.fill(); }); x.restore(); }
  function plus(x, X, Y, u, color, s) { s = (s || 5) * u; pen(x, color, 1.4 * u, () => { x.moveTo(X - s, Y); x.lineTo(X + s, Y); x.moveTo(X, Y - s); x.lineTo(X, Y + s); }); }
  function cross(x, X, Y, u, color) { const s = 3.5 * u; pen(x, color, 1.3 * u, () => { x.moveTo(X - s, Y - s); x.lineTo(X + s, Y + s); x.moveTo(X + s, Y - s); x.lineTo(X - s, Y + s); }); }

  /** Address text and padlock inside a box. align 'left' or 'center'. */
  function address(x, o, T, bx, by, bw, bh, u, align) {
    const my = by + bh / 2, size = 13 * u, url = String(o.url || '');
    const shown = url || 'Search or type a web address', col = url ? T.text : T.dim;
    const lockW = o.secure && url ? 14 * u : 0;
    if (align === 'center') {
      const room = bw - 40 * u - lockW;
      const tw = Math.min(measure(shown, size), room);
      const start = bx + bw / 2 - (tw + lockW) / 2;
      if (lockW) lock(x, start + 4 * u, my, u * 0.9, T.dim);
      text(x, shown, start + lockW, my, size, col, 400, 'left', room);
    } else {
      let tx = bx + 14 * u;
      if (lockW) { lock(x, tx + 4 * u, my, u, T.dim); tx += 18 * u; }
      text(x, shown, tx, my, size, col, 400, 'left', bx + bw - tx - 30 * u);
      if (o.star) pen(x, T.dim, 1.3 * u, () => { const cx = bx + bw - 16 * u, R = 6 * u, r = 2.6 * u; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R; const px = cx + Math.cos(a) * rr, py = my + Math.sin(a) * rr; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); });
    }
  }
  function bookmarks(x, o, T, y, W, u, dark) {
    const h = 28 * u, my = y + h / 2;
    x.fillStyle = T.bar; x.fillRect(0, y, W, h);
    let bx = 12 * u;
    const hues = ['#4c8bf5', '#e8710a', '#1e8e3e', '#a142f4', '#d93025'];
    MARKS.forEach((m, i) => {
      const w = measure(m, 12 * u) + 30 * u;
      if (bx + w > W - 12 * u) return;
      favicon(x, bx + 9 * u, my, 6 * u, dark, hues[i]);
      text(x, m, bx + 20 * u, my, 12 * u, T.text, 400, 'left');
      bx += w + 6 * u;
    });
    return h;
  }

  function chromeTop(x, o, T, W, u, dark) {
    const btn = o.buttons, nTabs = o.tabs ? 1 + Math.max(0, Math.min(4, Math.round(+o.moreTabs || 0))) : 0;
    let y = 0;
    if (o.tabs) {
      const sh = 40 * u;
      x.fillStyle = T.strip; x.fillRect(0, 0, W, sh);
      if (btn === 'mac') lights(x, 20 * u, 20 * u, u);
      if (btn === 'win') winButtons(x, W, 32 * u, u, T.text);
      const left = btn === 'mac' ? 78 * u : 10 * u, right = btn === 'win' ? W - 46 * 3 * u : W - 10 * u;
      const tw = PW.clamp((right - left - 40 * u) / nTabs, 48 * u, 240 * u), top = 8 * u, tb = sh, tr = 8 * u;
      for (let i = 0; i < nTabs; i++) {
        const tx = left + i * tw, title = i === 0 ? (o.tab || 'New Tab') : MORE_TABS[(i - 1) % MORE_TABS.length];
        if (tx + tw > right + 1) break;
        if (i === 0) {
          x.fillStyle = T.tab; x.beginPath();
          x.moveTo(tx - tr, tb); x.arcTo(tx, tb, tx, tb - tr, tr); x.lineTo(tx, top + tr); x.arcTo(tx, top, tx + tr, top, tr);
          x.lineTo(tx + tw - tr, top); x.arcTo(tx + tw, top, tx + tw, top + tr, tr); x.lineTo(tx + tw, tb - tr); x.arcTo(tx + tw, tb, tx + tw + tr, tb, tr);
          x.closePath(); x.fill();
        } else if (i > 1) { x.fillStyle = T.dim; x.globalAlpha = 0.45; x.fillRect(tx, 15 * u, Math.max(1, u), 18 * u); x.globalAlpha = 1; }
        let lx = tx + 12 * u;
        if (o.favicon) { favicon(x, tx + 18 * u, 24 * u, 7 * u * 0.85, dark); lx = tx + 32 * u; }
        text(x, title, lx, 24 * u, 12 * u, i === 0 ? T.text : T.dim, 400, 'left', tx + tw - lx - 26 * u);
        if (tw > 90 * u) cross(x, tx + tw - 16 * u, 24 * u, u, T.dim);
      }
      const last = left + Math.min(nTabs, Math.floor((right - left + 1) / tw)) * tw;
      if (last + 30 * u < right) plus(x, last + 18 * u, 24 * u, u, T.dim);
      y = sh;
    }
    // toolbar
    const th = o.tabs ? 38 * u : 44 * u, my = y + th / 2;
    x.fillStyle = T.bar; x.fillRect(0, y, W, th);
    let lx = 12 * u, right = W - 10 * u;
    if (!o.tabs && btn === 'mac') { lights(x, 20 * u, my, u); lx = 76 * u; }
    if (!o.tabs && btn === 'win') { winButtons(x, W, th, u, T.text); x.save(); x.restore(); right = W - 46 * 3 * u - 6 * u; }
    if (o.nav) { arrow(x, lx + 8 * u, my, u, T.dim, 1); arrow(x, lx + 36 * u, my, u, KIT.mix(T.dim, T.bar, 0.5), -1); reload(x, lx + 64 * u, my, u, T.dim); lx += 86 * u; }
    if (o.menu) { dots(x, right - 12 * u, my, u, T.dim); right -= 32 * u; }
    const bh = 28 * u, bw = Math.max(40 * u, right - lx);
    x.fillStyle = T.box; PW.roundRect(x, lx, my - bh / 2, bw, bh, bh / 2); x.fill();
    address(x, o, T, lx, my - bh / 2, bw, bh, u, 'left');
    y += th;
    if (o.bookmarks) y += bookmarks(x, o, T, y, W, u, dark);
    x.fillStyle = T.line; x.fillRect(0, y - Math.max(1, u), W, Math.max(1, u));
    return y;
  }
  function chromeHeight(o, u) { return (o.tabs ? 78 : 44) * u + (o.bookmarks ? 28 * u : 0); }

  function safariTop(x, o, T, W, u, dark) {
    const th = 52 * u, my = th / 2, btn = o.buttons;
    x.fillStyle = T.bar; x.fillRect(0, 0, W, th);
    let lx = 16 * u, right = W - 12 * u;
    if (btn === 'mac') { lights(x, 20 * u, my, u); lx = 84 * u; }
    if (btn === 'win') { winButtons(x, W, 32 * u, u, T.text); right = W - 46 * 3 * u - 8 * u; }
    if (o.nav) {
      pen(x, T.dim, 1.4 * u, () => { PW.roundRect(x, lx, my - 7 * u, 20 * u, 14 * u, 3 * u); x.moveTo(lx + 7 * u, my - 7 * u); x.lineTo(lx + 7 * u, my + 7 * u); });
      chevron(x, lx + 40 * u, my, u, T.dim, 1); chevron(x, lx + 64 * u, my, u, KIT.mix(T.dim, T.bar, 0.5), -1);
      lx += 84 * u;
    }
    if (o.menu && btn !== 'win') {
      const sx = W - 84 * u;
      pen(x, T.dim, 1.4 * u, () => { x.moveTo(sx - 5 * u, my - 2 * u); x.lineTo(sx - 5 * u, my + 7 * u); x.lineTo(sx + 5 * u, my + 7 * u); x.lineTo(sx + 5 * u, my - 2 * u); x.moveTo(sx, my + 2 * u); x.lineTo(sx, my - 8 * u); x.moveTo(sx - 3 * u, my - 5 * u); x.lineTo(sx, my - 8 * u); x.lineTo(sx + 3 * u, my - 5 * u); });
      plus(x, W - 56 * u, my, u, T.dim, 6);
      pen(x, T.dim, 1.4 * u, () => { const qx = W - 28 * u; PW.roundRect(x, qx - 6 * u, my - 4 * u, 10 * u, 10 * u, 2 * u); x.moveTo(qx - 3 * u, my - 7 * u); x.lineTo(qx + 7 * u, my - 7 * u); x.lineTo(qx + 7 * u, my + 3 * u); });
      right = W - 100 * u;
    }
    const bh = 30 * u;
    let bw = PW.clamp(W * 0.5, Math.min(160 * u, W * 0.5), 640 * u), bx = (W - bw) / 2;
    if (bx < lx + 8 * u) bx = lx + 8 * u;
    bw = Math.max(40 * u, Math.min(bw, right - 8 * u - bx));
    x.fillStyle = T.box; PW.roundRect(x, bx, my - bh / 2, bw, bh, 8 * u); x.fill();
    address(x, o, T, bx, my - bh / 2, bw, bh, u, 'center');
    let y = th;
    if (o.tabs) {
      const tr = 30 * u, n = 1 + Math.max(0, Math.min(4, Math.round(+o.moreTabs || 0)));
      x.fillStyle = T.strip; x.fillRect(0, y, W, tr);
      const seg = (W - 12 * u) / n;
      for (let i = 0; i < n; i++) {
        const sx = 6 * u + i * seg, title = i === 0 ? (o.tab || 'Start Page') : MORE_TABS[(i - 1) % MORE_TABS.length];
        if (i === 0) { x.fillStyle = T.tab; PW.roundRect(x, sx, y + 3 * u, seg - (n > 1 ? 4 * u : 0), tr - 6 * u, 6 * u); x.fill(); }
        else if (i > 1) { x.fillStyle = T.line; x.fillRect(sx - 2 * u, y + 8 * u, Math.max(1, u * 0.8), tr - 16 * u); }
        const room = seg - 40 * u, tw = Math.min(measure(title, 12 * u, 500), room), cx = sx + seg / 2;
        if (o.favicon) favicon(x, cx - tw / 2 - 12 * u, y + tr / 2, 5.3 * u, dark);
        text(x, title, cx - tw / 2 + (o.favicon ? 2 * u : 0), y + tr / 2, 12 * u, i === 0 ? T.text : T.dim, 500, 'left', room);
      }
      x.fillStyle = T.line; x.fillRect(0, y, W, Math.max(1, u * 0.8));
      y += tr;
    }
    x.fillStyle = T.line; x.fillRect(0, y - Math.max(1, u), W, Math.max(1, u));
    return y;
  }
  function safariHeight(o, u) { return (o.tabs ? 82 : 52) * u; }

  function minimalTop(x, o, T, W, u) {
    const th = 36 * u, my = th / 2;
    x.fillStyle = T.bar; x.fillRect(0, 0, W, th);
    let left = 12 * u, right = W - 12 * u;
    if (o.buttons === 'mac') { lights(x, 20 * u, my, u); left = 76 * u; }
    if (o.buttons === 'win') { winButtons(x, W, th, u, T.text); right = W - 46 * 3 * u - 8 * u; }
    const bh = 24 * u, bw0 = PW.clamp(W * 0.45, Math.min(140 * u, W * 0.4), 520 * u);
    let bx = (W - bw0) / 2; if (bx < left) bx = left;
    const bw = Math.max(40 * u, Math.min(bw0, right - bx));
    x.fillStyle = T.box; PW.roundRect(x, bx, my - bh / 2, bw, bh, 6 * u); x.fill();
    x.save(); x.strokeStyle = T.line; x.lineWidth = Math.max(1, u * 0.8); PW.roundRect(x, bx, my - bh / 2, bw, bh, 6 * u); x.stroke(); x.restore();
    address(x, Object.assign({}, o, { star: false }), Object.assign({}, T, {}), bx, my - bh / 2, bw, bh, u * 0.92, 'center');
    x.fillStyle = T.line; x.fillRect(0, th - Math.max(1, u), W, Math.max(1, u));
    return th;
  }

  function drawBrowser(content, o, u, k) {
    const dark = o.theme === 'dark', style = THEMES[o.style] ? o.style : 'chrome', T = THEMES[style][dark ? 'dark' : 'light'];
    const ins = Math.max(0, Math.round((+o.inset || 0) * k)), W = content.width + ins * 2;
    const bar = Math.round(style === 'chrome' ? chromeHeight(o, u) : style === 'safari' ? safariHeight(o, u) : 36 * u);
    const H = bar + content.height + ins * 2;
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    const r = Math.min(Math.max(0, (+o.radius || 0) * k), W / 2, H / 2);
    x.save(); PW.roundRect(x, 0, 0, W, H, r); x.clip();
    x.fillStyle = o.insetFill === 'custom' ? o.insetColor : T.body; x.fillRect(0, 0, W, H);
    x.drawImage(content, ins, bar + ins);
    // Draw the top on its own canvas of exactly bar height so nothing spills onto the page.
    const top = PW.createCanvas(W, Math.max(1, bar)), tx = PW.ctx2d(top);
    if (style === 'chrome') chromeTop(tx, o, T, W, u, dark); else if (style === 'safari') safariTop(tx, o, T, W, u, dark); else minimalTop(tx, o, T, W, u);
    x.drawImage(top, 0, 0);
    x.restore();
    if (o.outline) { x.save(); PW.roundRect(x, 0.5, 0.5, W - 1, H - 1, Math.max(0, r - 0.5)); x.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'; x.lineWidth = 1; x.stroke(); x.restore(); }
    return { canvas: c, content: { x: ins, y: bar + ins, w: content.width, h: content.height }, bar };
  }

  function uiScale(o, src) {
    if (o.ui !== 'auto') return +o.ui || 1;
    const full = src.full || src;
    return full.width >= 2200 ? 2 : full.width >= 1600 ? 1.5 : 1;
  }
  async function build(src, o, ctx) {
    const L = await kit();
    const k = ctx.scale || 1, u = uiScale(o, src) * k;
    const win = drawBrowser(src.canvas, o, u, k);
    const s = surround(L, win.canvas, o, k);
    return { canvas: s.canvas, window: { x: s.x, y: s.y, w: win.canvas.width, h: win.canvas.height }, content: win.content, bar: win.bar };
  }

  const notMin = (s) => s.style !== 'minimal';
  const def = PW.simpleTool({
    title: 'Drop a website screenshot to put in a browser',
    hint: 'PNG, JPG or WebP. Paste with Ctrl or Cmd + V. Add several to frame them all the same way.',
    multiple: true, reorder: true,
    compare: false,
    previewMax: 1400,
    suffix: '-browser',
    formats: ['png', 'jpeg', 'webp', 'avif'], qualityControl: true,
    testSample: 'screenshot.png',
    defaults: Object.assign({
      style: 'chrome', theme: 'light', buttons: 'mac', url: 'example.com', secure: true, star: true, tabs: true, tab: 'Example', moreTabs: 1, favicon: true,
      nav: true, menu: true, bookmarks: false, radius: 10, outline: true, ui: 'auto', inset: 0, insetFill: 'auto', insetColor: '#ffffff',
    }, surroundDefaults({ padding: 64, c1: '#ffd3a5', c2: '#fd6585' })),
    presets: [
      { label: 'Chrome light', values: { style: 'chrome', theme: 'light', buttons: 'mac', tabs: true, bg: 'gradient', c1: '#ffd3a5', c2: '#fd6585', angle: 135 } },
      { label: 'Chrome dark', values: { style: 'chrome', theme: 'dark', buttons: 'mac', tabs: true, bg: 'gradient', c1: '#0f2027', c2: '#2c5364', angle: 135 } },
      { label: 'Safari', values: { style: 'safari', theme: 'light', buttons: 'mac', bg: 'mesh', mesh: 'm-pastel' } },
      { label: 'Windows', values: { style: 'chrome', buttons: 'win', radius: 8 } },
      { label: 'Just the bar', values: { style: 'minimal', buttons: 'mac', bg: 'solid', bgColor: '#f4f1ea', shOpacity: 18, shBlur: 18, shY: 6 } },
    ],
    controls: [
      { type: 'seg', key: 'style', label: 'Browser', options: [['chrome', 'Chrome style'], ['safari', 'Safari style'], ['minimal', 'Minimal']] },
      { type: 'seg', key: 'theme', label: 'Theme', options: [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']] },
      { type: 'seg', key: 'buttons', label: 'Window buttons', options: [['mac', 'Mac'], ['win', 'Windows'], ['none', 'None']] },
      { type: 'section', label: 'Address bar' },
      { type: 'text', key: 'url', label: 'Address', placeholder: 'example.com', maxlength: 300 },
      { type: 'toggle', key: 'secure', label: 'Padlock' },
      { type: 'toggle', key: 'star', label: 'Bookmark star', when: (s) => s.style === 'chrome' },
      { type: 'toggle', key: 'nav', label: 'Back, forward and reload', when: notMin },
      { type: 'toggle', key: 'menu', label: 'Toolbar buttons on the right', when: notMin },
      { type: 'toggle', key: 'bookmarks', label: 'Bookmarks bar', when: (s) => s.style === 'chrome' },
      { type: 'section', label: 'Tabs', aside: 'Chrome and Safari styles' },
      { type: 'toggle', key: 'tabs', label: 'Show tabs', when: notMin },
      { type: 'text', key: 'tab', label: 'Tab title', placeholder: 'Page title', maxlength: 120, when: (s) => notMin(s) && s.tabs },
      { type: 'slider', key: 'moreTabs', label: 'Other tabs', min: 0, max: 4, unit: '', reset: 1, when: (s) => notMin(s) && s.tabs },
      { type: 'toggle', key: 'favicon', label: 'Site icons on tabs', when: (s) => notMin(s) && s.tabs },
      { type: 'section', label: 'Window' },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 40, unit: ' px', reset: 10 },
      { type: 'toggle', key: 'outline', label: 'Thin outline' },
      { type: 'slider', key: 'inset', label: 'Inset', min: 0, max: 160, unit: ' px', reset: 0, hint: 'Space between the browser frame and your screenshot.' },
      { type: 'seg', key: 'insetFill', label: 'Inset colour', when: (s) => s.inset > 0, options: [['auto', 'Page colour'], ['custom', 'Custom']] },
      { type: 'color', key: 'insetColor', label: 'Custom inset colour', when: (s) => s.inset > 0 && s.insetFill === 'custom', swatches: ['#ffffff', '#f5f5f7', '#202124', '#000000'] },
      { type: 'select', key: 'ui', label: 'Bar size', hint: 'Auto uses a larger bar for high-resolution screenshots.', options: [['auto', 'Auto'], ['1', '1× (standard screen)'], ['1.5', '1.5×'], ['2', '2× (Retina)'], ['3', '3×']] },
    ].concat(surroundControls({ padReset: 64 })),
    async process(src, o, ctx) { return (await build(src, o, ctx)).canvas; },
    setup(api) { sizeEstimate(api, 1400); },
    caption: (src, out, o) => src.name + ' · ' + (o.url || 'no address') + ' · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const self = this;
      return (async () => {
        const s = t.small('screenshot.png', 400);
        const base = Object.assign({}, self.defaults, { ui: '1', shOpacity: 0, padding: 40, inset: 0, canvas: 'auto', rx: 0, ry: 0 });
        const run = (o) => PW.runProcess(self, s, Object.assign({}, base, o), { scale: 1, final: true });
        const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(Math.round(x), Math.round(y), 1, 1).data);
        const out = await run({});
        const want = px(s.canvas, 200, 150), got = px(out, 40 + 200, 40 + 78 + 150);
        const noTabs = await run({ tabs: false });
        const saf = await run({ style: 'safari', tabs: true }), safNo = await run({ style: 'safari', tabs: false });
        const mini = await run({ style: 'minimal' }), marks = await run({ bookmarks: true });
        const light = await run({ padding: 0, radius: 0 }), dark = await run({ theme: 'dark', padding: 0, radius: 0 });
        const stripMean = (c) => { const p = PW.ctx2d(c).getImageData(0, 0, c.width, 40).data; let m = 0; for (let i = 0; i < p.length; i += 4) m += p[i] + p[i + 1] + p[i + 2]; return m / (p.length / 4) / 3; };
        const b = (await self.build(s, Object.assign({}, base, { padding: 0, url: '' }), { scale: 1 }));
        const a = (await self.build(s, Object.assign({}, base, { padding: 0, url: 'a-much-longer-address.example.com/with/a/path' }), { scale: 1 }));
        return [
          { name: 'output is the screenshot plus browser bar and padding', ok: out.width === s.width + 80 && out.height === s.height + 78 + 80, info: out.width + 'x' + out.height },
          { name: 'screenshot pixel lands under the bar', ok: want.every((v, i) => Math.abs(v - got[i]) <= 2), info: want.join(',') + ' vs ' + got.join(',') },
          { name: 'tabs off makes the bar shorter', ok: noTabs.height === s.height + 44 + 80 && safNo.height === s.height + 52 + 80 && saf.height === s.height + 82 + 80 },
          { name: 'minimal and bookmarks bar heights', ok: mini.height === s.height + 36 + 80 && marks.height === s.height + 106 + 80 },
          { name: 'dark theme strip is darker', ok: stripMean(dark) < stripMean(light) - 80, info: stripMean(light).toFixed(0) + ' vs ' + stripMean(dark).toFixed(0) },
          { name: 'address text changes the bar', ok: t.diff(a.canvas, b.canvas) > 0 },
        ];
      })();
    },
  });
  def.build = build;
  PW.define('browser-mockup', def);
  kit().catch(() => {});
})(window.PW);
