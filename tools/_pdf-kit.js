/* Shared kit for the PDF tools (merge, split, compress, rotate, delete, reorder, extract, page numbers,
 * watermark and PDF to text).
 *
 * Gives each tool: reading and checking a PDF, pdf-lib loading with a clear message for locked files,
 * page sizes as they are shown (crop box and rotation), a page grid with thumbnails (select, drag to
 * reorder, rotate, remove, badges), a select bar (all, none, invert, odd, even, ranges like "1-3, 5"),
 * text placement that follows each page's rotation, a live preview of one changed page, a sample PDF,
 * and `K.tool(spec)`, the workspace for "one PDF in, options, PDF or ZIP out".
 *
 * Load with `await PW.loadScript('tools/_pdf-kit.js')`, then use `PW.pdfKit`. */
(function (PW) {
  'use strict';
  if (PW.pdfKit) return;
  const h = PW.h;
  const K = (PW.pdfKit = {});

  /* ------------------------------------------------------------------ *
   * Libraries
   * ------------------------------------------------------------------ */
  K.lib = () => PW.lib('pdflib');
  /** The pdf.js kit from PDF to Images (openPdf, renderPage, parseRange, samplePdf ...). */
  K.view = async () => {
    if (!PW.tools['pdf-to-images']) await PW.loadScript('tools/pdf-to-images.js');
    return PW.tools['pdf-to-images'].kit;
  };

  K.MM = 72 / 25.4;
  K.isPdf = (bytes) => {
    const n = Math.min(bytes.length - 4, 1024);
    for (let i = 0; i < n; i++) if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
    return false;
  };

  /** File -> { file, bytes, name, base, size }. Throws a friendly error for anything that is not a PDF. */
  K.readFile = async (f) => {
    let bytes;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { throw new Error((f.name || 'This file') + ' could not be read.'); }
    if (!K.isPdf(bytes)) throw new Error((f.name || 'This file') + ' is not a PDF.');
    return { file: f, bytes, name: f.name || 'document.pdf', base: PW.baseName(f.name || 'document'), size: bytes.length };
  };

  /** pdf-lib document from bytes, with plain messages for locked or damaged files. */
  K.load = async (bytes) => {
    const L = await K.lib();
    try { return await L.PDFDocument.load(bytes, { updateMetadata: false }); }
    catch (e) {
      if (/encrypt/i.test(((e && e.name) || '') + ' ' + ((e && e.message) || ''))) {
        const err = new Error('This PDF is locked with a password or permissions, so it cannot be changed here.'); err.locked = true; throw err;
      }
      throw new Error('This file could not be read as a PDF. It may be damaged.');
    }
  };

  /** pdf-lib document -> Blob */
  K.save = async (doc, o) => {
    const bytes = await doc.save({ useObjectStreams: !(o && o.objectStreams === false), addDefaultPage: false });
    return new Blob([bytes], { type: 'application/pdf' });
  };
  K.bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

  /** Copy the document information (title, author ...) from one pdf-lib document to another. */
  K.copyInfo = (src, out) => {
    const tryGet = (fn) => { try { return src[fn](); } catch (e) { return undefined; } };
    const t = tryGet('getTitle'), a = tryGet('getAuthor'), s = tryGet('getSubject'), k = tryGet('getKeywords'), c = tryGet('getCreator'), p = tryGet('getProducer');
    if (t) out.setTitle(t); if (a) out.setAuthor(a); if (s) out.setSubject(s); if (k) out.setKeywords([k]);
    if (c) out.setCreator(c); out.setProducer(p || 'Pocketnimbus (pdf-lib)');
  };

  /** A new document holding the given pages (0-based) of src, in that order. */
  K.subset = async (src, indices, keepInfo) => {
    const L = await K.lib();
    const out = await L.PDFDocument.create({ updateMetadata: false });
    const pages = await out.copyPages(src, indices);
    pages.forEach((p) => out.addPage(p));
    if (keepInfo !== false) K.copyInfo(src, out);
    return out;
  };

  /** Rotation of a page in whole quarter turns: 0, 90, 180 or 270. */
  K.rotationOf = (page) => {
    const a = page.getRotation().angle || 0;
    return ((Math.round(a / 90) * 90) % 360 + 360) % 360;
  };
  /** The page as it is shown: { x, y, w, h (crop box), rot, vw, vh (size on screen, in points) } */
  K.frame = (page) => {
    const b = page.getCropBox ? page.getCropBox() : page.getMediaBox();
    const rot = K.rotationOf(page), side = rot % 180 !== 0;
    return { x: b.x, y: b.y, w: b.width, h: b.height, rot, vw: side ? b.height : b.width, vh: side ? b.width : b.height };
  };
  /** Visual point (origin bottom-left of the page as shown, y up) -> page space. */
  K.toPage = (f, vx, vy) => {
    switch (f.rot) {
      case 90: return { x: f.x + f.w - vy, y: f.y + vx };
      case 180: return { x: f.x + f.w - vx, y: f.y + f.h - vy };
      case 270: return { x: f.x + vy, y: f.y + f.h - vx };
      default: return { x: f.x + vx, y: f.y + vy };
    }
  };

  /**
   * Draw text on a page at a point of the page as shown, whatever the page's rotation.
   * o: { font, size, color, opacity, cx, cy (visual points), align: 0 left, 0.5 centre, 1 right, angle (visual degrees, anticlockwise) }
   * The text is centred vertically on cy.
   */
  K.drawText = async (page, text, o) => {
    const L = await K.lib();
    const f = K.frame(page);
    const tw = o.font.widthOfTextAtSize(text, o.size), capH = o.font.heightAtSize(o.size, { descender: false }) * 0.72;
    const va = (o.angle || 0) * Math.PI / 180, cos = Math.cos(va), sin = Math.sin(va);
    const dx = -tw * (o.align == null ? 0.5 : o.align), dy = -capH / 2;
    const vx = o.cx + dx * cos - dy * sin, vy = o.cy + dx * sin + dy * cos;
    const p = K.toPage(f, vx, vy);
    page.drawText(text, { x: p.x, y: p.y, size: o.size, font: o.font, color: o.color, opacity: o.opacity == null ? 1 : o.opacity, rotate: L.degrees(((o.angle || 0) + f.rot) % 360) });
    return { width: tw, height: capH };
  };

  /** '#rrggbb' -> pdf-lib rgb() */
  K.rgb = async (hex) => { const L = await K.lib(), c = PW.hexToRgb(hex || '#000000'); return L.rgb(c.r / 255, c.g / 255, c.b / 255); };

  K.FONTS = [['Helvetica', 'Helvetica'], ['HelveticaBold', 'Helvetica Bold'], ['TimesRoman', 'Times'], ['TimesRomanBold', 'Times Bold'], ['Courier', 'Courier'], ['CourierBold', 'Courier Bold']];
  /** Embed one of the 14 standard fonts. They only cover Latin text, so other characters are swapped for '?'. */
  K.font = async (doc, name) => { const L = await K.lib(); return doc.embedFont(L.StandardFonts[name] || L.StandardFonts.Helvetica); };
  K.safeText = (font, text) => {
    let out = '';
    for (const ch of String(text)) { try { font.encodeText(ch); out += ch; } catch (e) { out += '?'; } }
    return out;
  };

  K.fileName = (base, suffix, ext) => String(base || 'document').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-') + (suffix || '') + '.' + (ext || 'pdf');
  K.pad = (n, total) => String(n).padStart(Math.max(2, String(total).length), '0');
  K.plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  /** "1-3, 5" etc. -> { pages: [1-based], bad: [...] } (shared with PDF to Images). */
  K.parseRange = async (text, max) => (await K.view()).parseRange(text, max);
  K.formatRange = (list) => {
    const a = Array.from(list).sort((x, y) => x - y), out = [];
    for (let i = 0; i < a.length; i++) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      out.push(j > i ? a[i] + '-' + a[j] : String(a[i])); i = j;
    }
    return out.join(', ');
  };

  /* ------------------------------------------------------------------ *
   * Sample PDF: numbered, coloured pages so changes are easy to see
   * ------------------------------------------------------------------ */
  K.samplePdf = async (count, name) => {
    const L = await K.lib();
    const doc = await L.PDFDocument.create();
    doc.setTitle('Pocketnimbus sample'); doc.setAuthor('Pocketnimbus');
    const bold = await doc.embedFont(L.StandardFonts.HelveticaBold), font = await doc.embedFont(L.StandardFonts.Helvetica);
    const tints = ['#e4572e', '#2f5d54', '#d9a66b', '#8fb8de', '#7a5a8c', '#c0504d', '#4f7cac', '#9bbb59'];
    const n = count || 6;
    for (let i = 1; i <= n; i++) {
      const land = i === n && n > 2, W = land ? 841.89 : 595.28, H = land ? 595.28 : 841.89;
      const p = doc.addPage([W, H]), c = PW.hexToRgb(tints[(i - 1) % tints.length]);
      p.drawRectangle({ x: 0, y: H - 120, width: W, height: 120, color: L.rgb(c.r / 255, c.g / 255, c.b / 255) });
      p.drawText('Sample page ' + i, { x: 48, y: H - 76, size: 30, font: bold, color: L.rgb(1, 1, 1) });
      const big = String(i), bw = bold.widthOfTextAtSize(big, 260);
      p.drawText(big, { x: (W - bw) / 2, y: H / 2 - 110, size: 260, font: bold, color: L.rgb(c.r / 255, c.g / 255, c.b / 255), opacity: 0.85 });
      p.drawText('This is page ' + i + ' of ' + n + '. Try your changes on it, then use your own PDF.', { x: 48, y: 60, size: 12, font, color: L.rgb(0.35, 0.33, 0.3) });
    }
    return new File([await doc.save()], name || 'pocketnimbus-sample.pdf', { type: 'application/pdf' });
  };

  /* ------------------------------------------------------------------ *
   * Rendering helpers (pdf.js)
   * ------------------------------------------------------------------ */
  /** Open bytes with pdf.js (for thumbnails and previews). */
  K.openView = async (bytes, askPassword) => (await K.view()).openPdf(bytes, { askPassword });
  /** Canvas of one page (1-based) of a pdf.js document, fitted inside max x max. */
  K.thumb = async (vdoc, n, max) => {
    const kit = await K.view(), page = await vdoc.getPage(n), vp = page.getViewport({ scale: 1 });
    return kit.renderPage(page, { scale: Math.min(3, (max || 220) / Math.max(vp.width, vp.height)), background: '#ffffff' });
  };
  /** Rotate a canvas by a quarter-turn amount (for thumbnails). */
  K.turn = (c, deg) => {
    deg = ((deg % 360) + 360) % 360;
    if (!deg) return c;
    const side = deg % 180 !== 0, out = PW.createCanvas(side ? c.height : c.width, side ? c.width : c.height), x = PW.ctx2d(out);
    x.translate(out.width / 2, out.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2);
    return out;
  };
  /**
   * Preview of one page after a change: the page is copied into a scratch document, apply(doc, page)
   * changes it, and pdf.js draws the result. So the preview comes from the same code as the download.
   */
  K.previewPage = async (src, index, apply, max) => {
    const scratch = await K.subset(src, [index], false);
    if (apply) await apply(scratch, scratch.getPage(0), index);
    const bytes = await scratch.save();
    const v = await K.openView(bytes);
    try { return await K.thumb(v, 1, max || 1400); } finally { v.destroy(); }
  };

  /** Paper sizes in mm, portrait. Used by Resize PDF Pages and N-up PDF. */
  K.PAPER = { a3: [297, 420], a4: [210, 297], a5: [148, 210], letter: [215.9, 279.4], legal: [215.9, 355.6], tabloid: [279.4, 431.8] };
  K.PAPER_OPTIONS = [['a4', 'A4 (210 × 297 mm)'], ['letter', 'US Letter (8.5 × 11 in)'], ['legal', 'US Legal (8.5 × 14 in)'], ['a3', 'A3 (297 × 420 mm)'], ['a5', 'A5 (148 × 210 mm)'], ['tabloid', 'Tabloid (11 × 17 in)']];

  /**
   * Embed pages of src into out as drawable pieces, each { emb, f } where f is the page's frame.
   * Only what the page shows (its crop box) is embedded. Links and form fields do not come along.
   */
  K.embedPages = async (out, src, indices) => {
    const pages = src.getPages(), list = [];
    for (const i of indices) {
      const page = pages[i], f = K.frame(page);
      const emb = await out.embedPage(page, { left: f.x, bottom: f.y, right: f.x + f.w, top: f.y + f.h });
      list.push({ emb, f });
    }
    return list;
  };

  /**
   * Draw an embedded page (from K.embedPages) on target, upright as the page is shown, inside box { x, y, w, h }.
   * mode 'fit' keeps proportions and centres it, 'fill' keeps proportions and covers the box (the rest is cut off
   * at the box), 'stretch' fills the box exactly. Returns the drawn area { x, y, w, h }.
   */
  K.placePage = async (target, piece, box, mode) => {
    const L = await K.lib(), { emb, f } = piece;
    let sx = box.w / f.vw, sy = box.h / f.vh;
    if (mode !== 'stretch') sx = sy = mode === 'fill' ? Math.max(sx, sy) : Math.min(sx, sy);
    const dw = f.vw * sx, dh = f.vh * sy, bx = box.x + (box.w - dw) / 2, by = box.y + (box.h - dh) / 2;
    // scale along the embedded page's own axes: shown width is its height when it is turned
    const side = f.rot % 180 !== 0, xs = side ? sy : sx, ys = side ? sx : sy;
    const ew = f.w * xs, eh = f.h * ys;
    const at = { 0: [bx, by], 90: [bx, by + ew], 180: [bx + ew, by + eh], 270: [bx + eh, by] }[f.rot];
    const draw = () => target.drawPage(emb, { x: at[0], y: at[1], xScale: xs, yScale: ys, rotate: L.degrees(-f.rot) });
    if (mode === 'fill') {
      target.pushOperators(L.pushGraphicsState(), L.rectangle(box.x, box.y, box.w, box.h), L.clip(), L.endPath());
      draw();
      target.pushOperators(L.popGraphicsState());
    } else draw();
    return { x: bx, y: by, w: dw, h: dh };
  };

  /* ------------------------------------------------------------------ *
   * Page grid
   * ------------------------------------------------------------------ */
  PW.addStyle('pdf-kit', `
    .pk-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .pk-head h3 { margin: 0; }
    .pk-tools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .pk-range { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
    .pk-range label { font-size: 13px; color: var(--ink-2); font-weight: 550; }
    .pk-range .input { flex: 1; min-width: 160px; font-family: var(--mono); font-size: 13px; }
    .pk-err { flex-basis: 100%; font-size: 12.5px; color: var(--persimmon-ink); }
    .pk-err:empty { display: none; }
    .pk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 14px; }
    .pk-page { position: relative; margin: 0; padding: 8px; border-radius: var(--r); background: var(--surface); box-shadow: 0 0 0 1px var(--line); transition: box-shadow .15s, opacity .15s, transform .15s; user-select: none; }
    .pk-grid.pk-selectable .pk-page { cursor: pointer; }
    .pk-grid.pk-selectable .pk-page:not(.on) { opacity: .5; }
    .pk-grid.pk-selectable .pk-page.on { box-shadow: 0 0 0 2px var(--ink); }
    .pk-grid.pk-danger .pk-page.on { box-shadow: 0 0 0 2px var(--persimmon); opacity: .55; }
    .pk-grid.pk-danger .pk-page.on .pk-thumb::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(135deg, rgba(228,87,46,.18) 0 8px, transparent 8px 16px); }
    .pk-grid.pk-danger .pk-page:not(.on) { opacity: 1; }
    .pk-page.cur { box-shadow: 0 0 0 2px var(--persimmon) !important; }
    .pk-page.pk-drop { transform: scale(1.04); box-shadow: 0 0 0 2px var(--sky) !important; }
    .pk-page[draggable="true"] { cursor: grab; }
    .pk-thumb { position: relative; display: grid; place-items: center; height: 160px; border-radius: 6px; overflow: hidden; background: var(--surface-2); }
    .pk-thumb canvas { max-width: 100%; max-height: 100%; display: block; box-shadow: 0 0 0 1px rgba(31,28,24,.08), 0 6px 14px -10px rgba(31,28,24,.5); background: #fff; }
    .pk-wait { font-size: 12px; color: var(--muted); }
    .pk-check { position: absolute; top: 14px; left: 14px; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; background: rgba(255,255,255,.92); box-shadow: 0 0 0 1px var(--line-2); color: transparent; }
    .pk-page.on .pk-check { background: var(--ink); color: #fff; box-shadow: none; }
    .pk-grid.pk-danger .pk-page.on .pk-check { background: var(--persimmon); }
    .pk-page figcaption { display: flex; align-items: center; justify-content: space-between; gap: 4px; font-size: 12px; color: var(--muted); padding-top: 7px; }
    .pk-page figcaption b { color: var(--ink); font-weight: 600; }
    .pk-badge { font-family: var(--mono); font-size: 11px; padding: 1px 6px; border-radius: 99px; background: var(--sky-soft); color: var(--sky-ink); white-space: nowrap; }
    .pk-acts { position: absolute; top: 12px; right: 12px; display: flex; gap: 4px; opacity: 0; transition: opacity .15s; }
    .pk-page:hover .pk-acts, .pk-page:focus-within .pk-acts, .pk-acts.pk-show { opacity: 1; }
    .pk-act { width: 26px; height: 26px; border-radius: 8px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.94); box-shadow: 0 0 0 1px var(--line); cursor: pointer; color: var(--ink); }
    .pk-act:hover { background: #fff; box-shadow: 0 0 0 1px var(--line-2); }
    .pk-rot { position: absolute; bottom: 40px; right: 14px; font-family: var(--mono); font-size: 11px; padding: 1px 6px; border-radius: 99px; background: var(--ochre-soft); color: var(--ochre-ink); }
    .pk-actions { display: flex; flex-direction: column; gap: 8px; }
    .pk-result { font-size: 13px; color: var(--muted); }
    .pk-result b { color: var(--ink); font-weight: 650; }
    .pk-hidden { display: none !important; }
  `);

  /**
   * o: { select: false | 'keep' | 'remove', reorder, rotate, remove, badge(page, i) -> text, onChange(), onPick(i) }
   * pages: [{ key, vdoc, n (1-based page in vdoc), label, rot (user rotation), sel }]
   */
  K.grid = function (o) {
    o = o || {};
    const el = h('div', { class: 'pk-grid' + (o.select ? ' pk-selectable' : '') + (o.select === 'remove' ? ' pk-danger' : '') });
    const g = { el, pages: [], cur: 0 };
    const cache = new Map();
    let gen = 0, dragFrom = -1;

    g.set = (pages) => { g.pages = pages; g.cur = 0; gen++; g.render(); g.paintThumbs(gen); };
    g.changed = () => { g.render(); if (o.onChange) o.onChange(); };
    g.selected = () => g.pages.map((p, i) => (p.sel ? i : -1)).filter((i) => i >= 0);
    g.move = (a, b) => {
      if (a === b || a < 0 || b < 0 || a >= g.pages.length || b >= g.pages.length) return;
      const [m] = g.pages.splice(a, 1); g.pages.splice(b, 0, m); g.cur = b; g.changed();
    };

    async function thumbOf(p) {
      const k = p.key + ':' + p.n;
      if (!cache.has(k)) cache.set(k, K.thumb(p.vdoc, p.n, 300));
      return cache.get(k);
    }
    g.paintThumbs = async (my) => {
      for (let i = 0; i < g.pages.length; i++) {
        if (my !== gen) return;
        try { await thumbOf(g.pages[i]); } catch (e) { /* drawn as "No preview" below */ }
        if (my !== gen) return;
        if (i % 4 === 3 || i === g.pages.length - 1) g.render();
        await PW.nextFrame();
      }
    };

    g.render = () => {
      PW.clear(el);
      g.pages.forEach((p, i) => {
        const box = h('div', { class: 'pk-thumb' }, h('span', { class: 'pk-wait' }, String(p.n)));
        const k = p.key + ':' + p.n;
        if (cache.has(k)) cache.get(k).then((c) => { PW.clear(box).appendChild(K.turn(c, p.rot || 0)); }, () => { PW.clear(box).appendChild(h('span', { class: 'pk-wait' }, 'No preview')); });
        const acts = h('div', { class: 'pk-acts' });
        const act = (icon, title, fn) => { const b = h('button', { type: 'button', class: 'pk-act', title, 'aria-label': title }, PW.icon(icon, 14)); b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); acts.appendChild(b); };
        if (o.rotate) { act('rotate-ccw', 'Turn left', () => { p.rot = ((p.rot || 0) + 270) % 360; g.changed(); }); act('rotate-cw', 'Turn right', () => { p.rot = ((p.rot || 0) + 90) % 360; g.changed(); }); }
        if (o.reorder) {
          if (i > 0) act('arrow-left', 'Move earlier', () => g.move(i, i - 1));
          if (i < g.pages.length - 1) act('arrow-right', 'Move later', () => g.move(i, i + 1));
        }
        if (o.remove) act('trash-2', 'Remove this page', () => { g.pages.splice(i, 1); g.cur = Math.min(g.cur, g.pages.length - 1); g.changed(); });
        const badge = o.badge ? o.badge(p, i) : null;
        const fig = h('figure', { class: 'pk-page' + (p.sel ? ' on' : '') + (o.onPick && i === g.cur ? ' cur' : ''), draggable: o.reorder ? 'true' : null, tabindex: o.select || o.onPick ? '0' : null },
          box, o.select ? h('span', { class: 'pk-check' }, PW.icon(o.select === 'remove' ? 'x' : 'check', 13)) : null, acts.childNodes.length ? acts : null,
          p.rot ? h('span', { class: 'pk-rot' }, '+' + p.rot + '°') : null,
          h('figcaption', null, h('b', null, p.label || 'Page ' + p.n), badge ? h('span', { class: 'pk-badge' }, badge) : null));
        const pick = () => {
          if (o.select) p.sel = !p.sel;
          g.cur = i;
          if (o.onPick) o.onPick(i);
          g.changed();
        };
        fig.addEventListener('click', pick);
        fig.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        if (o.reorder) {
          fig.addEventListener('dragstart', (e) => { dragFrom = i; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); } catch (err) { /* old browsers */ } });
          fig.addEventListener('dragover', (e) => { e.preventDefault(); fig.classList.add('pk-drop'); });
          fig.addEventListener('dragleave', () => fig.classList.remove('pk-drop'));
          fig.addEventListener('drop', (e) => { e.preventDefault(); fig.classList.remove('pk-drop'); if (dragFrom >= 0) g.move(dragFrom, i); dragFrom = -1; });
          fig.addEventListener('dragend', () => { dragFrom = -1; });
        }
        el.appendChild(fig);
      });
    };
    g.reset = () => { gen++; cache.clear(); g.pages = []; PW.clear(el); };
    return g;
  };

  /** All / None / Invert / Odd / Even buttons and a range box that drive a grid's selection. */
  K.selectBar = function (grid, label) {
    const inp = h('input', { type: 'text', class: 'input', placeholder: 'For example 1-3, 5, 8-', spellcheck: false, 'aria-label': label || 'Pages' });
    const err = h('span', { class: 'pk-err' });
    const count = h('span', { class: 'tag' });
    const each = (fn) => { grid.pages.forEach((p, i) => { p.sel = fn(p, i); }); grid.changed(); };
    const tb = (text, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { if (grid.pages.length) each(fn); } }, text);
    const apply = async () => {
      const max = grid.pages.length; if (!max) return;
      const r = await K.parseRange(inp.value, max);
      err.textContent = r.bad.length ? 'Skipped ' + r.bad.join(', ') + '. There are ' + max + ' pages.' : '';
      if (r.empty) return;
      const set = new Set(r.pages);
      each((p, i) => set.has(i + 1));
    };
    inp.addEventListener('change', apply);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    const tools = h('div', { class: 'pk-tools' }, tb('All', () => true), tb('None', () => false), tb('Invert', (p) => !p.sel), tb('Odd', (p, i) => i % 2 === 0), tb('Even', (p, i) => i % 2 === 1));
    const range = h('div', { class: 'pk-range' }, h('label', null, label || 'Pages'), inp, h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: apply }, 'Select'), err);
    return {
      tools, range, count, input: inp, apply,
      paint(word) { const n = grid.selected().length; count.textContent = n + ' of ' + grid.pages.length + ' ' + (word || 'selected'); },
      setRange(text) { inp.value = text; return apply(); },
    };
  };

  /* ------------------------------------------------------------------ *
   * K.tool(spec): one PDF in -> page grid + options -> PDF or ZIP out
   * ------------------------------------------------------------------ *
   * spec = {
   *   id, title, hint, icon,
   *   grid: { select: false|'keep'|'remove', reorder, rotate, remove, selectDefault: true },
   *   gridTitle(ctx) -> string, selWord,
   *   defaults, controls: [...panel schema...],
   *   preview(ctx, index) -> Promise<canvas> | null    (adds a stage above the grid)
   *   badge(ctx, page, i) -> string,
   *   summary(ctx) -> string                            (shown above the buttons)
   *   actions: [{ label(ctx), icon, primary, enabled(ctx), run(ctx) -> { blob, name } | { files: [{name, blob}], name } }]
   * }
   * ctx = { o, src: { file, bytes, name, base, size }, doc (pdf-lib), vdoc (pdf.js), pages, selected: [0-based], numPages, progress }
   */
  K.tool = function (spec) {
    return {
      testFiles: spec.testFiles || ['pages-10.pdf'],
      mountWait: spec.mountWait || 1500,
      mount(root) {
        const o = Object.assign({}, spec.defaults || {}, PW.store.get('opts:' + spec.id, {}));
        const save = PW.debounce(() => PW.store.set('opts:' + spec.id, o), 300);
        let src = null, doc = null, vdoc = null, gen = 0, busy = false, last = null;
        let grid, bar, panel, title, progress, summary, result, buttons = [], infoEl;
        const gopt = spec.grid || {};

        const ctx = () => ({ o, src, doc, vdoc, pages: grid ? grid.pages : [], selected: grid ? grid.selected() : [], numPages: doc ? doc.getPageCount() : 0, progress, cur: grid ? grid.cur : 0, grid, refresh: () => refresh() });

        const sh = PW.shell(root, {
          mode: 'file', accept: '.pdf,application/pdf', title: spec.title, icon: spec.icon || 'file-text', hint: spec.hint, stage: !!spec.preview,
          onReady(sh) {
            if (sh.ws && sh.ws.reset && sh.ws.reset.lastChild) sh.ws.reset.lastChild.textContent = 'New PDF';
            grid = K.grid({
              select: gopt.select, reorder: gopt.reorder, rotate: gopt.rotate, remove: gopt.remove,
              badge: spec.badge ? (p, i) => spec.badge(ctx(), p, i) : null,
              onChange: () => refresh(),
              onPick: spec.preview ? () => preview() : null,
            });
            title = h('h3');
            const head = h('div', { class: 'pk-head' }, title);
            if (gopt.select) {
              bar = K.selectBar(grid, gopt.rangeLabel);
              head.appendChild(bar.tools);
              sh.main.appendChild(h('div', { class: 'out-card' }, head, bar.range, grid.el));
            } else {
              if (gopt.tools) head.appendChild(gopt.tools(ctx, grid));
              sh.main.appendChild(h('div', { class: 'out-card' }, head, grid.el));
            }
            infoEl = h('table', { class: 'kv' });
            sh.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'About this PDF'), infoEl));

            if (spec.controls && spec.controls.length) {
              panel = PW.ui.panel(spec.controls, o, () => { save(); refresh(); preview(); });
              sh.panelBody.appendChild(panel);
            } else sh.panelBody.appendChild(h('p', { class: 'panel-note' }, spec.panelNote || 'Choose pages on the left, then download.'));

            progress = PW.ui.progress();
            summary = h('div', { class: 'pk-result' });
            result = h('div', { class: 'pk-result' });
            const acts = h('div', { class: 'pk-actions' });
            buttons = (spec.actions || []).map((a) => {
              const b = h('button', { type: 'button', class: 'btn btn-block ' + (a.primary ? 'btn-primary btn-download' : 'btn-soft') }, PW.icon(a.icon || 'download', a.primary ? 18 : 17), h('span', null, ''));
              b.addEventListener('click', () => runAction(a));
              acts.appendChild(b);
              return { a, b };
            });
            sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), summary, acts, progress, result));
          },
          async onLoad(items) { await open(items[0]); },
          onReset() { close(); },
        });

        const baseLoad = sh.load;
        sh.load = async (files, sample) => {
          if (sample) { try { files = [await K.samplePdf(spec.samplePages || 6)]; } catch (e) { PW.toast(e.message, 'error'); return; } }
          return baseLoad(files, null);
        };

        function close() {
          gen++;
          if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } }
          src = doc = vdoc = null; last = null;
          if (grid) grid.reset();
        }

        async function open(f) {
          close();
          const my = gen;
          if (sh.stage) sh.stage.busy(true);
          try {
            src = await K.readFile(f);
            doc = await K.load(src.bytes);
            vdoc = await K.openView(src.bytes);
          } catch (e) {
            if (sh.stage) sh.stage.busy(false);
            if (my !== gen) return;
            PW.toast(e.message || 'This PDF could not be opened.', 'error');
            src = doc = null; if (sh.ws) sh.ws.reset.click();
            return;
          }
          if (sh.stage) sh.stage.busy(false);
          if (my !== gen) return;
          const n = doc.getPageCount(), sel = gopt.selectDefault !== false && gopt.select !== 'remove';
          const key = 'd' + my;
          grid.set(Array.from({ length: n }, (_, i) => ({ key, vdoc, n: i + 1, index: i, rot: 0, sel })));
          if (spec.onLoad) spec.onLoad(ctx());
          paintInfo();
          refresh(); preview();
        }

        function paintInfo() {
          const pages = doc.getPages(), f0 = K.frame(pages[0]);
          const mixed = pages.some((p) => { const f = K.frame(p); return Math.abs(f.vw - f0.vw) > 1 || Math.abs(f.vh - f0.vh) > 1; });
          const mm = (v) => Math.round(v / K.MM);
          const tryGet = (fn) => { try { return doc[fn](); } catch (e) { return ''; } };
          const rows = [['File', src.name], ['Pages', pages.length], ['File size', PW.formatBytes(src.size)],
            ['Page size', (mixed ? 'Mixed. First page: ' : '') + mm(f0.vw) + ' × ' + mm(f0.vh) + ' mm']];
          if (tryGet('getTitle')) rows.push(['Title', tryGet('getTitle')]);
          if (tryGet('getAuthor')) rows.push(['Author', tryGet('getAuthor')]);
          if (tryGet('getProducer') || tryGet('getCreator')) rows.push(['Made with', tryGet('getProducer') || tryGet('getCreator')]);
          PW.clear(infoEl).appendChild(h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v))))));
        }

        function refresh() {
          if (!grid) return;
          const c = ctx();
          title.textContent = doc ? (spec.gridTitle ? spec.gridTitle(c) : 'Pages · ' + c.numPages) : 'Pages';
          if (bar) { bar.paint(spec.selWord); title.appendChild(document.createTextNode(' ')); title.appendChild(bar.count); }
          summary.textContent = doc && spec.summary ? spec.summary(c) : '';
          buttons.forEach(({ a, b }) => {
            b.lastChild.textContent = doc ? (typeof a.label === 'function' ? a.label(c) : a.label) : 'Add a PDF first';
            b.disabled = busy || !doc || (a.enabled ? !a.enabled(c) : false);
          });
        }

        const preview = PW.debounce(async () => {
          if (!spec.preview || !doc || !sh.stage) return;
          const my = gen, c = ctx(), idx = grid.pages[grid.cur] ? grid.pages[grid.cur].index : 0;
          sh.stage.busy(true);
          try {
            const canvas = await spec.preview(c, idx);
            if (my !== gen) return;
            if (canvas) { sh.stage.show(canvas); sh.stage.caption('Preview of page ' + (idx + 1) + ' of ' + c.numPages + '. Click a page below to preview it.'); }
          } catch (e) { if (my === gen) PW.toast((e && e.message) || 'The preview could not be drawn.', 'error'); }
          finally { if (my === gen) sh.stage.busy(false); }
        }, 160);

        async function runAction(a) {
          if (!doc || busy) return;
          busy = true; refresh();
          const before = src.size;
          try {
            progress.set(0.05, 'Working…');
            const out = await a.run(ctx());
            if (!out) { progress.done(); return; }
            if (out.files) {
              if (out.files.length === 1 && !out.forceZip) { PW.download(out.files[0].blob, out.files[0].name); last = out.files[0]; }
              else { const z = await PW.zip(out.files); PW.download(z, out.name); last = { blob: z, name: out.name, files: out.files }; }
              PW.clear(result).append('Saved ', h('b', null, last.name), ' · ' + K.plural(out.files.length, 'file') + ' · ' + PW.formatBytes(last.blob.size));
            } else {
              PW.download(out.blob, out.name); last = out;
              PW.clear(result).append('Saved ', h('b', null, out.name), ' · ' + PW.formatBytes(out.blob.size) + (out.note ? ' · ' + out.note : (spec.showSaving ? ' (was ' + PW.formatBytes(before) + ')' : '')));
            }
            progress.set(1, 'Done'); progress.done();
          } catch (e) { PW.toast((e && e.message) || String(e), 'error'); progress.done(); }
          finally { busy = false; refresh(); }
        }

        return {
          load: (files, sample) => sh.load(files, sample), opts: o, shell: sh,
          get doc() { return doc; }, get grid() { return grid; }, get bar() { return bar; }, get last() { return last; }, get busy() { return busy; },
          set(k, v) { o[k] = v; if (panel) panel.refresh(); refresh(); preview(); },
          run: (i) => runAction(spec.actions[i || 0]),
          preview: () => spec.preview(ctx(), grid.pages[grid.cur] ? grid.pages[grid.cur].index : 0),
          refresh,
        };
      },
    };
  };

  /** Mount a tool in a test page and load files: { api, run(i) -> new downloads, done() } */
  K.mountForTest = async (t, def, files) => {
    const host = t.document.createElement('div'); t.document.body.appendChild(host);
    const outer = def.mount(host), api = outer.ready ? await outer.ready : outer;
    await api.load(files);
    await t.sleep(30);
    return {
      host, api,
      async run(i) { const n0 = t.downloads.length; await api.run(i); return t.downloads.slice(n0); },
      done() { host.remove(); },
    };
  };
  /** The wrapper every K.tool-based tool file uses, so the kit loads on demand. */
  K.mountWith = (root, specFn) => {
    const ready = Promise.resolve(PW.pdfKit.tool(specFn(PW.pdfKit)).mount(root));
    return { load: async (f, s) => (await ready).load(f, s), ready };
  };

  /** Helpers for tool self-tests: page count, page text by pdf.js, sizes and rotations by pdf-lib. */
  K.inspect = async (blobOrBytes) => {
    const bytes = blobOrBytes instanceof Uint8Array ? blobOrBytes : await K.bytesOf(blobOrBytes);
    const doc = await K.load(bytes);
    const v = await K.openView(bytes);
    const texts = [];
    for (let i = 1; i <= v.numPages; i++) {
      const tc = await (await v.getPage(i)).getTextContent();
      texts.push(tc.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim());
    }
    v.destroy();
    return { bytes, doc, count: doc.getPageCount(), texts, head: String.fromCharCode(...bytes.slice(0, 5)), frames: doc.getPages().map(K.frame) };
  };
})(window.PW);
