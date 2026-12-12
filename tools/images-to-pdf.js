/* Images to PDF: combine images into one PDF.
 * Page size (or the image's own size), orientation, margins, placement, several images per page,
 * page colour, JPEG or lossless PNG inside, order by drag or by name, title and file name.
 * The page previews are drawn from the same layout the PDF is written from. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const MM = 72 / 25.4;                // points per millimetre
  const PX = 0.75;                     // points per CSS pixel (96 dpi)
  const SIZES = { a4: [210, 297], letter: [215.9, 279.4], legal: [215.9, 355.6], a3: [297, 420], a5: [148, 210] };
  const SIZE_LABEL = { a4: 'A4', letter: 'Letter', legal: 'Legal', a3: 'A3', a5: 'A5', image: 'Image size' };
  const MARGINS = { none: 0, small: 6, medium: 12, large: 20 };
  const DEFAULTS = { pageSize: 'a4', orient: 'auto', margin: 'small', marginMM: 10, place: 'fit', perPage: 1, gapMM: 5,
    pageColor: '#ffffff', encoding: 'jpeg', quality: 88, dpi: 0, title: '', filename: 'images' };

  function marginMM(o) { return o.margin === 'custom' ? Math.max(0, +o.marginMM || 0) : MARGINS[o.margin] || 0; }
  function grid(per, landscape) {
    if (per === 2) return landscape ? [2, 1] : [1, 2];
    if (per === 4) return [2, 2];
    if (per === 6) return landscape ? [3, 2] : [2, 3];
    return [1, 1];
  }

  /** Where one image goes inside a cell (all in points, top-left origin). */
  function placeIn(item, cx, cy, cw, ch, place) {
    const iw = item.width, ih = item.height;
    if (place === 'stretch') return { dx: cx, dy: cy, dw: cw, dh: ch, crop: null };
    if (place === 'fill') {
      const s = Math.max(cw / iw, ch / ih), sw = cw / s, sh = ch / s;
      return { dx: cx, dy: cy, dw: cw, dh: ch, crop: { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh } };
    }
    let s = place === 'original' ? PX : Math.min(cw / iw, ch / ih);
    if (place === 'original' && (iw * s > cw || ih * s > ch)) s = Math.min(cw / iw, ch / ih);
    const dw = iw * s, dh = ih * s;
    return { dx: cx + (cw - dw) / 2, dy: cy + (ch - dh) / 2, dw, dh, crop: null };
  }

  /** items: [{width, height}] in pixels -> pages [{ w, h, cells: [{ i, dx, dy, dw, dh, crop }] }] */
  function layout(items, o) {
    const m = marginMM(o) * MM, pages = [];
    if (o.pageSize === 'image') {
      items.forEach((it, i) => {
        const w = it.width * PX + 2 * m, hh = it.height * PX + 2 * m;
        pages.push({ w, h: hh, cells: [{ i, dx: m, dy: m, dw: it.width * PX, dh: it.height * PX, crop: null }] });
      });
      return pages;
    }
    const per = [1, 2, 4, 6].includes(+o.perPage) ? +o.perPage : 1, gap = per > 1 ? Math.max(0, +o.gapMM || 0) * MM : 0;
    const [pw, ph] = SIZES[o.pageSize] || SIZES.a4;
    for (let k = 0; k < items.length; k += per) {
      const group = items.slice(k, k + per);
      let land = o.orient === 'landscape';
      if (o.orient === 'auto') {
        // per page: landscape when most of its images are wider than tall
        const wide = group.filter((it) => it.width > it.height).length;
        land = per === 1 ? group[0].width > group[0].height : wide > group.length / 2;
      }
      const W = (land ? ph : pw) * MM, H = (land ? pw : ph) * MM;
      const [cols, rows] = grid(per, land);
      const cw = Math.max(1, (W - 2 * m - gap * (cols - 1)) / cols), ch = Math.max(1, (H - 2 * m - gap * (rows - 1)) / rows);
      const cells = group.map((it, j) => {
        const c = j % cols, r = Math.floor(j / cols);
        return Object.assign({ i: k + j }, placeIn(it, m + c * (cw + gap), m + r * (ch + gap), cw, ch, o.place));
      });
      pages.push({ w: W, h: H, cells });
    }
    return pages;
  }

  /** The pixels that go into the PDF for one cell. */
  function cellCanvas(src, cell, o) {
    const cr = cell.crop || { sx: 0, sy: 0, sw: src.width, sh: src.height };
    let tw = Math.max(1, Math.round(cr.sw)), th = Math.max(1, Math.round(cr.sh));
    if (+o.dpi > 0) {
      // never more pixels than the placed size needs at the chosen resolution
      const need = Math.max(1, Math.round((cell.dw / 72) * o.dpi));
      if (need < tw) { th = Math.max(1, Math.round(th * need / tw)); tw = need; }
    }
    const fullCrop = !cell.crop && tw === src.width && th === src.height;
    if (fullCrop && o.encoding !== 'jpeg') return src.canvas;
    const c = PW.createCanvas(tw, th), x = PW.ctx2d(c);
    if (o.encoding === 'jpeg') { x.fillStyle = o.pageColor || '#ffffff'; x.fillRect(0, 0, tw, th); }
    x.imageSmoothingQuality = 'high';
    // step down for large reductions so the result stays smooth
    let cur = src.canvas, sx = cr.sx, sy = cr.sy, sw = cr.sw, sh = cr.sh;
    while (sw / 2 >= tw * 1.5 && sh / 2 >= th * 1.5 && cur.width > 4) {
      const nc = PW.cloneCanvas(cur, Math.round(cur.width / 2), Math.round(cur.height / 2));
      const k = nc.width / cur.width; sx *= k; sy *= k; sw *= k; sh *= k; cur = nc;
    }
    x.drawImage(cur, sx, sy, sw, sh, 0, 0, tw, th);
    return c;
  }

  async function buildPdf(sources, o, onProgress) {
    const PDFLib = await PW.lib('pdflib');
    const doc = await PDFLib.PDFDocument.create();
    const pages = layout(sources, o);
    const bg = PW.hexToRgb(o.pageColor || '#ffffff'), white = bg.r === 255 && bg.g === 255 && bg.b === 255;
    let done = 0;
    for (const pg of pages) {
      const page = doc.addPage([pg.w, pg.h]);
      if (!white) page.drawRectangle({ x: 0, y: 0, width: pg.w, height: pg.h, color: PDFLib.rgb(bg.r / 255, bg.g / 255, bg.b / 255) });
      for (const cell of pg.cells) {
        const c = cellCanvas(sources[cell.i], cell, o);
        const blob = await PW.encode(c, o.encoding === 'png' ? 'png' : 'jpeg', { quality: o.quality / 100, background: o.encoding === 'jpeg' ? o.pageColor : null });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const img = o.encoding === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        page.drawImage(img, { x: cell.dx, y: pg.h - cell.dy - cell.dh, width: cell.dw, height: cell.dh });
        done++;
        if (onProgress) { onProgress(done / sources.length); await PW.nextFrame(); }
      }
    }
    const title = String(o.title || '').trim();
    if (title) doc.setTitle(title, { showInWindowTitleBar: true });
    doc.setCreator('Pocketnimbus'); doc.setProducer('Pocketnimbus (pdf-lib)');
    doc.setCreationDate(new Date()); doc.setModificationDate(new Date());
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }

  function safeName(o) {
    const n = String(o.filename || '').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim();
    return (n || 'images') + '.pdf';
  }

  PW.addStyle('images-to-pdf', `
    .pdf-pages { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px; align-items: end; }
    .pdf-page { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 7px; }
    .pdf-page canvas { max-width: 100%; height: auto; border-radius: 3px; box-shadow: 0 0 0 1px rgba(31,28,24,.1), 0 10px 22px -14px rgba(31,28,24,.45); background: #fff; }
    .pdf-page figcaption { font-size: 12px; color: var(--muted); font-family: var(--mono); }
    .pdf-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .pdf-head h3 { margin: 0; }
    .pdf-tools { display: flex; gap: 6px; flex-wrap: wrap; }
    .pdf-card { padding-bottom: 18px; }
    .pdf-info { font-size: 13px; color: var(--muted); }
    .pdf-info b { color: var(--ink); font-weight: 650; }
  `);

  PW.define('images-to-pdf', {
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:images-to-pdf', {}));
      let panel, strip, pagesEl, headCount, info, progress, dlBtn;
      const thumbs = new Map();
      const save = PW.debounce(() => PW.store.set('opts:images-to-pdf', o), 300);

      const sh = PW.shell(root, {
        multiple: true, accept: 'image/*', title: 'Drop images for your PDF', icon: 'file-text', stage: false,
        hint: 'Photos, scans or screenshots. Drag to change the order, then download one PDF.',
        onReady(sh) {
          strip = PW.ui.fileStrip({
            reorder: true, accept: 'image/*',
            onAdd: (f) => sh.load(f),
            onSelect: () => {},
            onRemove: (i) => { sh.items.splice(i, 1); if (!sh.items.length) { sh.ws.reset.click(); return; } refresh(); },
            onReorder: (a, b) => { const [m] = sh.items.splice(a, 1); sh.items.splice(b, 0, m); refresh(); },
          });
          const sortBtn = (label, icon, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { fn(); refresh(); } }, PW.icon(icon, 15), label);
          const cmp = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
          headCount = h('h3');
          pagesEl = h('div', { class: 'pdf-pages' });
          sh.main.append(strip, h('div', { class: 'out-card pdf-card' },
            h('div', { class: 'pdf-head' }, headCount, h('div', { class: 'pdf-tools' },
              sortBtn('A to Z', 'arrow-down-a-z', () => sh.items.sort(cmp)),
              sortBtn('Z to A', 'arrow-up-z-a', () => sh.items.sort((a, b) => cmp(b, a))),
              sortBtn('Reverse', 'arrow-down-up', () => sh.items.reverse()))),
            pagesEl));

          panel = PW.ui.panel([
            { type: 'section', label: 'Page' },
            { type: 'select', key: 'pageSize', label: 'Page size', options: [['a4', 'A4 (210 × 297 mm)'], ['letter', 'US Letter (8.5 × 11 in)'], ['legal', 'US Legal (8.5 × 14 in)'], ['a3', 'A3 (297 × 420 mm)'], ['a5', 'A5 (148 × 210 mm)'], ['image', 'Same as each image']] },
            { type: 'seg', key: 'orient', label: 'Orientation', when: (s) => s.pageSize !== 'image', options: [['portrait', 'Portrait'], ['landscape', 'Landscape'], ['auto', 'Auto']] },
            { type: 'note', when: (s) => s.pageSize !== 'image' && s.orient === 'auto', text: 'Each page turns to suit its images: wide images get a landscape page.' },
            { type: 'seg', key: 'margin', label: 'Margins', options: [['none', 'None'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['custom', 'Custom']] },
            { type: 'number', key: 'marginMM', label: 'Margin', min: 0, max: 100, step: 1, unit: 'mm', when: (s) => s.margin === 'custom' },
            { type: 'color', key: 'pageColor', label: 'Page colour', swatches: ['#ffffff', '#f6f2eb', '#000000', '#1f1c18', '#eef3f7'] },
            { type: 'section', label: 'Images', when: (s) => s.pageSize !== 'image' },
            { type: 'seg', key: 'perPage', label: 'Images per page', when: (s) => s.pageSize !== 'image', options: [[1, '1'], [2, '2'], [4, '4'], [6, '6']] },
            { type: 'number', key: 'gapMM', label: 'Space between images', min: 0, max: 50, unit: 'mm', when: (s) => s.pageSize !== 'image' && s.perPage > 1 },
            { type: 'select', key: 'place', label: 'Placement', when: (s) => s.pageSize !== 'image', options: [['fit', 'Fit (whole image, centred)'], ['fill', 'Fill (crop to cover)'], ['stretch', 'Stretch to the space'], ['original', 'Original size (96 dpi), centred']] },
            { type: 'note', when: (s) => s.pageSize !== 'image' && s.place === 'original', text: 'Images bigger than the space are scaled down so nothing is cut off.' },
            { type: 'note', when: (s) => s.pageSize === 'image', text: 'Every page is the size of its image at 96 dpi, plus the margins.' },
            { type: 'section', label: 'Quality' },
            { type: 'seg', key: 'encoding', label: 'Store images as', options: [['jpeg', 'JPEG'], ['png', 'PNG (lossless)']] },
            { type: 'slider', key: 'quality', label: 'JPEG quality', min: 10, max: 100, unit: '%', reset: 88, when: (s) => s.encoding === 'jpeg' },
            { type: 'note', when: (s) => s.encoding === 'png', text: 'Lossless keeps every pixel and transparency. Files are bigger, especially for photos.' },
            { type: 'select', key: 'dpi', label: 'Image resolution', options: [[0, 'Keep every pixel'], [300, 'Print (300 dpi)'], [150, 'Screen (150 dpi)'], [96, 'Small (96 dpi)']] },
            { type: 'section', label: 'Document' },
            { type: 'text', key: 'title', label: 'PDF title', placeholder: 'Shown by PDF readers', maxlength: 200 },
            { type: 'text', key: 'filename', label: 'File name', placeholder: 'images', maxlength: 120 },
          ], o, () => { save(); refresh(); });
          sh.panelBody.appendChild(panel);

          info = h('div', { class: 'pdf-info' });
          progress = PW.ui.progress();
          dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Download PDF'));
          dlBtn.addEventListener('click', download);
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress));
        },
        onLoad() { refresh(); },
        onReset() { thumbs.clear(); },
      });

      function thumbOf(src) {
        let t = thumbs.get(src);
        if (!t) { const f = PW.fit(src.width, src.height, 600, 600); t = PW.cloneCanvas(src.canvas, f.width, f.height); thumbs.set(src, t); }
        return t;
      }

      function drawPage(pg) {
        const W = 300, k = W / pg.w, c = PW.createCanvas(W, Math.max(1, Math.round(pg.h * k))), x = PW.ctx2d(c);
        x.fillStyle = o.pageColor || '#ffffff'; x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high';
        pg.cells.forEach((cell) => {
          const src = sh.items[cell.i], t = thumbOf(src), r = t.width / src.width;
          const cr = cell.crop || { sx: 0, sy: 0, sw: src.width, sh: src.height };
          x.drawImage(t, cr.sx * r, cr.sy * r, cr.sw * r, cr.sh * r, cell.dx * k, cell.dy * k, cell.dw * k, cell.dh * k);
        });
        return c;
      }

      const refresh = PW.rafThrottle(() => {
        if (!pagesEl) return;
        strip.render(sh.items, -1);
        const pages = layout(sh.items, o);
        headCount.textContent = 'Preview · ' + pages.length + (pages.length === 1 ? ' page' : ' pages');
        PW.clear(pagesEl);
        pages.forEach((pg, i) => {
          const mm = (v) => Math.round(v / MM);
          pagesEl.appendChild(h('figure', { class: 'pdf-page' }, drawPage(pg), h('figcaption', null, (i + 1) + ' · ' + mm(pg.w) + ' × ' + mm(pg.h) + ' mm')));
        });
        PW.clear(info).append(h('b', null, sh.items.length + (sh.items.length === 1 ? ' image' : ' images')), ' on ', h('b', null, pages.length + (pages.length === 1 ? ' page' : ' pages')),
          ' · ' + SIZE_LABEL[o.pageSize] + ' · ' + safeName(o));
      });

      async function download() {
        if (!sh.items.length) return;
        dlBtn.disabled = true;
        try {
          const blob = await buildPdf(sh.items, o, (p) => progress.set(p, 'Adding images ' + Math.round(p * 100) + '%'));
          PW.download(blob, safeName(o));
          progress.set(1, 'Saved ' + safeName(o) + ' · ' + PW.formatBytes(blob.size)); progress.done();
        } catch (e) { PW.toast(e.message || String(e), 'error'); }
        dlBtn.disabled = false;
      }

      return { load: sh.load, opts: o, shell: sh, download };
    },

    layout, buildPdf,

    async selfTest(t) {
      const PW = t.PW, PDFLib = await PW.lib('pdflib');
      const a = t.small('photo.jpg', 300), b = t.small('portrait.jpg', 300), c = t.small('logo.png', 200);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const bytesOf = async (blob) => new Uint8Array(await t.blobBytes(blob)); // copy into this page's typed array
      const one = await buildPdf([a, b, c], o({ title: 'Trip photos' }));
      const bytes = await bytesOf(one);
      const head = String.fromCharCode(...bytes.slice(0, 5));
      const d1 = await PDFLib.PDFDocument.load(bytes);
      const sizes = d1.getPages().map((p) => p.getSize());
      const grid = await PDFLib.PDFDocument.load(await bytesOf(await buildPdf([a, b, c, a, b], o({ perPage: 4, orient: 'portrait', encoding: 'png' }))));
      const img = await PDFLib.PDFDocument.load(await bytesOf(await buildPdf([a], o({ pageSize: 'image', margin: 'none' }))));
      const isz = img.getPages()[0].getSize();
      const fill = layout([a], o({ place: 'fill', margin: 'none', orient: 'portrait' }))[0].cells[0];
      const six = layout([a, a, a, a, a, a, a], o({ perPage: 6, orient: 'landscape', margin: 'medium', gapMM: 4, place: 'stretch' }));
      // UI: load, download
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['logo.png']]);
      Object.assign(api.opts, { filename: 'my scans', pageSize: 'letter', orient: 'portrait' });
      const n0 = t.downloads.length;
      await api.download();
      const dl = t.downloads[n0];
      const ui = dl ? await PDFLib.PDFDocument.load(await bytesOf(dl.blob)) : null;
      host.remove();
      const near = (x, y) => Math.abs(x - y) < 0.05;
      return [
        { name: 'PDF starts with %PDF and has one page per image', ok: head === '%PDF-' && d1.getPageCount() === 3 },
        { name: 'A4 pages, auto orientation per image', ok: near(sizes[0].width, 841.89) && near(sizes[0].height, 595.28) && near(sizes[1].width, 595.28) && near(sizes[1].height, 841.89), info: sizes.map((s) => s.width.toFixed(1) + 'x' + s.height.toFixed(1)).join(' ') },
        { name: 'title is stored', ok: d1.getTitle() === 'Trip photos' },
        { name: '4 per page gives 2 pages for 5 images', ok: grid.getPageCount() === 2 },
        { name: 'page size can follow the image', ok: near(isz.width, a.width * 0.75) && near(isz.height, a.height * 0.75), info: isz.width + 'x' + isz.height },
        { name: 'fill covers the whole page and crops', ok: near(fill.dw, 595.28) && near(fill.dh, 841.89) && fill.crop && fill.crop.sw < a.width },
        { name: '6 per page uses a 3 by 2 grid', ok: six.length === 2 && six[0].cells.length === 6 && six[1].cells.length === 1 && near(six[0].cells[1].dx - six[0].cells[0].dx, six[0].cells[0].dw + 4 * MM) },
        { name: 'download uses the file name and page size', ok: !!dl && dl.name === 'my scans.pdf' && ui.getPageCount() === 2 && near(ui.getPages()[0].getSize().width, 612), info: dl && dl.name },
      ];
    },
  });
})(window.PW);
