/* Device Mockup: put a screenshot on a procedurally drawn phone, Android phone, tablet, laptop, monitor or watch.
 * Exposes PW.tools['device-mockup'].lib.renderDevice for screenshot-studio. Uses the drawing kit in window-frame.js. */
(function (PW) {
  'use strict';
  let K = null; // window-frame drawing kit
  async function kit() {
    if (K) return K;
    if (!PW.tools['window-frame'] || !PW.tools['window-frame'].lib) await PW.loadScript('tools/window-frame.js');
    K = PW.tools['window-frame'].lib;
    return K;
  }

  const DEVICES = {
    iphone: { label: 'Phone', icon: 'smartphone', w: 1179, h: 2556, rotate: true },
    android: { label: 'Android', icon: 'smartphone', w: 1080, h: 2400, rotate: true },
    tablet: { label: 'Tablet', icon: 'tablet', w: 1640, h: 2360, rotate: true },
    laptop: { label: 'Laptop', icon: 'laptop', w: 2880, h: 1800 },
    monitor: { label: 'Monitor', icon: 'monitor', w: 2560, h: 1440 },
    watch: { label: 'Watch', icon: 'watch', w: 396, h: 484 },
  };
  const COLORS = { black: '#2b2b2e', silver: '#d6d7db', gold: '#e3cfae' };
  const BEZEL = '#08080a';

  const GRADS = [
    { id: 'peach', label: 'Peach', angle: 135, stops: ['#ffd3a5', '#fd6585'] }, { id: 'ocean', label: 'Ocean', angle: 135, stops: ['#5ee7df', '#3a7bd5'] },
    { id: 'violet', label: 'Violet', angle: 135, stops: ['#a18cd1', '#5b5bd6'] }, { id: 'mint', label: 'Mint', angle: 135, stops: ['#d4fc79', '#43c6ac'] },
    { id: 'candy', label: 'Candy', angle: 135, stops: ['#fbc2eb', '#a6c1ee'] }, { id: 'citrus', label: 'Citrus', angle: 135, stops: ['#f6d365', '#fda085'] },
    { id: 'night', label: 'Night', angle: 135, stops: ['#0f2027', '#2c5364'] }, { id: 'aurora', label: 'Aurora', angle: 120, stops: ['#00c9a7', '#845ec2'] },
    { id: 'steel', label: 'Steel', angle: 135, stops: ['#e0e5ec', '#9aa5b8'] }, { id: 'ink', label: 'Ink', angle: 135, stops: ['#232526', '#414345'] },
  ];
  const css = (g) => 'linear-gradient(' + g.angle + 'deg, ' + g.stops.join(', ') + ')';
  function metal(L, x, w, h, col) {
    return L.linear(x, w, h, 125, [[0, L.shade(col, 0.28)], [0.22, col], [0.5, L.shade(col, -0.18)], [0.78, col], [1, L.shade(col, 0.16)]]);
  }
  function rr(x, X, Y, W, H, r) { PW.roundRect(x, X, Y, W, H, r); }
  function drawScreen(x, content, X, Y, r, glare) {
    x.save(); rr(x, X, Y, content.width, content.height, r); x.clip();
    x.drawImage(content, X, Y);
    if (glare) {
      const g = x.createLinearGradient(X, Y, X + content.width, Y + content.height);
      g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.42, 'rgba(255,255,255,0.05)'); g.addColorStop(0.42, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(X, Y, content.width, content.height);
    }
    x.restore();
  }
  function button(x, L, col, X, Y, W, H) { x.fillStyle = L.shade(col, -0.12); rr(x, X, Y, W, H, Math.min(W, H) / 2); x.fill(); }

  /**
   * Draw a device around content (content size = screen size).
   * o = { color, cutout: 'island'|'notch'|'none', glare }. Returns { canvas, screen: {x, y, w, h, r} }.
   */
  function renderDevice(L, kind, content, o) {
    const col = o.color || COLORS.black, sw = content.width, sh = content.height, U = Math.min(sw, sh); // phones, tablets and watches scale with the short side
    let c, x, scr;
    if (kind === 'iphone' || kind === 'android') {
      const ios = kind === 'iphone';
      const b = U * (ios ? 0.042 : 0.03), band = U * (ios ? 0.013 : 0.009), bw = U * 0.012;
      const rs = U * (ios ? 0.135 : 0.075), rb = rs + b;
      const W = sw + 2 * b, H = sh + 2 * b;
      c = PW.createCanvas(W + 2 * bw, H); x = PW.ctx2d(c);
      const ox = bw;
      if (ios) { button(x, L, col, 0, H * 0.17, bw * 1.6, H * 0.035); button(x, L, col, 0, H * 0.235, bw * 1.6, H * 0.068); button(x, L, col, 0, H * 0.318, bw * 1.6, H * 0.068); }
      button(x, L, col, W + bw * 0.4, H * (ios ? 0.26 : 0.22), bw * 1.6, H * (ios ? 0.105 : 0.1));
      if (!ios) button(x, L, col, W + bw * 0.4, H * 0.35, bw * 1.6, H * 0.06);
      x.fillStyle = metal(L, x, W, H, col); rr(x, ox, 0, W, H, rb); x.fill();
      x.fillStyle = BEZEL; rr(x, ox + band, band, W - 2 * band, H - 2 * band, rb - band); x.fill();
      scr = { x: ox + b, y: b, w: sw, h: sh, r: rs };
      drawScreen(x, content, scr.x, scr.y, rs, o.glare);
      x.fillStyle = '#000';
      if (ios && o.cutout === 'island') { const iw = U * 0.3, ih = U * 0.088; rr(x, scr.x + (sw - iw) / 2, scr.y + U * 0.03, iw, ih, ih / 2); x.fill(); }
      else if (ios && o.cutout === 'notch') {
        const nw = U * 0.42, nh = U * 0.075, x0 = scr.x + (sw - nw) / 2, x1 = x0 + nw, top = scr.y - 1, r = nh * 0.45, r2 = nh * 0.28;
        x.beginPath(); x.moveTo(x0 - r2, top); x.arcTo(x0, top, x0, top + r2, r2); x.lineTo(x0, top + nh - r); x.arcTo(x0, top + nh, x0 + r, top + nh, r);
        x.lineTo(x1 - r, top + nh); x.arcTo(x1, top + nh, x1, top + nh - r, r); x.lineTo(x1, top + r2); x.arcTo(x1, top, x1 + r2, top, r2); x.closePath(); x.fill();
      } else if (!ios && o.cutout !== 'none') { x.beginPath(); x.arc(scr.x + sw / 2, scr.y + U * 0.045, U * 0.018, 0, Math.PI * 2); x.fill(); }
    } else if (kind === 'tablet') {
      const b = U * 0.045, band = U * 0.007, bw = U * 0.008, rs = U * 0.03, rb = rs + b * 1.05;
      const W = sw + 2 * b, H = sh + 2 * b;
      c = PW.createCanvas(W + 2 * bw, H + 2 * bw); x = PW.ctx2d(c);
      button(x, L, col, bw + W * 0.78, 0, W * 0.07, bw * 1.6);
      button(x, L, col, W + bw * 1.4, bw + H * 0.07, bw * 1.6, H * 0.045); button(x, L, col, W + bw * 1.4, bw + H * 0.125, bw * 1.6, H * 0.045);
      x.fillStyle = metal(L, x, W, H, col); rr(x, bw, bw, W, H, rb); x.fill();
      x.fillStyle = BEZEL; rr(x, bw + band, bw + band, W - 2 * band, H - 2 * band, rb - band); x.fill();
      scr = { x: bw + b, y: bw + b, w: sw, h: sh, r: rs };
      drawScreen(x, content, scr.x, scr.y, rs, o.glare);
      x.fillStyle = '#1c1c22'; x.beginPath(); x.arc(bw + W / 2, bw + b / 2, b * 0.11, 0, Math.PI * 2); x.fill();
    } else if (kind === 'laptop') {
      const bs = sw * 0.022, bt = sw * 0.03, bb = sw * 0.034, edge = sw * 0.004;
      const lw = sw + 2 * bs, lh = sh + bt + bb, baseW = lw * 1.14, baseH = sw * 0.03, hinge = sw * 0.006;
      c = PW.createCanvas(baseW, lh + hinge + baseH); x = PW.ctx2d(c);
      const lx = (baseW - lw) / 2, rt = sw * 0.024, rbm = sw * 0.006;
      x.fillStyle = metal(L, x, baseW, lh, col); rr(x, lx, 0, lw, lh, [rt, rt, rbm, rbm]); x.fill();
      x.fillStyle = BEZEL; rr(x, lx + edge, edge, lw - 2 * edge, lh - 2 * edge, [rt - edge, rt - edge, rbm, rbm]); x.fill();
      scr = { x: lx + bs, y: bt, w: sw, h: sh, r: sw * 0.004 };
      drawScreen(x, content, scr.x, scr.y, scr.r, o.glare);
      x.fillStyle = '#1e1e24'; x.beginPath(); x.arc(lx + lw / 2, bt / 2, bt * 0.14, 0, Math.PI * 2); x.fill();
      x.fillStyle = L.shade(col, -0.45); rr(x, lx + lw * 0.04, lh, lw * 0.92, hinge, [0, 0, hinge, hinge]); x.fill();
      const by = lh + hinge, g = x.createLinearGradient(0, by, 0, by + baseH);
      g.addColorStop(0, L.shade(col, 0.22)); g.addColorStop(0.35, col); g.addColorStop(1, L.shade(col, -0.38));
      x.fillStyle = g; x.beginPath(); x.moveTo(0, by); x.lineTo(baseW, by); x.lineTo(baseW, by + baseH * 0.35);
      x.quadraticCurveTo(baseW, by + baseH, baseW - baseH * 2, by + baseH); x.lineTo(baseH * 2, by + baseH); x.quadraticCurveTo(0, by + baseH, 0, by + baseH * 0.35); x.closePath(); x.fill();
      x.fillStyle = L.shade(col, -0.22); const nw = sw * 0.13; rr(x, (baseW - nw) / 2, by, nw, baseH * 0.32, [0, 0, baseH * 0.3, baseH * 0.3]); x.fill();
    } else if (kind === 'monitor') {
      const b = sw * 0.018, edge = sw * 0.004, W = sw + 2 * b, H = sh + 2 * b;
      const neckW = sw * 0.15, neckH = sw * 0.16, footW = sw * 0.32, footH = sw * 0.016;
      c = PW.createCanvas(W, H + neckH + footH); x = PW.ctx2d(c);
      const ng = x.createLinearGradient((W - neckW) / 2, 0, (W + neckW) / 2, 0);
      ng.addColorStop(0, L.shade(col, -0.25)); ng.addColorStop(0.5, L.shade(col, 0.12)); ng.addColorStop(1, L.shade(col, -0.25));
      x.fillStyle = ng; x.beginPath(); x.moveTo((W - neckW * 0.9) / 2, H - 2); x.lineTo((W + neckW * 0.9) / 2, H - 2); x.lineTo((W + neckW) / 2, H + neckH); x.lineTo((W - neckW) / 2, H + neckH); x.closePath(); x.fill();
      const fg = x.createLinearGradient(0, H + neckH, 0, H + neckH + footH); fg.addColorStop(0, L.shade(col, 0.2)); fg.addColorStop(1, L.shade(col, -0.35));
      x.fillStyle = fg; rr(x, (W - footW) / 2, H + neckH, footW, footH, footH / 2); x.fill();
      const r = sw * 0.012;
      x.fillStyle = metal(L, x, W, H, col); rr(x, 0, 0, W, H, r); x.fill();
      x.fillStyle = BEZEL; rr(x, edge, edge, W - 2 * edge, H - 2 * edge, r - edge); x.fill();
      scr = { x: b, y: b, w: sw, h: sh, r: 0 };
      drawScreen(x, content, b, b, 0, o.glare);
    } else { // watch
      const b = U * 0.1, cs = U * 0.07, rs = U * 0.26, ri = rs + b, rb = ri + cs;
      const W = sw + 2 * (b + cs), H = sh + 2 * (b + cs), crown = U * 0.075, band = U * 0.55, bandW = W * 0.74;
      c = PW.createCanvas(W + crown, H + band * 2); x = PW.ctx2d(c);
      const bc = L.mix(col, '#7a7a80', 0.3);
      const bg = x.createLinearGradient((W - bandW) / 2, 0, (W + bandW) / 2, 0);
      bg.addColorStop(0, L.shade(bc, -0.18)); bg.addColorStop(0.5, L.shade(bc, 0.06)); bg.addColorStop(1, L.shade(bc, -0.18));
      x.fillStyle = bg;
      rr(x, (W - bandW) / 2, 0, bandW, band + rb, [bandW * 0.12, bandW * 0.12, 0, 0]); x.fill();
      rr(x, (W - bandW) / 2, band + H - rb, bandW, band + rb, [0, 0, bandW * 0.12, bandW * 0.12]); x.fill();
      button(x, L, col, W - crown * 0.3, band + H * 0.26, crown * 1.3, H * 0.2);
      x.fillStyle = L.shade(col, -0.3); for (let i = 1; i < 6; i++) x.fillRect(W + crown * 0.2, band + H * 0.26 + (H * 0.2 * i) / 6, crown * 0.75, Math.max(1, U * 0.004));
      button(x, L, col, W - crown * 0.3, band + H * 0.55, crown * 0.75, H * 0.22);
      x.fillStyle = metal(L, x, W, H, col); rr(x, 0, band, W, H, rb); x.fill();
      x.fillStyle = BEZEL; rr(x, cs, band + cs, W - 2 * cs, H - 2 * cs, ri); x.fill();
      scr = { x: cs + b, y: band + cs + b, w: sw, h: sh, r: rs };
      drawScreen(x, content, scr.x, scr.y, rs, o.glare);
    }
    return { canvas: c, screen: scr };
  }
  function rotate(canvas, dir) {
    const c = PW.createCanvas(canvas.height, canvas.width), x = PW.ctx2d(c);
    x.translate(c.width / 2, c.height / 2); x.rotate((dir * Math.PI) / 2); x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return c;
  }

  /** Fit a source into a screen of aspect a (w/h). Screen size follows the full-size source, times scale. */
  function screenContent(src, o, scale) {
    const dev = DEVICES[o.device], land = dev.rotate && o.orient === 'landscape';
    const a = land ? dev.h / dev.w : dev.w / dev.h;
    const full = src.full || src;
    let sw, sh;
    if (o.fit === 'cover') { sw = Math.min(full.width, full.height * a); sh = sw / a; }
    else { sw = Math.max(full.width, full.height * a); sh = sw / a; }
    const lim = 3600 / Math.max(sw, sh); if (lim < 1) { sw *= lim; sh *= lim; }
    const minSide = 480 / Math.min(sw, sh); if (minSide > 1) { sw *= minSide; sh *= minSide; }
    sw = Math.max(8, Math.round(sw * scale)); sh = Math.max(8, Math.round(sh * scale));
    const c = PW.createCanvas(sw, sh), x = PW.ctx2d(c);
    x.fillStyle = o.screenFill || '#000000'; x.fillRect(0, 0, sw, sh);
    x.imageSmoothingQuality = 'high';
    const iw = src.canvas.width, ih = src.canvas.height;
    const s = o.fit === 'cover' ? Math.max(sw / iw, sh / ih) : Math.min(sw / iw, sh / ih);
    const dw = iw * s, dh = ih * s;
    const dy = o.fit === 'cover' && o.align === 'top' ? 0 : (sh - dh) / 2;
    x.drawImage(src.canvas, (sw - dw) / 2, dy, dw, dh);
    return { canvas: c, land };
  }

  async function render(src, o, ctx) {
    const L = await kit();
    const k = ctx.scale || 1;
    const sc = screenContent(src, o, k);
    const color = o.color === 'custom' ? o.customColor : COLORS[o.color] || COLORS.black;
    let content = sc.canvas;
    if (sc.land) content = rotate(content, -1);
    let el = renderDevice(L, o.device, content, { color, cutout: o.cutout, glare: o.glare }).canvas;
    if (sc.land) el = rotate(el, 1);
    if (o.rx || o.ry) el = L.warp(el, o.rx, o.ry, 2.6).canvas;
    const pad = Math.round(o.padding * k);
    const out = PW.createCanvas(el.width + pad * 2, el.height + pad * 2), x = PW.ctx2d(out);
    L.paintBg(x, out.width, out.height, o.bg === 'transparent' ? { type: 'transparent' } : o.bg === 'solid' ? { type: 'solid', color: o.bgColor } : { type: 'gradient', angle: o.angle, stops: [o.c1, o.c2] });
    const unit = el.width / 900;
    L.drawWithShadow(x, el, pad, pad, [{ blur: 60, y: 30, a: 0.4 }, { blur: 14, y: 6, a: 0.18 }], unit, o.shadow / 100, '#000000');
    return out;
  }

  /** Show the output size instead of re-rendering the full-size export after every change (that can be slow). */
  function dimsEstimate(api, max, scaleOf) {
    const bar = api.exportBar, est = bar && bar.querySelector('.est');
    if (!bar || !est) return;
    bar.estimate = () => {
      const last = api.last, src = api.sources[api.selected]; if (!last || !src) return;
      const f = src.width / PW.fit(src.width, src.height, max, max).width, s = scaleOf ? scaleOf(api.opts) : 1;
      est.textContent = '≈ ' + Math.round(last.width * f * s) + ' × ' + Math.round(last.height * f * s) + ' px';
    };
  }

  const rotates = (s) => DEVICES[s.device] && DEVICES[s.device].rotate;
  const TILTS = [{ label: 'Flat', rx: 0, ry: 0 }, { label: 'Turn left', rx: 0, ry: 24 }, { label: 'Turn right', rx: 0, ry: -24 }, { label: 'Lean back', rx: 22, ry: 0 }, { label: 'Hero', rx: 14, ry: -20 }];

  PW.define('device-mockup', PW.simpleTool({
    title: 'Drop a screenshot to put on a device',
    hint: 'App screens, websites, anything. The device is drawn around your image.',
    compare: false,
    previewMax: 1400,
    suffix: '-mockup',
    formats: ['png', 'webp', 'jpeg'],
    testSample: 'portrait.jpg',
    defaults: { device: 'iphone', cutout: 'island', color: 'black', customColor: '#3a5a8c', orient: 'portrait', fit: 'cover', align: 'top', screenFill: '#000000', glare: false,
      rx: 0, ry: 0, shadow: 60, padding: 80, bg: 'gradient', bgColor: '#f4f1ea', c1: '#ffd3a5', c2: '#fd6585', angle: 135 },
    controls: [
      { type: 'chips', key: 'device', label: 'Device', options: Object.keys(DEVICES).map((d) => ({ label: DEVICES[d].label, value: d, icon: DEVICES[d].icon })) },
      { type: 'seg', key: 'cutout', label: 'Camera', when: (s) => s.device === 'iphone', options: [['island', 'Island'], ['notch', 'Notch'], ['none', 'None']] },
      { type: 'seg', key: 'cutout', label: 'Camera hole', when: (s) => s.device === 'android', options: [['island', 'Show'], ['none', 'Hide']] },
      { type: 'seg', key: 'orient', label: 'Orientation', when: rotates, options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
      { type: 'chips', key: 'color', label: 'Finish', options: [{ label: 'Black', value: 'black', swatch: COLORS.black }, { label: 'Silver', value: 'silver', swatch: COLORS.silver }, { label: 'Gold', value: 'gold', swatch: COLORS.gold }, { label: 'Custom', value: 'custom', icon: 'palette' }] },
      { type: 'color', key: 'customColor', label: 'Custom finish', when: (s) => s.color === 'custom', swatches: ['#3a5a8c', '#6b2f4a', '#2f5d54', '#c9a7e8', '#f2b8c6', '#e8e1d3'] },
      { type: 'section', label: 'Screen' },
      { type: 'seg', key: 'fit', label: 'Fit', options: [['cover', 'Fill screen'], ['contain', 'Show all']] },
      { type: 'seg', key: 'align', label: 'Align', when: (s) => s.fit === 'cover', options: [['top', 'Top'], ['center', 'Centre']] },
      { type: 'color', key: 'screenFill', label: 'Screen colour behind', when: (s) => s.fit === 'contain', swatches: ['#000000', '#ffffff', '#f2f2f7', '#1c1c1e'] },
      { type: 'toggle', key: 'glare', label: 'Screen glare' },
      { type: 'section', label: 'Tilt' },
      { type: 'chips', key: '__tilt', label: 'Quick tilt', options: TILTS.map((t) => ({ label: t.label, value: t.label })), apply: (opt, s) => { const t = TILTS.find((x) => x.label === opt.value); s.rx = t.rx; s.ry = t.ry; s.__tilt = t.label; } },
      { type: 'row', items: [
        { type: 'slider', key: 'rx', label: 'Lean', min: -40, max: 40, unit: '°', reset: 0 },
        { type: 'slider', key: 'ry', label: 'Turn', min: -40, max: 40, unit: '°', reset: 0 },
      ] },
      { type: 'section', label: 'Around the device' },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 300, unit: ' px', reset: 80 },
      { type: 'slider', key: 'shadow', label: 'Shadow', min: 0, max: 100, unit: '%', reset: 60 },
      { type: 'seg', key: 'bg', label: 'Background', options: [['gradient', 'Gradient'], ['solid', 'Colour'], ['transparent', 'None']] },
      { type: 'chips', key: '__grad', label: 'Gradients', when: (s) => s.bg === 'gradient', options: GRADS.map((g) => ({ label: g.label, value: g.id, swatch: css(g) })),
        apply: (opt, s) => { const g = GRADS.find((x) => x.id === opt.value); s.c1 = g.stops[0]; s.c2 = g.stops[g.stops.length - 1]; s.angle = g.angle; s.__grad = g.id; } },
      { type: 'row', when: (s) => s.bg === 'gradient', items: [{ type: 'color', key: 'c1', label: 'From' }, { type: 'color', key: 'c2', label: 'To' }] },
      { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.bg === 'gradient' },
      { type: 'color', key: 'bgColor', label: 'Colour', when: (s) => s.bg === 'solid', swatches: ['#ffffff', '#f4f1ea', '#e9e5de', '#1f1c18', '#0b1026', '#bde0fe'] },
    ],
    process: render,
    setup(api) { dimsEstimate(api, 1400); },
    caption: (src, out, o) => DEVICES[o.device].label + (rotates(o) ? ', ' + o.orient : '') + ' · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const self = this;
      return (async () => {
        const L = await kit();
        const red = PW.createCanvas(300, 600); const rx = PW.ctx2d(red); rx.fillStyle = '#ff0000'; rx.fillRect(0, 0, 300, 600);
        const d = renderDevice(L, 'iphone', red, { color: COLORS.silver, cutout: 'island' });
        const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(Math.round(x), Math.round(y), 1, 1).data);
        const mid = px(d.canvas, d.screen.x + 150, d.screen.y + 300), island = px(d.canvas, d.screen.x + 150, d.screen.y + 300 * 0.03 + 12), corner = px(d.canvas, 1, 1);
        const s = t.small('photo.jpg', 360);
        const run = (o) => PW.runProcess(self, s, Object.assign({}, self.defaults, o), { scale: 1, final: true });
        const land = await run({ device: 'iphone', orient: 'landscape', padding: 0, shadow: 0, bg: 'transparent' });
        const port = await run({ device: 'iphone', orient: 'portrait', padding: 0, shadow: 0, bg: 'transparent' });
        const lap = await run({ device: 'laptop', padding: 0, shadow: 0 });
        const watch = await run({ device: 'watch', padding: 0, shadow: 0 });
        const tilted = await run({ device: 'tablet', rx: 20, ry: -20, padding: 0, shadow: 0, bg: 'transparent' });
        const others = await Promise.all(['android', 'monitor'].map((dv) => run({ device: dv })));
        return [
          { name: 'screen shows the content', ok: mid[0] > 250 && mid[1] < 5 && mid[2] < 5, info: mid.join(',') },
          { name: 'dynamic island is black', ok: island[0] < 10 && island[1] < 10 && island[3] === 255, info: island.join(',') },
          { name: 'outside the rounded body is transparent', ok: corner[3] === 0 },
          { name: 'landscape is wider, portrait taller', ok: land.width > land.height && port.height > port.width, info: land.width + 'x' + land.height + ' / ' + port.width + 'x' + port.height },
          { name: 'laptop is wide, watch is tall', ok: lap.width > lap.height && watch.height > watch.width },
          { name: 'tilt keeps clear corners', ok: px(tilted, 0, 0)[3] === 0 && t.stats(tilted).transparent > 0.05 },
          { name: 'android and monitor render', ok: others.every((c) => c.width > 100 && c.height > 100) },
        ];
      })();
    },
  }));
  PW.tools['device-mockup'].lib = { renderDevice: (L, kind, content, o) => renderDevice(L, kind, content, o), COLORS, DEVICES, kit };
  kit().catch(() => {});
})(window.PW);
