/* Merge PDFs: joins several PDFs into one, in the order you set. Each file can give all its pages or
 * just a range. Optional: a bookmark for each file, a blank page after files with an odd page count (for
 * two-sided printing) and a title for the new PDF. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = PW.h;

  /**
   * entries: [{ bytes, name, pages: [1-based] | null }]
   * o: { bookmarks, blankOdd, title }
   */
  async function merge(entries, o, onProgress) {
    const K = PW.pdfKit, L = await K.lib();
    if (!entries.length) throw new Error('Add at least one PDF.');
    const out = await L.PDFDocument.create();
    const marks = [];
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k], src = await K.load(e.bytes), n = src.getPageCount();
      const idx = (e.pages && e.pages.length ? e.pages : Array.from({ length: n }, (_, i) => i + 1)).filter((p) => p >= 1 && p <= n).map((p) => p - 1);
      if (!idx.length) throw new Error(e.name + ': none of the pages you typed are in this file.');
      const copied = await out.copyPages(src, idx);
      copied.forEach((p) => out.addPage(p));
      marks.push({ title: String(e.name || 'File ' + (k + 1)).replace(/\.pdf$/i, ''), page: copied[0] });
      if (o.blankOdd && copied.length % 2 === 1 && k < entries.length - 1) {
        const last = copied[copied.length - 1], s = last.getSize();
        const blank = out.addPage([s.width, s.height]);
        // an empty content stream: some readers stumble on a page that has none
        blank.node.set(L.PDFName.of('Contents'), out.context.register(out.context.stream(new Uint8Array(0))));
      }
      if (onProgress) { onProgress((k + 1) / entries.length); await PW.nextFrame(); }
    }
    if (o.bookmarks) addOutline(out, L, marks);
    if (o.title) out.setTitle(String(o.title));
    out.setProducer('Pocketnimbus'); out.setCreator('Pocketnimbus');
    return out;
  }

  /** A flat list of bookmarks, one per merged file, each opening its first page. */
  function addOutline(doc, L, marks) {
    const ctx = doc.context, root = ctx.nextRef(), refs = marks.map(() => ctx.nextRef());
    marks.forEach((m, i) => {
      const d = { Title: L.PDFHexString.fromText(m.title), Parent: root, Dest: ctx.obj([m.page.ref, L.PDFName.of('Fit')]) };
      if (i > 0) d.Prev = refs[i - 1];
      if (i < marks.length - 1) d.Next = refs[i + 1];
      ctx.assign(refs[i], ctx.obj(d));
    });
    ctx.assign(root, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: marks.length }));
    doc.catalog.set(L.PDFName.of('Outlines'), root);
    doc.catalog.set(L.PDFName.of('PageMode'), L.PDFName.of('UseOutlines'));
  }

  PW.addStyle('pdf-merge', `
    .pm-list { display: grid; gap: 8px; }
    .pm-row { display: grid; grid-template-columns: 22px 54px 1fr auto; gap: 12px; align-items: center; padding: 8px 10px; border: 1px solid var(--line, #e6e0d6); border-radius: 12px; background: var(--card, #fff); }
    .pm-num { font-weight: 600; opacity: .6; text-align: right; }
    .pm-thumb { width: 54px; height: 70px; display: grid; place-items: center; background: var(--soft, #f4f0e8); border-radius: 6px; overflow: hidden; }
    .pm-thumb canvas { max-width: 100%; max-height: 100%; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
    .pm-name { font-weight: 600; word-break: break-word; }
    .pm-meta { font-size: .85em; opacity: .7; margin: 2px 0 6px; }
    .pm-range { display: flex; gap: 6px; align-items: center; font-size: .9em; }
    .pm-range input { max-width: 180px; }
    .pm-bad { color: var(--danger, #c0392b); font-size: .85em; }
    .pm-btns { display: flex; gap: 4px; }
    .pm-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .pm-tools { display: flex; gap: 6px; flex-wrap: wrap; }
  `);

  const DEFAULTS = { bookmarks: true, blankOdd: false, title: '', filename: 'merged' };

  function mountMerge(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:pdf-merge', {}));
    const save = PW.debounce(() => PW.store.set('opts:pdf-merge', o), 300);
    let lastSample = 0, rows = [], listEl, headEl, info, progress, result, dlBtn, busy = false;

    const sh = PW.shell(root, {
      mode: 'file', multiple: true, accept: '.pdf,application/pdf', stage: false, icon: 'files',
      title: 'Drop PDFs to merge', hint: 'Add two or more. Set the order and, if you like, which pages to take from each.',
      sample: { name: 'Two sample PDFs' },
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'Start over';
        const picker = h('input', { type: 'file', accept: '.pdf,application/pdf', multiple: true, hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) s.load(Array.from(picker.files)); picker.value = ''; });
        const tb = (label, icon, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { fn(); render(); } }, PW.icon(icon, 15), label);
        const cmp = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        headEl = h('h3');
        listEl = h('div', { class: 'pm-list' });
        s.main.appendChild(h('div', { class: 'out-card' },
          h('div', { class: 'pm-head' }, headEl, h('div', { class: 'pm-tools' },
            tb('A to Z', 'arrow-down-a-z', () => rows.sort(cmp)), tb('Z to A', 'arrow-up-z-a', () => rows.sort((a, b) => cmp(b, a))),
            tb('Reverse', 'arrow-down-up', () => rows.reverse()),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('plus', 15), 'Add PDFs'), picker)),
          listEl));
        const panel = PW.ui.panel([
          { type: 'section', label: 'Options' },
          { type: 'toggle', key: 'bookmarks', label: 'Add a bookmark for each file', hint: 'PDF readers show them in the side bar, so you can jump to each file.' },
          { type: 'toggle', key: 'blankOdd', label: 'Blank page after files with an odd page count', hint: 'For two-sided printing: each file then starts on the front of a sheet.' },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'title', label: 'PDF title', placeholder: 'Shown by PDF readers', maxlength: 200 },
          { type: 'text', key: 'filename', label: 'File name', placeholder: 'merged', maxlength: 120 },
        ], o, () => { save(); paintInfo(); });
        s.panelBody.appendChild(panel);
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Merge and download'));
        dlBtn.addEventListener('click', () => download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, result));
      },
      async onLoad(added) { await add(added); },
      onReset() { rows.forEach(drop); rows = []; },
    });

    const baseLoad = sh.load;
    sh.load = async (files, sample) => {
      if (sample) {
        if (Date.now() - lastSample < 3000) return;           // the drop zone asks once per sample picture
        lastSample = Date.now();
        try { files = [await K.samplePdf(3, 'sample-a.pdf'), await K.samplePdf(2, 'sample-b.pdf')]; } catch (e) { PW.toast(e.message, 'error'); return; }
      }
      return baseLoad(files, null);
    };

    async function add(files) {
      for (const f of files) {
        try {
          const src = await K.readFile(f), d = await K.load(src.bytes);
          rows.push({ id: Math.random().toString(36).slice(2), name: src.name, size: src.size, bytes: src.bytes, count: d.getPageCount(), range: '', thumb: null });
        } catch (e) { PW.toast((f.name || 'File') + ': ' + (e.message || 'could not be opened.'), 'error'); }
      }
      if (!rows.length && sh.ws) { sh.ws.reset.click(); return; }
      render();
    }

    /** Close a file's preview document once its thumbnail is drawn. */
    function drop(r) { if (r && r.thumbP) r.thumbP.then(() => setTimeout(() => { try { r.v && r.v.destroy(); } catch (e) { /* ignore */ } }, 0), () => {}); }
    function move(i, d) { const j = i + d; if (j < 0 || j >= rows.length) return; const [r] = rows.splice(i, 1); rows.splice(j, 0, r); render(); }
    function remove(i) { const [gone] = rows.splice(i, 1); drop(gone); if (!rows.length) { sh.ws.reset.click(); return; } render(); }

    async function pagesOf(r) {
      if (!String(r.range || '').trim()) return { pages: null, bad: [] };
      const p = await K.parseRange(r.range, r.count);
      return { pages: p.pages, bad: p.bad || [] };
    }

    function render() {
      if (!listEl) return;
      PW.clear(listEl);
      rows.forEach((r, i) => {
        const thumb = h('div', { class: 'pm-thumb' });
        if (r.thumb) thumb.appendChild(r.thumb);
        else {
          r.thumbP = r.thumbP || K.openView(r.bytes).then((v) => { r.v = v; return K.thumb(v, 1, 140); });
          r.thumbP.then((c) => { r.thumb = c; if (thumb.isConnected) thumb.appendChild(c); }, () => { thumb.textContent = 'PDF'; });
        }
        const inp = h('input', { type: 'text', class: 'input', value: r.range, placeholder: 'All pages', 'aria-label': 'Pages from ' + r.name });
        const bad = h('div', { class: 'pm-bad' });
        inp.addEventListener('input', () => { r.range = inp.value; checkRow(r, bad); paintInfo(); });
        checkRow(r, bad);
        const ib = (icon, label, fn, dis) => h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', title: label, 'aria-label': label, disabled: !!dis, onClick: fn }, PW.icon(icon, 16));
        listEl.appendChild(h('div', { class: 'pm-row' },
          h('div', { class: 'pm-num' }, String(i + 1)), thumb,
          h('div', null, h('div', { class: 'pm-name' }, r.name), h('div', { class: 'pm-meta' }, K.plural(r.count, 'page') + ' · ' + PW.formatBytes(r.size)),
            h('label', { class: 'pm-range' }, h('span', null, 'Pages'), inp), bad),
          h('div', { class: 'pm-btns' }, ib('chevron-up', 'Move up', () => move(i, -1), i === 0), ib('chevron-down', 'Move down', () => move(i, 1), i === rows.length - 1), ib('x', 'Remove', () => remove(i)))));
      });
      headEl.textContent = 'Files · ' + rows.length;
      paintInfo();
    }

    async function checkRow(r, el) {
      const p = await pagesOf(r);
      el.textContent = p.bad.length ? 'Not understood or not in this file: ' + p.bad.join(', ') : (p.pages && !p.pages.length ? 'No pages picked.' : '');
    }

    async function paintInfo() {
      if (!info) return;
      let total = 0;
      for (const r of rows) { const p = await pagesOf(r); total += p.pages ? p.pages.length : r.count; }
      info.textContent = rows.length < 2 ? 'Add one more PDF to merge.' : K.plural(rows.length, 'file') + ', ' + K.plural(total, 'page') + ' in ' + fileName() + '.';
      dlBtn.disabled = busy || !rows.length;
    }
    const fileName = () => K.fileName(String(o.filename || '').trim().replace(/\.pdf$/i, '') || 'merged');

    async function download() {
      if (!rows.length || busy) return null;
      busy = true; dlBtn.disabled = true; result.textContent = '';
      try {
        const entries = [];
        for (const r of rows) {
          const p = await pagesOf(r);
          if (p.pages && !p.pages.length) throw new Error(r.name + ': no pages picked.');
          entries.push({ bytes: r.bytes, name: r.name, pages: p.pages });
        }
        const d = await merge(entries, o, (x) => progress.set(x, 'Joining files ' + Math.round(x * 100) + '%'));
        const blob = await K.save(d, { objectStreams: true }), name = fileName();
        PW.download(blob, name);
        progress.done();
        PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(d.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
        return { blob, name };
      } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paintInfo(); }
    }

    return { load: sh.load, opts: o, shell: sh, get rows() { return rows; }, render, move, remove, download };
  }

  PW.define('pdf-merge', {
    testFiles: ['pages-10.pdf', 'report.pdf', 'locked.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountMerge(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    merge,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const b = async (n) => new Uint8Array(await t.files[n].arrayBuffer());
      // (a fourth PDF made here: the test page cannot open the same LibreOffice file twice with pdf.js)
      const p10 = await b('pages-10.pdf'), rep = await b('report.pdf'), off = await K.bytesOf(await K.samplePdf(4, 'office.pdf'));

      let d = await merge([{ bytes: p10, name: 'pages-10.pdf' }, { bytes: rep, name: 'report.pdf' }, { bytes: off, name: 'office.pdf' }], { bookmarks: true, title: 'All together' });
      let r = await K.inspect(await K.save(d));
      out.push({ name: 'three PDFs joined in order: 10 + 3 + 4 pages', ok: r.count === 17 && /Marker P01/.test(r.texts[0]) && /Marker P10/.test(r.texts[9]) && r.texts[10] && !/Marker/.test(r.texts[10]), info: r.count + ' pages' });
      out.push({ name: 'title stored', ok: r.doc.getTitle() === 'All together', info: r.doc.getTitle() });
      const v = await K.openView(r.bytes), ol = await v.getOutline();
      let firstDest = -1;
      try { const dd = ol && ol[1] && (typeof ol[1].dest === 'string' ? await v.getDestination(ol[1].dest) : ol[1].dest); if (dd) firstDest = await v.getPageIndex(dd[0]); } catch (e) { firstDest = -2; }
      v.destroy();
      out.push({ name: 'one bookmark per file, the second opens page 11', ok: !!ol && ol.length === 3 && ol[0].title === 'pages-10' && ol[2].title === 'office' && firstDest === 10, info: ol ? ol.map((x) => x.title).join(', ') + ' -> ' + firstDest : 'none' });
      out.push({ name: 'page sizes kept (landscape page 10)', ok: Math.abs(r.frames[9].vw - 792) < 1 && Math.abs(r.frames[3].vh - 841.9) < 1, info: r.frames[9].vw.toFixed(1) });

      // ranges, then the same with a blank page after odd files (checked with pdf-lib: blank pages have no text to read)
      d = await merge([{ bytes: p10, name: 'a', pages: [2, 4, 6] }, { bytes: rep, name: 'b', pages: [3] }, { bytes: off, name: 'c' }], {});
      r = await K.inspect(await K.save(d));
      out.push({ name: 'page ranges taken from each file', ok: r.count === 8 && /Marker P02/.test(r.texts[0]) && /Marker P06/.test(r.texts[2]), info: r.count + ' pages' });
      d = await merge([{ bytes: p10, name: 'a', pages: [2, 4, 6] }, { bytes: rep, name: 'b', pages: [3] }, { bytes: off, name: 'c' }], { blankOdd: true });
      const L = await K.lib(), dl2 = await L.PDFDocument.load(await d.save());
      const emptyAt = dl2.getPages().map((pg) => { const c = pg.node.Contents(); const s = c && dl2.context.lookup(c); return !!s && s.getContents && s.getContents().length === 0; });
      out.push({ name: 'blank page after each file with an odd page count', ok: dl2.getPageCount() === 10 && emptyAt[3] && emptyAt[5] && emptyAt.filter(Boolean).length === 2, info: emptyAt.map((x) => (x ? 'B' : '.')).join('') });

      let msg = '';
      try { await merge([{ bytes: p10, name: 'x', pages: [40] }], {}); } catch (e) { msg = e.message; }
      out.push({ name: 'pages that do not exist are explained', ok: /none of the pages/.test(msg), info: msg });

      // UI: 3 files + a locked one, reorder, range, merge
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([t.files['pages-10.pdf'], t.files['report.pdf'], t.files['locked.pdf'], await K.samplePdf(4, 'office.pdf')]);
      await t.sleep(50);
      const names = api.rows.map((x) => x.name).join(',');
      out.push({ name: 'UI: locked PDF is refused, others listed', ok: names === 'pages-10.pdf,report.pdf,office.pdf' && host.querySelectorAll('.pm-row').length === 3, info: names });
      api.move(2, -2);
      api.rows[1].range = '1-2';
      api.opts.filename = 'pack';
      const n0 = t.downloads.length;
      const res = await api.download();
      const dl = t.downloads[n0];
      const ru = dl ? await K.inspect(dl.blob) : null;
      out.push({ name: 'UI: new order and range used, file named pack.pdf', ok: !!res && dl.name === 'pack.pdf' && ru.count === 4 + 2 + 3 && /Marker P02/.test(ru.texts[5]), info: dl ? dl.name + ' ' + ru.count : 'no download' });
      await Promise.all(api.rows.map((x) => x.thumbP).filter(Boolean).map((q) => q.catch(() => null)));
      out.push({ name: 'UI: a thumbnail for each file', ok: host.querySelectorAll('.pm-thumb canvas').length === 3, info: String(host.querySelectorAll('.pm-thumb canvas').length) });
      host.remove();
      return out;
    },
  });
})(window.PW);
