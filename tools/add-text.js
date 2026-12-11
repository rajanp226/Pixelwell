/* Add Text: styled text layers on a photo, or in a caption bar above or below it.
 * Each layer: multi-line text, font, size, weight, italic, colour, opacity, alignment, line height, letter spacing,
 * wrap width, outline, shadow, background box, rotation, and a 9-point position grid or free dragging. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------- drawing (pure, used by the UI and the tests) ---------- */
  const fontCss = (L, size) => (L.italic ? 'italic ' : '') + L.weight + ' ' + Math.max(1, size).toFixed(2) + 'px "' + L.font + '", "Instrument Sans", Arial, sans-serif';
  const hexA = (hex, a) => { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; };

  function lineWidth(ctx, s, sp) { return ctx.measureText(s).width + (sp && s.length > 1 ? sp * (Array.from(s).length - 1) : 0); }
  function wrapLines(ctx, text, maxW, sp) {
    const out = [];
    String(text).split('\n').forEach((para) => {
      if (!maxW) { out.push(para); return; }
      let line = '';
      para.split(/(\s+)/).filter((x) => x && !/^\s+$/.test(x)).forEach((wd) => {
        const test = line ? line + ' ' + wd : wd;
        if (!line || lineWidth(ctx, test, sp) <= maxW) line = test; else { out.push(line); line = wd; }
      });
      out.push(line);
    });
    return out;
  }

  /** Measure one layer at a given pixel scale. */
  function measure(ctx, L, k, areaW) {
    const size = L.size * k, sp = L.spacing * k;
    ctx.font = fontCss(L, size);
    const lines = wrapLines(ctx, L.text, L.wrap ? (L.wrap / 100) * areaW : 0, sp);
    const widths = lines.map((s) => lineWidth(ctx, s, sp));
    const w = Math.max(1, ...widths), lh = size * L.lineHeight, th = lines.length * lh;
    const pad = L.boxOn ? L.boxPad * k : 0;
    return { lines, widths, size, sp, lh, w, h: th, bw: w + pad * 2, bh: th + pad * 2, pad };
  }
  const ANCHORS = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5], bl: [0, 1], b: [0.5, 1], br: [1, 1] };
  function centreOf(L, M, area, k) {
    if (L.anchor === 'free' || !ANCHORS[L.anchor]) return { x: area.x + L.x * area.w, y: area.y + L.y * area.h };
    const [ax, ay] = ANCHORS[L.anchor], m = L.margin * k;
    return {
      x: area.x + m + M.bw / 2 + ax * (area.w - 2 * m - M.bw),
      y: area.y + m + M.bh / 2 + ay * (area.h - 2 * m - M.bh),
    };
  }

  function paintLayer(ctx, L, M, c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate((L.rotation * Math.PI) / 180);
    if (L.boxOn) {
      ctx.fillStyle = hexA(L.boxColor, L.boxOpacity / 100);
      PW.roundRect(ctx, -M.bw / 2, -M.bh / 2, M.bw, M.bh, Math.min(L.boxRadius * (M.size / L.size), M.bh / 2));
      ctx.fill();
    }
    ctx.font = fontCss(L, M.size);
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    const k = M.size / L.size;
    const ow = L.outlineW * k;
    const setShadow = (on) => {
      if (on && L.shadowOn) { ctx.shadowColor = L.shadowColor; ctx.shadowBlur = L.shadowBlur * k; ctx.shadowOffsetX = L.shadowX * k; ctx.shadowOffsetY = L.shadowY * k; }
      else { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = 0; }
    };
    M.lines.forEach((line, i) => {
      const y = -M.h / 2 + M.lh * (i + 0.5), lw = M.widths[i];
      const x0 = L.align === 'left' ? -M.w / 2 : L.align === 'right' ? M.w / 2 - lw : -lw / 2;
      const draw = (fn) => {
        if (!M.sp) { ctx.textAlign = 'left'; fn(line, x0, y); return; }
        ctx.textAlign = 'left'; let cx = x0;
        for (const ch of line) { fn(ch, cx, y); cx += ctx.measureText(ch).width + M.sp; }
      };
      if (ow > 0) {
        setShadow(true);
        ctx.strokeStyle = L.outlineColor; ctx.lineWidth = ow * 2;
        draw((s, x, yy) => ctx.strokeText(s, x, yy));
        setShadow(false);
      } else setShadow(true);
      ctx.fillStyle = L.color;
      draw((s, x, yy) => ctx.fillText(s, x, yy));
      setShadow(false);
    });
    ctx.restore();
  }

  /** Total output layout. g = global settings (caption bar), k = pixel scale (preview / full). */
  function layout(W, H, layers, g, k) {
    const meas = PW.ctx2d(PW.createCanvas(4, 4));
    let barH = 0;
    if (g.barOn) {
      barH = Math.round((g.barSize / 100) * H);
      if (g.barFit) {
        const inBar = layers.filter((L) => L.area === 'bar' && L.text.trim());
        if (inBar.length) barH = Math.round(Math.max(...inBar.map((L) => { const M = measure(meas, L, k, W); return M.bh + 2 * L.margin * k; })));
      }
      barH = Math.max(barH, 4);
    }
    const imgY = g.barOn && g.barPos === 'above' ? barH : 0;
    const areas = { image: { x: 0, y: imgY, w: W, h: H }, bar: { x: 0, y: g.barOn ? (g.barPos === 'above' ? 0 : H) : 0, w: W, h: barH } };
    return { barH, imgY, areas, outW: W, outH: H + barH };
  }

  /**
   * Draw everything. img: canvas, layers: [...], g: global settings, k: scale of img relative to the full image.
   * Returns { canvas, rects: [{ id, x, y, w, h, rot }], barH }.
   */
  function drawAll(img, layers, g, k) {
    k = k || 1;
    const W = img.width, H = img.height, LO = layout(W, H, layers, g, k);
    const c = PW.createCanvas(LO.outW, LO.outH), x = PW.ctx2d(c);
    if (g.barOn) { x.fillStyle = g.barColor; x.fillRect(0, LO.areas.bar.y, W, LO.barH); }
    x.drawImage(img, 0, LO.imgY, W, H);
    const rects = [];
    layers.forEach((L) => {
      const area = g.barOn && L.area === 'bar' ? LO.areas.bar : LO.areas.image;
      const M = measure(x, L, k, area.w), cen = centreOf(L, M, area, k);
      if (L.text.trim() && !L.hidden) {
        if (L.opacity >= 100) paintLayer(x, L, M, cen);
        else {
          const off = PW.createCanvas(c.width, c.height);
          paintLayer(PW.ctx2d(off), L, M, cen);
          x.save(); x.globalAlpha = L.opacity / 100; x.drawImage(off, 0, 0); x.restore();
        }
      }
      rects.push({ id: L.id, x: cen.x - M.bw / 2, y: cen.y - M.bh / 2, w: M.bw, h: Math.max(M.bh, M.lh), rot: L.rotation, cx: cen.x, cy: cen.y, area });
    });
    return { canvas: c, rects, barH: LO.barH };
  }

  /* ---------- layers ---------- */
  let nextId = 1;
  const LAYER = { text: 'Your text here', font: 'Instrument Sans', size: 64, weight: '700', italic: false, color: '#ffffff', opacity: 100, align: 'center', lineHeight: 1.2, spacing: 0, wrap: 0,
    outlineW: 0, outlineColor: '#000000', shadowOn: true, shadowColor: '#000000', shadowBlur: 12, shadowX: 0, shadowY: 3,
    boxOn: false, boxColor: '#000000', boxPad: 16, boxRadius: 8, boxOpacity: 70, rotation: 0, anchor: 'c', margin: 32, x: 0.5, y: 0.5, area: 'image' };
  const newLayer = (over) => Object.assign({}, LAYER, over || {}, { id: 'L' + nextId++ });
  const GLOBAL = { barOn: false, barPos: 'below', barColor: '#ffffff', barSize: 18, barFit: true };

  const STYLES = [
    { label: 'Clean', v: { color: '#ffffff', outlineW: 0, shadowOn: true, shadowColor: '#000000', shadowBlur: 12, shadowX: 0, shadowY: 3, boxOn: false, italic: false, font: 'Instrument Sans', weight: '700' } },
    { label: 'Bold outline', v: { color: '#ffffff', outlineW: 6, outlineColor: '#000000', shadowOn: false, boxOn: false, font: 'Anton', weight: '400' } },
    { label: 'Label', v: { color: '#ffffff', outlineW: 0, shadowOn: false, boxOn: true, boxColor: '#111111', boxOpacity: 80, boxPad: 18, boxRadius: 10, font: 'Instrument Sans', weight: '600' } },
    { label: 'Highlight', v: { color: '#111111', outlineW: 0, shadowOn: false, boxOn: true, boxColor: '#ffd84d', boxOpacity: 100, boxPad: 10, boxRadius: 2, font: 'Instrument Sans', weight: '700' } },
    { label: 'Elegant', v: { color: '#ffffff', outlineW: 0, shadowOn: true, shadowColor: '#000000', shadowBlur: 20, shadowX: 0, shadowY: 0, boxOn: false, font: 'Fraunces', weight: '400', italic: true } },
    { label: 'Handwritten', v: { color: '#ffffff', outlineW: 0, shadowOn: true, shadowBlur: 8, shadowY: 2, boxOn: false, font: 'Caveat', weight: '700', italic: false } },
  ];
  const WEIGHTS = [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']];

  PW.define('add-text', {
    drawAll, newLayer, LAYER, GLOBAL,
    mount(root) {
      const g = Object.assign({}, GLOBAL);
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:add-text', {}));
      const lastStyle = PW.store.get('opts:add-text', null);
      let layers = [], sel = null, src = null, prev = null, k = 1, display = null, rects = [];
      let listEl, layerHost, layerPanel = null, globalPanel, bar;
      const handles = new Map();
      const fontPromises = {};
      const ensureFonts = () => Promise.all(layers.map((L) => { const key = (L.italic ? 'i' : '') + L.weight + L.font; return fontPromises[key] || (fontPromises[key] = PW.fontsReady(fontCss(L, 48))); }));
      const saveStyle = PW.debounce(() => {
        const L = selected(); if (!L) return;
        const o = {}; ['font', 'weight', 'italic', 'color', 'outlineW', 'outlineColor', 'shadowOn', 'shadowColor', 'shadowBlur', 'shadowX', 'shadowY', 'boxOn', 'boxColor', 'boxOpacity', 'align', 'lineHeight'].forEach((key) => { o[key] = L[key]; });
        PW.store.set('opts:add-text', o); PW.store.set('export:add-text', { format: ex.format, quality: ex.quality });
      }, 500);

      const sh = PW.shell(root, {
        title: 'Drop a photo to add text',
        hint: 'Add as many text layers as you like, or a caption bar above or below.',
        onReady,
        async onLoad(items) { await setSource(items[0]); },
      });

      const selected = () => layers.find((L) => L.id === sel) || null;
      function defaultSize() { return src ? Math.max(12, Math.round(Math.min(src.width, src.height) * 0.08)) : 64; }

      async function setSource(s) {
        src = s;
        const f = PW.fit(s.width, s.height, 1400, 1400);
        prev = f.scale < 1 ? PW.cloneCanvas(s.canvas, f.width, f.height) : s.canvas;
        k = prev.width / s.width;
        display = null;
        if (!layers.length) {
          const m = Math.round(Math.min(s.width, s.height) * 0.04);
          const L = newLayer(Object.assign({}, lastStyle || {}, { size: defaultSize(), margin: m, anchor: 'b', boxPad: Math.round(defaultSize() * 0.3), shadowBlur: Math.round(defaultSize() * 0.18), shadowY: Math.max(1, Math.round(defaultSize() * 0.04)) }));
          layers.push(L); sel = L.id;
        }
        refreshAll();
        await render();
      }

      function onReady() {
        listEl = h('div', { class: 'at-list' });
        layerHost = h('div', { class: 'at-layer' });
        const add = h('div', { class: 'at-add' },
          h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => addLayer() }, PW.icon('plus', 15), 'Add text'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Duplicate the selected layer', onClick: () => duplicate(sel) }, PW.icon('copy', 15), 'Duplicate'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Delete the selected layer', onClick: () => remove(sel) }, PW.icon('trash-2', 15), 'Delete'));
        globalPanel = PW.ui.panel([
          { type: 'section', label: 'Caption bar' },
          { type: 'toggle', key: 'barOn', label: 'Add a caption bar', hint: 'A solid strip above or below the photo for your text.' },
          { type: 'seg', key: 'barPos', when: (s) => s.barOn, options: [['above', 'Above', 'panel-top'], ['below', 'Below', 'panel-bottom']] },
          { type: 'color', key: 'barColor', label: 'Bar colour', when: (s) => s.barOn, swatches: ['#ffffff', '#111111', '#f6f2eb', '#1f6b5c', '#e0552e'] },
          { type: 'toggle', key: 'barFit', label: 'Fit bar height to its text', when: (s) => s.barOn },
          { type: 'slider', key: 'barSize', label: 'Bar height', min: 5, max: 60, unit: '%', reset: 18, when: (s) => s.barOn && (!s.barFit || !layers.some((L) => L.area === 'bar')), hint: 'Share of the photo height.' },
        ], g, (key) => {
          if (key === 'barOn' && g.barOn) {
            const L = selected();
            if (L && !layers.some((x) => x.area === 'bar')) { L.area = 'bar'; L.anchor = L.align === 'left' ? 'l' : L.align === 'right' ? 'r' : 'c'; if (/^#f|^#e/i.test(g.barColor) && L.color.toLowerCase() === '#ffffff') { L.color = '#111111'; L.shadowOn = false; } buildLayerPanel(); }
          }
          globalPanel.refresh(); if (layerPanel) layerPanel.refresh(); renderList(); render();
        });
        sh.panelBody.append(h('div', { class: 'panel-section' }, h('span', null, 'Layers'), h('span', { class: 'aside' }, 'drag on the image to move')), listEl, add, layerHost, globalPanel);
        bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], format: 'png',
          getCanvas: async () => { await ensureFonts(); return drawAll(src.canvas, layers, g, 1).canvas; },
          filename: () => (src ? src.base : 'image') + '-text', onChange: saveStyle });
        sh.footer.appendChild(bar);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', () => { drag = null; });
      }

      function layerSchema() {
        const fonts = PW.FONTS.map(([v, l]) => [v, l]);
        const maxSize = () => Math.max(200, Math.round((src ? Math.max(src.width, src.height) : 1000) * 0.4));
        return [
          { type: 'textarea', key: 'text', label: 'Text', rows: 3, placeholder: 'Type here. Press Enter for a new line.' },
          { type: 'chips', key: '__style', label: 'Quick styles', options: STYLES.map((s) => ({ label: s.label, value: s.label })), apply: (o, L) => {
            const st = STYLES.find((s) => s.label === o.value), sz = L.size;
            Object.assign(L, st.v, { __style: st.label });
            if ('shadowBlur' in st.v) L.shadowBlur = Math.round(st.v.shadowBlur * sz / 64);
            if ('shadowY' in st.v) L.shadowY = Math.round(st.v.shadowY * sz / 64);
            if ('outlineW' in st.v) L.outlineW = Math.round(st.v.outlineW * sz / 64);
            if ('boxPad' in st.v) L.boxPad = Math.round(st.v.boxPad * sz / 64);
            if ('boxRadius' in st.v) L.boxRadius = Math.round(st.v.boxRadius * sz / 64);
          } },
          { type: 'section', label: 'Font' },
          { type: 'select', key: 'font', label: 'Family', options: fonts },
          { type: 'row', items: [{ type: 'select', key: 'weight', label: 'Weight', options: WEIGHTS }, { type: 'number', key: 'size', label: 'Size', min: 4, max: 4000, unit: 'px' }] },
          { type: 'slider', key: 'size', label: 'Size', min: 4, max: maxSize(), unit: ' px' },
          { type: 'toggle', key: 'italic', label: 'Italic' },
          { type: 'row', items: [{ type: 'color', key: 'color', label: 'Colour', swatches: ['#ffffff', '#111111', '#ffd84d', '#e0552e', '#2f6fa8'] }, { type: 'slider', key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 100 }] },
          { type: 'seg', key: 'align', label: 'Alignment', iconOnly: true, options: [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']] },
          { type: 'row', items: [
            { type: 'slider', key: 'lineHeight', label: 'Line height', min: 0.7, max: 2.5, step: 0.05, reset: 1.2, fmt: (v) => v.toFixed(2) + '×' },
            { type: 'slider', key: 'spacing', label: 'Letter spacing', min: -20, max: 80, unit: ' px', reset: 0 },
          ] },
          { type: 'slider', key: 'wrap', label: 'Wrap width', min: 0, max: 100, unit: '%', reset: 0, fmt: (v) => (v ? v + '%' : 'Off'), hint: 'Breaks long lines at this share of the width.' },
          { type: 'section', label: 'Position' },
          { type: 'custom', render: (L, set) => gridControl(L, set), sync: (el, L) => el._grid(L) },
          { type: 'slider', key: 'margin', label: 'Margin from the edge', min: 0, max: 400, unit: ' px', reset: 32, when: (L) => L.anchor !== 'free' },
          { type: 'seg', key: 'area', label: 'Place in', when: () => g.barOn, options: [['image', 'Photo'], ['bar', 'Caption bar']] },
          { type: 'slider', key: 'rotation', label: 'Rotation', min: -180, max: 180, unit: '°', reset: 0 },
          { type: 'section', label: 'Outline' },
          { type: 'row', items: [{ type: 'slider', key: 'outlineW', label: 'Width', min: 0, max: 40, unit: ' px', reset: 0 }, { type: 'color', key: 'outlineColor', label: 'Colour', swatches: ['#000000', '#ffffff'] }] },
          { type: 'section', label: 'Shadow' },
          { type: 'toggle', key: 'shadowOn', label: 'Drop shadow' },
          { type: 'color', key: 'shadowColor', label: 'Shadow colour', when: (L) => L.shadowOn, swatches: ['#000000', '#1f2a44', '#ffffff', '#e0552e'] },
          { type: 'slider', key: 'shadowBlur', label: 'Blur', min: 0, max: 80, unit: ' px', reset: 12, when: (L) => L.shadowOn },
          { type: 'row', when: (L) => L.shadowOn, items: [{ type: 'slider', key: 'shadowX', label: 'Offset X', min: -60, max: 60, unit: ' px', reset: 0 }, { type: 'slider', key: 'shadowY', label: 'Offset Y', min: -60, max: 60, unit: ' px', reset: 3 }] },
          { type: 'section', label: 'Background box' },
          { type: 'toggle', key: 'boxOn', label: 'Box behind the text' },
          { type: 'row', when: (L) => L.boxOn, items: [{ type: 'color', key: 'boxColor', label: 'Box colour', swatches: ['#000000', '#ffffff', '#ffd84d', '#e0552e'] }, { type: 'slider', key: 'boxOpacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 70 }] },
          { type: 'row', when: (L) => L.boxOn, items: [{ type: 'slider', key: 'boxPad', label: 'Padding', min: 0, max: 200, unit: ' px', reset: 16 }, { type: 'slider', key: 'boxRadius', label: 'Corners', min: 0, max: 200, unit: ' px', reset: 8 }] },
        ];
      }
      function gridControl(L, set) {
        const btns = Object.keys(ANCHORS).map((a) => {
          const b = h('button', { type: 'button', class: 'at-cell', title: 'Place at ' + a, 'aria-label': 'Place ' + ({ tl: 'top left', t: 'top', tr: 'top right', l: 'left', c: 'centre', r: 'right', bl: 'bottom left', b: 'bottom', br: 'bottom right' })[a] }, h('span'));
          b.addEventListener('click', () => set('anchor', a)); b._a = a; return b;
        });
        const freeNote = h('span', { class: 'tiny at-free' });
        const el = h('div', { class: 'field' }, h('div', { class: 'at-grid-wrap' }, h('div', { class: 'at-grid', role: 'group', 'aria-label': 'Position' }, btns), freeNote));
        el._grid = (st) => { btns.forEach((b) => b.classList.toggle('on', st.anchor === b._a)); freeNote.textContent = st.anchor === 'free' ? 'Placed by hand. Pick a spot to snap it back.' : 'Or drag the text on the image.'; };
        el._grid(L);
        return el;
      }
      function buildLayerPanel() {
        PW.clear(layerHost);
        const L = selected(); if (!L) { layerHost.appendChild(h('p', { class: 'panel-note' }, 'Add a text layer to get started.')); return; }
        layerPanel = PW.ui.panel(layerSchema(), L, (key) => {
          if (key !== '__style') L.__style = null;
          if (key === 'area' || key === 'text') renderList();
          saveStyle(); render();
        });
        layerHost.appendChild(layerPanel);
      }
      function renderList() {
        if (!listEl) return;
        PW.clear(listEl);
        layers.forEach((L, i) => {
          const name = L.text.trim().split('\n')[0] || 'Empty text';
          const row = h('button', { type: 'button', class: 'at-row' + (L.id === sel ? ' on' : ''), onClick: () => select(L.id) },
            PW.icon('type', 15), h('span', { class: 'at-name' }, name), h('span', { class: 'tiny at-meta' }, (g.barOn && L.area === 'bar' ? 'bar · ' : '') + (i + 1)));
          listEl.appendChild(row);
        });
      }
      function refreshAll() { renderList(); buildLayerPanel(); if (globalPanel) globalPanel.refresh(); }
      function select(id) { sel = id; refreshAll(); paintHandles(); }
      function addLayer(over) {
        const base = selected();
        const sz = defaultSize();
        const L = newLayer(Object.assign({}, base ? { font: base.font, weight: base.weight, color: base.color, outlineW: base.outlineW, outlineColor: base.outlineColor, shadowOn: base.shadowOn, shadowBlur: base.shadowBlur, shadowY: base.shadowY } : {},
          { text: 'New text', size: base ? base.size : sz, anchor: 'free', x: 0.5, y: PW.clamp(0.3 + (layers.length % 5) * 0.1, 0.1, 0.9), margin: Math.round(sz * 0.5) }, over || {}));
        layers.push(L); sel = L.id; refreshAll(); render();
        return L;
      }
      function duplicate(id) {
        const L = layers.find((x) => x.id === id); if (!L) return null;
        const c = Object.assign({}, L, { id: 'L' + nextId++ });
        if (c.anchor === 'free') { c.x = PW.clamp(c.x + 0.03, 0, 1); c.y = PW.clamp(c.y + 0.03, 0, 1); }
        else { const r = rects.find((x) => x.id === L.id); if (r && display) { c.anchor = 'free'; c.x = PW.clamp((r.cx - r.area.x) / r.area.w + 0.03, 0, 1); c.y = PW.clamp((r.cy - r.area.y) / r.area.h + 0.03, 0, 1); } }
        layers.splice(layers.indexOf(L) + 1, 0, c); sel = c.id; refreshAll(); render();
        return c;
      }
      function remove(id) {
        const i = layers.findIndex((x) => x.id === id); if (i < 0) return;
        layers.splice(i, 1); sel = layers.length ? layers[Math.min(i, layers.length - 1)].id : null; refreshAll(); render();
      }

      /* ----- dragging on the stage ----- */
      let drag = null;
      function paintHandles() {
        if (!sh.stage || !display) return;
        const W = display.width, H = display.height, seen = new Set();
        rects.forEach((r) => {
          seen.add(r.id);
          let el = handles.get(r.id);
          if (!el) {
            el = h('div', { class: 'at-handle', tabindex: '0', role: 'button', 'aria-label': 'Text layer. Drag to move, arrow keys to nudge.' });
            el.addEventListener('pointerdown', (e) => startDrag(e, r.id));
            el.addEventListener('keydown', (e) => keyMove(e, r.id));
            handles.set(r.id, el); sh.stage.overlay.appendChild(el);
          }
          el.classList.toggle('on', r.id === sel);
          Object.assign(el.style, { left: (r.x / W) * 100 + '%', top: (r.y / H) * 100 + '%', width: (r.w / W) * 100 + '%', height: (r.h / H) * 100 + '%', transform: r.rot ? 'rotate(' + r.rot + 'deg)' : '' });
        });
        handles.forEach((el, id) => { if (!seen.has(id)) { el.remove(); handles.delete(id); } });
      }
      function toFree(L) {
        if (L.anchor === 'free') return;
        const r = rects.find((x) => x.id === L.id); if (!r) return;
        L.anchor = 'free'; L.x = (r.cx - r.area.x) / r.area.w; L.y = (r.cy - r.area.y) / r.area.h;
      }
      function startDrag(e, id) {
        const L = layers.find((x) => x.id === id); if (!L) return;
        e.preventDefault();
        if (sel !== id) select(id);
        const r = rects.find((x) => x.id === id);
        toFree(L);
        drag = { L, p: sh.stage.toImage(e), x: L.x, y: L.y, area: r ? r.area : { w: prev.width, h: prev.height } };
      }
      function onMove(e) {
        if (!drag) return;
        const p = sh.stage.toImage(e);
        drag.L.x = PW.clamp(drag.x + (p.x - drag.p.x) / drag.area.w, -0.2, 1.2);
        drag.L.y = PW.clamp(drag.y + (p.y - drag.p.y) / Math.max(1, drag.area.h), -0.2, 1.2);
        if (layerPanel) layerPanel.refresh();
        render();
      }
      function keyMove(e, id) {
        const L = layers.find((x) => x.id === id); if (!L) return;
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (d) { e.preventDefault(); toFree(L); const s = e.shiftKey ? 0.05 : 0.005; L.x += d[0] * s; L.y += d[1] * s; if (layerPanel) layerPanel.refresh(); render(); }
        else if (e.key === 'Delete') { e.preventDefault(); remove(id); }
      }

      let busy = false, again = false;
      async function render() {
        if (!src || !sh.stage) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
          await ensureFonts();
          const r = drawAll(prev, layers, g, k);
          rects = r.rects;
          if (!display || display.width !== r.canvas.width || display.height !== r.canvas.height) { display = r.canvas; sh.stage.show(display); }
          else { const x = PW.ctx2d(display); x.clearRect(0, 0, display.width, display.height); x.drawImage(r.canvas, 0, 0); }
          sh.stage.caption(src.name + ' · ' + src.width + ' × ' + (src.height + Math.round(r.barH / k)) + ' · ' + layers.length + (layers.length === 1 ? ' layer' : ' layers'));
          paintHandles();
          if (bar) bar.estimate();
        } catch (e) { console.error(e); PW.toast(e.message || String(e), 'error'); }
        busy = false;
        if (again) { again = false; await PW.nextFrame(); await render(); }
      }

      return { load: sh.load, get layers() { return layers; }, get selected() { return sel; }, global: g, addLayer, duplicate, remove, select, render, get exportBar() { return bar; }, get canvas() { return display; } };
    },

    selfTest(t) {
      const def = this;
      return (async () => {
        const base = PW.createCanvas(400, 300); { const x = PW.ctx2d(base); x.fillStyle = '#204060'; x.fillRect(0, 0, 400, 300); }
        const red = (over) => newLayer(Object.assign({ text: 'HELLO', color: '#ff0000', size: 60, shadowOn: false, anchor: 'c' }, over));
        const count = (c, x0, y0, w, hh, test) => { const d = PW.ctx2d(c, true).getImageData(x0, y0, w, hh).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2], d[i + 3])) n++; return n; };
        const isRed = (r, g2, b) => r > 200 && g2 < 60 && b < 60;

        const centre = drawAll(base, [red()], GLOBAL, 1).canvas;
        const nCentre = count(centre, 100, 100, 200, 100, isRed);
        const tl = drawAll(base, [red({ anchor: 'tl', margin: 20 })], GLOBAL, 1).canvas;
        const nTL = count(tl, 0, 0, 200, 110, isRed), nTLout = count(tl, 0, 0, 18, 300, isRed);
        const barOut = drawAll(base, [red({ area: 'bar', color: '#000000' })], Object.assign({}, GLOBAL, { barOn: true, barPos: 'below', barColor: '#ffffff', barFit: false, barSize: 25 }), 1);
        const barPx = PW.ctx2d(barOut.canvas, true).getImageData(2, 300 + 5, 1, 1).data;
        const rot0 = drawAll(base, [red()], GLOBAL, 1).canvas, rot45 = drawAll(base, [red({ rotation: 45 })], GLOBAL, 1).canvas;
        const boxed = drawAll(base, [red({ boxOn: true, boxColor: '#ffff00', boxOpacity: 100, boxPad: 20, boxRadius: 0 })], GLOBAL, 1);
        const br = boxed.rects[0], bpx = PW.ctx2d(boxed.canvas, true).getImageData(Math.round(br.x + 5), Math.round(br.y + 5), 1, 1).data;
        const halfR = drawAll(base, [red({ opacity: 50, boxOn: true, boxColor: '#ff0000', boxOpacity: 100, boxPad: 20, boxRadius: 0 })], GLOBAL, 1);
        const hr = halfR.rects[0], hp = PW.ctx2d(halfR.canvas, true).getImageData(Math.round(hr.x + 5), Math.round(hr.y + 5), 1, 1).data;
        const outl = drawAll(base, [red({ outlineW: 6, outlineColor: '#00ff00' })], GLOBAL, 1).canvas;
        const nGreen = count(outl, 0, 0, 400, 300, (r, g2, b) => g2 > 200 && r < 80);
        const spaced = drawAll(base, [red({ spacing: 20 })], GLOBAL, 1).rects[0].w, tight = drawAll(base, [red()], GLOBAL, 1).rects[0].w;
        const twoLine = drawAll(base, [red({ text: 'ONE\nTWO' })], GLOBAL, 1).rects[0].h;

        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host, {});
        await api.load(null, t.small('photo.jpg', 600));
        await t.sleep(30);
        const n0 = api.layers.length, a = api.addLayer({ text: 'Second' }), n1 = api.layers.length;
        const dup = api.duplicate(a.id), n2 = api.layers.length;
        api.remove(dup.id); const n3 = api.layers.length;
        api.global.barOn = true; api.layers[0].area = 'bar';
        const blob = await api.exportBar.makeBlob();
        const img = blob ? await PW.loadImageElement(blob) : null;
        host.remove();
        return [
          { name: 'centred text paints in its colour', ok: nCentre > 300, info: nCentre + ' px' },
          { name: 'top-left grid spot respects the margin', ok: nTL > 300 && nTLout === 0, info: nTL + ' in corner, ' + nTLout + ' inside the margin' },
          { name: 'caption bar adds its height and colour', ok: barOut.canvas.height === 300 + barOut.barH && barOut.barH === 75 && barPx[0] === 255 && barPx[2] === 255, info: barOut.canvas.width + 'x' + barOut.canvas.height },
          { name: 'rotation changes the result', ok: t.diff(rot0, rot45) > 0.005 },
          { name: 'background box fills behind the text', ok: bpx[0] > 250 && bpx[1] > 250 && bpx[2] < 10, info: Array.from(bpx).join(',') },
          { name: 'opacity 50% blends with the photo', ok: hp[0] > 120 && hp[0] < 170, info: Array.from(hp).join(',') },
          { name: 'outline is drawn', ok: nGreen > 100, info: nGreen + ' px' },
          { name: 'letter spacing widens the text', ok: spaced > tight + 60, info: Math.round(tight) + ' -> ' + Math.round(spaced) },
          { name: 'new line makes a second line', ok: Math.abs(twoLine - 2 * 60 * 1.2) < 1 },
          { name: 'layers can be added, duplicated and deleted', ok: n0 === 1 && n1 === 2 && n2 === 3 && n3 === 2, info: [n0, n1, n2, n3].join(' -> ') },
          { name: 'export includes the caption bar at full size', ok: !!img && img.width === t.small('photo.jpg', 600).width && img.height > t.small('photo.jpg', 600).height, info: img ? img.width + 'x' + img.height : 'no file' },
        ];
      })();
    },
  });

  PW.addStyle('add-text', `
    .at-list { display: grid; gap: 4px; margin-bottom: 8px; }
    .at-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
    .at-row:hover { border-color: var(--line-2); }
    .at-row.on { border-color: var(--persimmon); background: var(--persimmon-soft); }
    .at-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .at-meta { color: var(--muted); }
    .at-add { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .at-grid-wrap { display: flex; align-items: center; gap: 12px; }
    .at-grid { display: grid; grid-template-columns: repeat(3, 30px); gap: 4px; padding: 6px; border-radius: var(--r-sm); background: var(--surface-2); border: 1px solid var(--line); }
    .at-cell { width: 30px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 5px; background: transparent; cursor: pointer; }
    .at-cell span { width: 8px; height: 8px; border-radius: 50%; background: var(--faint); transition: transform .15s var(--ease); }
    .at-cell:hover span { background: var(--ink-2); }
    .at-cell.on { background: var(--surface); box-shadow: var(--sh-1); }
    .at-cell.on span { background: var(--persimmon); transform: scale(1.3); }
    .at-free { color: var(--muted); max-width: 150px; }
    .at-handle { position: absolute; border: 1.5px dashed transparent; border-radius: 4px; cursor: move; touch-action: none; outline: none; transform-origin: 50% 50%; }
    .at-handle:hover, .at-handle:focus-visible { border-color: rgba(255, 255, 255, .85); box-shadow: 0 0 0 1px rgba(0, 0, 0, .35); }
    .at-handle.on { border-color: var(--persimmon); box-shadow: 0 0 0 1px rgba(255, 255, 255, .6); }
  `);
})(window.PW);
