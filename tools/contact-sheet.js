/* Contact Sheet: lay out many images in a labelled grid. Columns, thumbnail size, spacing,
 * fit or fill, captions (number, name, size), a title with the date, sorting, and output
 * as PNG, JPG or a paginated A4 or Letter PDF (pdf-lib). */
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
  const FONT = '"Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
  const PAGES = { a4: [595.28, 841.89], letter: [612, 792] };
  const SHAPES = { square: 1, '4:3': 4 / 3, '3:2': 3 / 2, '3:4': 3 / 4, '2:3': 2 / 3 };

  function sortItems(items, o) {
    const list = items.slice();
    if (o.sort === 'name' || o.sort === 'name-desc') {
      list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      if (o.sort === 'name-desc') list.reverse();
    }
    return list;
  }
  function captionLines(o) { return (o.showName || o.showIndex ? 1 : 0) + (o.showDims ? 1 : 0); }
  function dateText() { return new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }); }

  /** Sizes for one sheet or page, in layout units (px for images, pt for PDF pages). */
  function metrics(items, o, cellW) {
    const cs = Math.max(4, +o.captionSize || 12);
    const aspect = o.cellShape === 'auto' ? (items[0] ? items[0].width / items[0].height : 1) : SHAPES[o.cellShape] || 1;
    const lines = captionLines(o);
    const capH = lines ? Math.ceil(cs * 0.45 + lines * cs * 1.3) : 0;
    const imgH = Math.max(1, Math.round(cellW / aspect));
    const titleSize = Math.round(cs * 2);
    const hasTitle = !!String(o.title || '').trim(), hasDate = !!o.showDate;
    const headH = hasTitle || hasDate ? Math.ceil((hasTitle ? titleSize * 1.25 : 0) + (hasDate ? cs * 1.5 : 0) + Math.max(cs, +o.spacing || 0)) : 0;
    return { cs, aspect, capH, imgH, rowH: imgH + capH, titleSize, headH, hasTitle, hasDate };
  }

  /** Whole sheet as one image: returns { W, H, cellW, cols, rows, m }. */
  function sheetSize(items, o) {
    const cols = Math.max(1, Math.min(Math.round(+o.columns) || 4, Math.max(1, items.length)));
    const cellW = Math.max(16, Math.round(+o.thumb || 200)), gap = +o.spacing || 0, pad = +o.margin || 0;
    const m = metrics(items, o, cellW), rows = Math.ceil(items.length / cols);
    return { W: pad * 2 + cols * cellW + (cols - 1) * gap, H: pad * 2 + m.headH + rows * m.rowH + Math.max(0, rows - 1) * gap, cellW, cols, rows, m };
  }

  /** PDF pagination: cell width from the page width, rows that fit per page. */
  function pdfPlan(items, o) {
    let [pw, ph] = PAGES[o.page] || PAGES.a4;
    if (o.orient === 'landscape') [pw, ph] = [ph, pw];
    const cols = Math.max(1, Math.round(+o.columns) || 4), gap = +o.spacing || 0, pad = +o.margin || 0;
    const foot = Math.max(10, (+o.captionSize || 12) * 1.6);
    let cellW = Math.max(8, (pw - pad * 2 - (cols - 1) * gap) / cols);
    let m = metrics(items, o, cellW);
    const avail = ph - pad * 2 - m.headH - foot;
    if (m.rowH > avail) { // one row must fit: shrink the cells
      cellW = Math.max(8, (avail - m.capH) * m.aspect);
      m = metrics(items, o, cellW);
    }
    const perRow = cols, rowsPer = Math.max(1, Math.floor((avail + gap) / (m.rowH + gap)));
    const perPage = perRow * rowsPer, pages = Math.max(1, Math.ceil(items.length / perPage));
    return { pw, ph, cols, cellW, m, rowsPer, perPage, pages, foot };
  }

  function ellipsize(x, text, maxW) {
    if (x.measureText(text).width <= maxW) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (x.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1; }
    return text.slice(0, lo) + '…';
  }

  /** Draw cells [from, from+count) of the sorted list onto ctx (already scaled to layout units). */
  function drawCells(x, list, o, g, fast) {
    const { cellW, cols, m } = g, gap = +o.spacing || 0, pad = +o.margin || 0;
    if (m.hasTitle || m.hasDate) {
      x.textBaseline = 'top'; x.textAlign = 'left';
      let y = pad;
      if (m.hasTitle) {
        x.fillStyle = o.textColor; x.font = '650 ' + m.titleSize + 'px ' + FONT;
        x.fillText(ellipsize(x, String(o.title).trim(), g.W - pad * 2), pad, y); y += m.titleSize * 1.25;
      }
      if (m.hasDate) {
        x.globalAlpha = 0.7; x.fillStyle = o.textColor; x.font = '500 ' + m.cs + 'px ' + FONT;
        x.fillText(dateText() + ' · ' + g.total + ' image' + (g.total === 1 ? '' : 's'), pad, y); x.globalAlpha = 1;
      }
    }
    for (let i = 0; i < g.count; i++) {
      const src = list[g.from + i], c = i % cols, r = Math.floor(i / cols);
      const cx = pad + c * (cellW + gap), cy = pad + m.headH + r * (m.rowH + gap);
      let img = src.canvas;
      if (fast) { const p = previewOf(src); if (p.width >= cellW * g.s) img = p; }
      const iw = img.width, ih = img.height;
      x.save();
      x.beginPath(); x.rect(cx, cy, cellW, m.imgH); x.clip();
      if (o.fit === 'fit') {
        if (o.cellFill) { x.fillStyle = o.cellColor; x.fillRect(cx, cy, cellW, m.imgH); }
        const k = Math.min(cellW / iw, m.imgH / ih), dw = iw * k, dh = ih * k;
        x.drawImage(img, cx + (cellW - dw) / 2, cy + (m.imgH - dh) / 2, dw, dh);
      } else {
        const k = Math.max(cellW / iw, m.imgH / ih), sw = cellW / k, sh = m.imgH / k;
        x.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, cx, cy, cellW, m.imgH);
      }
      x.restore();
      // captions
      let ty = cy + m.imgH + m.cs * 0.45;
      x.textBaseline = 'top'; x.textAlign = 'left'; x.fillStyle = o.textColor;
      if (o.showName || o.showIndex) {
        x.font = '600 ' + m.cs + 'px ' + FONT;
        const label = (o.showIndex ? (g.from + i + 1) + (o.showName ? '  ' : '') : '') + (o.showName ? src.name : '');
        x.fillText(ellipsize(x, label, cellW), cx, ty); ty += m.cs * 1.3;
      }
      if (o.showDims) {
        x.globalAlpha = 0.7; x.font = '500 ' + m.cs + 'px ' + FONT;
        x.fillText(ellipsize(x, src.width + ' × ' + src.height, cellW), cx, ty); x.globalAlpha = 1;
      }
    }
  }

  async function fonts(o) { await PW.fontsReady('600 ' + Math.round(+o.captionSize || 12) + 'px "Instrument Sans"'); }

  /** The whole sheet as one canvas at scale s. */
  function drawSheet(items, o, s, fast) {
    const list = sortItems(items, o), z = sheetSize(list, o);
    const c = PW.createCanvas(Math.max(1, Math.round(z.W * s)), Math.max(1, Math.round(z.H * s))), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.setTransform(c.width / z.W, 0, 0, c.height / z.H, 0, 0);
    x.fillStyle = o.bg; x.fillRect(0, 0, z.W, z.H);
    drawCells(x, list, o, { cellW: z.cellW, cols: z.cols, m: z.m, from: 0, count: list.length, total: list.length, W: z.W, s }, fast);
    return c;
  }

  /** One PDF page as a canvas, `dpi` pixels per inch. */
  function drawPage(items, o, pageIndex, dpi, fast) {
    const list = sortItems(items, o), P = pdfPlan(list, o), f = dpi / 72;
    const c = PW.createCanvas(Math.round(P.pw * f), Math.round(P.ph * f)), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.setTransform(f, 0, 0, f, 0, 0);
    x.fillStyle = o.bg; x.fillRect(0, 0, P.pw, P.ph);
    const from = pageIndex * P.perPage, count = Math.min(P.perPage, list.length - from);
    drawCells(x, list, o, { cellW: P.cellW, cols: P.cols, m: P.m, from, count, total: list.length, W: P.pw, s: f }, fast);
    if (P.pages > 1) {
      x.globalAlpha = 0.6; x.fillStyle = o.textColor; x.font = '500 ' + Math.max(7, P.m.cs * 0.85) + 'px ' + FONT;
      x.textAlign = 'right'; x.textBaseline = 'bottom';
      x.fillText((pageIndex + 1) + ' / ' + P.pages, P.pw - (+o.margin || 0), P.ph - Math.max(6, (+o.margin || 0) / 2));
      x.globalAlpha = 1;
    }
    return { canvas: c, plan: P };
  }

  async function buildPdf(items, o, dpi) {
    const PDFLib = await PW.lib('pdflib');
    await fonts(o);
    const doc = await PDFLib.PDFDocument.create();
    doc.setTitle(String(o.title || '').trim() || 'Contact sheet'); doc.setCreator('Pocketnimbus');
    const P = pdfPlan(sortItems(items, o), o);
    for (let i = 0; i < P.pages; i++) {
      const { canvas } = drawPage(items, o, i, dpi || 200, false);
      const jpg = await PW.encode(canvas, 'jpeg', { quality: 0.9 });
      const img = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const page = doc.addPage([P.pw, P.ph]);
      page.drawImage(img, { x: 0, y: 0, width: P.pw, height: P.ph });
      await PW.nextFrame();
    }
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }

  const DEFAULTS = { columns: 4, thumb: 240, cellShape: 'square', fit: 'fit', cellFill: true, cellColor: '#f1ede6', spacing: 16, margin: 32,
    showIndex: true, showName: true, showDims: true, captionSize: 12, textColor: '#1f1c18', title: '', showDate: false, bg: '#ffffff',
    sort: 'manual', page: 'a4', orient: 'portrait' };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['photo.jpg', 'portrait.jpg', 'photo2.jpg', 'logo.png'],
    sortItems, sheetSize, pdfPlan, drawSheet, drawPage, buildPdf,
    mount(root) {
      return multiShell(root, {
        id: 'contact-sheet', title: 'Drop images for a contact sheet', icon: 'layout-grid',
        hint: 'Add as many as you like. You can sort them by name or drag them into order.',
        defaults: DEFAULTS, formats: ['png', 'jpeg', 'pdf'],
        controls: [
          { type: 'slider', key: 'columns', label: 'Columns', min: 1, max: 12, reset: 4 },
          { type: 'slider', key: 'thumb', label: 'Thumbnail width', min: 60, max: 600, step: 10, unit: ' px', reset: 240, hint: 'For PNG and JPG. PDF pages fit the columns to the page width.' },
          { type: 'select', key: 'cellShape', label: 'Cell shape', options: [['square', 'Square'], ['4:3', '4:3 landscape'], ['3:2', '3:2 landscape'], ['3:4', '3:4 portrait'], ['2:3', '2:3 portrait'], ['auto', 'Like the first image']] },
          { type: 'seg', key: 'fit', label: 'Thumbnails', options: [['fit', 'Fit whole image'], ['fill', 'Fill the cell']] },
          { type: 'toggle', key: 'cellFill', label: 'Shade empty cell space', when: (s) => s.fit === 'fit' },
          { type: 'color', key: 'cellColor', label: 'Cell colour', when: (s) => s.fit === 'fit' && s.cellFill, swatches: ['#f1ede6', '#e9e9e9', '#1f1c18', '#ffffff'] },
          { type: 'row', items: [
            { type: 'slider', key: 'spacing', label: 'Spacing', min: 0, max: 80, unit: ' px', reset: 16 },
            { type: 'slider', key: 'margin', label: 'Margin', min: 0, max: 200, unit: ' px', reset: 32 },
          ] },
          { type: 'color', key: 'bg', label: 'Background', swatches: ['#ffffff', '#f6f2eb', '#1f1c18', '#000000'] },
          { type: 'select', key: 'sort', label: 'Order', options: [['manual', 'As arranged'], ['name', 'By name, A to Z'], ['name-desc', 'By name, Z to A']] },
          { type: 'section', label: 'Captions' },
          { type: 'row', items: [
            { type: 'toggle', key: 'showIndex', label: 'Number' },
            { type: 'toggle', key: 'showName', label: 'File name' },
          ] },
          { type: 'toggle', key: 'showDims', label: 'Dimensions' },
          { type: 'slider', key: 'captionSize', label: 'Text size', min: 6, max: 40, unit: ' px', reset: 12 },
          { type: 'color', key: 'textColor', label: 'Text colour', swatches: ['#1f1c18', '#555555', '#ffffff', '#c0392b'] },
          { type: 'section', label: 'Header' },
          { type: 'text', key: 'title', label: 'Title', placeholder: 'Shoot, client or album name', maxlength: 120 },
          { type: 'toggle', key: 'showDate', label: "Add today's date and image count" },
          { type: 'section', label: 'PDF pages', aside: 'when saving as PDF' },
          { type: 'row', items: [
            { type: 'seg', key: 'page', label: 'Paper', options: [['a4', 'A4'], ['letter', 'Letter']] },
            { type: 'seg', key: 'orient', label: 'Orientation', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
          ] },
        ],
        async preview(items, o, api) {
          await fonts(o);
          if (api.ex.format === 'pdf') return drawPage(items, o, 0, 110, true).canvas;
          const z = sheetSize(items, o);
          return drawSheet(items, o, Math.min(1, 1600 / Math.max(z.W, z.H)), true);
        },
        async output(items, o, api) {
          if (api.ex.format === 'pdf') return buildPdf(items, o, 200);
          await fonts(o);
          return drawSheet(items, o, 1, false);
        },
        onExport(api) { api.render(); },
        caption(items, o, out, api) {
          if (api.ex.format === 'pdf') {
            const P = pdfPlan(items, o);
            return items.length + ' images · ' + P.pages + ' page' + (P.pages === 1 ? '' : 's') + ' · ' + P.perPage + ' per page' + (P.pages > 1 ? ' · showing page 1' : '');
          }
          const z = sheetSize(items, o);
          return items.length + ' images · ' + z.W + ' × ' + z.H + ' px';
        },
        exportOpts: { estimate: false },
        filename: (items) => 'contact-sheet',
      });
    },
    selfTest(t) {
      const a = t.small('photo.jpg', 200), b = t.small('portrait.jpg', 200), c = t.small('photo2.jpg', 200), d = t.small('logo.png', 200);
      a.name = 'b-photo.jpg'; b.name = 'a-portrait.jpg'; c.name = 'c-photo2.jpg'; d.name = 'd-logo.png';
      const items = [a, b, c, d, a];
      const o = (x) => Object.assign({}, DEFAULTS, x);
      return (async () => {
        const plain = drawSheet(items, o({ columns: 3, thumb: 100, spacing: 10, margin: 20, showIndex: false, showName: false, showDims: false }), 1);
        const capt = drawSheet(items, o({ columns: 3, thumb: 100, spacing: 10, margin: 20, title: 'Holiday', showDate: true }), 1);
        const sorted = sortItems(items, o({ sort: 'name' })).map((s) => s.name[0]).join('');
        const fill = drawSheet([b], o({ columns: 1, thumb: 100, margin: 0, fit: 'fill', cellShape: 'square', showIndex: false, showName: false, showDims: false, bg: '#ff00ff' }), 1);
        const fit = drawSheet([a], o({ columns: 1, thumb: 100, margin: 0, fit: 'fit', cellFill: false, cellShape: 'square', showIndex: false, showName: false, showDims: false, bg: '#ff00ff' }), 1);
        const px = (cv, x, y) => Array.from(PW.ctx2d(cv).getImageData(x, y, 1, 1).data);
        const many = []; for (let i = 0; i < 30; i++) many.push(items[i % 4]);
        const po = o({ columns: 4, page: 'a4', orient: 'portrait' });
        const P = pdfPlan(many, po);
        const pdf = await buildPdf(many, po, 72);
        const bytes = await t.blobBytes(pdf);
        const PDFLib = await PW.lib('pdflib');
        const doc = await PDFLib.PDFDocument.load(new t.window.Uint8Array(bytes));
        const sz = doc.getPage(0).getSize();
        const lp = pdfPlan(many, o({ page: 'letter', orient: 'landscape' }));
        return [
          { name: 'sheet size = margins + columns + spacing', ok: plain.width === 20 * 2 + 3 * 100 + 2 * 10 && plain.height === 20 * 2 + 2 * 100 + 10, info: plain.width + 'x' + plain.height },
          { name: 'captions and header add height', ok: capt.height > plain.height + 40, info: capt.height + ' vs ' + plain.height },
          { name: 'sort by name', ok: sorted === 'abbcd', info: sorted },
          { name: 'fill covers the cell, fit leaves the background showing', ok: px(fill, 50, 2).join() !== '255,0,255,255' && px(fit, 50, 2).join() === '255,0,255,255', info: px(fill, 50, 2).join() + ' / ' + px(fit, 50, 2).join() },
          { name: 'PDF starts with %PDF and has the planned pages', ok: String.fromCharCode(...bytes.slice(0, 4)) === '%PDF' && doc.getPageCount() === P.pages && P.pages === Math.ceil(30 / P.perPage) && P.pages > 1, info: doc.getPageCount() + ' pages, ' + P.perPage + ' per page' },
          { name: 'PDF page is A4', ok: Math.abs(sz.width - 595.28) < 0.5 && Math.abs(sz.height - 841.89) < 0.5 },
          { name: 'Letter landscape is 792 × 612', ok: lp.pw === 792 && lp.ph === 612 },
        ];
      })();
    },
  };

  PW.addStyle('contact-sheet', '.ms-tip { margin: -4px 2px 0; color: var(--muted); }');
  PW.define('contact-sheet', def);
})(window.PW);
