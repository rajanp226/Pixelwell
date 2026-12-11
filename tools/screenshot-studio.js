/* Screenshot Studio: backgrounds (colour, gradients, mesh, image, transparent), padding, inset, corners, shadows,
 * 3D tilt, frames (browser, macOS, Windows, phone, laptop in light or dark), canvas sizes, and annotations
 * (arrow, text, highlight, blur, pixelate, box) you can add, move and delete on the image.
 * Reuses the drawing kits in window-frame.js and device-mockup.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let L = null, D = null;
  async function kits() {
    if (!L) { if (!PW.tools['window-frame']) await PW.loadScript('tools/window-frame.js'); L = PW.tools['window-frame'].lib; }
    if (!D) { if (!PW.tools['device-mockup']) await PW.loadScript('tools/device-mockup.js'); D = PW.tools['device-mockup'].lib; }
  }
  // Gradient and mesh presets are kept here too so the panel can be built before the kits load.
  const GRADS = [
    ['peach', 'Peach', 135, '#ffd3a5', '#fd6585', ''], ['ocean', 'Ocean', 135, '#5ee7df', '#3a7bd5', ''], ['violet', 'Violet', 135, '#a18cd1', '#5b5bd6', ''],
    ['sunset', 'Sunset', 120, '#ff9a5a', '#7b2ff7', '#ff5e62'], ['mint', 'Mint', 135, '#d4fc79', '#43c6ac', ''], ['candy', 'Candy', 135, '#fbc2eb', '#a6c1ee', ''],
    ['dusk', 'Dusk', 160, '#2b2d5c', '#e7a58a', '#7a5a8c'], ['forest', 'Forest', 135, '#2f5d54', '#9bb3a2', ''], ['citrus', 'Citrus', 135, '#f6d365', '#fda085', ''],
    ['night', 'Night', 135, '#0f2027', '#2c5364', '#203a43'], ['blush', 'Blush', 135, '#ffecd2', '#fcb69f', ''], ['aurora', 'Aurora', 120, '#00c9a7', '#845ec2', ''],
    ['steel', 'Steel', 135, '#e0e5ec', '#9aa5b8', ''], ['ember', 'Ember', 135, '#f83600', '#f9d423', ''], ['lagoon', 'Lagoon', 135, '#43e97b', '#38f9d7', ''], ['ink', 'Ink', 135, '#232526', '#414345', ''],
  ];
  const MESHES = [['m-pastel', 'Pastel', '#ffc8dd'], ['m-sunrise', 'Sunrise', '#ffb347'], ['m-lagoon', 'Lagoon', '#48cae4'], ['m-grape', 'Grape', '#7b2ff7'],
    ['m-forest', 'Moss', '#95d5b2'], ['m-ember', 'Ember', '#f3722c'], ['m-mono', 'Fog', '#cfd8e3'], ['m-midnight', 'Midnight', '#3a86ff']];
  const ASPECTS = [['auto', 'Auto'], ['1:1', '1:1'], ['16:9', '16:9'], ['4:3', '4:3'], ['4:5', '4:5'], ['9:16', '9:16']];
  const FRAMES = [['none', 'None'], ['browser', 'Browser'], ['macos', 'macOS'], ['windows', 'Windows'], ['phone', 'Phone'], ['laptop', 'Laptop']];
  const ANNO = {
    arrow: { label: 'Arrow', icon: 'arrow-up-right', color: '#ff3b30', size: 6 },
    text: { label: 'Text', icon: 'type', color: '#ffffff', size: 36 },
    highlight: { label: 'Highlight', icon: 'highlighter', color: '#ffe066', size: 0 },
    blur: { label: 'Blur', icon: 'droplet', color: '#000000', size: 14 },
    pixelate: { label: 'Pixelate', icon: 'grid-3x3', color: '#000000', size: 14 },
    box: { label: 'Box', icon: 'square', color: '#111111', size: 0 },
  };
  const SWATCHES = ['#ff3b30', '#ff9500', '#ffe066', '#34c759', '#007aff', '#af52de', '#ffffff', '#111111'];

  /* ------------------------------------------------------------------ *
   * Annotations, drawn on the content canvas (cw x ch) with unit k
   * ------------------------------------------------------------------ */
  function drawAnnotations(c, list, k) {
    const x = PW.ctx2d(c), cw = c.width, ch = c.height;
    (list || []).forEach((a) => {
      const rx = Math.round(Math.min(a.x, a.x + a.w) * cw), ry = Math.round(Math.min(a.y, a.y + a.h) * ch);
      const rw = Math.max(1, Math.round(Math.abs(a.w) * cw)), rh = Math.max(1, Math.round(Math.abs(a.h) * ch));
      if (a.type === 'blur' || a.type === 'pixelate') {
        const X = PW.clamp(rx, 0, cw - 1), Y = PW.clamp(ry, 0, ch - 1), W = Math.max(1, Math.min(rw, cw - X)), H = Math.max(1, Math.min(rh, ch - Y));
        const s = Math.max(1, a.size * k);
        if (a.type === 'pixelate') {
          const sw = Math.max(1, Math.round(W / s)), sh = Math.max(1, Math.round(H / s));
          const small = PW.createCanvas(sw, sh); const sx = PW.ctx2d(small); sx.imageSmoothingQuality = 'high'; sx.drawImage(c, X, Y, W, H, 0, 0, sw, sh);
          x.save(); x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, sw, sh, X, Y, W, H); x.restore();
        } else {
          // Blur a padded crop at reduced size (fast), keep it inside the region.
          const pad = Math.ceil(s * 2), q = Math.max(1, Math.min(4, s / 4));
          const X0 = Math.max(0, X - pad), Y0 = Math.max(0, Y - pad), X1 = Math.min(cw, X + W + pad), Y1 = Math.min(ch, Y + H + pad);
          const cwid = Math.max(1, Math.round((X1 - X0) / q)), chei = Math.max(1, Math.round((Y1 - Y0) / q));
          const crop = PW.createCanvas(cwid, chei); PW.ctx2d(crop).drawImage(c, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, cwid, chei);
          const bl = PW.putData(PW.px.blur(PW.getData(crop), s / q));
          x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.imageSmoothingQuality = 'high'; x.drawImage(bl, X0, Y0, X1 - X0, Y1 - Y0); x.restore();
        }
      } else if (a.type === 'box') {
        x.fillStyle = a.color; x.fillRect(rx, ry, rw, rh);
      } else if (a.type === 'highlight') {
        x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = a.color; x.globalAlpha = 0.85;
        PW.roundRect(x, rx, ry, rw, rh, Math.min(rw, rh) * 0.12); x.fill(); x.restore();
      } else if (a.type === 'arrow') {
        const x1 = a.x * cw, y1 = a.y * ch, x2 = (a.x + a.w) * cw, y2 = (a.y + a.h) * ch;
        const lw = Math.max(1, a.size * k), head = lw * 3.6, ang = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
        const bx = x2 - Math.cos(ang) * Math.min(len, head * 0.8), by = y2 - Math.sin(ang) * Math.min(len, head * 0.8);
        x.save(); x.strokeStyle = a.color; x.fillStyle = a.color; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round';
        x.shadowColor = 'rgba(0,0,0,0.25)'; x.shadowBlur = lw * 1.2; x.shadowOffsetY = lw * 0.3;
        x.beginPath(); x.moveTo(x1, y1); x.lineTo(bx, by); x.stroke();
        x.beginPath(); x.moveTo(x2, y2);
        x.lineTo(x2 - Math.cos(ang - 0.45) * head, y2 - Math.sin(ang - 0.45) * head);
        x.lineTo(x2 - Math.cos(ang + 0.45) * head, y2 - Math.sin(ang + 0.45) * head); x.closePath(); x.fill(); x.restore();
      } else if (a.type === 'text') {
        const fs = Math.max(4, a.size * k), lines = String(a.text || '').split('\n');
        x.save(); x.font = '700 ' + fs + 'px "Instrument Sans", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        const tw = Math.max(...lines.map((l) => x.measureText(l).width)), lh = fs * 1.2, th = lh * lines.length;
        const cx = a.x * cw, cy = a.y * ch;
        if (a.bg) { x.fillStyle = a.bgColor || '#ff3b30'; PW.roundRect(x, cx - tw / 2 - fs * 0.45, cy - th / 2 - fs * 0.25, tw + fs * 0.9, th + fs * 0.5, fs * 0.35); x.fill(); }
        else { x.shadowColor = 'rgba(0,0,0,0.45)'; x.shadowBlur = fs * 0.2; x.shadowOffsetY = fs * 0.05; }
        x.fillStyle = a.color;
        lines.forEach((l, i) => x.fillText(l, cx, cy - th / 2 + lh * (i + 0.5)));
        x.restore();
      }
    });
  }
  function rot(canvas, dir) {
    const c = PW.createCanvas(canvas.height, canvas.width), x = PW.ctx2d(c);
    x.translate(c.width / 2, c.height / 2); x.rotate((dir * Math.PI) / 2); x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return c;
  }
  function edgeColor(c) {
    const s = PW.cloneCanvas(c, Math.min(64, c.width), Math.min(64, c.height)), d = PW.getData(s).data, w = s.width, hh = s.height;
    let r = 0, g = 0, b = 0, n = 0;
    const add = (x, y) => { const i = (y * w + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; };
    for (let x = 0; x < w; x++) { add(x, 0); add(x, hh - 1); }
    for (let y = 0; y < hh; y++) { add(0, y); add(w - 1, y); }
    return PW.rgbToHex(r / n, g / n, b / n);
  }
  function bgSpec(o) {
    if (o.bgType === 'transparent') return { type: 'transparent' };
    if (o.bgType === 'solid') return { type: 'solid', color: o.bgColor };
    if (o.bgType === 'mesh') return { type: 'mesh', mesh: L.MESHES.find((m) => m.id === o.mesh) || L.MESHES[0], seed: o.meshSeed };
    if (o.bgType === 'image') return o.bgImage ? { type: 'image', image: o.bgImage.canvas, blur: o.bgBlur, dim: o.bgDim / 100 } : { type: 'solid', color: o.bgColor };
    return { type: 'gradient', angle: o.angle, stops: o.g3 ? [o.g1, o.g3, o.g2] : [o.g1, o.g2] };
  }

  /**
   * Compose the final image. Returns { canvas, layout } where layout maps content (0..1) to output pixels:
   * { W, H, ox, oy, cx, cy, cw, ch, M (element -> tilted element homography, or null), Minv }
   */
  async function compose(src, o, ctx) {
    await kits();
    const full = src.full || src;
    let mult = ctx.final ? Math.max(1, +o.scale || 1) : 1;
    // keep the export under ~60 megapixels
    const est = (full.width * mult + 400 * mult) * (full.height * mult + 400 * mult);
    if (est > 60e6) mult = Math.max(1, Math.sqrt(60e6 / ((full.width + 400) * (full.height + 400))));
    const k = (ctx.final ? 1 : ctx.scale || 1) * mult;
    const cw = Math.max(1, Math.round(src.canvas.width * mult)), ch = Math.max(1, Math.round(src.canvas.height * mult));
    const content = PW.createCanvas(cw, ch), cx0 = PW.ctx2d(content); cx0.imageSmoothingQuality = 'high'; cx0.drawImage(src.canvas, 0, 0, cw, ch);
    drawAnnotations(content, o.anno, k);
    // inset
    const ins = Math.round(o.inset * k);
    let inner = content;
    if (ins > 0) {
      inner = PW.createCanvas(cw + ins * 2, ch + ins * 2); const ix = PW.ctx2d(inner);
      ix.fillStyle = o.insetMode === 'color' ? o.insetColor : edgeColor(content); ix.fillRect(0, 0, inner.width, inner.height); ix.drawImage(content, ins, ins);
    }
    // frame
    const r = o.radius * k, dark = o.frameTheme === 'dark';
    let el, ex = ins, ey = ins;
    if (o.frame === 'browser' || o.frame === 'macos' || o.frame === 'windows') {
      const ui = (full.width >= 2200 ? 2 : full.width >= 1600 ? 1.5 : 1) * k;
      const w = L.drawWindow(inner, { style: o.frame === 'browser' ? (o.browser || 'chrome') : o.frame, theme: o.frameTheme, title: o.title, url: o.url, tab: o.tab, controls: 'mac', radius: r, border: true }, ui);
      el = w.canvas; ex += w.content.x; ey += w.content.y;
    } else if (o.frame === 'phone' || o.frame === 'laptop') {
      const color = dark ? D.COLORS.black : D.COLORS.silver;
      const land = o.frame === 'phone' && inner.width > inner.height;
      const d = D.renderDevice(L, o.frame === 'phone' ? 'iphone' : 'laptop', land ? rot(inner, -1) : inner, { color, cutout: o.frame === 'phone' ? 'island' : 'none', glare: false });
      if (land) { // phone held sideways: the screen's top-left corner moves to the old bottom-left of the screen rect
        el = rot(d.canvas, 1);
        ex += d.canvas.height - (d.screen.y + d.screen.h); ey += d.screen.x;
      } else { el = d.canvas; ex += d.screen.x; ey += d.screen.y; }
    } else {
      el = PW.createCanvas(inner.width, inner.height); const x = PW.ctx2d(el);
      x.save(); PW.roundRect(x, 0, 0, el.width, el.height, Math.min(r, el.width / 2, el.height / 2)); x.clip(); x.drawImage(inner, 0, 0); x.restore();
    }
    // tilt
    let M = null, Minv = null;
    if (o.rx || o.ry) { const wp = L.warp(el, o.rx, o.ry, 1 + (100 - o.depth) / 100 * 4); el = wp.canvas; M = wp.H; Minv = wp.Hinv; }
    // canvas size
    const pad = Math.round(o.padding * k);
    let W = el.width + pad * 2, H = el.height + pad * 2;
    if (o.aspect !== 'auto') {
      const [a, b] = o.aspect.split(':').map(Number), A = a / b;
      if (W / H > A) H = Math.round(W / A); else W = Math.round(H * A);
    }
    const out = PW.createCanvas(W, H), x = PW.ctx2d(out);
    L.paintBg(x, W, H, bgSpec(o));
    const ox = Math.round((W - el.width) / 2), oy = Math.round((H - el.height) / 2);
    L.drawWithShadow(x, el, ox, oy, L.SHADOWS[o.shadow] || [], k, o.shadowStrength / 100, o.shadowColor);
    return { canvas: out, layout: { W, H, ox, oy, cx: ex, cy: ey, cw, ch, M, Minv } };
  }
  /** content (u, v in 0..1) -> output pixels */
  function toOut(Lay, u, v) {
    let p = { x: Lay.cx + u * Lay.cw, y: Lay.cy + v * Lay.ch };
    if (Lay.M) p = L.applyH(Lay.M, p.x, p.y);
    return { x: p.x + Lay.ox, y: p.y + Lay.oy };
  }
  /** output pixels -> content (u, v) */
  function toContent(Lay, x, y) {
    let p = { x: x - Lay.ox, y: y - Lay.oy };
    if (Lay.Minv) p = L.applyH(Lay.Minv, p.x, p.y);
    return { u: (p.x - Lay.cx) / Lay.cw, v: (p.y - Lay.cy) / Lay.ch };
  }

  /* ------------------------------------------------------------------ *
   * Stage interaction
   * ------------------------------------------------------------------ */
  function newAnno(type) {
    const d = ANNO[type], a = { type, color: d.color, size: d.size };
    if (type === 'arrow') Object.assign(a, { x: 0.3, y: 0.7, w: 0.22, h: -0.28 });
    else if (type === 'text') Object.assign(a, { x: 0.5, y: 0.5, w: 0, h: 0, text: 'Look here', bg: true, bgColor: '#ff3b30' });
    else Object.assign(a, { x: 0.35, y: 0.38, w: 0.3, h: 0.22 });
    return a;
  }

  function setupStage(api) {
    const o = api.opts, st = api.stage;
    const layer = h('div', { class: 'ss-layer' });
    st.overlay.appendChild(layer);
    let drag = null;
    const pct = (p, Lay) => ({ left: (p.x / Lay.W) * 100 + '%', top: (p.y / Lay.H) * 100 + '%' });
    function select(i) { api.__sel = i; paint(); api.__annoUI(); }
    function handle(cls, p, Lay, onDown, title) {
      const el = h('span', { class: 'ss-h ' + cls, title: title || '', style: pct(p, Lay) });
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); onDown(e); });
      el.addEventListener('pointermove', (e) => { if (drag) move(e); });
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      layer.appendChild(el); return el;
    }
    function start(e, i, mode) {
      const Lay = api.__layout, p = st.toImage(e), c = toContent(Lay, p.x, p.y);
      drag = { i, mode, u0: c.u, v0: c.v, a0: Object.assign({}, o.anno[i]) };
      if (api.__sel !== i) select(i);
    }
    function move(e) {
      const Lay = api.__layout; if (!Lay || !drag) return;
      const p = st.toImage(e), c = toContent(Lay, p.x, p.y), du = c.u - drag.u0, dv = c.v - drag.v0, a = o.anno[drag.i], a0 = drag.a0;
      if (!a) return;
      if (drag.mode === 'move') { a.x = a0.x + du; a.y = a0.y + dv; }
      else if (drag.mode === 'p2') { a.w = a0.w + du; a.h = a0.h + dv; }
      else if (drag.mode === 'p1') { a.x = a0.x + du; a.y = a0.y + dv; a.w = a0.w - du; a.h = a0.h - dv; }
      api.render();
    }
    function end() {
      if (!drag) return;
      const a = o.anno[drag.i];
      if (a && a.type !== 'arrow' && a.type !== 'text') { // normalise rectangles
        if (a.w < 0) { a.x += a.w; a.w = -a.w; } if (a.h < 0) { a.y += a.h; a.h = -a.h; }
        a.w = Math.max(0.01, a.w); a.h = Math.max(0.01, a.h);
      }
      drag = null; api.render();
    }
    function paint() {
      PW.clear(layer);
      const Lay = api.__layout; if (!Lay || !o.anno) return;
      o.anno.forEach((a, i) => {
        const sel = api.__sel === i;
        if (a.type === 'arrow') {
          const p1 = toOut(Lay, a.x, a.y), p2 = toOut(Lay, a.x + a.w, a.y + a.h), mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
          handle('ss-end' + (sel ? ' sel' : ''), p1, Lay, (e) => start(e, i, 'p1'), 'Drag the tail');
          handle('ss-end' + (sel ? ' sel' : ''), p2, Lay, (e) => start(e, i, 'p2'), 'Drag the tip');
          handle('ss-mid' + (sel ? ' sel' : ''), mid, Lay, (e) => start(e, i, 'move'), 'Drag to move');
        } else if (a.type === 'text') {
          const p = toOut(Lay, a.x, a.y);
          const el = handle('ss-text' + (sel ? ' sel' : ''), p, Lay, (e) => start(e, i, 'move'), 'Drag to move. Double-click to edit.');
          el.addEventListener('dblclick', () => { select(i); const inp = document.getElementById('ss-anno-text'); if (inp) { inp.focus(); inp.select(); } });
        } else {
          const ps = [toOut(Lay, a.x, a.y), toOut(Lay, a.x + a.w, a.y), toOut(Lay, a.x + a.w, a.y + a.h), toOut(Lay, a.x, a.y + a.h)];
          const minX = Math.min(...ps.map((p) => p.x)), minY = Math.min(...ps.map((p) => p.y)), maxX = Math.max(...ps.map((p) => p.x)), maxY = Math.max(...ps.map((p) => p.y));
          const box = h('div', { class: 'ss-box' + (sel ? ' sel' : ''), title: ANNO[a.type].label + ': drag to move', style: { left: (minX / Lay.W) * 100 + '%', top: (minY / Lay.H) * 100 + '%', width: ((maxX - minX) / Lay.W) * 100 + '%', height: ((maxY - minY) / Lay.H) * 100 + '%' } });
          box.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); box.setPointerCapture(e.pointerId); start(e, i, 'move'); });
          box.addEventListener('pointermove', (e) => { if (drag) move(e); });
          box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
          layer.appendChild(box);
          if (sel) { handle('ss-corner', ps[0], Lay, (e) => start(e, i, 'p1'), 'Resize'); handle('ss-corner', ps[2], Lay, (e) => start(e, i, 'p2'), 'Resize'); }
        }
      });
    }
    st.view.addEventListener('pointerdown', (e) => { if (!e.target.closest('.ss-h,.ss-box,.stage-tools') && api.__sel >= 0) select(-1); });
    document.addEventListener('keydown', (e) => {
      if (!document.body.contains(layer) || api.__sel < 0) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); api.__remove(api.__sel); }
      if (e.key === 'Escape') select(-1);
      const step = e.shiftKey ? 0.02 : 0.004, a = o.anno[api.__sel];
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d && a) { e.preventDefault(); a.x += d[0]; a.y += d[1]; api.render(); }
    });
    api.__paintOverlay = paint;
  }

  /* ------------------------------------------------------------------ *
   * Annotation panel (list + properties of the selected one)
   * ------------------------------------------------------------------ */
  function annoPanel(api) {
    const root = h('div', { class: 'ss-anno' });
    const add = h('div', { class: 'ss-add' }, Object.keys(ANNO).map((t) => h('button', { type: 'button', class: 'btn btn-soft btn-sm', title: 'Add ' + ANNO[t].label.toLowerCase(), onClick: () => {
      api.opts.anno = (api.opts.anno || []).concat([newAnno(t)]); api.__sel = api.opts.anno.length - 1; api.__annoUI(); api.render();
    } }, PW.icon(ANNO[t].icon, 15), ANNO[t].label)));
    const list = h('div', { class: 'ss-list' }), props = h('div', { class: 'ss-props' });
    root.append(add, list, props);
    api.__remove = (i) => { api.opts.anno.splice(i, 1); api.__sel = -1; api.__annoUI(); api.render(); };
    api.__annoUI = () => {
      const o = api.opts, an = o.anno || [];
      PW.clear(list);
      an.forEach((a, i) => list.appendChild(h('div', { class: 'ss-item' + (api.__sel === i ? ' on' : '') },
        h('button', { type: 'button', class: 'ss-item-main', onClick: () => { api.__sel = api.__sel === i ? -1 : i; api.__annoUI(); if (api.__paintOverlay) api.__paintOverlay(); } },
          PW.icon(ANNO[a.type].icon, 15), h('span', null, a.type === 'text' ? '“' + String(a.text || '').slice(0, 18) + '”' : ANNO[a.type].label + ' ' + (i + 1))),
        h('button', { type: 'button', class: 'icon-btn', title: 'Delete', onClick: () => api.__remove(i) }, PW.icon('trash-2', 15)))));
      if (!an.length) list.appendChild(h('p', { class: 'panel-note' }, 'Add an annotation, then drag it on the image. Select one and press Delete to remove it.'));
      PW.clear(props);
      const a = an[api.__sel];
      if (!a) return;
      const schema = [];
      if (a.type === 'text') {
        schema.push({ type: 'textarea', key: 'text', label: 'Text', rows: 2 });
        schema.push({ type: 'slider', key: 'size', label: 'Text size', min: 10, max: 160, unit: ' px' });
        schema.push({ type: 'color', key: 'color', label: 'Text colour', swatches: SWATCHES });
        schema.push({ type: 'toggle', key: 'bg', label: 'Label background' });
        schema.push({ type: 'color', key: 'bgColor', label: 'Label colour', when: (s) => s.bg, swatches: SWATCHES });
      } else if (a.type === 'arrow') {
        schema.push({ type: 'color', key: 'color', label: 'Colour', swatches: SWATCHES });
        schema.push({ type: 'slider', key: 'size', label: 'Thickness', min: 1, max: 30, unit: ' px' });
      } else if (a.type === 'blur' || a.type === 'pixelate') {
        schema.push({ type: 'slider', key: 'size', label: a.type === 'blur' ? 'Blur strength' : 'Block size', min: 2, max: 60, unit: ' px' });
      } else {
        schema.push({ type: 'color', key: 'color', label: 'Colour', swatches: a.type === 'highlight' ? ['#ffe066', '#a7f3d0', '#bae6fd', '#fbcfe8', '#fed7aa'] : SWATCHES });
      }
      schema.push({ type: 'button', label: 'Delete this ' + ANNO[a.type].label.toLowerCase(), icon: 'trash-2', onClick: () => api.__remove(api.__sel) });
      const p = PW.ui.panel(schema, a, () => { api.render(); if (a.type === 'text') { const it = list.children[api.__sel]; if (it) it.querySelector('span:last-child').textContent = '“' + String(a.text || '').slice(0, 18) + '”'; } });
      props.appendChild(p);
      const ta = p.querySelector('textarea'); if (ta) ta.id = 'ss-anno-text';
    };
    setTimeout(() => api.__annoUI && api.__annoUI(), 0);
    return root;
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

  PW.addStyle('screenshot-studio', `
    .ss-layer { position: absolute; inset: 0; pointer-events: none !important; }
    .ss-layer > * { pointer-events: auto; }
    .ss-h { position: absolute; transform: translate(-50%, -50%); width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px rgba(0,0,0,.35), var(--sh-2); cursor: grab; touch-action: none; }
    .ss-h.sel, .ss-h.ss-corner { background: var(--persimmon); box-shadow: 0 0 0 2px #fff, var(--sh-2); }
    .ss-h.ss-mid { width: 12px; height: 12px; opacity: .85; cursor: move; }
    .ss-h.ss-text { width: 30px; height: 30px; border-radius: 9px; background: rgba(255,255,255,.25); border: 1.5px dashed #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.35); cursor: move; }
    .ss-h.ss-text.sel { border: 2px solid var(--persimmon); background: rgba(255,255,255,.15); }
    .ss-box { position: absolute; border: 1.5px dashed rgba(255,255,255,.95); box-shadow: 0 0 0 1px rgba(0,0,0,.35); cursor: move; touch-action: none; }
    .ss-box.sel { border: 2px solid var(--persimmon); }
    .ss-anno { display: grid; gap: 10px; }
    .ss-add { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .ss-add .btn { justify-content: center; padding-inline: 6px; }
    .ss-list { display: grid; gap: 4px; }
    .ss-item { display: flex; align-items: center; gap: 4px; border: 1px solid var(--line); border-radius: 10px; padding: 2px 4px 2px 2px; }
    .ss-item.on { border-color: var(--persimmon); background: var(--persimmon-soft); }
    .ss-item-main { all: unset; flex: 1; display: flex; gap: 8px; align-items: center; padding: 6px 8px; cursor: pointer; font-size: 13px; min-width: 0; }
    .ss-item-main span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ss-props:empty { display: none; }
    .ss-props { border-top: 1px solid var(--line); padding-top: 8px; }
  `);

  const isWin = (s) => s.frame === 'browser' || s.frame === 'macos' || s.frame === 'windows';
  const DEFAULTS = {
    bgType: 'gradient', bgColor: '#f4f1ea', g1: '#a18cd1', g2: '#5b5bd6', g3: '', angle: 135, mesh: 'm-pastel', meshSeed: 1, bgImage: null, bgBlur: 24, bgDim: 0,
    padding: 64, inset: 0, insetMode: 'auto', insetColor: '#ffffff', radius: 12,
    shadow: 'soft', shadowStrength: 100, shadowColor: '#000000',
    rx: 0, ry: 0, depth: 60,
    frame: 'none', frameTheme: 'light', browser: 'chrome', title: 'Screenshot', url: 'example.com', tab: 'My page',
    aspect: 'auto', scale: 2, anno: null,
  };

  const spec = PW.simpleTool({
    title: 'Drop a screenshot to make it shine',
    hint: 'Or paste one with Ctrl+V or Cmd+V. PNG, JPG, WebP and more.',
    compare: false,
    previewMax: 1400,
    suffix: '-studio',
    formats: ['png', 'webp', 'jpeg'],
    testSample: 'screenshot.png',
    defaults: DEFAULTS,
    presets: [
      { label: 'Clean', values: { bgType: 'solid', bgColor: '#f4f1ea', padding: 56, radius: 12, shadow: 'soft', rx: 0, ry: 0, frame: 'none', inset: 0 } },
      { label: 'Violet glow', values: { bgType: 'gradient', g1: '#a18cd1', g2: '#5b5bd6', g3: '', angle: 135, padding: 72, radius: 14, shadow: 'medium', rx: 0, ry: 0 } },
      { label: 'Mac window', values: { bgType: 'mesh', mesh: 'm-pastel', frame: 'macos', frameTheme: 'light', padding: 72, radius: 12, shadow: 'deep', rx: 0, ry: 0 } },
      { label: 'Dark browser', values: { bgType: 'gradient', g1: '#0f2027', g2: '#2c5364', g3: '#203a43', angle: 135, frame: 'browser', frameTheme: 'dark', padding: 64, shadow: 'deep' } },
      { label: '3D hero', values: { bgType: 'mesh', mesh: 'm-midnight', padding: 80, radius: 16, shadow: 'float', rx: 12, ry: -18, depth: 55 } },
      { label: 'Social 16:9', values: { aspect: '16:9', padding: 64, bgType: 'gradient', g1: '#ffd3a5', g2: '#fd6585', g3: '', angle: 135 } },
    ],
    controls: [
      { type: 'section', label: 'Background' },
      { type: 'seg', key: 'bgType', label: 'Type', options: [['gradient', 'Gradient'], ['mesh', 'Mesh'], ['solid', 'Colour'], ['image', 'Image'], ['transparent', 'None']] },
      { type: 'chips', key: '__grad', grid: true, label: 'Gradient presets', when: (s) => s.bgType === 'gradient', options: GRADS.map((g) => ({ label: g[1], value: g[0], swatch: 'linear-gradient(' + g[2] + 'deg,' + [g[3], g[5], g[4]].filter(Boolean).join(',') + ')' })),
        apply: (opt, s) => { const g = GRADS.find((x) => x[0] === opt.value); s.angle = g[2]; s.g1 = g[3]; s.g2 = g[4]; s.g3 = g[5]; s.__grad = g[0]; } },
      { type: 'row', when: (s) => s.bgType === 'gradient', items: [{ type: 'color', key: 'g1', label: 'From' }, { type: 'color', key: 'g2', label: 'To' }] },
      { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.bgType === 'gradient' },
      { type: 'chips', key: 'mesh', label: 'Mesh', when: (s) => s.bgType === 'mesh', options: MESHES.map((m) => ({ label: m[1], value: m[0], swatch: m[2] })) },
      { type: 'button', label: 'Shuffle the blobs', icon: 'shuffle', when: (s) => s.bgType === 'mesh', onClick: (s, emit) => { s.meshSeed = (s.meshSeed % 997) + 1 + Math.floor(Math.random() * 50); emit('meshSeed'); } },
      { type: 'color', key: 'bgColor', label: 'Colour', when: (s) => s.bgType === 'solid' || (s.bgType === 'image' && !s.bgImage), swatches: ['#ffffff', '#f4f1ea', '#e9e5de', '#1f1c18', '#0b1026', '#bde0fe', '#ffd3a5'] },
      { type: 'file', key: 'bgImage', label: 'Background image', when: (s) => s.bgType === 'image', button: 'Choose image' },
      { type: 'slider', key: 'bgBlur', label: 'Image blur', min: 0, max: 80, unit: ' px', reset: 24, when: (s) => s.bgType === 'image' },
      { type: 'slider', key: 'bgDim', label: 'Darken image', min: 0, max: 70, unit: '%', reset: 0, when: (s) => s.bgType === 'image' },
      { type: 'section', label: 'Shape' },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 300, unit: ' px', reset: 64 },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 60, unit: ' px', reset: 12, when: (s) => s.frame !== 'phone' && s.frame !== 'laptop' },
      { type: 'slider', key: 'inset', label: 'Inset', min: 0, max: 120, unit: ' px', reset: 0, hint: 'A border of colour inside the frame, around the screenshot.' },
      { type: 'seg', key: 'insetMode', label: 'Inset colour', when: (s) => s.inset > 0, options: [['auto', 'Match edges'], ['color', 'Pick']] },
      { type: 'color', key: 'insetColor', label: 'Inset colour', when: (s) => s.inset > 0 && s.insetMode === 'color' },
      { type: 'section', label: 'Shadow' },
      { type: 'chips', key: 'shadow', label: 'Style', options: [['none', 'None'], ['subtle', 'Subtle'], ['soft', 'Soft'], ['medium', 'Medium'], ['deep', 'Deep'], ['float', 'Floating'], ['hard', 'Hard']].map(([v, l]) => ({ label: l, value: v })) },
      { type: 'slider', key: 'shadowStrength', label: 'Strength', min: 0, max: 200, unit: '%', reset: 100, when: (s) => s.shadow !== 'none' },
      { type: 'color', key: 'shadowColor', label: 'Shadow colour', when: (s) => s.shadow !== 'none', swatches: ['#000000', '#1d1d4f', '#3b1f12', '#5b5bd6'] },
      { type: 'section', label: '3D tilt' },
      { type: 'row', items: [
        { type: 'slider', key: 'rx', label: 'Lean back', min: -45, max: 45, unit: '°', reset: 0 },
        { type: 'slider', key: 'ry', label: 'Turn', min: -45, max: 45, unit: '°', reset: 0 },
      ] },
      { type: 'slider', key: 'depth', label: 'Perspective', min: 0, max: 100, unit: '%', reset: 60, when: (s) => s.rx || s.ry, hint: 'Higher is a stronger, closer perspective.' },
      { type: 'section', label: 'Frame' },
      { type: 'chips', key: 'frame', label: 'Frame', options: FRAMES.map(([v, l]) => ({ label: l, value: v })) },
      { type: 'seg', key: 'frameTheme', label: 'Look', when: (s) => s.frame !== 'none', options: [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']] },
      { type: 'seg', key: 'browser', label: 'Browser', when: (s) => s.frame === 'browser', options: [['chrome', 'Chrome-like'], ['safari', 'Safari-like']] },
      { type: 'text', key: 'url', label: 'Address', when: (s) => s.frame === 'browser' },
      { type: 'text', key: 'tab', label: 'Tab title', when: (s) => s.frame === 'browser' },
      { type: 'text', key: 'title', label: 'Window title', when: (s) => s.frame === 'macos' || s.frame === 'windows' },
      { type: 'section', label: 'Annotations' },
      { type: 'custom', render: () => h('div', { id: 'ss-anno-host' }) },
      { type: 'section', label: 'Canvas' },
      { type: 'seg', key: 'aspect', label: 'Size', options: ASPECTS },
      { type: 'seg', key: 'scale', label: 'Export scale', options: [[1, '1×'], [2, '2×'], [3, '3×']], hint: 'Frames, text and arrows stay sharp at 2× and 3×.' },
    ],
    async process(src, o, ctx) {
      const r = await compose(src, o, ctx);
      if (!ctx.final && ctx.api) ctx.api.__layout = r.layout;
      return r.canvas;
    },
    caption(src, out, o) {
      return src.name + ' · exports at ' + (o.scale || 1) + '× ' + (o.aspect === 'auto' ? '' : o.aspect + ' ') + (o.frame !== 'none' ? FRAMES.find((f) => f[0] === o.frame)[1].toLowerCase() + ' frame' : '');
    },
    setup(api) {
      api.__sel = -1;
      if (!api.opts.anno) api.opts.anno = [];
      dimsEstimate(api, 1400, (o) => +o.scale || 1);

      const host = api.panel.querySelector('#ss-anno-host'); if (host) host.appendChild(annoPanel(api));
      setupStage(api);
      // paste a new screenshot at any time
      PW.ui.onPaste(api.workspace.root, (files) => api.load(files.slice(0, 1)));
      const pasteBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('clipboard-paste', 16), 'Paste screenshot');
      pasteBtn.addEventListener('click', async () => {
        try {
          const items = await navigator.clipboard.read();
          for (const it of items) { const t = it.types.find((x) => x.startsWith('image/')); if (t) { const b = await it.getType(t); await api.load([new File([b], 'pasted.' + (PW.EXT[t] || 'png'), { type: t })]); return; } }
          PW.toast('There is no image on the clipboard.', 'error');
        } catch (e) { PW.toast('The browser blocked reading the clipboard. Press Ctrl+V or Cmd+V instead.', 'error'); }
      });
      api.panel.insertBefore(pasteBtn, api.panel.firstChild);
    },
    onLoad(api) { api.opts.anno = []; api.__sel = -1; if (api.__annoUI) api.__annoUI(); },
    onOption(api, k) { if (k === 'g1' || k === 'g2') api.opts.g3 = ''; },
    afterRender(api) { if (api.__paintOverlay) api.__paintOverlay(); },
    selfTest(t) {
      const self = this;
      return (async () => {
        await kits();
        const s = t.small('screenshot.png', 320); // 320 x 200
        const run = (o) => compose(s, Object.assign({}, DEFAULTS, { scale: 1, shadow: 'none' }, o), { scale: 1, final: true });
        const res = [];
        for (const asp of ['1:1', '16:9', '4:3', '4:5', '9:16']) {
          const c = (await run({ aspect: asp, padding: 40 })).canvas, [a, b] = asp.split(':').map(Number);
          res.push({ asp, ok: Math.abs(c.width - c.height * a / b) <= 1, d: c.width + 'x' + c.height });
        }
        const auto = (await run({ padding: 30 })).canvas;
        const x2 = (await run({ padding: 30, scale: 2 })).canvas;
        const boxed = await run({ padding: 20, radius: 0, anno: [{ type: 'box', x: 0.25, y: 0.25, w: 0.5, h: 0.5, color: '#00ff00', size: 0 }] });
        const bp = toOut(boxed.layout, 0.5, 0.5), bpx = Array.from(PW.ctx2d(boxed.canvas).getImageData(Math.round(bp.x), Math.round(bp.y), 1, 1).data);
        const tilted = await run({ padding: 20, rx: 15, ry: -20, bgType: 'transparent' });
        const q = toOut(tilted.layout, 0.3, 0.6), back = toContent(tilted.layout, q.x, q.y);
        const plain = await run({ padding: 0, radius: 0 });
        const blurred = await run({ padding: 0, radius: 0, anno: [{ type: 'blur', x: 0, y: 0, w: 1, h: 1, size: 12 }] });
        const pix = await run({ padding: 0, radius: 0, anno: [{ type: 'pixelate', x: 0, y: 0, w: 1, h: 1, size: 16 }] });
        const mac = (await run({ padding: 0, frame: 'macos' })).canvas;
        const phone = (await run({ padding: 0, frame: 'phone', frameTheme: 'dark', bgType: 'transparent' })).canvas;
        const anno = await run({ padding: 0, anno: [newAnno('arrow'), newAnno('text'), newAnno('highlight')] });
        const ph = await run({ padding: 0, frame: 'phone', anno: [{ type: 'box', x: 0.1, y: 0.2, w: 0.1, h: 0.1, color: '#00ff00', size: 0 }] });
        const pp = toOut(ph.layout, 0.15, 0.25), ppx = Array.from(PW.ctx2d(ph.canvas).getImageData(Math.round(pp.x), Math.round(pp.y), 1, 1).data);
        const viaProcess = await PW.runProcess(self, s, Object.assign({}, DEFAULTS, { aspect: '16:9', scale: 1 }), { scale: 1, final: true });
        return [
          { name: 'output matches each aspect', ok: res.every((r) => r.ok), info: res.map((r) => r.asp + '=' + r.d).join(' ') },
          { name: 'auto size is screenshot plus padding', ok: auto.width === 320 + 60 && auto.height === 200 + 60, info: auto.width + 'x' + auto.height },
          { name: '2x export doubles the size', ok: x2.width === auto.width * 2 && x2.height === auto.height * 2 },
          { name: 'box annotation lands where mapped', ok: bpx[0] === 0 && bpx[1] === 255 && bpx[2] === 0, info: bpx.join(',') },
          { name: 'tilt mapping round-trips', ok: Math.abs(back.u - 0.3) < 1e-6 && Math.abs(back.v - 0.6) < 1e-6 && PW.ctx2d(tilted.canvas).getImageData(0, 0, 1, 1).data[3] === 0 },
          { name: 'blur and pixelate change the pixels', ok: t.diff(blurred.canvas, plain.canvas) > 0.01 && t.diff(pix.canvas, plain.canvas) > 0.01 },
          { name: 'macOS frame adds its title bar', ok: mac.height === 200 + 30 && mac.width === 320 },
          { name: 'phone frame wraps the screenshot', ok: phone.width > 320 && phone.height > 200 && PW.ctx2d(phone).getImageData(0, 0, 1, 1).data[3] === 0 },
          { name: 'sideways phone keeps annotation mapping', ok: ph.canvas.width > ph.canvas.height && ppx[1] === 255 && ppx[0] === 0, info: ppx.join(',') },
          { name: 'arrow, text and highlight draw', ok: t.diff(anno.canvas, plain.canvas) > 0.001 },
          { name: 'process() honours the 16:9 canvas', ok: Math.abs(viaProcess.width - viaProcess.height * 16 / 9) <= 1 },
        ];
      })();
    },
  });
  PW.define('screenshot-studio', spec);
})(window.PW);
