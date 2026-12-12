/* Interleave PDFs: mixes the pages of two PDFs, one from each in turn (1 from A, 1 from B, 2 from A ...).
 * Made for two-sided paper scanned on a one-sided scanner: scan the fronts, then the backs, and join them.
 * The backs often come out last page first, so they can be reversed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-interleave', `
    .pi-row { display: grid; grid-template-columns: 34px 64px 1fr auto; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--line); }
    .pi-row:last-of-type { border-bottom: 0; }
    .pi-tag { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; font-weight: 700; background: var(--surface-2); }
    .pi-thumb { width: 64px; height: 80px; display: grid; place-items: center; background: var(--surface-2); border-radius: 6px; overflow: hidden; font-size: 12px; color: var(--muted); }
    .pi-thumb canvas { max-width: 100%; max-height: 100%; background: #fff; }
    .pi-name { font-weight: 600; word-break: break-all; }
    .pi-meta { font-size: 12.5px; color: var(--muted); }
    .pi-empty { padding: 14px 0; color: var(--muted); }
    .pi-order { font-family: var(--mono); font-size: 12.5px; color: var(--ink-2); margin-top: 10px; word-break: break-word; }
  `);

  /**
   * Page order as [file, index] pairs. counts: [a, b]. o: { reverseA, reverseB, rest: 'append'|'drop' }
   */
  function order(counts, o) {
    const a = [...Array(counts[0]).keys()], b = [...Array(counts[1]).keys()];
    if (o.reverseA) a.reverse();
    if (o.reverseB) b.reverse();
    const out = [], n = Math.max(a.length, b.length), both = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) {
      if (i >= both && o.rest === 'drop') break;
      if (i < a.length) out.push([0, a[i]]);
      if (i < b.length) out.push([1, b[i]]);
    }
    return out;
  }

  async function interleave(K, files, o) {
    const L = await K.lib(), out = await L.PDFDocument.create();
    const docs = [await K.load(files[0]), await K.load(files[1])];
    K.copyInfo(docs[0], out);
    const plan = order(docs.map((d) => d.getPageCount()), o);
    const copied = [await out.copyPages(docs[0], docs[0].getPageIndices()), await out.copyPages(docs[1], docs[1].getPageIndices())];
    for (const [f, i] of plan) out.addPage(copied[f][i]);
    return out;
  }

  const DEFAULTS = { reverseA: false, reverseB: true, rest: 'append', filename: 'interleaved' };

  function mountInterleave(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:pdf-interleave', {}));
    const save = PW.debounce(() => PW.store.set('opts:pdf-interleave', o), 300);
    let rows = [], lastSample = 0, listEl, orderEl, info, progress, result, dlBtn, busy = false;

    const sh = PW.shell(root, {
      mode: 'file', multiple: true, accept: '.pdf,application/pdf', stage: false, icon: 'combine',
      title: 'Drop two PDFs to interleave', hint: 'For example the front sides and the back sides of a scan.',
      sample: { name: 'Two sample PDFs' },
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'Start over';
        const picker = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) s.load(Array.from(picker.files)); picker.value = ''; });
        listEl = h('div');
        orderEl = h('div', { class: 'pi-order' });
        s.main.appendChild(h('div', { class: 'out-card' },
          h('div', { class: 'pk-head' }, h('h3', null, 'Files'), h('div', { class: 'pk-tools' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => swap() }, PW.icon('arrow-down-up', 15), 'Swap A and B'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('plus', 15), 'Add a PDF'), picker)),
          listEl, orderEl));
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'section', label: 'Order' },
          { type: 'toggle', key: 'reverseB', label: 'Reverse B', hint: 'Turn this on when the back sides were scanned last page first.' },
          { type: 'toggle', key: 'reverseA', label: 'Reverse A' },
          { type: 'seg', key: 'rest', label: 'When one runs out', options: [['append', 'Add the rest'], ['drop', 'Stop']] },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'filename', label: 'File name', placeholder: 'interleaved', maxlength: 120 },
        ], o, () => { save(); paint(); }));
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Interleave and download'));
        dlBtn.addEventListener('click', () => download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, result));
      },
      async onLoad(added) { await add(added); },
      onReset() { rows.forEach(drop); rows = []; },
    });

    const baseLoad = sh.load;
    sh.load = async (files, sample) => {
      if (sample) {
        if (Date.now() - lastSample < 3000) return;
        lastSample = Date.now();
        try { files = [await K.samplePdf(3, 'fronts.pdf'), await K.samplePdf(3, 'backs.pdf')]; } catch (e) { PW.toast(e.message, 'error'); return; }
      }
      return baseLoad(files, null);
    };

    async function add(files) {
      for (const f of files) {
        if (rows.length >= 2) { PW.toast('Interleave takes two PDFs. ' + (f.name || 'A file') + ' was left out.', 'info'); continue; }
        try {
          const src = await K.readFile(f), d = await K.load(src.bytes);
          rows.push({ name: src.name, base: src.base, size: src.size, bytes: src.bytes, count: d.getPageCount() });
        } catch (e) { PW.toast((f.name || 'File') + ': ' + (e.message || 'could not be opened.'), 'error'); }
      }
      if (!rows.length && sh.ws) { sh.ws.reset.click(); return; }
      paint();
    }

    function drop(r) { if (r && r.thumbP) r.thumbP.then(() => setTimeout(() => { try { r.v && r.v.destroy(); } catch (e) { /* ignore */ } }, 0), () => {}); }
    function swap() { if (rows.length === 2) { rows.reverse(); paint(); } }
    function remove(i) { const [gone] = rows.splice(i, 1); drop(gone); if (!rows.length) { sh.ws.reset.click(); return; } paint(); }

    function paint() {
      if (!listEl) return;
      PW.clear(listEl);
      ['A', 'B'].forEach((tag, i) => {
        const r = rows[i];
        if (!r) { listEl.appendChild(h('div', { class: 'pi-row' }, h('div', { class: 'pi-tag' }, tag), h('div', { class: 'pi-thumb' }), h('div', { class: 'pi-empty' }, 'Add a second PDF.'), h('span'))); return; }
        const thumb = h('div', { class: 'pi-thumb' });
        if (r.thumb) thumb.appendChild(r.thumb);
        else {
          r.thumbP = r.thumbP || K.openView(r.bytes).then((v) => { r.v = v; return K.thumb(v, 1, 140); });
          r.thumbP.then((c) => { r.thumb = c; if (thumb.isConnected) thumb.appendChild(c); }, () => { thumb.textContent = 'PDF'; });
        }
        listEl.appendChild(h('div', { class: 'pi-row' }, h('div', { class: 'pi-tag' }, tag), thumb,
          h('div', null, h('div', { class: 'pi-name' }, r.name), h('div', { class: 'pi-meta' }, K.plural(r.count, 'page') + ' · ' + PW.formatBytes(r.size))),
          h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', title: 'Remove', 'aria-label': 'Remove ' + r.name, onClick: () => remove(i) }, PW.icon('x', 16))));
      });
      const ready = rows.length === 2;
      if (ready) {
        const plan = order([rows[0].count, rows[1].count], o), show = plan.slice(0, 12).map(([f, i]) => 'ABCD'[f] + (i + 1));
        orderEl.textContent = 'Order: ' + show.join(', ') + (plan.length > 12 ? ' … (' + plan.length + ' pages)' : '');
        info.textContent = K.plural(plan.length, 'page') + ' in ' + fileName() + '.';
        if (rows[0].count !== rows[1].count) info.textContent += ' A has ' + rows[0].count + ' and B has ' + rows[1].count + '.';
      } else { orderEl.textContent = ''; info.textContent = 'Add one more PDF.'; }
      dlBtn.disabled = busy || !ready;
    }
    const fileName = () => K.fileName(String(o.filename || '').trim().replace(/\.pdf$/i, '') || 'interleaved');

    async function download() {
      if (rows.length !== 2 || busy) return null;
      busy = true; dlBtn.disabled = true; result.textContent = '';
      try {
        progress.set(0.3, 'Mixing pages');
        const d = await interleave(K, [rows[0].bytes, rows[1].bytes], o);
        const blob = await K.save(d, { objectStreams: true }), name = fileName();
        PW.download(blob, name);
        progress.done();
        PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(d.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
        return { blob, name };
      } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
    }

    return { load: sh.load, opts: o, get rows() { return rows; }, swap, remove, download };
  }

  PW.define('pdf-interleave', {
    testFiles: ['pages-10.pdf', 'report.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountInterleave(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    order, interleave,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const s = (plan) => plan.map(([f, i]) => 'AB'[f] + (i + 1)).join(' ');
      out.push({ name: 'plain order alternates', ok: s(order([3, 3], {})) === 'A1 B1 A2 B2 A3 B3', info: s(order([3, 3], {})) });
      out.push({ name: 'reverse B for back sides', ok: s(order([3, 3], { reverseB: true })) === 'A1 B3 A2 B2 A3 B1', info: s(order([3, 3], { reverseB: true })) });
      out.push({ name: 'uneven: add the rest, or stop', ok: s(order([4, 2], { rest: 'append' })) === 'A1 B1 A2 B2 A3 A4' && s(order([4, 2], { rest: 'drop' })) === 'A1 B1 A2 B2', info: s(order([4, 2], { rest: 'drop' })) });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([t.files['pages-10.pdf'], t.files['report.pdf']]);
      await t.sleep(30);
      Object.assign(api.opts, { reverseA: false, reverseB: true, rest: 'append', filename: 'mixed' });
      const n0 = t.downloads.length, r = await api.download(), dl = t.downloads.slice(n0);
      const ri = dl[0] ? await K.inspect(dl[0].blob) : null;
      const ok = !!ri && ri.count === 13 && /Marker P01/.test(ri.texts[0]) && /Chapter 3/.test(ri.texts[1]) && /Marker P02/.test(ri.texts[2]) && /Chapter 1/.test(ri.texts[5]) && /Marker P04/.test(ri.texts[6]) && /Marker P10/.test(ri.texts[12]);
      out.push({ name: 'UI: 10 pages and 3 reversed pages mix into 13, rest added', ok: ok && !!r && dl[0].name === 'mixed.pdf', info: ri ? ri.count + ' ' + ri.texts.slice(0, 3).map((x) => x.slice(0, 14)).join(' | ') : 'none' });
      api.swap();
      out.push({ name: 'UI: swap puts the report first', ok: api.rows[0].name === 'report.pdf', info: api.rows[0].name });
      host.remove();
      return out;
    },
  });
})(window.PW);
