/* Phone Mockup: a screenshot on a drawn phone, with model, camera cutout, finish, orientation, screen fit,
 * status bar, glare, 3D tilt, shadow and background. The phone itself is drawn by
 * PW.tools['device-mockup'].lib; backgrounds and tilt reuse PW.tools['window-frame'].lib. */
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

  let DEV = null;
  async function devKit() {
    if (DEV) return DEV;
    if (!PW.tools['device-mockup'] || !PW.tools['device-mockup'].lib) await PW.loadScript('tools/device-mockup.js');
    DEV = PW.tools['device-mockup'].lib;
    return DEV;
  }

  const MODELS = { iphone: { label: 'iPhone style', w: 1179, h: 2556 }, android: { label: 'Android style', w: 1080, h: 2400 } };
  const FINISHES = [
    { id: 'black', label: 'Black', hex: '#2b2b2e' }, { id: 'silver', label: 'Silver', hex: '#d6d7db' }, { id: 'gold', label: 'Gold', hex: '#e3cfae' },
    { id: 'titanium', label: 'Titanium', hex: '#8f8a81' }, { id: 'blue', label: 'Blue', hex: '#3a5a8c' }, { id: 'purple', label: 'Purple', hex: '#6e5a8f' },
    { id: 'green', label: 'Green', hex: '#4e6b5a' }, { id: 'pink', label: 'Pink', hex: '#f2c4ce' },
  ];
  function finishHex(o) {
    if (o.color === 'custom') return o.customColor || '#3a5a8c';
    const f = FINISHES.find((x) => x.id === o.color);
    if (f && DEV && DEV.COLORS[f.id]) return DEV.COLORS[f.id];
    return f ? f.hex : '#2b2b2e';
  }

  function rotate(canvas, dir) {
    const c = PW.createCanvas(canvas.height, canvas.width), x = PW.ctx2d(c);
    x.translate(c.width / 2, c.height / 2); x.rotate((dir * Math.PI) / 2); x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return c;
  }

  /** Status bar icons drawn onto the top of a portrait screen. */
  function statusBar(x, o, sw, model) {
    const U = sw, col = o.statusBar === 'light' ? '#ffffff' : '#000000';
    const ios = model === 'iphone';
    const cy = ios ? (o.cutout === 'notch' ? U * 0.05 : U * 0.074) : U * 0.06;
    x.save(); x.fillStyle = col; x.strokeStyle = col;
    x.font = '600 ' + U * (ios ? 0.043 : 0.036) + 'px ' + SANS; x.textBaseline = 'middle';
    if (ios) { x.textAlign = 'center'; x.fillText(String(o.time || ''), U * (o.cutout === 'notch' ? 0.15 : 0.18), cy); }
    else { x.textAlign = 'left'; x.fillText(String(o.time || ''), U * 0.06, cy); }
    // battery
    const bw = U * 0.06, bh = U * 0.028, right = ios ? U * (o.cutout === 'notch' ? 0.92 : 0.88) : U * 0.94, bx = right - bw;
    x.globalAlpha = 0.4; x.lineWidth = U * 0.003; PW.roundRect(x, bx, cy - bh / 2, bw, bh, bh * 0.3); x.stroke();
    x.fillRect(bx + bw + U * 0.003, cy - bh * 0.2, U * 0.004, bh * 0.4);
    x.globalAlpha = 1; PW.roundRect(x, bx + U * 0.004, cy - bh / 2 + U * 0.004, (bw - U * 0.008) * 0.8, bh - U * 0.008, bh * 0.2); x.fill();
    // wifi
    const wx = bx - U * 0.045, wy = cy + U * 0.011;
    [0.03, 0.02, 0.01].forEach((r, i) => {
      x.beginPath(); x.lineWidth = U * 0.0065; x.lineCap = 'round';
      if (i < 2) { x.arc(wx, wy, U * r, -Math.PI * 0.75, -Math.PI * 0.25); x.stroke(); }
      else { x.moveTo(wx, wy); x.arc(wx, wy, U * r, -Math.PI * 0.75, -Math.PI * 0.25); x.closePath(); x.fill(); }
    });
    // signal
    const sx = wx - U * 0.09;
    for (let i = 0; i < 4; i++) { const hh = U * (0.01 + i * 0.0055); x.fillRect(sx + i * U * 0.011, cy + U * 0.013 - hh, U * 0.0075, hh); }
    x.restore();
  }

  function screenContent(src, o, k) {
    const m = MODELS[o.model] || MODELS.iphone, land = o.orient === 'landscape';
    const a = land ? m.h / m.w : m.w / m.h;
    const full = src.full || src;
    let sw, sh;
    if (o.fit === 'contain') { sw = Math.max(full.width, full.height * a); sh = sw / a; }
    else { sw = Math.min(full.width, full.height * a); sh = sw / a; }
    const lim = 3200 / Math.max(sw, sh); if (lim < 1) { sw *= lim; sh *= lim; }
    const minS = 600 / Math.min(sw, sh); if (minS > 1) { sw *= minS; sh *= minS; }
    sw = Math.max(8, Math.round(sw * k)); sh = Math.max(8, Math.round(sh * k));
    const c = PW.createCanvas(sw, sh), x = PW.ctx2d(c);
    x.fillStyle = o.screenFill || '#000000'; x.fillRect(0, 0, sw, sh);
    x.imageSmoothingQuality = 'high';
    const iw = src.canvas.width, ih = src.canvas.height;
    const s = o.fit === 'contain' ? Math.min(sw / iw, sh / ih) : Math.max(sw / iw, sh / ih);
    const dw = iw * s, dh = ih * s;
    let dy = (sh - dh) / 2;
    if (o.fit !== 'contain' && o.align === 'top') dy = 0;
    if (o.fit !== 'contain' && o.align === 'bottom') dy = sh - dh;
    x.drawImage(src.canvas, (sw - dw) / 2, dy, dw, dh);
    if (!land && o.statusBar !== 'off') statusBar(x, o, sw, o.model);
    return { canvas: c, land };
  }

  async function build(src, o, ctx) {
    const L = await kit(), D = await devKit();
    const k = ctx.scale || 1;
    const sc = screenContent(src, o, k);
    let content = sc.canvas;
    if (sc.land) content = rotate(content, -1);
    const dev = D.renderDevice(L, o.model === 'android' ? 'android' : 'iphone', content, { color: finishHex(o), cutout: o.cutout, glare: o.glare });
    let el = dev.canvas;
    if (sc.land) el = rotate(el, 1);
    const s = surround(L, el, o, k);
    return { canvas: s.canvas, device: { x: s.x, y: s.y, w: el.width, h: el.height }, screen: dev.screen, screenSize: { w: sc.canvas.width, h: sc.canvas.height }, land: sc.land };
  }

  /** Output size estimate without a full-size render. */
  function estimate(api) {
    const bar = api.exportBar, est = bar && bar.querySelector('.est');
    if (!bar || !est) return;
    bar.estimate = () => {
      const last = api.last, src = api.sources[api.selected]; if (!last || !src) return;
      const f = src.width / PW.fit(src.width, src.height, 1400, 1400).width;
      est.textContent = '≈ ' + Math.round(last.width * f) + ' × ' + Math.round(last.height * f) + ' px';
    };
  }

  const isIos = (s) => s.model !== 'android';
  const def = PW.simpleTool({
    title: 'Drop an app screenshot to put on a phone',
    hint: 'Phone screenshots fit best, but any image works. Add several to mock them all up the same way.',
    multiple: true, reorder: true,
    compare: false,
    previewMax: 1400,
    suffix: '-phone',
    formats: ['png', 'jpeg', 'webp', 'avif'], qualityControl: true,
    testSample: 'portrait.jpg',
    defaults: Object.assign({
      model: 'iphone', cutout: 'island', color: 'black', customColor: '#3a5a8c', orient: 'portrait',
      fit: 'cover', align: 'top', screenFill: '#000000', glare: false, statusBar: 'off', time: '9:41',
    }, surroundDefaults({ padding: 140, c1: '#ffd3a5', c2: '#fd6585', shOpacity: 40, shBlur: 90, shY: 40 })),
    presets: [
      { label: 'Clean', values: { model: 'iphone', cutout: 'island', color: 'black', rx: 0, ry: 0, bg: 'solid', bgColor: '#f4f1ea', shOpacity: 28, shBlur: 70, shY: 30 } },
      { label: 'Hero tilt', values: { rx: 12, ry: -18, bg: 'gradient', c1: '#a18cd1', c2: '#5b5bd6', angle: 135, shOpacity: 45, shBlur: 120, shY: 60 } },
      { label: 'Silver on mint', values: { color: 'silver', bg: 'gradient', c1: '#d4fc79', c2: '#43c6ac', angle: 135 } },
      { label: 'Story size', values: { canvas: '9:16', padding: 120, bg: 'mesh', mesh: 'm-sunrise' } },
      { label: 'Cut out', values: { bg: 'transparent', padding: 80, shOpacity: 34, shBlur: 70, shY: 30 } },
    ],
    controls: [
      { type: 'seg', key: 'model', label: 'Phone', options: [['iphone', 'iPhone style', 'smartphone'], ['android', 'Android style', 'smartphone']] },
      { type: 'seg', key: 'cutout', label: 'Camera', when: isIos, options: [['island', 'Island'], ['notch', 'Notch'], ['none', 'None']] },
      { type: 'seg', key: 'cutout', label: 'Camera hole', when: (s) => !isIos(s), options: [['island', 'Show'], ['none', 'Hide']] },
      { type: 'chips', key: 'color', label: 'Finish', options: FINISHES.map((f) => ({ label: f.label, value: f.id, swatch: f.hex })).concat([{ label: 'Custom', value: 'custom', icon: 'palette' }]) },
      { type: 'color', key: 'customColor', label: 'Custom finish', when: (s) => s.color === 'custom', swatches: ['#3a5a8c', '#6b2f4a', '#2f5d54', '#c9a7e8', '#f2b8c6', '#e8e1d3', '#ff6b35', '#ffd23f'] },
      { type: 'seg', key: 'orient', label: 'Orientation', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
      { type: 'section', label: 'Screen' },
      { type: 'seg', key: 'fit', label: 'Fit', options: [['cover', 'Fill the screen'], ['contain', 'Show it all']] },
      { type: 'seg', key: 'align', label: 'Keep in view', when: (s) => s.fit === 'cover', options: [['top', 'Top'], ['center', 'Centre'], ['bottom', 'Bottom']] },
      { type: 'color', key: 'screenFill', label: 'Screen colour around it', when: (s) => s.fit === 'contain', swatches: ['#000000', '#ffffff', '#f2f2f7', '#1c1c1e'] },
      { type: 'seg', key: 'statusBar', label: 'Status bar', hint: 'Adds the time, signal, Wi-Fi and battery on top. Portrait only.', when: (s) => s.orient === 'portrait', options: [['off', 'Off'], ['dark', 'Dark icons'], ['light', 'Light icons']] },
      { type: 'text', key: 'time', label: 'Time shown', maxlength: 8, placeholder: '9:41', when: (s) => s.orient === 'portrait' && s.statusBar !== 'off' },
      { type: 'toggle', key: 'glare', label: 'Screen glare' },
    ].concat(surroundControls({ padReset: 140, padMax: 400 })),
    async process(src, o, ctx) { return (await build(src, o, ctx)).canvas; },
    setup(api) { estimate(api); },
    caption: (src, out, o) => (MODELS[o.model] || MODELS.iphone).label + ', ' + o.orient + ' · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const self = this;
      return (async () => {
        await devKit();
        const base = Object.assign({}, self.defaults, { shOpacity: 0, padding: 0, bg: 'transparent', canvas: 'auto', rx: 0, ry: 0, statusBar: 'off' });
        const run = (src, o) => self.build(src, Object.assign({}, base, o), { scale: 1, final: true });
        const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(Math.round(x), Math.round(y), 1, 1).data);
        // A blue screen with a red square in the middle.
        const m = PW.createCanvas(300, 650), mx = PW.ctx2d(m); mx.fillStyle = '#1040e0'; mx.fillRect(0, 0, 300, 650); mx.fillStyle = '#ff0000'; mx.fillRect(130, 305, 40, 40);
        const mark = PW.makeSource(m, 'mark.png');
        const r = await run(mark, {});
        const mid = px(r.canvas, r.device.x + r.device.w / 2, r.device.y + r.device.h / 2);
        const s = t.small('portrait.jpg', 360);
        const fit = await run(s, { fit: 'contain' });
        const blk = await run(mark, { color: 'black' }), sil = await run(mark, { color: 'silver' });
        const U = blk.screen.w, metalAt = (q) => px(q.canvas, q.device.x + q.screen.x - U * 0.036, q.device.y + q.device.h / 2);
        const luma = (p) => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
        const land = await run(mark, { orient: 'landscape' });
        const white = PW.createCanvas(300, 650); PW.ctx2d(white).fillStyle = '#ffffff'; PW.ctx2d(white).fillRect(0, 0, 300, 650);
        const sb = await run(PW.makeSource(white, 'w.png'), { statusBar: 'dark', time: '12:30' });
        const sbArea = PW.ctx2d(sb.canvas).getImageData(Math.round(sb.device.x + sb.screen.x + sb.screen.w * 0.1), Math.round(sb.device.y + sb.screen.y + sb.screen.w * 0.05), Math.round(sb.screen.w * 0.16), Math.round(sb.screen.w * 0.05)).data;
        let darkN = 0; for (let i = 0; i < sbArea.length; i += 4) if (sbArea[i] < 100) darkN++;
        const tilt = await run(mark, { rx: 15, ry: -20 });
        return [
          { name: 'phone is larger than the screenshot', ok: fit.canvas.width > s.width && fit.canvas.height > s.height, info: s.width + 'x' + s.height + ' -> ' + fit.canvas.width + 'x' + fit.canvas.height },
          { name: 'centre of the screenshot is the centre of the screen', ok: mid[0] > 230 && mid[1] < 30 && mid[2] < 30, info: mid.join(',') },
          { name: 'silver body is lighter than black', ok: luma(metalAt(sil)) > luma(metalAt(blk)) + 60, info: luma(metalAt(blk)).toFixed(0) + ' vs ' + luma(metalAt(sil)).toFixed(0) },
          { name: 'landscape is wider than tall', ok: land.canvas.width > land.canvas.height && r.canvas.height > r.canvas.width },
          { name: 'status bar time is drawn', ok: darkN > 20, info: darkN + ' dark pixels' },
          { name: 'tilt keeps clear corners', ok: px(tilt.canvas, 1, 1)[3] === 0 },
        ];
      })();
    },
  });
  def.build = build;
  PW.define('phone-mockup', def);
  kit().catch(() => {}); devKit().catch(() => {});
})(window.PW);
