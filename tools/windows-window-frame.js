/* Windows-Style Frame: a Windows 11 style title bar around a screenshot, with accent colour, app icon,
 * caption buttons, inner margin, shadow, 3D tilt and background. Backgrounds and tilt reuse PW.tools['window-frame'].lib. */
(function (PW) {
  'use strict';
  const SANS = '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, "Instrument Sans", Helvetica, Arial, sans-serif';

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
   * Windows chrome
   * ------------------------------------------------------------------ */
  const THEME = {
    light: { bar: '#f3f3f3', text: '#1b1b1b', dim: '#5d5d5d', line: '#e5e5e5', body: '#ffffff', edge: 'rgba(0,0,0,0.18)' },
    dark: { bar: '#202020', text: '#f3f3f3', dim: '#a8a8a8', line: '#2d2d2d', body: '#191919', edge: 'rgba(255,255,255,0.16)' },
  };
  const ACCENTS = ['#0067c0', '#0078d4', '#6b69d6', '#c239b3', '#e3008c', '#e81123', '#ca5010', '#ff8c00', '#107c10', '#038387', '#4c4a48'];
  const BAR = 32;

  function text(x, str, X, Y, size, color, weight, align, max) {
    x.save(); x.font = (weight || 400) + ' ' + size + 'px ' + SANS; x.fillStyle = color; x.textAlign = align || 'left'; x.textBaseline = 'middle';
    let s = String(str || '');
    if (max != null) { if (max <= 4) { x.restore(); return 0; } s = KIT.ellipsize(x, s, max); }
    x.fillText(s, X, Y); const w = x.measureText(s).width; x.restore(); return w;
  }
  /** App icon in a box of side `s` centred at (cx, cy). */
  function appIcon(x, kind, cx, cy, s, accent, onAccent, img) {
    x.save();
    if (kind === 'custom' && img) {
      const f = Math.min(s / img.width, s / img.height), w = img.width * f, h = img.height * f;
      x.imageSmoothingQuality = 'high'; x.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    } else if (kind === 'folder') {
      const w = s, h = s * 0.78, X = cx - w / 2, Y = cy - h / 2;
      x.fillStyle = '#e0a526'; PW.roundRect(x, X, Y, w * 0.45, h * 0.35, s * 0.08); x.fill();
      x.fillStyle = '#f7c948'; PW.roundRect(x, X, Y + h * 0.16, w, h * 0.84, s * 0.1); x.fill();
    } else if (kind === 'app') {
      const X = cx - s / 2, Y = cy - s / 2, c = onAccent || accent;
      x.strokeStyle = c; x.lineWidth = Math.max(1, s * 0.09); PW.roundRect(x, X + s * 0.05, Y + s * 0.1, s * 0.9, s * 0.8, s * 0.14); x.stroke();
      x.fillStyle = c; x.fillRect(X + s * 0.05, Y + s * 0.1, s * 0.9, s * 0.22);
    } else { // four tiles
      const g = s * 0.06, t = (s - g) / 2, X = cx - s / 2, Y = cy - s / 2;
      x.fillStyle = onAccent || accent;
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => x.fillRect(X + i * (t + g), Y + j * (t + g), t, t));
    }
    x.restore();
  }
  function captionButtons(x, W, bar, u, color, closeRed, maximized) {
    const bw = 46 * u, cy = bar / 2, s = 5 * u, lw = Math.max(1, u);
    if (closeRed) { x.fillStyle = '#c42b1c'; x.fillRect(W - bw, 0, bw, bar); }
    x.save(); x.strokeStyle = color; x.lineWidth = lw; x.lineCap = 'butt';
    const c0 = W - bw * 2.5, c1 = W - bw * 1.5, c2 = W - bw * 0.5;
    x.beginPath(); x.moveTo(c0 - s, cy + 0.5); x.lineTo(c0 + s, cy + 0.5); x.stroke();
    if (maximized) {
      PW.roundRect(x, c1 - s, cy - s + 2 * u, s * 2 - 2 * u, s * 2 - 2 * u, 1.2 * u); x.stroke();
      x.beginPath(); x.moveTo(c1 - s + 2 * u, cy - s); x.lineTo(c1 + s, cy - s); x.lineTo(c1 + s, cy + s - 2 * u); x.stroke();
    } else { PW.roundRect(x, c1 - s, cy - s, s * 2, s * 2, 1.5 * u); x.stroke(); }
    x.strokeStyle = closeRed ? '#ffffff' : color;
    x.beginPath(); x.moveTo(c2 - s, cy - s); x.lineTo(c2 + s, cy + s); x.moveTo(c2 + s, cy - s); x.lineTo(c2 - s, cy + s); x.stroke();
    x.restore();
    return bw * 3;
  }

  function drawWin(content, o, u, k) {
    const dark = o.theme === 'dark', T = THEME[dark ? 'dark' : 'light'];
    const accentBar = o.barColor === 'accent';
    const accent = o.accent || '#0067c0';
    const fg = accentBar ? (KIT.isDark(accent) ? '#ffffff' : '#000000') : T.text;
    const bar = Math.round(BAR * u), ins = Math.max(0, Math.round((+o.inset || 0) * k));
    const W = content.width + ins * 2, H = bar + content.height + ins * 2;
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    const r = Math.min(Math.max(0, (+o.radius || 0) * k), W / 2, H / 2);
    x.save();
    PW.roundRect(x, 0, 0, W, H, r); x.clip();
    x.fillStyle = o.insetFill === 'custom' ? o.insetColor : T.body; x.fillRect(0, 0, W, H);
    x.fillStyle = accentBar ? accent : T.bar; x.fillRect(0, 0, W, bar);
    x.drawImage(content, ins, bar + ins);
    let right = W - 8 * u;
    if (o.buttons) right = W - captionButtons(x, W, bar, u, fg, o.closeRed, o.maximized) - 8 * u;
    let tx = 12 * u;
    if (o.icon) {
      const img = o.iconKind === 'custom' && o.iconImage ? o.iconImage.canvas : null;
      appIcon(x, o.iconKind === 'custom' && !img ? 'tiles' : o.iconKind, tx + 8 * u, bar / 2, 16 * u, accent, accentBar ? fg : null, img);
      tx += 16 * u + 12 * u;
    }
    if (o.showTitle && o.title) text(x, o.title, tx, bar / 2, 12 * u, fg, 400, 'left', right - tx);
    if (!accentBar && ins === 0) { x.fillStyle = T.line; x.fillRect(0, bar - Math.max(1, Math.round(u * 0.5)), W, Math.max(1, Math.round(u * 0.5))); }
    x.restore();
    if (o.outline !== 'none') {
      x.save(); PW.roundRect(x, 0.5, 0.5, W - 1, H - 1, Math.max(0, r - 0.5));
      x.strokeStyle = o.outline === 'accent' ? accent : T.edge; x.lineWidth = 1; x.stroke(); x.restore();
    }
    return { canvas: c, content: { x: ins, y: bar + ins, w: content.width, h: content.height } };
  }

  function uiScale(o, src) {
    if (o.ui !== 'auto') return +o.ui || 1;
    const full = src.full || src;
    return full.width >= 2200 ? 2 : full.width >= 1600 ? 1.5 : 1;
  }
  async function build(src, o, ctx) {
    const L = await kit();
    const k = ctx.scale || 1, u = uiScale(o, src) * k;
    const win = drawWin(src.canvas, o, u, k);
    const s = surround(L, win.canvas, o, k);
    return { canvas: s.canvas, window: { x: s.x, y: s.y, w: win.canvas.width, h: win.canvas.height }, content: win.content };
  }

  const def = PW.simpleTool({
    title: 'Drop a screenshot to put in a Windows-style window',
    hint: 'PNG, JPG or WebP. Paste with Ctrl + V. Add several to frame them all the same way.',
    multiple: true, reorder: true,
    compare: false,
    previewMax: 1400,
    suffix: '-windows-frame',
    formats: ['png', 'jpeg', 'webp', 'avif'], qualityControl: true,
    testSample: 'screenshot.png',
    defaults: Object.assign({
      theme: 'light', barColor: 'theme', accent: '#0067c0', icon: true, iconKind: 'tiles', iconImage: null, showTitle: true, title: 'My App',
      buttons: true, closeRed: false, maximized: false, radius: 8, outline: 'subtle', ui: 'auto', inset: 0, insetFill: 'auto', insetColor: '#ffffff',
    }, surroundDefaults({ padding: 64, c1: '#5ee7df', c2: '#3a7bd5', shOpacity: 34, shBlur: 60, shY: 24 })),
    presets: [
      { label: 'Light', values: { theme: 'light', barColor: 'theme', radius: 8, outline: 'subtle', bg: 'gradient', c1: '#5ee7df', c2: '#3a7bd5', angle: 135 } },
      { label: 'Dark', values: { theme: 'dark', barColor: 'theme', radius: 8, outline: 'subtle', bg: 'gradient', c1: '#0f2027', c2: '#2c5364', angle: 135 } },
      { label: 'Accent bar', values: { barColor: 'accent', outline: 'accent', radius: 0 } },
      { label: 'Square corners', values: { radius: 0, outline: 'accent', shOpacity: 22, shBlur: 24, shY: 8 } },
      { label: 'Cut out', values: { bg: 'transparent', padding: 48, shOpacity: 30, shBlur: 50, shY: 20 } },
    ],
    controls: [
      { type: 'seg', key: 'theme', label: 'Mode', options: [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']] },
      { type: 'seg', key: 'barColor', label: 'Title bar', options: [['theme', 'Neutral'], ['accent', 'Accent colour']] },
      { type: 'color', key: 'accent', label: 'Accent colour', swatches: ACCENTS },
      { type: 'toggle', key: 'showTitle', label: 'Show title' },
      { type: 'text', key: 'title', label: 'Title', placeholder: 'Window title', maxlength: 120, when: (s) => s.showTitle },
      { type: 'toggle', key: 'icon', label: 'App icon' },
      { type: 'seg', key: 'iconKind', label: 'Icon', when: (s) => s.icon, options: [['tiles', 'Tiles'], ['app', 'Window'], ['folder', 'Folder'], ['custom', 'Your own']] },
      { type: 'file', key: 'iconImage', label: 'Icon image', button: 'Choose icon', when: (s) => s.icon && s.iconKind === 'custom' },
      { type: 'toggle', key: 'buttons', label: 'Minimise, maximise and close' },
      { type: 'toggle', key: 'closeRed', label: 'Red close button', hint: 'As if the pointer is over it.', when: (s) => s.buttons },
      { type: 'toggle', key: 'maximized', label: 'Restore icon', hint: 'Shows the button a maximised window has.', when: (s) => s.buttons },
      { type: 'section', label: 'Window' },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 32, unit: ' px', reset: 8 },
      { type: 'seg', key: 'outline', label: 'Border', options: [['subtle', 'Subtle'], ['accent', 'Accent'], ['none', 'None']] },
      { type: 'slider', key: 'inset', label: 'Inset', min: 0, max: 160, unit: ' px', reset: 0, hint: 'Space between the window edge and your screenshot.' },
      { type: 'seg', key: 'insetFill', label: 'Inset colour', when: (s) => s.inset > 0, options: [['auto', 'Window colour'], ['custom', 'Custom']] },
      { type: 'color', key: 'insetColor', label: 'Custom inset colour', when: (s) => s.inset > 0 && s.insetFill === 'custom', swatches: ['#ffffff', '#f3f3f3', '#191919', '#000000'] },
      { type: 'select', key: 'ui', label: 'Bar size', hint: 'Auto uses a larger bar for high-resolution screenshots.', options: [['auto', 'Auto'], ['1', '100%'], ['1.25', '125%'], ['1.5', '150%'], ['2', '200%'], ['3', '300%']] },
    ].concat(surroundControls({ padReset: 64 })),
    async process(src, o, ctx) { return (await build(src, o, ctx)).canvas; },
    setup(api) { sizeEstimate(api, 1400); },
    caption: (src, out, o) => src.name + ' · ' + o.theme + ' mode · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const self = this;
      return (async () => {
        const s = t.small('screenshot.png', 400);
        const base = Object.assign({}, self.defaults, { ui: '1', shOpacity: 0, padding: 40, inset: 0, canvas: 'auto', rx: 0, ry: 0 });
        const run = (o) => PW.runProcess(self, s, Object.assign({}, base, o), { scale: 1, final: true });
        const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(Math.round(x), Math.round(y), 1, 1).data);
        const out = await run({});
        const want = px(s.canvas, 150, 100), got = px(out, 40 + 150, 40 + 32 + 100);
        const light = await run({ padding: 0, radius: 0, buttons: false, icon: false, showTitle: false });
        const dark = await run({ theme: 'dark', padding: 0, radius: 0, buttons: false, icon: false, showTitle: false });
        const accent = await run({ barColor: 'accent', accent: '#e81123', padding: 0, radius: 0, icon: false, showTitle: false, buttons: false });
        const tile = px(out, 40 + 12 + 2, 40 + 16 - 6);
        const noIcon = await run({ icon: false, showTitle: false });
        const red = await run({ closeRed: true, padding: 0, radius: 0 });
        const closePx = px(red, red.width - 4, 4);
        return [
          { name: 'output is the screenshot plus bar and padding', ok: out.width === s.width + 80 && out.height === s.height + 32 + 80, info: out.width + 'x' + out.height },
          { name: 'screenshot pixel lands under the bar', ok: want.every((v, i) => Math.abs(v - got[i]) <= 2), info: want.join(',') + ' vs ' + got.join(',') },
          { name: 'dark bar differs from light bar', ok: px(light, 100, 10)[0] > 230 && px(dark, 100, 10)[0] < 50, info: px(light, 100, 10)[0] + ' vs ' + px(dark, 100, 10)[0] },
          { name: 'accent bar uses the accent colour', ok: (() => { const p = px(accent, 100, 10); return p[0] > 220 && p[1] < 40 && p[2] < 60; })() },
          { name: 'icon tile drawn in accent blue, gone when off', ok: tile[2] > 150 && tile[0] < 60 && px(noIcon, 40 + 14, 40 + 10)[0] > 230, info: tile.join(',') + ' / ' + px(noIcon, 40 + 14, 40 + 10).join(',') },
          { name: 'red close button', ok: closePx[0] > 180 && closePx[1] < 70, info: closePx.join(',') },
        ];
      })();
    },
  });
  def.build = build;
  PW.define('windows-window-frame', def);
  kit().catch(() => {});
})(window.PW);
