/* Text to PDF: turns plain text (typed, pasted or from a .txt file) into a tidy PDF with real, searchable
 * text. Lines wrap to the page, long words are broken, and blank lines are kept. Page size, font, size,
 * line spacing, margins and page numbers can be set. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const FACES = { sans: ['Helvetica', 'HelveticaBold'], serif: ['TimesRoman', 'TimesRomanBold'], mono: ['Courier', 'CourierBold'] };
  const SAMPLE = 'A short note\n\nThis PDF was made from plain text. Lines that are too long for the page wrap onto the next line, and blank lines are kept, so paragraphs stay apart.\n\nShopping list:\n- Apples\n- Bread\n- Coffee\n\nThe text stays text, so you can search it and copy it in any PDF reader.';

  PW.addStyle('text-to-pdf', `
    .tp-area { width: 100%; min-height: 320px; resize: vertical; font-family: var(--mono); font-size: 13px; line-height: 1.5; }
    .tp-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; font-size: 12.5px; color: var(--muted); }
    .tp-bar .grow { flex: 1; }
    .tp-nav { display: flex; gap: 6px; align-items: center; justify-content: center; margin-top: 8px; font-size: 13px; }
  `);

  /** Split text into lines that fit `width` points: { lines: [string], } with '' for blank lines. */
  function wrap(text, font, size, width) {
    const out = [], fits = (s) => font.widthOfTextAtSize(s, size) <= width;
    for (const raw of String(text).replace(/\r\n?/g, '\n').split('\n')) {
      const para = raw.replace(/\t/g, '    ').replace(/\s+$/, '');
      if (!para) { out.push(''); continue; }
      const lead = para.match(/^ */)[0];
      let line = lead;
      for (const word of para.slice(lead.length).split(/ +/)) {
        const tryLine = line.trim() ? line + ' ' + word : line + word;
        if (fits(tryLine)) { line = tryLine; continue; }
        if (line.trim()) out.push(line);
        // a word longer than the line is broken into pieces
        let rest = word; line = '';
        while (!fits(rest)) {
          let n = rest.length - 1;
          while (n > 1 && !fits(rest.slice(0, n))) n--;
          out.push(rest.slice(0, n)); rest = rest.slice(n);
        }
        line = rest;
      }
      out.push(line);
    }
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    return out;
  }

  /** o: { size, orient, face, fontSize, spacing, margin (mm), numbers, heading, title } -> pdf-lib document */
  async function build(K, text, o) {
    const L = await K.lib(), doc = await L.PDFDocument.create();
    const [reg, bold] = FACES[o.face] || FACES.sans;
    const font = await doc.embedFont(L.StandardFonts[reg]), boldFont = await doc.embedFont(L.StandardFonts[bold]);
    let [pw, ph] = (K.PAPER[o.size] || K.PAPER.a4).map((v) => v * K.MM);
    if (o.orient === 'landscape') [pw, ph] = [ph, pw];
    const m = Math.max(5, +o.margin || 20) * K.MM, fs = Math.max(6, Math.min(40, +o.fontSize || 11)), lh = fs * (+o.spacing || 1.35);
    const width = pw - 2 * m, bottom = m + (o.numbers ? fs * 1.8 : 0);
    let lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'), head = null;
    if (o.heading && lines.length && lines[0].trim()) { head = lines.shift().trim(); while (lines.length && !lines[0].trim()) lines.shift(); }
    const color = L.rgb(0.1, 0.1, 0.1);
    let page = null, y = 0;
    const newPage = () => { page = doc.addPage([pw, ph]); y = ph - m - fs; };
    newPage();
    if (head) {
      const hs = fs * 1.6;
      for (const ln of wrap(K.safeText(boldFont, head), boldFont, hs, width)) { page.drawText(ln, { x: m, y: y - hs + fs, size: hs, font: boldFont, color }); y -= hs * 1.25; }
      y -= lh * 0.6;
    }
    // characters the font cannot draw become ?, line by line so the line breaks survive
    const clean = lines.map((l) => K.safeText(font, l.replace(/\t/g, '    '))).join('\n');
    for (const ln of wrap(clean, font, fs, width)) {
      if (y < bottom) newPage();
      if (ln) page.drawText(ln, { x: m, y, size: fs, font, color });
      y -= lh;
    }
    if (o.numbers) {
      const pages = doc.getPages(), ns = Math.max(7, fs * 0.8);
      pages.forEach((p, i) => { const s = (i + 1) + ' / ' + pages.length, w = font.widthOfTextAtSize(s, ns); p.drawText(s, { x: (pw - w) / 2, y: m * 0.6, size: ns, font, color: L.rgb(0.45, 0.45, 0.45) }); });
    }
    const title = String(o.title || head || '').trim();
    if (title) doc.setTitle(title);
    doc.setCreator('Pocketnimbus');
    return doc;
  }

  const DEFAULTS = { size: 'a4', orient: 'portrait', face: 'sans', fontSize: 11, spacing: 1.35, margin: 20, numbers: true, heading: false, title: '', filename: 'text' };

  function mountText(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:text-to-pdf', {}));
    const save = PW.debounce(() => PW.store.set('opts:text-to-pdf', o), 300);
    let sh = null, area, stats, info, progress, result, dlBtn, navEl, pageNo = 1, pageCount = 0, busy = false, gen = 0;

    const fileName = () => K.fileName(String(o.filename || '').trim().replace(/\.pdf$/i, '') || 'text');

    function paint() {
      if (!area) return;
      const t = area.value, words = (t.match(/\S+/g) || []).length;
      stats.textContent = t ? words.toLocaleString() + ' words · ' + t.length.toLocaleString() + ' characters' : 'No text yet.';
      info.textContent = t.trim() ? (pageCount ? K.plural(pageCount, 'page') + ' in ' + fileName() + '.' : '') : 'Type or paste some text first.';
      dlBtn.disabled = busy || !t.trim();
    }

    const redraw = PW.debounce(async () => {
      if (!sh || !sh.stage || !root.isConnected) return;   // the tool was closed
      const my = ++gen;
      if (!area.value.trim()) { pageCount = 0; PW.clear(navEl); sh.stage.show(null); paint(); return; }
      try {
        const d = await build(K, area.value, o);
        if (my !== gen || !root.isConnected) return;
        pageCount = d.getPageCount();
        pageNo = Math.min(Math.max(1, pageNo), pageCount);
        const v = await K.openView(await d.save());
        try {
          const c = await K.thumb(v, pageNo, 1100);
          if (my === gen) sh.stage.show(c);
        } finally { v.destroy(); }
        paintNav(); paint();
      } catch (e) { if (my === gen) PW.toast(e.message || 'The preview could not be drawn.', 'error'); }
    }, 250);

    function paintNav() {
      PW.clear(navEl);
      if (pageCount < 2) return;
      const b = (icon, label, d, dis) => h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', 'aria-label': label, disabled: dis, onClick: () => { pageNo += d; redraw(); } }, PW.icon(icon, 16));
      navEl.append(b('chevron-left', 'Previous page', -1, pageNo <= 1), h('span', null, 'Page ' + pageNo + ' of ' + pageCount), b('chevron-right', 'Next page', 1, pageNo >= pageCount));
    }

    const api = {
      opts: o,
      get text() { return area ? area.value : ''; },
      setText(t) { area.value = t; paint(); redraw(); },
      async load(files) {
        if (!files || !files.length) return;
        const f = files[0];
        if (f.size > 20 * 1024 * 1024) { PW.toast('That file is too large for a text PDF (over 20 MB).', 'error'); return; }
        const t = await f.text();
        if (/\u0000/.test(t.slice(0, 2000))) { PW.toast((f.name || 'This file') + ' does not look like plain text.', 'error'); return; }
        area.value = t;
        if (!String(o.filename || '').trim() || o.filename === DEFAULTS.filename) o.filename = String(f.name || 'text').replace(/\.[^.]+$/, '');
        PW.store.set('text:text-to-pdf', t.slice(0, 200000));
        paint(); redraw();
      },
      async download() {
        if (busy || !area.value.trim()) return null;
        busy = true; dlBtn.disabled = true; result.textContent = '';
        try {
          progress.set(0.3, 'Laying out pages');
          const d = await build(K, area.value, o), blob = await K.save(d), name = fileName();
          PW.download(blob, name);
          progress.done();
          PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(d.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
          return { blob, name };
        } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
      },
    };
    sh = PW.shell(root, {
      mode: 'file', start: true, stage: true, accept: '.txt,.text,.md,.csv,.log,text/plain',
      onReady(s) {
        const picker = h('input', { type: 'file', accept: '.txt,.text,.md,.csv,.log,text/plain', hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) api.load(Array.from(picker.files)); picker.value = ''; });
        area = h('textarea', { class: 'input tp-area', placeholder: 'Type or paste your text here, or open a .txt file.', spellcheck: false, 'aria-label': 'Text' });
        area.value = PW.store.get('text:text-to-pdf', '');
        const keep = PW.debounce(() => PW.store.set('text:text-to-pdf', area.value.slice(0, 200000)), 500);
        area.addEventListener('input', () => { keep(); paint(); redraw(); });
        stats = h('span', { class: 'grow' });
        s.main.appendChild(h('div', { class: 'out-card' },
          h('div', { class: 'pk-head' }, h('h3', null, 'Text'), h('div', { class: 'pk-tools' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { area.value = SAMPLE; area.dispatchEvent(new Event('input')); } }, 'Sample text'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('file-text', 15), 'Open a text file'), picker)),
          area, h('div', { class: 'tp-bar' }, stats)));
        // the preview sits under the text on narrow screens, so move it after the text card
        if (s.stage) s.main.appendChild(s.stage);
        navEl = h('div', { class: 'tp-nav' });
        s.main.appendChild(navEl);
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'section', label: 'Page' },
          { type: 'select', key: 'size', label: 'Paper', options: K.PAPER_OPTIONS },
          { type: 'seg', key: 'orient', label: 'Orientation', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
          { type: 'slider', key: 'margin', label: 'Margins', min: 5, max: 50, step: 1, unit: ' mm', reset: 20 },
          { type: 'section', label: 'Text' },
          { type: 'seg', key: 'face', label: 'Font', options: [['sans', 'Helvetica'], ['serif', 'Times'], ['mono', 'Courier']] },
          { type: 'slider', key: 'fontSize', label: 'Size', min: 7, max: 24, step: 0.5, unit: ' pt', reset: 11 },
          { type: 'slider', key: 'spacing', label: 'Line spacing', min: 1, max: 2.5, step: 0.05, reset: 1.35 },
          { type: 'toggle', key: 'heading', label: 'First line as a heading' },
          { type: 'toggle', key: 'numbers', label: 'Page numbers' },
          { type: 'note', text: 'These fonts cover English and most Western European letters. Other characters show as a question mark.' },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'title', label: 'PDF title', placeholder: 'Shown by PDF readers', maxlength: 200 },
          { type: 'text', key: 'filename', label: 'File name', placeholder: 'text', maxlength: 120 },
        ], o, () => { save(); paint(); redraw(); }));
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Make PDF and download'));
        dlBtn.addEventListener('click', () => api.download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, result));
        paint(); redraw();
      },
    });

    return api;
  }

  PW.define('text-to-pdf', {
    mountWait: 800,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountText(root));
      return { load: async (f) => (await ready).load(f), ready };
    },
    wrap, build,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const doc = await L.PDFDocument.create(), font = await doc.embedFont(L.StandardFonts.Helvetica);
      const lines = wrap('one two three four five six seven eight nine ten\n\n\tindented line\n' + 'x'.repeat(200), font, 11, 120);
      const fit = lines.every((l) => font.widthOfTextAtSize(l, 11) <= 120);
      out.push({ name: 'wrap keeps every line inside the width, keeps the blank line and indent, breaks long words', ok: fit && lines.includes('') && lines.some((l) => l.startsWith('    indented')) && lines.filter((l) => /^x+$/.test(l)).length >= 3, info: lines.length + ' lines' });

      const long = Array.from({ length: 140 }, (_, i) => 'Line ' + (i + 1) + ' of the long test text.').join('\n');
      const opts = { size: 'letter', orient: 'portrait', face: 'sans', fontSize: 11, spacing: 1.35, margin: 20, numbers: false, heading: true };
      const d = await build(K, 'My heading\n\n' + long + '\nDone ✓', opts);
      const r = await K.inspect(await K.save(d));
      out.push({ name: 'text is searchable and in order; heading becomes the title; odd characters become ?', ok: r.count >= 3 && near(r.frames[0].vw, 612) && /My heading/.test(r.texts[0]) && /Line 1 of/.test(r.texts[0]) && /Line 140 of/.test(r.texts[r.count - 1]) && /Done \?/.test(r.texts[r.count - 1]) && r.doc.getTitle() === 'My heading', info: r.count + ' pages, ' + r.doc.getTitle() + ' | ' + r.texts[r.count - 1].slice(-30) });

      // page numbers: read the drawing commands of the last page (the test reader trips over these pages, other readers are fine)
      const dn = await K.load(await (await build(K, long, Object.assign({}, opts, { numbers: true }))).save());
      const last = dn.getPages()[dn.getPageCount() - 1], n = dn.getPageCount();
      const streams = [].concat(last.node.Contents() instanceof L.PDFArray ? last.node.Contents().asArray().map((x) => dn.context.lookup(x)) : [last.node.Contents()]);
      const ops = streams.map((st) => new TextDecoder('latin1').decode(L.decodePDFRawStream(st).decode())).join('\n');
      const hex = Array.from(n + ' / ' + n).map((ch) => ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('');
      out.push({ name: 'page numbers: the last page says ' + n + ' / ' + n, ok: n >= 3 && ops.toUpperCase().includes(hex), info: n + ' pages' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([new File(['Hello from a file.\nSecond line.'], 'notes.txt', { type: 'text/plain' })]);
      Object.assign(api.opts, { size: 'a5', orient: 'landscape', numbers: false, heading: false });
      const n0 = t.downloads.length, res = await api.download(), dl = t.downloads.slice(n0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: a .txt file becomes notes.pdf on A5 landscape', ok: !!res && !!ru && ru.count === 1 && /Hello from a file\. Second line\./.test(ru.texts[0]) && near(ru.frames[0].vw, 595.3) && dl[0].name === 'notes.pdf' && !!host.querySelector('textarea'), info: ru ? ru.texts[0] + ' ' + dl[0].name : 'none' });
      api.opts.filename = DEFAULTS.filename;
      host.remove();
      return out;

      function near(a, b) { return Math.abs(a - b) < 1; }
    },
  });
})(window.PW);
