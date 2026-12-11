/* Image Combiner: join images side by side, stacked or in a grid.
 * Size matching, alignment, spacing, padding, background, rounded corners, borders,
 * drag to reorder and a maximum output size. Preview is drawn small; export is full size. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------- shared multi-image shell (strip + panel + stage + export) ---------- */
  function multiShell(root, cfg) {
    const id = cfg.id;
    const saved = PW.store.get('opts:' + id, {});
    const opts = Object.assign({}, cfg.defaults);
    for (const k in saved) if (k in cfg.defaults && typeof saved[k] === typeof cfg.defaults[k]) opts[k] = saved[k];
    const ex = Object.assign({ format: cfg.format || 'png', quality: 90 }, PW.store.get('export:' + id, {}));
    const save = PW.debounce(() => {
      const o = {}; for (const k in cfg.defaults) o[k] = opts[k];
      PW.store.set('opts:' + id, o); PW.store.set('export:' + id, { format: ex.format, quality: ex.quality });
    }, 400);
    const api = { opts, ex, render: null, panel: null, bar: null, stage: null, last: null };
    let errBox, strip, token = 0;
    const sh = PW.shell(root, {
      multiple: true, title: cfg.title, hint: cfg.hint, icon: cfg.icon,
      onReady(s) {
        api.stage = s.stage;
        strip = PW.ui.fileStrip({ reorder: true,
          onAdd: (f) => s.load(f),
          onRemove: (i) => { s.items.splice(i, 1); if (!s.items.length) { s.ws.reset.click(); return; } changed(); },
          onReorder: (a, b) => { const [m] = s.items.splice(a, 1); s.items.splice(b, 0, m); changed(); } });
        s.main.insertBefore(strip, s.stage);
        s.main.insertBefore(h('p', { class: 'tiny ms-tip' }, cfg.tip || 'Drag the thumbnails to change the order.'), s.stage);
        api.panel = PW.ui.panel(cfg.controls, opts, (k) => { if (cfg.onOption) cfg.onOption(api, k); api.render(); save(); });
        s.panelBody.appendChild(api.panel);
        errBox = h('div'); s.panelBody.appendChild(errBox);
        api.bar = PW.ui.exportBar(Object.assign({ state: ex, formats: cfg.formats,
          getCanvas: async () => { try { return await cfg.output(s.items, opts, api); } catch (e) { PW.toast(e.message, 'error'); return null; } },
          filename: () => cfg.filename(s.items),
          onChange: () => { save(); if (cfg.onExport) cfg.onExport(api); } }, cfg.exportOpts || {}));
        s.footer.appendChild(api.bar);
        if (cfg.setup) cfg.setup(api);
      },
      async onLoad() { changed(); },
    });
    function changed() { strip.render(sh.items, -1); api.render(); }
    api.sh = sh;
    api.load = sh.load;
    api.items = () => sh.items;
    api.render = PW.rafThrottle(async () => {
      if (!sh.items.length || !api.stage) return;
      const my = ++token;
      api.stage.busy(true);
      try {
        const out = await cfg.preview(sh.items, opts, api);
        if (my !== token) return;
        api.last = out; PW.clear(errBox);
        api.stage.show(out);
        api.stage.caption(cfg.caption(sh.items, opts, out, api));
        api.bar.estimate();
        if (cfg.afterRender) cfg.afterRender(api, out);
      } catch (e) {
        PW.clear(errBox).appendChild(PW.ui.error(e.message || String(e)));
      } finally { api.stage.busy(false); }
    });
    return api;
  }

  /** Smaller copy of a source for fast previews (cached on the source). */
  function previewOf(src) {
    if (!src.__prev) {
      const f = PW.fit(src.width, src.height, 1600, 1600);
      src.__prev = f.scale < 1 ? PW.cloneCanvas(src.canvas, f.width, f.height) : src.canvas;
    }
    return src.__prev;
  }

  /* ---------- layout ---------- */
  const ALIGN = { start: 0, center: 0.5, end: 1 };

  /** sizes: [{w,h}] -> { W, H, rects:[{x,y,w,h}] } in output pixels (before the max-size cap). */
  function layout(sizes, o) {
    const n = sizes.length, gap = Math.max(0, +o.spacing || 0), pad = Math.max(0, +o.padding || 0), a = ALIGN[o.align] ?? 0.5;
    let dims;
    if (o.match === 'original') dims = sizes.map((s) => ({ w: s.w, h: s.h }));
    else {
      const key = o.layout === 'row' ? 'h' : 'w';
      const vals = sizes.map((s) => s[key]);
      const target = o.match === 'smallest' ? Math.min(...vals) : o.match === 'largest' ? Math.max(...vals) : vals[0];
      dims = sizes.map((s) => {
        const k = target / s[key];
        return key === 'h' ? { w: Math.max(1, Math.round(s.w * k)), h: target } : { w: target, h: Math.max(1, Math.round(s.h * k)) };
      });
    }
    if (o.layout === 'grid' && o.cellCrop) {
      // Equal cells shaped like the first image; every image is cropped to fill its cell.
      const cw = o.match === 'original' ? sizes[0].w : dims[0].w, ch = Math.max(1, Math.round(cw * sizes[0].h / sizes[0].w));
      dims = sizes.map(() => ({ w: cw, h: ch }));
    }
    const rects = [];
    let W, H;
    if (o.layout === 'row') {
      const maxH = Math.max(...dims.map((d) => d.h));
      let x = pad;
      dims.forEach((d) => { rects.push({ x, y: pad + Math.round((maxH - d.h) * a), w: d.w, h: d.h }); x += d.w + gap; });
      W = x - gap + pad; H = maxH + pad * 2;
    } else if (o.layout === 'column') {
      const maxW = Math.max(...dims.map((d) => d.w));
      let y = pad;
      dims.forEach((d) => { rects.push({ x: pad + Math.round((maxW - d.w) * a), y, w: d.w, h: d.h }); y += d.h + gap; });
      W = maxW + pad * 2; H = y - gap + pad;
    } else {
      const cols = Math.max(1, Math.min(n, Math.round(o.columns) || 2)), rows = Math.ceil(n / cols);
      const colW = new Array(cols).fill(0), rowH = new Array(rows).fill(0);
      dims.forEach((d, i) => { const c = i % cols, r = Math.floor(i / cols); colW[c] = Math.max(colW[c], d.w); rowH[r] = Math.max(rowH[r], d.h); });
      const colX = [], rowY = [];
      let x = pad; colW.forEach((w) => { colX.push(x); x += w + gap; });
      let y = pad; rowH.forEach((hh) => { rowY.push(y); y += hh + gap; });
      dims.forEach((d, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        rects.push({ x: colX[c] + Math.round((colW[c] - d.w) * a), y: rowY[r] + Math.round((rowH[r] - d.h) * a), w: d.w, h: d.h });
      });
      W = x - gap + pad; H = y - gap + pad;
    }
    return { W: Math.max(1, W), H: Math.max(1, H), rects };
  }

  /** Scale applied to the whole output so its longest side fits the maximum. */
  function capScale(L, o) { const m = +o.maxSize || 0; return m && Math.max(L.W, L.H) > m ? m / Math.max(L.W, L.H) : 1; }

  /** Draw at scale s (1 = full layout size). */
  function draw(items, o, s, fast) {
    const L = layout(items.map((it) => ({ w: it.width, h: it.height })), o);
    const c = PW.createCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s))), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.setTransform(c.width / L.W, 0, 0, c.height / L.H, 0, 0);
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, L.W, L.H); }
    const rad = Math.max(0, +o.radius || 0), bw = o.border ? Math.max(0, +o.borderWidth || 0) : 0;
    items.forEach((src, i) => {
      const r = L.rects[i];
      let img = src.canvas;
      if (fast) { const p = previewOf(src); if (p.width >= r.w * s) img = p; }
      x.save();
      if (rad > 0) { PW.roundRect(x, r.x, r.y, r.w, r.h, rad); x.clip(); }
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      if (o.layout === 'grid' && o.cellCrop) {
        const k = Math.max(r.w / sw, r.h / sh);
        sw = r.w / k; sh = r.h / k; sx = (img.width - sw) / 2; sy = (img.height - sh) / 2;
      }
      x.drawImage(img, sx, sy, sw, sh, r.x, r.y, r.w, r.h);
      x.restore();
      if (bw > 0) {
        x.save();
        x.strokeStyle = o.borderColor; x.lineWidth = bw;
        const in2 = bw / 2;
        PW.roundRect(x, r.x + in2, r.y + in2, Math.max(0, r.w - bw), Math.max(0, r.h - bw), Math.max(0, rad - in2));
        x.stroke();
        x.restore();
      }
    });
    return c;
  }

  function sizeOf(items, o) {
    const L = layout(items.map((it) => ({ w: it.width, h: it.height })), o), k = capScale(L, o);
    return { w: Math.max(1, Math.round(L.W * k)), h: Math.max(1, Math.round(L.H * k)), L };
  }

  const DEFAULTS = { layout: 'row', columns: 2, cellCrop: false, align: 'center', match: 'smallest', spacing: 16, padding: 0, bgMode: 'color', bg: '#ffffff',
    radius: 0, border: false, borderWidth: 4, borderColor: '#1f1c18', maxSize: 0 };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['photo.jpg', 'portrait.jpg', 'photo2.jpg'],
    layout, draw, sizeOf,
    mount(root) {
      return multiShell(root, {
        id: 'image-combine', title: 'Drop two or more images to combine',
        hint: 'Add as many as you like. Drag the thumbnails to reorder them.',
        icon: 'columns-2', defaults: DEFAULTS, formats: ['png', 'jpeg', 'webp', 'avif'],
        controls: [
          { type: 'seg', key: 'layout', label: 'Layout', options: [['row', 'Side by side', 'columns-2'], ['column', 'Stacked', 'rows-2'], ['grid', 'Grid', 'grid-2x2']] },
          { type: 'slider', key: 'columns', label: 'Columns', min: 1, max: 12, reset: 2, when: (s) => s.layout === 'grid' },
          { type: 'toggle', key: 'cellCrop', label: 'Equal cells', hint: 'Crop every image to the shape of the first one.', when: (s) => s.layout === 'grid' },
          { type: 'seg', key: 'align', label: 'Alignment', options: [['start', 'Start'], ['center', 'Centre'], ['end', 'End']] },
          { type: 'select', key: 'match', label: 'Match sizes', options: [['smallest', 'Match the smallest'], ['largest', 'Match the largest'], ['first', 'Match the first image'], ['original', 'Keep original sizes']],
            hint: 'Side by side shares a height. Stacked and grid share a width.' },
          { type: 'section', label: 'Spacing' },
          { type: 'row', items: [
            { type: 'slider', key: 'spacing', label: 'Between images', min: 0, max: 200, unit: ' px', reset: 16 },
            { type: 'slider', key: 'padding', label: 'Outer padding', min: 0, max: 300, unit: ' px', reset: 0 },
          ] },
          { type: 'section', label: 'Background' },
          { type: 'seg', key: 'bgMode', label: 'Fill', options: [['color', 'Colour'], ['transparent', 'Transparent']] },
          { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e9eef5', '#fde7dc'] },
          { type: 'section', label: 'Image style' },
          { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 200, unit: ' px', reset: 0 },
          { type: 'toggle', key: 'border', label: 'Border around each image' },
          { type: 'row', when: (s) => s.border, items: [
            { type: 'slider', key: 'borderWidth', label: 'Border width', min: 1, max: 60, unit: ' px', reset: 4 },
            { type: 'color', key: 'borderColor', label: 'Border colour' },
          ] },
          { type: 'section', label: 'Output' },
          { type: 'select', key: 'maxSize', label: 'Maximum size', options: [[0, 'No limit'], [8000, '8000 px'], [4096, '4096 px'], [2560, '2560 px'], [1920, '1920 px'], [1080, '1080 px']],
            hint: 'Scales the whole result down so its longest side fits.' },
        ],
        preview(items, o) {
          const z = sizeOf(items, o);
          const s = Math.min(capScale(z.L, o), 1600 / Math.max(z.L.W, z.L.H), 1);
          return draw(items, o, s, true);
        },
        output(items, o) { const z = sizeOf(items, o); return draw(items, o, capScale(z.L, o), false); },
        caption(items, o) { const z = sizeOf(items, o); return items.length + ' images · ' + z.w + ' × ' + z.h + ' px'; },
        filename: (items) => (items[0] ? items[0].base : 'image') + '-combined',
      });
    },
    selfTest(t) {
      const a = t.small('photo.jpg', 300), b = t.small('portrait.jpg', 300), c = t.small('photo2.jpg', 200);
      const items = [a, b, c];
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const row = draw(items, o({ layout: 'row', match: 'original', spacing: 10, padding: 0, align: 'start' }), 1);
      const rowW = a.width + b.width + c.width + 20;
      const matched = layout(items.map((s) => ({ w: s.width, h: s.height })), o({ layout: 'row', match: 'smallest' }));
      const minH = Math.min(a.height, b.height, c.height);
      const stack = draw(items, o({ layout: 'column', match: 'largest', spacing: 0, padding: 20 }), 1);
      const maxW = Math.max(a.width, b.width, c.width);
      const grid = layout(items.map((s) => ({ w: s.width, h: s.height })), o({ layout: 'grid', columns: 2, match: 'first', spacing: 5, padding: 0, align: 'start' }));
      const transp = draw(items, o({ layout: 'row', bgMode: 'transparent', spacing: 40, align: 'start', match: 'original' }), 1);
      const tp = PW.ctx2d(transp).getImageData(a.width + 20, 2, 1, 1).data;
      const capped = sizeOf(items, o({ layout: 'row', match: 'original', maxSize: 300 }));
      // first image copied without change at the top-left
      const crop = PW.createCanvas(a.width, a.height); PW.ctx2d(crop).drawImage(row, 0, 0);
      return [
        { name: 'side by side width = sum of widths + spacing', ok: row.width === rowW && row.height === Math.max(a.height, b.height, c.height), info: row.width + ' vs ' + rowW },
        { name: 'size matching gives one shared height', ok: matched.rects.every((r) => r.h === minH) },
        { name: 'stacked: same width plus padding', ok: stack.width === maxW + 40 && stack.height === Math.round(a.height * maxW / a.width) + Math.round(b.height * maxW / b.width) + Math.round(c.height * maxW / c.width) + 40, info: stack.width + 'x' + stack.height },
        { name: 'grid puts 3 images in 2 columns, 2 rows', ok: grid.rects[2].x === grid.rects[0].x && grid.rects[2].y > grid.rects[0].y && grid.rects[1].y === grid.rects[0].y },
        { name: 'equal cells are all the same size', ok: (() => { const g = layout(items.map((s) => ({ w: s.width, h: s.height })), o({ layout: 'grid', cellCrop: true })); return g.rects.every((r) => r.w === g.rects[0].w && r.h === g.rects[0].h) && g.rects[0].h === Math.round(g.rects[0].w * a.height / a.width); })() },
        { name: 'transparent background in the gap', ok: tp[3] === 0 },
        { name: 'maximum size caps the longest side', ok: Math.max(capped.w, capped.h) === 300 },
        { name: 'first image pixels unchanged', ok: t.diff(crop, a.canvas) < 0.01 },
      ];
    },
  };

  PW.addStyle('image-combine', '.ms-tip { margin: -4px 2px 0; color: var(--muted); }');
  PW.define('image-combine', def);
})(window.PW);
