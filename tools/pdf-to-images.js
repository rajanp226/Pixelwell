/* PDF to Images: render PDF pages as PNG, JPG or WebP with pdf.js.
 * Page thumbnails with select all/none/invert/odd/even and ranges like "1-3, 5", resolution by DPI, scale or width,
 * JPG/WebP quality, page background (colour or transparent), annotations on or off, a live preview of the
 * selected page, password-protected files, progress for long documents, one page or a ZIP named after the PDF.
 * Also exports a small kit (pdf.js loading, page rendering, ranges) that the PDF image extractor reuses. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ------------------------------------------------------------------ *
   * pdf.js needs ReadableStream. Every current browser has it; this tiny
   * stand-in only installs itself where it is missing (old engines, jsdom).
   * ------------------------------------------------------------------ */
  function ensureStreams() {
    if (typeof window.ReadableStream === 'function') return;
    class MiniReadableStream {
      constructor(src, strategy) {
        src = src || {}; strategy = strategy || {};
        const self = this;
        this._src = src; this._q = []; this._qs = 0; this._hwm = strategy.highWaterMark == null ? 1 : strategy.highWaterMark;
        this._sizeOf = strategy.size || (() => 1); this._reqs = []; this._closeReq = false; this._closed = false; this._err = null;
        this._started = false; this._pulling = false; this._again = false;
        this._ctrl = {
          get desiredSize() { return self._err ? null : self._closed ? 0 : self._hwm - self._qs; },
          enqueue(chunk) {
            if (self._closeReq || self._closed || self._err) return;
            if (self._reqs.length) self._reqs.shift().res({ value: chunk, done: false });
            else { const s = +self._sizeOf(chunk) || 0; self._q.push([chunk, s]); self._qs += s; }
            self._pull();
          },
          close() { if (self._closeReq) return; self._closeReq = true; if (!self._q.length) self._finish(); },
          error(e) {
            if (self._err || self._closed) return;
            self._err = e || new Error('Stream error'); self._q = []; self._qs = 0;
            self._reqs.splice(0).forEach((r) => r.rej(self._err));
          },
        };
        Promise.resolve().then(() => src.start && src.start(this._ctrl)).then(() => { this._started = true; this._pull(); }, (e) => this._ctrl.error(e));
      }
      _finish() { this._closed = true; this._reqs.splice(0).forEach((r) => r.res({ value: undefined, done: true })); }
      _pull() {
        if (!this._started || this._closeReq || this._closed || this._err || !this._src.pull) return;
        if (this._pulling) { this._again = true; return; }
        if (!this._reqs.length && this._ctrl.desiredSize <= 0) return;
        this._pulling = true;
        Promise.resolve().then(() => this._src.pull(this._ctrl)).then(() => {
          this._pulling = false;
          if (this._again) { this._again = false; this._pull(); }
        }, (e) => this._ctrl.error(e));
      }
      _read() {
        if (this._err) return Promise.reject(this._err);
        if (this._q.length) {
          const [v, s] = this._q.shift(); this._qs -= s;
          if (this._closeReq && !this._q.length) this._finish(); else this._pull();
          return Promise.resolve({ value: v, done: false });
        }
        if (this._closed) return Promise.resolve({ value: undefined, done: true });
        const p = new Promise((res, rej) => this._reqs.push({ res, rej }));
        this._pull();
        return p;
      }
      cancel(reason) {
        this._closed = true; this._q = []; this._qs = 0;
        this._reqs.splice(0).forEach((r) => r.res({ value: undefined, done: true }));
        return Promise.resolve(this._src.cancel && this._src.cancel(reason));
      }
      getReader() { return { read: () => this._read(), cancel: (r) => this.cancel(r), releaseLock() {}, closed: Promise.resolve() }; }
    }
    window.ReadableStream = MiniReadableStream;
  }

  async function pdfjs() { ensureStreams(); return PW.lib('pdfjs'); }

  function isPdf(bytes) {
    const n = Math.min(bytes.length - 4, 1024);
    for (let i = 0; i < n; i++) if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
    return false;
  }

  class PasswordCancelled extends Error { constructor() { super('No password given.'); this.cancelled = true; } }

  /**
   * Open a PDF with pdf.js. o.askPassword(wrongBefore) -> Promise<string|null>; null gives up.
   * o.rawImages: true asks pdf.js for plain pixel arrays instead of ImageBitmaps (used for image extraction).
   */
  async function openPdf(bytes, o) {
    o = o || {};
    const lib = await pdfjs();
    const params = { data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: true, password: o.password };
    if (o.rawImages) params.isOffscreenCanvasSupported = false;
    const task = lib.getDocument(params);
    let cancelled = false;
    task.onPassword = (update, reason) => {
      const wrong = reason === lib.PasswordResponses.INCORRECT_PASSWORD;
      if (!o.askPassword) { cancelled = true; task.destroy(); return; }
      Promise.resolve(o.askPassword(wrong)).then((pw) => {
        if (pw == null) { cancelled = true; task.destroy(); } else update(String(pw));
      }, () => { cancelled = true; task.destroy(); });
    };
    try { return await task.promise; }
    catch (e) {
      if (cancelled) throw new PasswordCancelled();
      if (e && e.name === 'PasswordException') throw new PasswordCancelled();
      if (e && e.name === 'InvalidPDFException') throw new Error('This file does not look like a valid PDF.');
      throw e;
    }
  }

  /* ------------------------------------------------------------------ *
   * Page ranges: "1-3, 5", "8-", "-4", "odd", "even", "last", "all"
   * ------------------------------------------------------------------ */
  function parseRange(text, max) {
    const set = new Set(), bad = [];
    const s = String(text || '').trim().toLowerCase().replace(/\s*(-|–|to)\s*/g, '-');
    if (!s) return { pages: [], bad, empty: true };
    for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
      let m;
      if (part === 'all') { for (let i = 1; i <= max; i++) set.add(i); }
      else if (part === 'odd' || part === 'even') { for (let i = part === 'odd' ? 1 : 2; i <= max; i += 2) set.add(i); }
      else if (part === 'last') { if (max) set.add(max); }
      else if ((m = part.match(/^(\d*|last)-(\d*|last)$/)) && (m[1] || m[2])) {
        const num = (v, d) => (v === 'last' ? max : v ? +v : d);
        let a = num(m[1], 1), b = num(m[2], max);
        if (a > b) [a, b] = [b, a];
        if (a > max || b < 1) { bad.push(part); continue; }
        for (let i = Math.max(1, a); i <= Math.min(max, b); i++) set.add(i);
      } else if (/^\d+$/.test(part)) {
        const n = +part; if (n < 1 || n > max) bad.push(part); else set.add(n);
      } else bad.push(part);
    }
    return { pages: Array.from(set).sort((a, b) => a - b), bad };
  }
  /** [1,2,3,5,7,8] -> "1-3, 5, 7-8" */
  function formatRange(list) {
    const a = Array.from(list).sort((x, y) => x - y), out = [];
    for (let i = 0; i < a.length; i++) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      out.push(j > i ? a[i] + '-' + a[j] : String(a[i])); i = j;
    }
    return out.join(', ');
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */
  const isSafari = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent || '');
  const MAX_PIXELS = isSafari ? 16777216 : 40e6, MAX_SIDE = isSafari ? 8192 : 16384;
  /** Factor (<= 1) that keeps a w x h canvas inside browser limits. */
  function capFactor(w, hh) { return Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, w * hh)), MAX_SIDE / Math.max(1, w), MAX_SIDE / Math.max(1, hh)); }

  /** Scale (pixels per PDF point) for one page from the resolution settings. */
  function scaleFor(page, o) {
    if (o.mode === 'scale') return PW.clamp(+o.scale || 1, 0.05, 20);
    if (o.mode === 'width') { const vp = page.getViewport({ scale: 1 }); return PW.clamp((+o.width || 1000) / vp.width, 0.01, 50); }
    return PW.clamp(+o.dpi || 150, 18, 2400) / 72;
  }
  /** Output size of a page in pixels, after the safety cap. */
  function outputSize(page, o) {
    const s = scaleFor(page, o), vp = page.getViewport({ scale: s });
    const f = capFactor(vp.width, vp.height);
    return { width: Math.max(1, Math.round(vp.width * f)), height: Math.max(1, Math.round(vp.height * f)), capped: f < 1, scale: s * f };
  }

  /**
   * Render one page. o: { scale, background: css colour or null (transparent), annotations: bool, onTask(task) }
   * Returns a canvas.
   */
  async function renderPage(page, o) {
    const lib = await pdfjs();
    let scale = o.scale || 1;
    let vp = page.getViewport({ scale });
    const f = capFactor(vp.width, vp.height);
    if (f < 1) { scale *= f; vp = page.getViewport({ scale }); }
    const c = PW.createCanvas(Math.max(1, Math.round(vp.width)), Math.max(1, Math.round(vp.height)));
    const task = page.render({
      canvasContext: PW.ctx2d(c), viewport: vp,
      background: o.background || 'rgba(0,0,0,0)',
      annotationMode: o.annotations === false ? lib.AnnotationMode.DISABLE : lib.AnnotationMode.ENABLE_STORAGE,
    });
    if (o.onTask) o.onTask(task);
    await task.promise;
    return c;
  }

  /** A small sample PDF (three pages) so the tool can be tried without a file. */
  async function samplePdf() {
    const L = await PW.lib('pdflib');
    const doc = await L.PDFDocument.create();
    doc.setTitle('Pocketnimbus sample'); doc.setAuthor('Pocketnimbus');
    const font = await doc.embedFont(L.StandardFonts.Helvetica), bold = await doc.embedFont(L.StandardFonts.HelveticaBold);
    const ink = L.rgb(0.12, 0.11, 0.09), soft = L.rgb(0.45, 0.42, 0.38);
    const bytesOf = async (canvas, fmt) => new Uint8Array(await (await PW.encode(canvas, fmt, { quality: 0.86 })).arrayBuffer());
    const p1 = doc.addPage([595.28, 841.89]);
    p1.drawText('A sample document', { x: 56, y: 770, size: 28, font: bold, color: ink });
    p1.drawText('Page one has a photo. Page two has a picture with a see-through background.', { x: 56, y: 744, size: 11, font, color: soft });
    const photo = await doc.embedJpg(await bytesOf(PW.sampleImage(1200, 800, 0).canvas, 'jpeg'));
    p1.drawImage(photo, { x: 56, y: 380, width: 483, height: 322 });
    p1.drawText('Every page becomes its own image file.', { x: 56, y: 350, size: 12, font, color: ink });
    const p2 = doc.addPage([595.28, 841.89]);
    p2.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: L.rgb(0.96, 0.94, 0.9) });
    p2.drawText('Shapes and colour', { x: 56, y: 770, size: 28, font: bold, color: ink });
    const badge = PW.createCanvas(400, 400), bx = PW.ctx2d(badge);
    bx.fillStyle = '#e4572e'; bx.beginPath(); bx.arc(200, 200, 180, 0, Math.PI * 2); bx.fill();
    bx.fillStyle = '#f6f2eb'; bx.beginPath(); bx.arc(200, 200, 90, 0, Math.PI * 2); bx.fill();
    const png = await doc.embedPng(await bytesOf(badge, 'png'));
    p2.drawImage(png, { x: 147, y: 330, width: 300, height: 300 });
    ['#2f5d54', '#d9a66b', '#8fb8de', '#7a5a8c'].forEach((col, i) => {
      const c = PW.hexToRgb(col);
      p2.drawRectangle({ x: 56 + i * 124, y: 180, width: 110, height: 110, color: L.rgb(c.r / 255, c.g / 255, c.b / 255) });
    });
    const p3 = doc.addPage([841.89, 595.28]);
    p3.drawText('A landscape page', { x: 56, y: 520, size: 28, font: bold, color: ink });
    for (let i = 0; i < 12; i++) {
      const v = 60 + 40 * Math.sin(i * 0.9) + i * 14;
      p3.drawRectangle({ x: 70 + i * 58, y: 90, width: 40, height: v * 1.6, color: L.rgb(0.18 + i * 0.05, 0.36, 0.33) });
    }
    p3.drawLine({ start: { x: 60, y: 88 }, end: { x: 780, y: 88 }, thickness: 1.5, color: ink });
    const bytes = await doc.save();
    return new File([bytes], 'pocketnimbus-sample.pdf', { type: 'application/pdf' });
  }

  const pad = (n, total) => String(n).padStart(Math.max(2, String(total).length), '0');
  const ptToMm = (v) => v * 25.4 / 72;
  function paperName(w, hh) {
    const a = Math.min(w, hh), b = Math.max(w, hh);
    const named = [['A3', 841.89, 1190.55], ['A4', 595.28, 841.89], ['A5', 419.53, 595.28], ['Letter', 612, 792], ['Legal', 612, 1008], ['Tabloid', 792, 1224]];
    const hit = named.find(([, x, y]) => Math.abs(x - a) < 2 && Math.abs(y - b) < 2);
    return hit ? hit[0] + (w > hh ? ' landscape' : '') : '';
  }

  const DEFAULTS = { format: 'png', quality: 90, mode: 'dpi', dpi: 150, scale: 2, width: 1600, bg: '#ffffff', transparent: false, annotations: true };

  PW.addStyle('pdf-to-images', `
    .p2i-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .p2i-head h3 { margin: 0; }
    .p2i-tools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .p2i-range { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
    .p2i-range label { font-size: 13px; color: var(--ink-2); font-weight: 550; }
    .p2i-range .input { flex: 1; min-width: 160px; font-family: var(--mono); font-size: 13px; }
    .p2i-range .p2i-err { flex-basis: 100%; font-size: 12.5px; color: var(--persimmon-ink); }
    .p2i-range .p2i-err:empty { display: none; }
    .p2i-grid { grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); }
    .p2i-grid figure { position: relative; cursor: pointer; transition: box-shadow .15s, opacity .15s; user-select: none; margin: 0; }
    .p2i-grid figure:not(.on) { opacity: .55; }
    .p2i-grid figure.on { box-shadow: 0 0 0 2px var(--ink); }
    .p2i-grid figure.cur { box-shadow: 0 0 0 2px var(--persimmon); }
    .p2i-thumb { display: grid; place-items: center; border-radius: 6px; overflow: hidden; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 12px 12px; max-height: 190px; }
    .p2i-thumb canvas { width: 100%; height: 100%; object-fit: contain; display: block; }
    .p2i-thumb .p2i-wait { font-size: 12px; color: var(--muted); }
    .p2i-check { position: absolute; top: 12px; left: 12px; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; background: rgba(255,255,255,.9); box-shadow: 0 0 0 1px var(--line-2); color: var(--ink); }
    .p2i-grid figure.on .p2i-check { background: var(--ink); color: #fff; box-shadow: none; }
    .p2i-dl { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border-radius: 8px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.92); box-shadow: 0 0 0 1px var(--line); cursor: pointer; opacity: 0; transition: opacity .15s; }
    .p2i-grid figure:hover .p2i-dl, .p2i-dl:focus-visible { opacity: 1; }
    .p2i-grid figcaption { font-size: 12px; color: var(--muted); padding-top: 6px; text-align: center; }
    .p2i-pass { max-width: 440px; margin: 24px auto; display: grid; gap: 12px; text-align: center; }
    .p2i-pass > .pw-icon { justify-self: center; color: var(--ochre); }
    .p2i-pass h3 { margin: 0; font-size: 18px; }
    .p2i-pass p { margin: 0; color: var(--muted); font-size: 14px; }
    .p2i-pass form { display: flex; gap: 8px; }
    .p2i-pass .p2i-err { color: var(--persimmon-ink); }
    .p2i-actions { display: flex; flex-direction: column; gap: 8px; }
    .p2i-hidden { display: none !important; }
  `);

  PW.define('pdf-to-images', {
    testFiles: ['document.pdf'],
    mountWait: 1500,
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:pdf-to-images', {}));
      const save = PW.debounce(() => PW.store.set('opts:pdf-to-images', o), 300);
      let doc = null, base = 'document', cur = 1, selected = new Set(), gen = 0, sizes = [], canWebp = false;
      let infoEl, gridEl, selCount, rangeInp, rangeErr, panel, sizeNote, progress, dlMain, dlOne, dlAll, cancelBtn, passCard, pagesCard, infoCard;
      let previewTask = null, busy = false, stopFlag = false;
      const thumbs = [];
      const ready = PW.canEncode('webp').then((v) => { canWebp = v; if (!v && o.format === 'webp') o.format = 'png'; });

      // Render jobs run one after another so thumbnails, preview and export never fight over a page.
      let queue = Promise.resolve();
      const run = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

      const sh = PW.shell(root, {
        mode: 'file', accept: '.pdf,application/pdf', title: 'Drop a PDF', icon: 'file-scan',
        hint: 'Every page becomes a PNG, JPG or WebP image. Pick pages, set the resolution, download one or a ZIP.',
        async onReady(sh) {
          await ready;
          passCard = h('div', { class: 'out-card p2i-hidden' });
          sh.main.insertBefore(passCard, sh.stage);

          gridEl = h('div', { class: 'grid-out p2i-grid' });
          selCount = h('span', { class: 'tag' });
          rangeInp = h('input', { type: 'text', class: 'input', id: 'p2i-range', placeholder: 'For example 1-3, 5, 8-', spellcheck: false });
          rangeErr = h('span', { class: 'p2i-err' });
          const applyRange = () => {
            if (!doc) return;
            const r = parseRange(rangeInp.value, doc.numPages);
            rangeErr.textContent = r.bad.length ? 'Skipped ' + r.bad.join(', ') + '. This PDF has ' + doc.numPages + ' pages.' : '';
            if (r.empty) { selected = new Set(range1(doc.numPages)); paintSel(false); return; }
            selected = new Set(r.pages); if (r.pages.length) cur = r.pages[0];
            paintSel(false); preview();
          };
          rangeInp.addEventListener('change', applyRange);
          rangeInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyRange(); } });
          const tb = (label, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { if (!doc) return; fn(); paintSel(); } }, label);
          pagesCard = h('div', { class: 'out-card' },
            h('div', { class: 'p2i-head' }, h('h3', null, 'Pages ', selCount), h('div', { class: 'p2i-tools' },
              tb('All', () => { for (let i = 1; i <= doc.numPages; i++) selected.add(i); }),
              tb('None', () => selected.clear()),
              tb('Invert', () => { for (let i = 1; i <= doc.numPages; i++) selected.has(i) ? selected.delete(i) : selected.add(i); }),
              tb('Odd', () => { selected.clear(); for (let i = 1; i <= doc.numPages; i += 2) selected.add(i); }),
              tb('Even', () => { selected.clear(); for (let i = 2; i <= doc.numPages; i += 2) selected.add(i); }))),
            h('div', { class: 'p2i-range' }, h('label', { for: 'p2i-range' }, 'Pages'), rangeInp,
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: applyRange }, 'Select'), rangeErr),
            gridEl);
          sh.main.appendChild(pagesCard);
          infoEl = h('table', { class: 'kv' });
          infoCard = h('div', { class: 'out-card' }, h('h3', null, 'About this PDF'), infoEl);
          sh.main.appendChild(infoCard);

          const fmts = [['png', 'PNG'], ['jpeg', 'JPG']].concat(canWebp ? [['webp', 'WebP']] : []);
          sizeNote = h('p', { class: 'panel-note' });
          panel = PW.ui.panel([
            { type: 'section', label: 'Image format' },
            { type: 'seg', key: 'format', options: fmts },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 90, when: (s) => s.format !== 'png' },
            { type: 'section', label: 'Resolution' },
            { type: 'seg', key: 'mode', options: [['dpi', 'DPI'], ['scale', 'Scale'], ['width', 'Width']] },
            { type: 'chips', key: 'dpi', label: 'Dots per inch', when: (s) => s.mode === 'dpi',
              options: [72, 96, 150, 200, 300, 600].map((v) => ({ label: v + (v === 72 ? ' screen' : v === 150 ? ' good' : v === 300 ? ' print' : ''), value: v })) },
            { type: 'number', key: 'dpi', label: 'Custom DPI', min: 18, max: 2400, unit: 'dpi', when: (s) => s.mode === 'dpi' },
            { type: 'slider', key: 'scale', label: 'Scale', min: 0.25, max: 8, step: 0.25, reset: 2, fmt: (v) => v + '×', when: (s) => s.mode === 'scale', hint: '1× is 72 DPI.' },
            { type: 'number', key: 'width', label: 'Width of each page', min: 16, max: 16384, unit: 'px', when: (s) => s.mode === 'width', hint: 'Height follows the shape of each page.' },
            { type: 'custom', render: () => sizeNote },
            { type: 'section', label: 'Page' },
            { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'Keeps empty areas see-through. PNG and WebP only.', when: (s) => s.format !== 'jpeg' },
            { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.format === 'jpeg' || !s.transparent, swatches: ['#ffffff', '#f6f2eb', '#000000'] },
            { type: 'toggle', key: 'annotations', label: 'Include annotations and form fields', hint: 'Comments, stamps and filled-in form values drawn on the page.' },
          ], o, () => { save(); paintSize(); paintButtons(); preview(); });
          sh.panelBody.appendChild(panel);

          progress = PW.ui.progress();
          dlMain = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('folder-down', 18), h('span', null, 'Download'));
          dlMain.addEventListener('click', () => downloadSelected());
          dlOne = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('download', 17), h('span', null, 'Download this page'));
          dlOne.addEventListener('click', () => downloadPage(cur));
          dlAll = h('button', { type: 'button', class: 'btn btn-ghost btn-block' }, PW.icon('folder-down', 17), h('span', null, 'Download all pages as ZIP'));
          dlAll.addEventListener('click', () => { if (doc) downloadList(range1(doc.numPages), true); });
          cancelBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', hidden: true, onClick: () => { stopFlag = true; } }, PW.icon('x', 15), 'Stop');
          sh.footer.appendChild(h('div', { class: 'export' },
            h('div', { class: 'export-head' }, h('span', null, 'Export')),
            h('div', { class: 'p2i-actions' }, dlMain, dlOne, dlAll, progress, cancelBtn)));
        },
        async onLoad(items) { await ready; await openFile(items[0]); },
        onReset() { closeDoc(); },
      });

      // The sample button hands us a picture; open a small generated PDF instead.
      const baseLoad = sh.load;
      sh.load = async (files, sample) => {
        if (sample) { try { files = [await samplePdf()]; } catch (e) { PW.toast(e.message, 'error'); return; } }
        return baseLoad(files, null);
      };

      function range1(n) { return Array.from({ length: n }, (_, i) => i + 1); }
      function closeDoc() {
        gen++; stopFlag = true;
        if (previewTask) { try { previewTask.cancel(); } catch (e) { /* finished */ } previewTask = null; }
        if (doc) { try { doc.destroy(); } catch (e) { /* ignore */ } }
        doc = null; thumbs.length = 0; sizes = [];
      }

      function askPassword(wrong) {
        return new Promise((resolve) => {
          const inp = h('input', { type: 'password', class: 'input', placeholder: 'Password', autocomplete: 'off', 'aria-label': 'PDF password' });
          const done = (v) => { passCard.classList.add('p2i-hidden'); PW.clear(passCard); toggleMain(true); resolve(v); };
          const form = h('form', null, inp, h('button', { type: 'submit', class: 'btn btn-primary' }, PW.icon('lock-keyhole', 16), 'Unlock'));
          form.addEventListener('submit', (e) => { e.preventDefault(); done(inp.value); });
          PW.clear(passCard).append(h('div', { class: 'p2i-pass' },
            PW.icon('lock', 30), h('h3', null, 'This PDF is protected'),
            h('p', { class: wrong ? 'p2i-err' : '' }, wrong ? 'That password did not work. Try again.' : 'Type its password to open it. The password stays on this device.'),
            form, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => done(null) }, 'Cancel')));
          passCard.classList.remove('p2i-hidden'); toggleMain(false);
          setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 30);
        });
      }
      function toggleMain(on) { [sh.stage, pagesCard, infoCard].forEach((el) => el && el.classList.toggle('p2i-hidden', !on)); }

      async function openFile(f) {
        closeDoc();
        const my = gen; stopFlag = false;
        let bytes;
        try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { PW.toast('This file could not be read.', 'error'); return; }
        if (!isPdf(bytes)) { PW.toast((f.name || 'This file') + ' is not a PDF.', 'error'); if (sh.ws) sh.ws.reset.click(); return; }
        base = PW.baseName(f.name || 'document');
        sh.stage.busy(true);
        let d;
        try { d = await openPdf(bytes, { askPassword }); }
        catch (e) {
          sh.stage.busy(false);
          if (my !== gen) return;
          PW.toast(e.cancelled ? 'The PDF stays locked without its password.' : (e.message || 'This PDF could not be opened.'), 'error');
          if (sh.ws) sh.ws.reset.click();
          return;
        }
        sh.stage.busy(false);
        if (my !== gen) { d.destroy(); return; }
        doc = d; cur = 1; selected = new Set(range1(doc.numPages)); sizes = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ w: vp.width, h: vp.height });
          if (i % 50 === 0) progress.set(i / doc.numPages, 'Reading pages: ' + i + ' of ' + doc.numPages);
        }
        rangeInp.value = ''; rangeErr.textContent = '';
        await paintInfo(bytes.length);
        buildGrid(); paintSel(); preview();
        renderThumbs(my);
      }

      async function paintInfo(size) {
        let meta = {};
        try { meta = await doc.getMetadata(); } catch (e) { /* no metadata */ }
        const info = meta.info || {};
        const s0 = sizes[0], mixed = sizes.some((s) => Math.abs(s.w - s0.w) > 1 || Math.abs(s.h - s0.h) > 1);
        const name = paperName(s0.w, s0.h);
        const rows = [['Pages', doc.numPages],
          ['Page size', (mixed ? 'Mixed. First page: ' : '') + Math.round(ptToMm(s0.w)) + ' × ' + Math.round(ptToMm(s0.h)) + ' mm (' + (s0.w / 72).toFixed(2) + ' × ' + (s0.h / 72).toFixed(2) + ' in)' + (name ? ', ' + name : '')],
          ['File size', PW.formatBytes(size)]];
        if (info.Title) rows.push(['Title', info.Title]);
        if (info.Author) rows.push(['Author', info.Author]);
        if (info.Producer || info.Creator) rows.push(['Made with', info.Producer || info.Creator]);
        if (info.PDFFormatVersion) rows.push(['PDF version', info.PDFFormatVersion]);
        rows.push(['Password', info.EncryptFilterName ? 'Yes, unlocked for this visit' : 'None']);
        PW.clear(infoEl).appendChild(h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v))))));
      }

      function buildGrid() {
        PW.clear(gridEl); thumbs.length = 0;
        for (let i = 1; i <= doc.numPages; i++) {
          const n = i, s = sizes[i - 1];
          const box = h('div', { class: 'p2i-thumb', style: { aspectRatio: s.w + ' / ' + s.h } }, h('span', { class: 'p2i-wait' }, String(n)));
          const dl = h('button', { type: 'button', class: 'p2i-dl', title: 'Download page ' + n }, PW.icon('download', 14));
          dl.addEventListener('click', (e) => { e.stopPropagation(); downloadPage(n); });
          const fig = h('figure', { class: 'on', title: 'Click to select or unselect and preview' },
            box, h('span', { class: 'p2i-check' }, PW.icon('check', 13)), dl, h('figcaption', null, 'Page ' + n));
          fig.addEventListener('click', () => { selected.has(n) ? selected.delete(n) : selected.add(n); cur = n; paintSel(); preview(); });
          gridEl.appendChild(fig); thumbs.push({ fig, box });
        }
      }

      async function renderThumbs(my) {
        const total = doc.numPages, show = total > 4;
        for (let i = 1; i <= total; i++) {
          if (my !== gen) return;
          if (show && !busy) progress.set((i - 1) / total, 'Making thumbnails: ' + i + ' of ' + total);
          try {
            await run(async () => {
              if (my !== gen) return;
              const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 });
              const c = await renderPage(page, { scale: Math.min(2, 240 / Math.max(vp.width, vp.height)), background: '#ffffff', annotations: o.annotations });
              if (my !== gen) return;
              PW.clear(thumbs[i - 1].box).appendChild(c);
            });
          } catch (e) { if (my === gen && thumbs[i - 1]) PW.clear(thumbs[i - 1].box).appendChild(h('span', { class: 'p2i-wait' }, 'No preview')); }
          await PW.nextFrame();
        }
        if (my === gen && show && !busy) { progress.set(1, 'Thumbnails ready'); progress.done(); }
      }

      function paintSel(syncRange) {
        if (!doc) return;
        thumbs.forEach((t, i) => { t.fig.classList.toggle('on', selected.has(i + 1)); t.fig.classList.toggle('cur', i + 1 === cur); });
        selCount.textContent = selected.size + ' of ' + doc.numPages + ' selected';
        if (syncRange !== false && document.activeElement !== rangeInp) { rangeInp.value = selected.size === doc.numPages ? '' : formatRange(selected); rangeErr.textContent = ''; }
        paintButtons(); paintSize();
      }
      function paintButtons() {
        if (!dlMain || !doc) return;
        const n = selected.size, ext = PW.FORMAT_LABEL[o.format] || o.format.toUpperCase();
        dlMain.lastChild.textContent = n === 0 ? 'Select pages to download' : n === 1 ? 'Download page ' + Array.from(selected)[0] + ' as ' + ext : 'Download ' + n + ' pages as ZIP';
        dlMain.disabled = busy || n === 0;
        dlOne.lastChild.textContent = 'Download page ' + cur + ' only';
        dlOne.disabled = busy; dlAll.disabled = busy;
      }
      async function paintSize() {
        if (!doc || !sizeNote) return;
        const n = cur, page = await doc.getPage(n), s = outputSize(page, o);
        if (n !== cur) return;
        sizeNote.textContent = 'Page ' + n + ' saves at ' + s.width + ' × ' + s.height + ' px' + (s.capped ? ', scaled down to stay within what this browser can draw.' : '.');
      }

      function renderOpts(scale) {
        const transparent = o.format !== 'jpeg' && o.transparent;
        return { scale, background: transparent ? null : o.bg, annotations: o.annotations };
      }

      const preview = PW.debounce(() => {
        if (!doc) return;
        const my = gen, n = cur;
        if (previewTask) { try { previewTask.cancel(); } catch (e) { /* finished */ } }
        sh.stage.busy(true);
        run(async () => {
          if (my !== gen || n !== cur) return;
          const page = await doc.getPage(n), out = outputSize(page, o), vp = page.getViewport({ scale: 1 });
          const pscale = Math.min(out.scale, 1600 / Math.max(vp.width, vp.height));
          const c = await renderPage(page, Object.assign(renderOpts(pscale), { onTask: (t) => { previewTask = t; } }));
          previewTask = null;
          if (my !== gen || n !== cur) return;
          sh.stage.show(c);
          sh.stage.caption('Page ' + n + ' of ' + doc.numPages + ' · saves at ' + out.width + ' × ' + out.height + ' px as ' + (PW.FORMAT_LABEL[o.format] || o.format));
        }).catch((e) => { if (!/cancel/i.test(((e && e.name) || '') + ' ' + ((e && e.message) || ''))) PW.toast((e && e.message) || 'This page could not be drawn.', 'error'); })
          .finally(() => { if (my === gen) sh.stage.busy(false); });
        paintButtons();
      }, 120);

      async function encodePage(n) {
        const page = await doc.getPage(n), out = outputSize(page, o);
        const c = await run(() => renderPage(page, renderOpts(out.scale)));
        return PW.encode(c, o.format, { quality: o.quality / 100, background: o.format === 'jpeg' ? o.bg : null });
      }
      const pageName = (n) => base + '-page-' + pad(n, doc.numPages) + '.' + (o.format === 'jpeg' ? 'jpg' : o.format);

      async function downloadPage(n) {
        if (!doc || busy) return;
        setBusy(true);
        try { PW.download(await encodePage(n), pageName(n)); }
        catch (e) { PW.toast((e && e.message) || String(e), 'error'); }
        setBusy(false);
      }
      function downloadSelected() {
        if (!doc) return;
        const list = Array.from(selected).sort((a, b) => a - b);
        if (!list.length) { PW.toast('Select at least one page first.', 'error'); return; }
        return downloadList(list, false);
      }
      async function downloadList(list, forceZip) {
        if (!doc || busy) return;
        if (list.length === 1 && !forceZip) return downloadPage(list[0]);
        setBusy(true); stopFlag = false; cancelBtn.hidden = false;
        const my = gen, files = [];
        try {
          for (let k = 0; k < list.length; k++) {
            if (stopFlag || my !== gen) { PW.toast('Stopped. Nothing was saved.'); progress.done(); return; }
            progress.set(k / list.length, 'Rendering page ' + list[k] + ' (' + (k + 1) + ' of ' + list.length + ')');
            files.push({ name: pageName(list[k]), blob: await encodePage(list[k]) });
            await PW.nextFrame();
          }
          progress.set(1, 'Zipping ' + files.length + ' images…');
          PW.download(await PW.zip(files), base + '.zip');
          progress.set(1, 'Done. ' + files.length + ' images saved.'); progress.done();
        } catch (e) { PW.toast((e && e.message) || String(e), 'error'); progress.done(); }
        finally { setBusy(false); cancelBtn.hidden = true; }
      }
      function setBusy(on) { busy = on; paintButtons(); }

      return {
        load: (files, sample) => sh.load(files, sample), opts: o, shell: sh,
        get doc() { return doc; }, get selected() { return selected; }, get current() { return cur; },
        select(list) { selected = new Set(list); paintSel(); },
        setRange(text) { rangeInp.value = text; rangeInp.dispatchEvent(new Event('change')); },
        set(k, v) { o[k] = v; if (panel) panel.refresh(); paintSize(); paintButtons(); },
        go(n) { cur = n; paintSel(); preview(); },
        downloadPage, downloadSelected, downloadList, idle: () => queue,
      };
    },

    kit: { ensureStreams, pdfjs, openPdf, isPdf, parseRange, formatRange, renderPage, capFactor, samplePdf, PasswordCancelled },

    async selfTest(t) {
      const PW = t.PW, fflate = await PW.lib('fflate');
      const kit = this.kit, out = [];
      // ranges
      const r1 = kit.parseRange('1-3, 5', 10), r2 = kit.parseRange('8-, x, 40', 10), r3 = kit.parseRange('odd', 5);
      out.push({ name: 'page ranges parse', ok: r1.pages.join() === '1,2,3,5' && r2.pages.join() === '8,9,10' && r2.bad.join() === 'x,40' && r3.pages.join() === '1,3,5' && kit.formatRange([1, 2, 3, 5, 7, 8]) === '1-3, 5, 7-8', info: r1.pages + ' / ' + r2.pages + ' / ' + r2.bad });

      // render at a given DPI: document.pdf pages are A4 (595 x 842 pt)
      const bytes = new Uint8Array(await t.files['document.pdf'].arrayBuffer());
      const doc = await kit.openPdf(bytes);
      const p1 = await doc.getPage(1), p2 = await doc.getPage(2);
      const c72 = await kit.renderPage(p1, { scale: 1, background: '#ffffff' });
      const c150 = await kit.renderPage(p1, { scale: 150 / 72, background: '#ffffff' });
      out.push({ name: 'two pages, sizes follow the DPI', ok: doc.numPages === 2 && c72.width === 595 && c72.height === 842 && c150.width === 1240 && c150.height === 1754, info: doc.numPages + ' pages, ' + c72.width + 'x' + c72.height + ', ' + c150.width + 'x' + c150.height });
      const st = t.stats(c72);
      out.push({ name: 'page 1 shows its photo', ok: st.transparent === 0 && st.mean < 235 && st.mean > 60, info: 'mean ' + st.mean.toFixed(1) });
      const clear = await kit.renderPage(p2, { scale: 1, background: null }), solid = await kit.renderPage(p2, { scale: 1, background: '#000000' });
      const tc = t.stats(clear), ts = t.stats(solid);
      out.push({ name: 'transparent background keeps empty areas clear', ok: tc.transparent > 0.5 && ts.transparent === 0, info: (tc.transparent * 100).toFixed(1) + '% clear vs ' + (ts.transparent * 100).toFixed(1) + '%' });
      doc.destroy();

      // password-protected file (RC4, user password "pixel"): left half red, right half blue
      const locked = Uint8Array.from(atob(LOCKED_PDF), (c) => c.charCodeAt(0));
      const asked = [];
      const ldoc = await kit.openPdf(locked, { askPassword: (wrong) => { asked.push(wrong); return asked.length === 1 ? 'nope' : 'pixel'; } });
      const lc = await kit.renderPage(await ldoc.getPage(1), { scale: 1, background: '#ffffff' });
      const px = (x, y) => Array.from(PW.ctx2d(lc).getImageData(x, y, 1, 1).data.slice(0, 3));
      out.push({ name: 'password prompt: wrong then right', ok: asked.join() === 'false,true' && lc.width === 200 && px(40, 50).join() === '255,0,0' && px(160, 50).join() === '0,0,255', info: asked.join() + ' ' + px(40, 50) + ' ' + px(160, 50) });
      let refused = false;
      try { await kit.openPdf(locked, { askPassword: () => null }); } catch (e) { refused = !!e.cancelled; }
      out.push({ name: 'cancelling the password stops cleanly', ok: refused });
      ldoc.destroy();

      // the sample button builds a three-page PDF
      const sdoc = await kit.openPdf(new Uint8Array(await (await kit.samplePdf()).arrayBuffer()));
      const sp3 = await sdoc.getPage(3), sv = sp3.getViewport({ scale: 1 });
      out.push({ name: 'sample PDF has three pages, the last in landscape', ok: sdoc.numPages === 3 && sv.width > sv.height, info: sdoc.numPages + ' pages' });
      sdoc.destroy();

      // the real UI with a locked file: type the password into the form
      const host0 = t.document.createElement('div'); t.document.body.appendChild(host0);
      const api0 = this.mount(host0);
      const loading = api0.load([new t.window.File([locked], 'secret.pdf', { type: 'application/pdf' })]);
      let form = null;
      for (let i = 0; i < 40 && !form; i++) { await t.sleep(25); form = host0.querySelector('.p2i-pass form'); }
      if (form) { form.querySelector('input').value = 'pixel'; form.dispatchEvent(new t.window.Event('submit', { cancelable: true })); }
      await loading;
      out.push({ name: 'password form unlocks the file in the page', ok: !!form && !!api0.doc && api0.doc.numPages === 1, info: form ? 'form shown' : 'no form' });
      host0.remove();

      // the real UI: select a range, download a ZIP and a single JPG
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['document.pdf']]);
      api.set('mode', 'dpi'); api.set('dpi', 72); api.set('format', 'png'); api.set('transparent', false);
      await api.idle(); await t.sleep(50);
      api.setRange('2');
      const one = api.selected.size === 1 && api.selected.has(2);
      api.select([1, 2]);
      const n0 = t.downloads.length;
      await api.downloadSelected();
      const zipDl = t.downloads[n0];
      let names = [];
      const dims = [];
      if (zipDl) {
        const files = fflate.unzipSync(await t.blobBytes(zipDl.blob));
        names = Object.keys(files).sort();
        for (const n of names) { const img = await PW.loadImageElement(new Blob([files[n]], { type: 'image/png' })); dims.push(img.width + 'x' + img.height); }
      }
      out.push({ name: 'ZIP named after the PDF holds both pages', ok: !!zipDl && zipDl.name === 'document.zip' && names.join() === 'document-page-01.png,document-page-02.png' && dims.join() === '595x842,595x842', info: (zipDl && zipDl.name) + ' ' + names.join() + ' ' + dims.join() });
      api.set('format', 'jpeg'); api.set('quality', 70); api.set('dpi', 150);
      await api.downloadPage(2);
      const jpg = t.downloads[t.downloads.length - 1], jb = jpg ? await t.blobBytes(jpg.blob) : [];
      const jimg = jpg ? await PW.loadImageElement(jpg.blob) : null;
      out.push({ name: 'single page as JPG at 150 DPI', ok: one && !!jpg && jpg.name === 'document-page-02.jpg' && jb[0] === 0xff && jb[1] === 0xd8 && jimg.width === 1240, info: jpg && jpg.name + ' ' + (jimg && jimg.width + 'x' + jimg.height) });
      host.remove();
      return out;
    },
  });

  // A tiny RC4-encrypted one-page PDF used by the self test (user password: pixel).
  const LOCKED_PDF = 'JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgPDQ3ODU1NTQyOTY+Cj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9UeXBlIC9QYWdlcwovQ291bnQgMQovS2lkcyBbIDQgMCBSIF0KPj4KZW5kb2JqCjMgMCBvYmoKPDwKL1R5cGUgL0NhdGFsb2cKL1BhZ2VzIDIgMCBSCj4+CmVuZG9iago0IDAgb2JqCjw8Ci9UeXBlIC9QYWdlCi9SZXNvdXJjZXMgPDwKPj4KL01lZGlhQm94IFsgMC4wIDAuMCAyMDAgMTAwIF0KL1BhcmVudCAyIDAgUgovQ29udGVudHMgNSAwIFIKPj4KZW5kb2JqCjUgMCBvYmoKPDwKL0xlbmd0aCA1Mwo+PgpzdHJlYW0KJIi+WscDM8VOpV0jlvZksNoVUqi7rJj9KjiQavK+kuIbYSBSBS2kVHRUOvuWKGh6i5JAnNMKZW5kc3RyZWFtCmVuZG9iago2IDAgb2JqCjw8Ci9WIDIKL1IgMwovTGVuZ3RoIDEyOAovUCA0Mjk0OTY3MjkyCi9GaWx0ZXIgL1N0YW5kYXJkCi9PIDxjOWVkMzEwNDc5MzhhMDQzYjEyMzk5ZmRkNzA5MWI1MTAzYWY5NzIzNzk0MGVmZjU1OTFkYTM1NjU4NjkyNGZkPgovVSA8NjNkN2QwZDZjMzJkNzhiZTc1NzA0ZjAzMTFjYTQ5NmEyOGJmNGU1ZTRlNzU4YTQxNjQwMDRlNTZmZmZhMDEwOD4KPj4KZW5kb2JqCnhyZWYKMCA3CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMDU5IDAwMDAwIG4gCjAwMDAwMDAxMTggMDAwMDAgbiAKMDAwMDAwMDE2NyAwMDAwMCBuIAowMDAwMDAwMjc3IDAwMDAwIG4gCjAwMDAwMDAzODAgMDAwMDAgbiAKdHJhaWxlcgo8PAovU2l6ZSA3Ci9Sb290IDMgMCBSCi9JbmZvIDEgMCBSCi9JRCBbIDwzMTY1MzI2MTMwMzEzNDYzNjUzNjMwMzIzODM3NjE2NTM1MzU2MTM4NjUzMTMyNjI2MzM4MzIzNjM1MzczNzM2PiA8MzE2NTMyNjEzMDMxMzQ2MzY1MzYzMDMyMzgzNzYxNjUzNTM1NjEzODY1MzEzMjYyNjMzODMyMzYzNTM3MzczNj4gXQovRW5jcnlwdCA2IDAgUgo+PgpzdGFydHhyZWYKNTk1CiUlRU9GCg==';
})(window.PW);
