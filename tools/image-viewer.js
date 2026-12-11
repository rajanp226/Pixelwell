/* Image Viewer: look at one or many images up close.
 * Fit, fill, 100% and any zoom (buttons, menu, mouse wheel at the pointer, pinch, keyboard), drag to pan,
 * rotate and flip the view, checker / light / dark background, a pixel grid at high zoom, a live x/y and colour
 * readout (click to copy the hex), previous / next, an info panel and overlay, fullscreen, and saving a copy
 * with the current rotation and flip. All drawing goes through one canvas the size of the view. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ------------------------------------------------------------------ *
   * View maths. A view is { zoom, panX, panY, rot (0/90/180/270), flipH, flipV }.
   * Image pixel (u, v) -> centre on the image -> flip -> rotate clockwise -> zoom -> move to the view centre + pan.
   * ------------------------------------------------------------------ */
  function rotated(iw, ih, rot) { return rot % 180 ? { w: ih, h: iw } : { w: iw, h: ih }; }
  function toScreen(view, vw, vh, iw, ih, u, v) {
    let x = u - iw / 2, y = v - ih / 2;
    if (view.flipH) x = -x;
    if (view.flipV) y = -y;
    const r = ((view.rot % 360) + 360) % 360;
    if (r === 90) [x, y] = [-y, x]; else if (r === 180) [x, y] = [-x, -y]; else if (r === 270) [x, y] = [y, -x];
    return { x: vw / 2 + view.panX + x * view.zoom, y: vh / 2 + view.panY + y * view.zoom };
  }
  function toImage(view, vw, vh, iw, ih, sx, sy) {
    let x = (sx - vw / 2 - view.panX) / view.zoom, y = (sy - vh / 2 - view.panY) / view.zoom;
    const r = ((view.rot % 360) + 360) % 360;
    if (r === 90) [x, y] = [y, -x]; else if (r === 180) [x, y] = [-x, -y]; else if (r === 270) [x, y] = [-y, x];
    if (view.flipH) x = -x;
    if (view.flipV) y = -y;
    return { x: x + iw / 2, y: y + ih / 2 };
  }
  /** Zoom that fits ('fit', never above 100%) or covers ('fill') the view. */
  function fitZoom(iw, ih, vw, vh, rot, mode) {
    const r = rotated(iw, ih, rot), pad = mode === 'fill' ? 0 : 24;
    const a = Math.max(1, vw - pad * 2) / r.w, b = Math.max(1, vh - pad * 2) / r.h;
    return mode === 'fill' ? Math.max(a, b) : Math.min(1, a, b);
  }
  /** New view after zooming by `factor` around screen point (sx, sy), keeping that image point still. */
  function zoomAt(view, factor, sx, sy, vw, vh) {
    const z = PW.clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM), k = z / view.zoom;
    const cx = vw / 2 + view.panX, cy = vh / 2 + view.panY;
    return Object.assign({}, view, { zoom: z, panX: sx - k * (sx - cx) - vw / 2, panY: sy - k * (sy - cy) - vh / 2 });
  }
  const MIN_ZOOM = 0.02, MAX_ZOOM = 64, GRID_FROM = 6;

  /** Colour of one pixel of a canvas, or null outside it. */
  function pixelAt(canvas, x, y) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    const d = PW.ctx2d(canvas).getImageData(x, y, 1, 1).data;
    const a = +(d[3] / 255).toFixed(3);
    return { x, y, r: d[0], g: d[1], b: d[2], a: d[3], hex: PW.rgbToHex(d[0], d[1], d[2]) + (d[3] < 255 ? d[3].toString(16).padStart(2, '0') : ''), rgba: 'rgba(' + d[0] + ', ' + d[1] + ', ' + d[2] + ', ' + a + ')' };
  }

  /** The image with the view's rotation and flip applied (full size). */
  function transformed(src, view) {
    const iw = src.width, ih = src.height, r = rotated(iw, ih, view.rot);
    const c = PW.createCanvas(r.w, r.h), x = PW.ctx2d(c);
    x.translate(r.w / 2, r.h / 2);
    x.rotate((view.rot * Math.PI) / 180);
    x.scale(view.flipH ? -1 : 1, view.flipV ? -1 : 1);
    x.drawImage(src.canvas, -iw / 2, -ih / 2);
    return c;
  }

  function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }
  function ratioText(w, hh) { const g = gcd(w, hh); return w / g <= 64 && hh / g <= 64 ? w / g + ':' + hh / g : (w / hh).toFixed(3) + ':1'; }

  const DEFAULTS = { bg: 'checker', grid: true, smooth: false, hud: false };
  const ZOOMS = [['fit', 'Fit'], ['fill', 'Fill'], [0.25, '25%'], [0.5, '50%'], [1, '100%'], [2, '200%'], [4, '400%'], [8, '800%'], [16, '1600%'], [32, '3200%']];

  PW.addStyle('image-viewer', `
    .iv-wrap { display: flex; flex-direction: column; border-radius: var(--r-lg); border: 1px solid var(--line); background: var(--surface); box-shadow: var(--sh-1); overflow: hidden; }
    .iv-tools { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; padding: 6px 8px; border-bottom: 1px solid var(--line); background: var(--surface); }
    .iv-tools .iv-sep { width: 1px; height: 22px; background: var(--line); margin: 0 6px; }
    .iv-tools .iv-pos { font-family: var(--mono); font-size: 12.5px; color: var(--muted); min-width: 52px; text-align: center; }
    .iv-tools select { width: auto; padding: 5px 8px; font-size: 13px; font-family: var(--mono); }
    .iv-tools .icon-btn.on { background: var(--ink); color: var(--paper); }
    .iv-tools .iv-grow { flex: 1; }
    .iv-view { position: relative; height: min(70vh, 660px); min-height: 320px; overflow: hidden; cursor: grab; touch-action: none; outline: none; }
    .iv-view:focus-visible { box-shadow: inset 0 0 0 2px var(--sky); }
    .iv-view.drag { cursor: grabbing; }
    .iv-view canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .iv-view.bg-checker { background: repeating-conic-gradient(#e9e4dc 0 25%, #fbf9f5 0 50%) 0 0 / 16px 16px; }
    .iv-view.bg-light { background: #f6f3ee; }
    .iv-view.bg-dark { background: #161412; }
    .iv-hud { position: absolute; left: 12px; top: 12px; padding: 8px 10px; border-radius: 10px; background: rgba(22, 20, 18, .78); color: #f3ede3; font-family: var(--mono); font-size: 12px; line-height: 1.5; pointer-events: none; white-space: pre; }
    .iv-read { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-top: 1px solid var(--line); font-family: var(--mono); font-size: 12.5px; color: var(--ink-2); min-height: 40px; flex-wrap: wrap; }
    .iv-read .iv-sw { width: 20px; height: 20px; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); background: transparent; flex: none; }
    .iv-read .iv-hint { color: var(--muted); font-family: var(--font); margin-left: auto; font-size: 12px; }
    .iv-wrap.iv-full { position: fixed; inset: 0; z-index: 1000; border-radius: 0; border: 0; }
    .iv-wrap:fullscreen { border-radius: 0; border: 0; }
    .iv-wrap.iv-full .iv-view, .iv-wrap:fullscreen .iv-view { height: auto; flex: 1; }
    .iv-keys { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 12.5px; color: var(--ink-2); margin: 0; }
    .iv-keys kbd { font-family: var(--mono); font-size: 11.5px; padding: 1px 6px; border-radius: 6px; background: var(--paper-2); border: 1px solid var(--line); white-space: nowrap; justify-self: start; }
  `);

  PW.define('image-viewer', {
    testFiles: ['photo.jpg', 'logo.png'],
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:image-viewer', {}));
      const save = PW.debounce(() => PW.store.set('opts:image-viewer', o), 300);
      let idx = 0, view = { zoom: 1, panX: 0, panY: 0, rot: 0, flipH: false, flipV: false }, mode = 'fit';
      let wrap, viewEl, canvas, hud, readEl, posEl, zoomSel, infoEl, strip, panel, bar, gridLines = 0, lastRead = null;
      const ex = { format: 'png', quality: 92 };

      const sh = PW.shell(root, {
        multiple: true, stage: false, title: 'Drop images to view', icon: 'scan-eye',
        hint: 'Zoom, pan, rotate and inspect single pixels. Open one or a whole folder of images.',
        onReady(sh) {
          strip = PW.ui.fileStrip({
            onAdd: (f) => sh.load(f), onSelect: (i) => show(i),
            onRemove: (i) => { sh.items.splice(i, 1); if (!sh.items.length) { sh.ws.reset.click(); return; } show(Math.min(idx, sh.items.length - 1)); },
          });
          sh.main.appendChild(strip);
          buildViewer(sh.main);
          buildPanel(sh.panelBody, sh.footer);
        },
        onLoad(items, sh) { strip.render(sh.items, idx); show(sh.items.length - items.length); },
        onReset() { exitFull(); },
      });

      const cur = () => sh.items[idx];
      function size() {
        const r = viewEl ? viewEl.getBoundingClientRect() : null;
        return { w: (r && r.width) || 800, h: (r && r.height) || 560 };
      }

      /* ---------------- viewer UI ---------------- */
      function btn(icon, title, fn, extra) {
        const b = h('button', Object.assign({ type: 'button', class: 'icon-btn', title, 'aria-label': title }, extra || {}), PW.icon(icon, 17));
        b.addEventListener('click', () => { fn(); viewEl.focus({ preventScroll: true }); });
        return b;
      }
      let gridBtn, hudBtn, fullBtn;
      function buildViewer(main) {
        posEl = h('span', { class: 'iv-pos' });
        zoomSel = h('select', { class: 'input select', title: 'Zoom', 'aria-label': 'Zoom' }, ZOOMS.map(([v, l]) => h('option', { value: String(v) }, l)), h('option', { value: 'custom', hidden: true }, ''));
        zoomSel.addEventListener('change', () => { const v = zoomSel.value; if (v === 'fit' || v === 'fill') setMode(v); else if (v !== 'custom') setZoom(+v); });
        gridBtn = btn('grid-3x3', 'Pixel grid (G)', () => toggle('grid'));
        hudBtn = btn('info', 'Info overlay (I)', () => toggle('hud'));
        fullBtn = btn('maximize', 'Fullscreen (F)', () => toggleFull());
        const tools = h('div', { class: 'iv-tools' },
          btn('chevron-left', 'Previous image (Page Up)', () => step(-1)), posEl, btn('chevron-right', 'Next image (Page Down)', () => step(1)),
          h('span', { class: 'iv-sep' }),
          btn('zoom-out', 'Zoom out (-)', () => zoomBy(1 / 1.25)), zoomSel, btn('zoom-in', 'Zoom in (+)', () => zoomBy(1.25)),
          btn('shrink', 'Fit (0)', () => setMode('fit')), btn('expand', 'Fill the view', () => setMode('fill')), btn('scan', 'Actual size (1)', () => setZoom(1)),
          h('span', { class: 'iv-sep' }),
          btn('rotate-ccw', 'Rotate left (Shift+R)', () => rotate(-90)), btn('rotate-cw', 'Rotate right (R)', () => rotate(90)),
          btn('flip-horizontal-2', 'Flip horizontally (H)', () => flip('h')), btn('flip-vertical-2', 'Flip vertically (V)', () => flip('v')),
          h('span', { class: 'iv-grow' }), gridBtn, hudBtn, fullBtn);
        canvas = PW.createCanvas(800, 560);
        hud = h('div', { class: 'iv-hud', hidden: true });
        viewEl = h('div', { class: 'iv-view bg-' + o.bg, tabindex: '0', role: 'img', 'aria-label': 'Image view. Use the keyboard to zoom, pan and change images.' }, canvas, hud);
        readEl = h('div', { class: 'iv-read', 'aria-live': 'off' });
        wrap = h('div', { class: 'iv-wrap' }, tools, viewEl, readEl);
        main.appendChild(wrap);
        bindPointer(); bindKeys();
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (mode) applyMode(); draw(); }).observe(viewEl);
        document.addEventListener('fullscreenchange', () => { const on = document.fullscreenElement === wrap; paintFullBtn(on); setTimeout(() => { if (mode) applyMode(); draw(); }, 30); });
        paintRead(null);
      }

      function buildPanel(body, footer) {
        infoEl = h('table', { class: 'kv' });
        panel = PW.ui.panel([
          { type: 'section', label: 'View' },
          { type: 'seg', key: 'bg', label: 'Background', options: [['checker', 'Checker'], ['light', 'Light'], ['dark', 'Dark']] },
          { type: 'toggle', key: 'grid', label: 'Pixel grid when zoomed in', hint: 'Shows from ' + GRID_FROM * 100 + '% zoom.' },
          { type: 'toggle', key: 'smooth', label: 'Smooth pixels when enlarged', hint: 'Off shows every pixel as a sharp square.' },
          { type: 'toggle', key: 'hud', label: 'Info overlay on the image' },
          { type: 'button', label: 'Reset view', icon: 'refresh-cw', onClick: () => resetView() },
          { type: 'section', label: 'About this image' },
          { type: 'custom', render: () => infoEl },
          { type: 'section', label: 'Keyboard' },
          { type: 'custom', render: () => h('div', { class: 'iv-keys' }, [
            ['+  -', 'Zoom in and out'], ['0', 'Fit to the view'], ['1  2  4  8', '100%, 200%, 400%, 800%'], ['Arrows', 'Pan, or change image when it fits'],
            ['Page Up / Down', 'Previous or next image'], ['R  Shift+R', 'Rotate right or left'], ['H  V', 'Flip horizontally or vertically'],
            ['G', 'Pixel grid'], ['B', 'Change background'], ['I', 'Info overlay'], ['F', 'Fullscreen'], ['C', 'Copy the colour under the pointer'],
          ].map(([k, d]) => [h('kbd', null, k), h('span', null, d)])) },
        ], o, (k) => { save(); paintToggles(); draw(); });
        body.appendChild(panel);
        bar = PW.ui.exportBar({
          state: ex, formats: ['png', 'jpeg', 'webp'], label: 'Save a copy',
          getCanvas: () => (cur() ? transformed(cur(), view) : null),
          filename: () => (cur() ? cur().base : 'image') + (view.rot || view.flipH || view.flipV ? '-turned' : ''),
        });
        footer.appendChild(h('p', { class: 'panel-note', style: { marginBottom: '10px' } }, 'Saves the image at full size with the rotation and flip you see.'));
        footer.appendChild(bar);
        paintToggles();
      }

      /* ---------------- state changes ---------------- */
      function show(i) {
        if (!sh.items.length) return;
        idx = (i + sh.items.length) % sh.items.length;
        view = { zoom: 1, panX: 0, panY: 0, rot: 0, flipH: false, flipV: false }; mode = 'fit';
        applyMode(); strip.render(sh.items, idx); paintInfo(); draw(); lastRead = null; paintRead(null);
        if (bar) bar.estimate();
      }
      function step(d) { if (sh.items.length > 1) show(idx + d); }
      function applyMode() {
        const s = cur(); if (!s || !mode) return;
        const vs = size();
        view = Object.assign({}, view, { zoom: fitZoom(s.width, s.height, vs.w, vs.h, view.rot, mode), panX: 0, panY: 0 });
      }
      function setMode(m) { mode = m; applyMode(); draw(); }
      function setView(v) { view = clampPan(Object.assign({}, view, v)); mode = null; draw(); }
      function setZoom(z, sx, sy) { const vs = size(); setView(zoomAt(view, z / view.zoom, sx == null ? vs.w / 2 : sx, sy == null ? vs.h / 2 : sy, vs.w, vs.h)); }
      function zoomBy(f, sx, sy) { setZoom(view.zoom * f, sx, sy); }
      function rotate(d) { view = Object.assign({}, view, { rot: (((view.rot + d) % 360) + 360) % 360, panX: 0, panY: 0 }); if (mode) applyMode(); else view = clampPan(view); draw(); paintInfo(); if (bar) bar.estimate(); }
      function flip(axis) {
        // flip what the viewer sees: with the image turned sideways, a horizontal flip of the screen is a vertical flip of the file
        const side = view.rot % 180 !== 0;
        if ((axis === 'h') !== side) view = Object.assign({}, view, { flipH: !view.flipH }); else view = Object.assign({}, view, { flipV: !view.flipV });
        draw(); if (bar) bar.estimate();
      }
      function resetView() { view = { zoom: 1, panX: 0, panY: 0, rot: 0, flipH: false, flipV: false }; mode = 'fit'; applyMode(); draw(); if (bar) bar.estimate(); }
      function toggle(k) { o[k] = !o[k]; if (panel) panel.refresh(); save(); paintToggles(); draw(); }
      function clampPan(v) {
        const s = cur(); if (!s) return v;
        const vs = size(), r = rotated(s.width, s.height, v.rot), keep = 48;
        const mx = Math.max(0, (r.w * v.zoom + vs.w) / 2 - keep), my = Math.max(0, (r.h * v.zoom + vs.h) / 2 - keep);
        return Object.assign({}, v, { panX: PW.clamp(v.panX, -mx, mx), panY: PW.clamp(v.panY, -my, my) });
      }
      /** True when the whole image fits in the view (arrow keys then change image). */
      function fits() { const s = cur(), vs = size(); if (!s) return true; const r = rotated(s.width, s.height, view.rot); return r.w * view.zoom <= vs.w + 1 && r.h * view.zoom <= vs.h + 1; }

      /* ---------------- drawing ---------------- */
      function draw() {
        const s = cur(); if (!s || !canvas) return;
        const vs = size(), dpr = Math.min(3, window.devicePixelRatio || 1);
        const cw = Math.max(1, Math.round(vs.w * dpr)), ch = Math.max(1, Math.round(vs.h * dpr));
        if (canvas.width !== cw) canvas.width = cw;
        if (canvas.height !== ch) canvas.height = ch;
        const x = PW.ctx2d(canvas);
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, cw, ch);
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        x.save();
        x.translate(vs.w / 2 + view.panX, vs.h / 2 + view.panY);
        x.scale(view.zoom, view.zoom);
        x.rotate((view.rot * Math.PI) / 180);
        x.scale(view.flipH ? -1 : 1, view.flipV ? -1 : 1);
        x.imageSmoothingEnabled = view.zoom < 1 || o.smooth;
        x.imageSmoothingQuality = 'high';
        x.drawImage(s.canvas, -s.width / 2, -s.height / 2);
        x.restore();
        gridLines = 0;
        if (o.grid && view.zoom >= GRID_FROM) drawGrid(x, s, vs);
        paintZoom(); paintHud();
        posEl.textContent = (idx + 1) + ' / ' + sh.items.length;
      }
      function drawGrid(x, s, vs) {
        const corners = [[0, 0], [vs.w, 0], [0, vs.h], [vs.w, vs.h]].map(([a, b]) => toImage(view, vs.w, vs.h, s.width, s.height, a, b));
        const u0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.x)))), u1 = Math.min(s.width, Math.ceil(Math.max(...corners.map((p) => p.x))));
        const v0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y)))), v1 = Math.min(s.height, Math.ceil(Math.max(...corners.map((p) => p.y))));
        if (u1 <= u0 || v1 <= v0 || (u1 - u0) + (v1 - v0) > 3000) return;
        x.save();
        x.beginPath();
        const line = (a, b, c, d) => { const p = toScreen(view, vs.w, vs.h, s.width, s.height, a, b), q = toScreen(view, vs.w, vs.h, s.width, s.height, c, d); x.moveTo(Math.round(p.x) + 0.5, Math.round(p.y) + 0.5); x.lineTo(Math.round(q.x) + 0.5, Math.round(q.y) + 0.5); gridLines++; };
        for (let u = u0; u <= u1; u++) line(u, v0, u, v1);
        for (let v = v0; v <= v1; v++) line(u0, v, u1, v);
        x.lineWidth = 1;
        x.strokeStyle = o.bg === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.22)';
        x.stroke();
        x.restore();
      }
      function paintZoom() {
        const pct = Math.round(view.zoom * 100) + '%';
        const match = ZOOMS.find(([v]) => typeof v === 'number' && Math.abs(v - view.zoom) < 1e-6);
        const custom = zoomSel.querySelector('option[value="custom"]');
        if (mode) { zoomSel.value = mode; custom.hidden = true; }
        else if (match) { zoomSel.value = String(match[0]); custom.hidden = true; }
        else { custom.textContent = pct; custom.hidden = false; zoomSel.value = 'custom'; }
        zoomSel.title = 'Zoom: ' + pct;
      }
      function paintToggles() {
        if (!viewEl) return;
        viewEl.className = 'iv-view bg-' + o.bg;
        gridBtn.classList.toggle('on', !!o.grid); hudBtn.classList.toggle('on', !!o.hud);
        hud.hidden = !o.hud;
      }
      function paintHud() {
        const s = cur(); if (!s || !o.hud) return;
        hud.textContent = s.name + '\n' + s.width + ' × ' + s.height + ' px' + (s.size ? ' · ' + PW.formatBytes(s.size) : '') + '\nZoom ' + Math.round(view.zoom * 100) + '%' + (view.rot ? ' · turned ' + view.rot + '°' : '') + (view.flipH || view.flipV ? ' · flipped' : '') + '\n' + (idx + 1) + ' of ' + sh.items.length;
      }
      function paintInfo() {
        const s = cur(); if (!s || !infoEl) return;
        const type = PW.EXT[s.type] ? PW.EXT[s.type].toUpperCase().replace('JPG', 'JPEG') : (PW.extOf(s.name) || 'image').toUpperCase();
        const rows = [['Name', s.name], ['Dimensions', s.width + ' × ' + s.height + ' px'], ['Megapixels', (s.width * s.height / 1e6).toFixed(2)],
          ['Aspect ratio', ratioText(s.width, s.height)], ['File size', s.size ? PW.formatBytes(s.size) : 'Not a file'], ['Type', type],
          ['Position', (idx + 1) + ' of ' + sh.items.length]];
        PW.clear(infoEl).appendChild(h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v))))));
      }
      function readAt(sx, sy) {
        const s = cur(); if (!s) return null;
        const vs = size(), p = toImage(view, vs.w, vs.h, s.width, s.height, sx, sy);
        return pixelAt(s.canvas, p.x, p.y);
      }
      function paintRead(px) {
        lastRead = px;
        PW.clear(readEl);
        if (!px) { readEl.append(h('span', null, 'Point at the image to read a pixel'), h('span', { class: 'iv-hint' }, 'Click a pixel to copy its colour')); return; }
        readEl.append(h('span', null, 'x ' + px.x + '  y ' + px.y), h('span', { class: 'iv-sw', style: { background: px.rgba } }), h('b', null, px.hex.toUpperCase()), h('span', null, px.rgba),
          h('span', { class: 'iv-hint' }, 'Click to copy'));
      }

      /* ---------------- input ---------------- */
      function local(e) { const r = viewEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
      function bindPointer() {
        const pts = new Map();
        let start = null, moved = 0, pinch = null;
        const hover = PW.rafThrottle((p) => paintRead(readAt(p.x, p.y)));
        viewEl.addEventListener('pointerdown', (e) => {
          if (!cur()) return;
          viewEl.focus({ preventScroll: true });
          try { viewEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          pts.set(e.pointerId, local(e));
          if (pts.size === 1) { start = { p: local(e), pan: { x: view.panX, y: view.panY } }; moved = 0; viewEl.classList.add('drag'); }
          if (pts.size === 2) { const [a, b] = Array.from(pts.values()); pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; start = null; }
        });
        viewEl.addEventListener('pointermove', (e) => {
          const p = local(e);
          if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
          if (pinch && pts.size === 2) {
            const [a, b] = Array.from(pts.values()), d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            zoomBy(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d; moved = 99; return;
          }
          if (start) {
            const dx = p.x - start.p.x, dy = p.y - start.p.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
            if (moved > 3) setView({ panX: start.pan.x + dx, panY: start.pan.y + dy });
          }
          hover(p);
        });
        const end = (e) => {
          const wasClick = start && moved <= 3 && pts.size === 1;
          pts.delete(e.pointerId);
          if (pts.size < 2) pinch = null;
          if (!pts.size) { start = null; viewEl.classList.remove('drag'); }
          if (wasClick && e.type === 'pointerup') { const px = readAt(local(e).x, local(e).y); if (px) PW.copyText(px.hex.toUpperCase()); }
        };
        viewEl.addEventListener('pointerup', end); viewEl.addEventListener('pointercancel', end);
        viewEl.addEventListener('pointerleave', () => { if (!pts.size) paintRead(null); });
        viewEl.addEventListener('wheel', (e) => {
          if (!cur()) return;
          e.preventDefault();
          const p = local(e), dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
          zoomBy(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
        }, { passive: false });
        viewEl.addEventListener('dblclick', (e) => { const p = local(e); if (mode || Math.abs(view.zoom - 1) > 1e-6) setZoom(1, p.x, p.y); else setMode('fit'); });
      }
      function bindKeys() {
        const onKey = (e) => {
          if (!document.body.contains(root)) { document.removeEventListener('keydown', onKey); return; }
          if (!cur() || e.metaKey || e.ctrlKey || e.altKey) return;
          const t = e.target, tag = t && t.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
          if (!(t === document.body || root.contains(t) || (wrap && wrap.contains(t)))) return;
          if (handleKey(e.key, e.shiftKey)) e.preventDefault();
        };
        document.addEventListener('keydown', onKey);
      }
      function handleKey(k, shift) {
        const panStep = 60;
        switch (k) {
          case '+': case '=': zoomBy(1.25); return true;
          case '-': case '_': zoomBy(1 / 1.25); return true;
          case '0': setMode('fit'); return true;
          case '1': setZoom(1); return true;
          case '2': setZoom(2); return true;
          case '4': setZoom(4); return true;
          case '8': setZoom(8); return true;
          case 'ArrowLeft': if (fits()) step(-1); else setView({ panX: view.panX + panStep }); return true;
          case 'ArrowRight': if (fits()) step(1); else setView({ panX: view.panX - panStep }); return true;
          case 'ArrowUp': if (!fits()) { setView({ panY: view.panY + panStep }); return true; } return false;
          case 'ArrowDown': if (!fits()) { setView({ panY: view.panY - panStep }); return true; } return false;
          case 'PageUp': case '[': step(-1); return true;
          case 'PageDown': case ']': step(1); return true;
          case 'Home': show(0); return true;
          case 'End': show(sh.items.length - 1); return true;
          case 'r': case 'R': rotate(shift || k === 'R' ? -90 : 90); return true;
          case 'h': case 'H': flip('h'); return true;
          case 'v': case 'V': flip('v'); return true;
          case 'g': case 'G': toggle('grid'); return true;
          case 'i': case 'I': toggle('hud'); return true;
          case 'b': case 'B': { const list = ['checker', 'light', 'dark']; o.bg = list[(list.indexOf(o.bg) + 1) % 3]; panel.refresh(); save(); paintToggles(); draw(); return true; }
          case 'f': case 'F': toggleFull(); return true;
          case 'c': case 'C': if (lastRead) PW.copyText(lastRead.hex.toUpperCase()); return !!lastRead;
          case 'Escape': if (wrap.classList.contains('iv-full')) { exitFull(); return true; } return false;
          default: return false;
        }
      }

      /* ---------------- fullscreen ---------------- */
      function paintFullBtn(on) { PW.clear(fullBtn).appendChild(PW.icon(on ? 'minimize' : 'maximize', 17)); fullBtn.title = on ? 'Leave fullscreen (F)' : 'Fullscreen (F)'; fullBtn.classList.toggle('on', on); }
      function toggleFull() {
        if (document.fullscreenElement === wrap || wrap.classList.contains('iv-full')) { exitFull(); return; }
        if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => { wrap.classList.add('iv-full'); paintFullBtn(true); relayout(); });
        else { wrap.classList.add('iv-full'); paintFullBtn(true); relayout(); }
      }
      function exitFull() {
        if (!wrap) return;
        if (document.fullscreenElement === wrap && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        if (wrap.classList.contains('iv-full')) { wrap.classList.remove('iv-full'); paintFullBtn(false); relayout(); }
      }
      function relayout() { setTimeout(() => { if (mode) applyMode(); draw(); }, 30); }

      return {
        load: sh.load, opts: o,
        get view() { return Object.assign({}, view); }, get mode() { return mode; }, get index() { return idx; }, get count() { return sh.items.length; },
        get gridLines() { return gridLines; }, get canvas() { return canvas; }, size,
        setView, setZoom, setMode, rotate, flip, show, key: handleKey, readAt, toggle,
        wheel(sx, sy, deltaY) { const r = viewEl.getBoundingClientRect(); viewEl.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.left + sx, clientY: r.top + sy, bubbles: true, cancelable: true })); },
        exportCanvas: () => transformed(cur(), view),
      };
    },

    toScreen, toImage, fitZoom, zoomAt, pixelAt, transformed,

    async selfTest(t) {
      const PW = t.PW, out = [];
      // maths: every rotation and flip maps there and back
      let worst = 0;
      [0, 90, 180, 270].forEach((rot) => [false, true].forEach((fh) => [false, true].forEach((fv) => {
        const v = { zoom: 2.5, panX: 13, panY: -7, rot, flipH: fh, flipV: fv };
        [[0, 0], [37, 12], [199, 99]].forEach(([u, w]) => { const s = toScreen(v, 800, 600, 200, 100, u, w), b = toImage(v, 800, 600, 200, 100, s.x, s.y); worst = Math.max(worst, Math.abs(b.x - u) + Math.abs(b.y - w)); });
      })));
      const r90 = toScreen({ zoom: 1, panX: 0, panY: 0, rot: 90, flipH: false, flipV: false }, 800, 600, 200, 100, 0, 0);
      out.push({ name: 'view maths round-trips for all turns and flips', ok: worst < 1e-9 && Math.abs(r90.x - 450) < 1e-9 && Math.abs(r90.y - 200) < 1e-9, info: 'error ' + worst + ', top-left after 90° at ' + r90.x + ',' + r90.y });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['logo.png']]);
      const vs = api.size();
      const fz = fitZoom(1600, 1067, vs.w, vs.h, 0, 'fit');
      const fitOk = api.mode === 'fit' && Math.abs(api.view.zoom - fz) < 1e-9 && fz < 1;
      // wheel zoom keeps the image point under the pointer in place
      const before = toImage(api.view, vs.w, vs.h, 1600, 1067, 300, 200);
      api.wheel(300, 200, -240);
      const v1 = api.view, after = toImage(v1, vs.w, vs.h, 1600, 1067, 300, 200);
      out.push({ name: 'fit, then wheel zoom anchored at the pointer', ok: fitOk && v1.zoom > fz && api.mode === null && Math.abs(after.x - before.x) < 1e-6 && Math.abs(after.y - before.y) < 1e-6, info: 'fit ' + fz.toFixed(3) + ' -> ' + v1.zoom.toFixed(3) });

      // keyboard
      const kd = (key, shiftKey) => host.querySelector('.iv-view').dispatchEvent(new t.window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
      kd('1'); const z1 = api.view.zoom;
      kd('r'); const rot = api.view.rot;
      kd('h'); const fl = api.view;
      kd('0'); const m0 = api.mode;
      kd('PageDown'); const i1 = api.index;
      kd('R', true); const rl = api.view.rot;
      out.push({ name: 'keyboard: 100%, rotate, flip, fit, next image', ok: z1 === 1 && rot === 90 && (fl.flipV || fl.flipH) && m0 === 'fit' && i1 === 1 && rl === 270, info: [z1, rot, fl.flipH + '/' + fl.flipV, m0, i1, rl].join(' ') });

      // pixel readout on the logo: the centre of the view is the centre of the image
      kd('r'); kd('0'); kd('8');
      const src = t.sources['logo.png'];
      const c = api.readAt(vs.w / 2 + 0.1, vs.h / 2 + 0.1), direct = pixelAt(src.canvas, 256, 256);
      const corner = pixelAt(src.canvas, 0, 0);
      out.push({ name: 'hover readout matches the real pixel', ok: api.view.rot === 0 && !!c && c.x === 256 && c.y === 256 && c.hex === direct.hex && corner.a === 0 && /rgba\(\d+, \d+, \d+, 0\)/.test(corner.rgba), info: c && c.x + ',' + c.y + ' ' + c.hex + ' ' + c.rgba + ' / corner ' + corner.rgba });
      out.push({ name: 'pixel grid shows at 800% and hides when off', ok: api.gridLines > 0 && (api.toggle('grid'), api.gridLines === 0), info: 'lines drawn' });
      api.toggle('grid');

      // saved copy follows the rotation
      api.show(0); api.rotate(90);
      const ec = api.exportCanvas(), ps = t.sources['photo.jpg'].canvas;
      const a = PW.ctx2d(ec).getImageData(10, 20, 1, 1).data, b = PW.ctx2d(ps).getImageData(20, 1067 - 1 - 10, 1, 1).data;
      out.push({ name: 'saved copy is turned 90° clockwise', ok: ec.width === 1067 && ec.height === 1600 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 6, info: ec.width + 'x' + ec.height + ' ' + Array.from(a.slice(0, 3)) + ' vs ' + Array.from(b.slice(0, 3)) });
      host.remove();
      return out;
    },
  });
})(window.PW);
