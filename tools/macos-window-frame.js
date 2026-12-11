/* Mac Window Frame: a macOS-style window around a screenshot, with title bar styles, traffic lights,
 * inner margin, shadow, 3D tilt and background. Backgrounds and tilt reuse PW.tools['window-frame'].lib. */
(function (PW) {
  'use strict';
  const SANS = 'system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Instrument Sans", Helvetica, Arial, sans-serif';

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
   * Mac window chrome
   * ------------------------------------------------------------------ */
  const THEME = {
    light: { bar: '#f0f0f0', tool: '#f7f7f7', line: '#d4d4d4', text: '#3d3d3d', dim: '#8a8a8e', body: '#ffffff', edge: 'rgba(0,0,0,0.16)' },
    dark: { bar: '#2c2c2e', tool: '#2a2a2c', line: '#0e0e0e', text: '#e0e0e3', dim: '#98989d', body: '#1e1e1e', edge: 'rgba(255,255,255,0.16)' },
  };
  const BARS = { titlebar: 30, toolbar: 52, compact: 22, hidden: 0 };
  const LIGHTS = [['#ff5f57', '#e0443e'], ['#febc2e', '#dea123'], ['#28c840', '#1aab29']];

  function text(x, str, X, Y, size, color, weight, align, max) {
    x.save(); x.font = (weight || 400) + ' ' + size + 'px ' + SANS; x.fillStyle = color; x.textAlign = align || 'left'; x.textBaseline = 'middle';
    let s = String(str || '');
    if (max != null) { if (max <= 4) { x.restore(); return 0; } s = KIT.ellipsize(x, s, max); }
    x.fillText(s, X, Y); const w = x.measureText(s).width; x.restore(); return w;
  }
  function lights(x, X, Y, r, gap, mode, dark) {
    LIGHTS.forEach(([f, s], i) => {
      x.beginPath(); x.arc(X + i * gap, Y, r, 0, Math.PI * 2);
      x.fillStyle = mode === 'gray' ? (dark ? '#4d4d51' : '#d1d1d4') : f; x.fill();
      x.lineWidth = Math.max(0.5, r * 0.1); x.strokeStyle = mode === 'gray' ? (dark ? '#3f3f43' : '#bcbcc0') : s; x.stroke();
    });
  }
  function stroke(x, color, w, fn) { x.save(); x.strokeStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); fn(); x.stroke(); x.restore(); }
  function toolbarIcons(x, W, cy, u, startX, T) {
    const lw = 1.5 * u;
    // sidebar toggle
    stroke(x, T.dim, lw, () => { PW.roundRect(x, startX, cy - 7 * u, 20 * u, 14 * u, 3 * u); x.moveTo(startX + 7 * u, cy - 7 * u); x.lineTo(startX + 7 * u, cy + 7 * u); });
    // back / forward
    const bx = startX + 42 * u;
    stroke(x, T.dim, 1.7 * u, () => { x.moveTo(bx + 3 * u, cy - 6 * u); x.lineTo(bx - 3 * u, cy); x.lineTo(bx + 3 * u, cy + 6 * u); });
    stroke(x, KIT.mix(T.dim, T.tool, 0.5), 1.7 * u, () => { x.moveTo(bx + 21 * u, cy - 6 * u); x.lineTo(bx + 27 * u, cy); x.lineTo(bx + 21 * u, cy + 6 * u); });
    // right side: share and search
    const sx = W - 58 * u;
    stroke(x, T.dim, lw, () => { x.moveTo(sx - 5 * u, cy - 2 * u); x.lineTo(sx - 5 * u, cy + 7 * u); x.lineTo(sx + 5 * u, cy + 7 * u); x.lineTo(sx + 5 * u, cy - 2 * u); x.moveTo(sx, cy + 2 * u); x.lineTo(sx, cy - 8 * u); x.moveTo(sx - 3 * u, cy - 5 * u); x.lineTo(sx, cy - 8 * u); x.lineTo(sx + 3 * u, cy - 5 * u); });
    const qx = W - 26 * u;
    stroke(x, T.dim, lw, () => { x.arc(qx - 2 * u, cy - 2 * u, 5.5 * u, 0, Math.PI * 2); x.moveTo(qx + 2 * u, cy + 2 * u); x.lineTo(qx + 7 * u, cy + 7 * u); });
    return bx + 44 * u;
  }

  /** Draw the window. Returns { canvas, content: {x, y, w, h} }. */
  function drawMac(content, o, u, k) {
    const dark = o.theme === 'dark', T = THEME[dark ? 'dark' : 'light'];
    const style = BARS[o.bar] != null ? o.bar : 'titlebar';
    const bar = Math.round(BARS[style] * u), ins = Math.max(0, Math.round((+o.inset || 0) * k));
    const W = content.width + ins * 2, H = bar + content.height + ins * 2;
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    const r = Math.min(Math.max(0, (+o.radius || 0) * k), W / 2, H / 2);
    x.save();
    PW.roundRect(x, 0, 0, W, H, r); x.clip();
    x.fillStyle = o.insetFill === 'custom' ? o.insetColor : T.body; x.fillRect(0, 0, W, H);
    x.drawImage(content, ins, bar + ins);
    const hairline = Math.max(1, Math.round(u));
    const lr = (style === 'compact' ? 5 : 6) * u, gap = (style === 'compact' ? 16 : 20) * u, lx = (style === 'compact' ? 13 : style === 'toolbar' ? 22 : 20) * u;
    const ly = style === 'hidden' ? 18 * u : bar / 2;
    let titleLeft = lx;
    if (o.lights !== 'off') titleLeft = lx + gap * 2 + lr + 14 * u;
    if (bar > 0) {
      x.fillStyle = style === 'toolbar' ? T.tool : T.bar; x.fillRect(0, 0, W, bar);
      if (dark) { x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(0, 0, W, hairline); }
      x.fillStyle = T.line; x.fillRect(0, bar - hairline, W, hairline);
    }
    if (o.lights !== 'off') lights(x, lx, ly, lr, gap, o.lights, dark);
    const title = o.showTitle ? String(o.title || '') : '';
    if (style === 'toolbar') {
      let tx = titleLeft;
      if (o.tbIcons) tx = toolbarIcons(x, W, bar / 2, u, titleLeft, T);
      const right = o.tbIcons ? W - 80 * u : W - 20 * u;
      if (title) text(x, title, tx, bar / 2, 15 * u, T.text, 700, 'left', right - tx);
    } else if ((style === 'titlebar' || style === 'compact') && title) {
      const size = (style === 'compact' ? 11 : 13) * u;
      if (o.titleAlign === 'left') text(x, title, titleLeft, bar / 2, size, T.text, 600, 'left', W - titleLeft - 16 * u);
      else { const side = Math.max(titleLeft, 20 * u); text(x, title, W / 2, bar / 2, size, T.text, 600, 'center', W - side * 2); }
    }
    x.restore();
    if (o.outline) {
      x.save(); PW.roundRect(x, 0.5, 0.5, W - 1, H - 1, Math.max(0, r - 0.5)); x.strokeStyle = T.edge; x.lineWidth = 1; x.stroke(); x.restore();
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
    const win = drawMac(src.canvas, o, u, k);
    const s = surround(L, win.canvas, o, k);
    return { canvas: s.canvas, window: { x: s.x, y: s.y, w: win.canvas.width, h: win.canvas.height }, content: win.content, tilted: !!s.H };
  }

  const BAR_OPTS = [['titlebar', 'Title bar'], ['toolbar', 'Toolbar'], ['compact', 'Slim'], ['hidden', 'No bar']];
  const def = PW.simpleTool({
    title: 'Drop a screenshot to put in a Mac window',
    hint: 'PNG, JPG or WebP. Paste with Ctrl or Cmd + V. Add several to frame them all the same way.',
    multiple: true, reorder: true,
    compare: false,
    previewMax: 1400,
    suffix: '-mac-window',
    formats: ['png', 'jpeg', 'webp', 'avif'], qualityControl: true,
    testSample: 'screenshot.png',
    defaults: Object.assign({
      theme: 'light', bar: 'titlebar', lights: 'color', showTitle: true, title: 'Untitled', titleAlign: 'center', tbIcons: true,
      radius: 12, outline: true, ui: 'auto', inset: 0, insetFill: 'auto', insetColor: '#ffffff',
    }, surroundDefaults({ padding: 72, c1: '#a18cd1', c2: '#5b5bd6' })),
    presets: [
      { label: 'Classic light', values: { theme: 'light', bar: 'titlebar', lights: 'color', radius: 12, bg: 'gradient', c1: '#a18cd1', c2: '#5b5bd6', angle: 135, shOpacity: 38, shBlur: 70, shY: 30, padding: 72 } },
      { label: 'Dark toolbar', values: { theme: 'dark', bar: 'toolbar', lights: 'color', tbIcons: true, radius: 12, bg: 'gradient', c1: '#0f2027', c2: '#2c5364', angle: 135, shOpacity: 52, shBlur: 110, shY: 55, padding: 80 } },
      { label: 'Clean slim', values: { theme: 'light', bar: 'compact', lights: 'color', radius: 10, bg: 'solid', bgColor: '#f4f1ea', shOpacity: 18, shBlur: 18, shY: 6, padding: 56 } },
      { label: 'Inactive', values: { lights: 'gray', theme: 'light', bar: 'titlebar' } },
      { label: 'Cut out', values: { bg: 'transparent', padding: 48, shOpacity: 34, shBlur: 50, shY: 20 } },
    ],
    controls: [
      { type: 'seg', key: 'theme', label: 'Appearance', options: [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']] },
      { type: 'seg', key: 'bar', label: 'Title bar style', options: BAR_OPTS },
      { type: 'seg', key: 'lights', label: 'Traffic lights', options: [['color', 'Colour'], ['gray', 'Inactive'], ['off', 'Hidden']] },
      { type: 'toggle', key: 'showTitle', label: 'Show title', when: (s) => s.bar !== 'hidden' },
      { type: 'text', key: 'title', label: 'Title', placeholder: 'Window title', maxlength: 120, when: (s) => s.bar !== 'hidden' && s.showTitle },
      { type: 'seg', key: 'titleAlign', label: 'Title position', when: (s) => (s.bar === 'titlebar' || s.bar === 'compact') && s.showTitle, options: [['center', 'Centre'], ['left', 'Left']] },
      { type: 'toggle', key: 'tbIcons', label: 'Toolbar buttons', hint: 'Sidebar, back, forward, share and search.', when: (s) => s.bar === 'toolbar' },
      { type: 'section', label: 'Window' },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 40, unit: ' px', reset: 12 },
      { type: 'toggle', key: 'outline', label: 'Thin outline', hint: 'A hairline edge, like real Mac windows.' },
      { type: 'slider', key: 'inset', label: 'Inset', min: 0, max: 160, unit: ' px', reset: 0, hint: 'Space between the window edge and your screenshot.' },
      { type: 'seg', key: 'insetFill', label: 'Inset colour', when: (s) => s.inset > 0, options: [['auto', 'Window colour'], ['custom', 'Custom']] },
      { type: 'color', key: 'insetColor', label: 'Custom inset colour', when: (s) => s.inset > 0 && s.insetFill === 'custom', swatches: ['#ffffff', '#f5f5f7', '#1e1e1e', '#000000'] },
      { type: 'select', key: 'ui', label: 'Bar size', hint: 'Auto uses a larger bar for high-resolution (Retina) screenshots.', options: [['auto', 'Auto'], ['1', '1× (standard screen)'], ['1.5', '1.5×'], ['2', '2× (Retina)'], ['3', '3×']] },
    ].concat(surroundControls({ padReset: 72 })),
    async process(src, o, ctx) { return (await build(src, o, ctx)).canvas; },
    setup(api) { sizeEstimate(api, 1400); },
    caption: (src, out, o) => src.name + ' · ' + (o.theme === 'dark' ? 'dark' : 'light') + ' window · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const self = this;
      return (async () => {
        const s = t.small('screenshot.png', 400);
        const base = Object.assign({}, self.defaults, { ui: '1', shOpacity: 0, padding: 40, inset: 0, bar: 'titlebar', canvas: 'auto', rx: 0, ry: 0 });
        const run = (o) => PW.runProcess(self, s, Object.assign({}, base, o), { scale: 1, final: true });
        const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(Math.round(x), Math.round(y), 1, 1).data);
        const mac = await run({});
        const red = px(mac, 40 + 20, 40 + 15);
        const want = px(s.canvas, 200, 120), got = px(mac, 40 + 200, 40 + 30 + 120);
        const off = await run({ lights: 'off', showTitle: false });
        const offPx = px(off, 40 + 20, 40 + 15);
        const light = await run({ theme: 'light', padding: 0, radius: 0 }), dark = await run({ theme: 'dark', padding: 0, radius: 0 });
        const barMean = (c) => { const p = PW.ctx2d(c).getImageData(0, 0, c.width, 28).data; let m = 0; for (let i = 0; i < p.length; i += 4) m += p[i] + p[i + 1] + p[i + 2]; return m / (p.length / 4) / 3; };
        const inset = await run({ inset: 20, padding: 0 });
        const tb = await run({ bar: 'toolbar', padding: 0 });
        const tr = await run({ bg: 'transparent', shOpacity: 40, padding: 30 });
        const sq = await run({ canvas: '1:1' });
        const tilt = await run({ rx: 15, ry: -20, bg: 'transparent' });
        return [
          { name: 'output is the screenshot plus bar and padding', ok: mac.width === s.width + 80 && mac.height === s.height + 30 + 80, info: s.width + 'x' + s.height + ' -> ' + mac.width + 'x' + mac.height },
          { name: 'screenshot pixel lands under the bar', ok: want.every((v, i) => Math.abs(v - got[i]) <= 2), info: want.join(',') + ' vs ' + got.join(',') },
          { name: 'red traffic light is drawn', ok: red[0] > 220 && red[1] < 120 && red[2] < 120, info: red.join(',') },
          { name: 'hidden lights leave the bar plain', ok: offPx[0] > 225 && Math.abs(offPx[0] - offPx[2]) < 6, info: offPx.join(',') },
          { name: 'dark bar is darker than light', ok: barMean(dark) < barMean(light) - 100, info: barMean(light).toFixed(0) + ' vs ' + barMean(dark).toFixed(0) },
          { name: 'inset adds space inside the window', ok: inset.width === s.width + 40 && inset.height === s.height + 30 + 40 },
          { name: 'toolbar style is taller', ok: tb.height === s.height + 52 },
          { name: 'no background leaves clear corners and a shadow', ok: px(tr, 0, 0)[3] < 10 && px(tr, tr.width / 2, tr.height - 12)[3] > 0, info: px(tr, 0, 0).join(',') + ' / ' + px(tr, tr.width / 2, tr.height - 12).join(',') },
          { name: 'square canvas', ok: sq.width === sq.height && sq.width === s.width + 80 },
          { name: 'tilt keeps clear corners', ok: px(tilt, 1, 1)[3] === 0 && tilt.width > 0 },
        ];
      })();
    },
  });
  def.build = build;
  PW.define('macos-window-frame', def);
  kit().catch(() => {});
})(window.PW);
