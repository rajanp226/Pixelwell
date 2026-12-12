/* PDF Page Counter: drop one PDF or a whole pile and see how many pages each has, with the total, the file
 * sizes and the page size. Handy for print quotes, invoices and checking scans. The list can be saved as a
 * CSV file or copied. Files are only read, never changed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-page-counter', `
    .ppc-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .ppc-table th, .ppc-table td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
    .ppc-table td.num, .ppc-table th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .ppc-table tfoot td { font-weight: 600; border-bottom: 0; }
    .ppc-table .warn { color: var(--persimmon-ink); font-size: 12px; }
    .ppc-total { font-size: 28px; font-weight: 700; line-height: 1.1; }
  `);

  const PAPERS = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8]];
  const MM = 25.4 / 72;
  function paperName(wPt, hPt) {
    const a = Math.min(wPt, hPt) * MM, b = Math.max(wPt, hPt) * MM;
    const hit = PAPERS.find(([, x, y]) => Math.abs(a - x) < 2.5 && Math.abs(b - y) < 2.5);
    return hit ? hit[0] + (wPt > hPt ? ' landscape' : '') : Math.round(wPt * MM) + ' × ' + Math.round(hPt * MM) + ' mm';
  }

  /** Count the pages of one file. Returns { name, size, pages, paper, mixed, locked, error }. */
  async function countFile(K, file) {
    const r = { name: file.name, size: file.size, pages: 0, paper: '', mixed: false, locked: false, error: '' };
    try {
      const L = await K.lib(), bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      r.locked = !!doc.isEncrypted;
      r.pages = doc.getPageCount();
      const shown = doc.getPages().map((p) => { const f = K.frame(p); return paperName(f.vw, f.vh); });
      r.paper = shown[0] || '';
      r.mixed = shown.some((s) => s !== shown[0]);
    } catch (e) { r.error = 'Could not be read as a PDF'; }
    return r;
  }

  function csv(rows) {
    const q = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
    const lines = [['File', 'Pages', 'Bytes', 'Page size', 'Mixed sizes', 'Password'].join(',')];
    rows.forEach((r) => lines.push([r.name, r.error ? '' : r.pages, r.size, r.error || r.paper, r.mixed ? 'yes' : 'no', r.locked ? 'yes' : 'no'].map(q).join(',')));
    lines.push(['Total', rows.reduce((s, r) => s + r.pages, 0), rows.reduce((s, r) => s + r.size, 0), '', '', ''].map(q).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  function mountTool(root) {
    const K = PW.pdfKit;
    let rows = [], sortBy = 'added', tableEl, totalEl, info;
    const panelState = { sort: sortBy };
    const total = () => rows.reduce((s, r) => s + r.pages, 0);

    function render() {
      if (!tableEl) return;
      const list = rows.slice();
      if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (sortBy === 'pages') list.sort((a, b) => b.pages - a.pages);
      PW.clear(tableEl).append(
        h('thead', null, h('tr', null, h('th', null, 'File'), h('th', { class: 'num' }, 'Pages'), h('th', { class: 'num' }, 'Size'), h('th', null, 'Page size'), h('th'))),
        h('tbody', null, ...list.map((r) => h('tr', null,
          h('td', null, r.name, r.locked ? h('div', { class: 'warn' }, 'Has a password') : null, r.error ? h('div', { class: 'warn' }, r.error) : null),
          h('td', { class: 'num' }, r.error ? '–' : String(r.pages)), h('td', { class: 'num' }, PW.formatBytes(r.size)),
          h('td', null, r.paper + (r.mixed ? ' (and other sizes)' : '')),
          h('td', null, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Remove from the list', 'aria-label': 'Remove ' + r.name, onClick: () => { rows.splice(rows.indexOf(r), 1); render(); } }, PW.icon('x', 14)))))),
        h('tfoot', null, h('tr', null, h('td', null, K.plural(rows.length, 'file')), h('td', { class: 'num' }, String(total())), h('td', { class: 'num' }, PW.formatBytes(rows.reduce((s, r) => s + r.size, 0))), h('td'), h('td'))));
      totalEl.textContent = K.plural(total(), 'page');
      info.textContent = rows.length ? K.plural(rows.length, 'file') + ', ' + K.plural(total(), 'page') + ' in all.' : '';
    }

    const api = {
      get rows() { return rows; }, get total() { return total(); }, csv: () => csv(rows),
      sort: (k) => { sortBy = panelState.sort = k; render(); }, load: (f, s) => sh.load(f, s),
    };

    const sh = PW.shell(root, {
      mode: 'file', multiple: true, accept: '.pdf,application/pdf', stage: false, icon: 'files',
      title: 'Drop PDFs to count their pages', hint: 'Drop one or many. Files are only read here, never uploaded.',
      sample: { name: 'Three sample PDFs' },
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'Start over';
        const picker = h('input', { type: 'file', accept: '.pdf,application/pdf', multiple: true, hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) s.load(Array.from(picker.files)); picker.value = ''; });
        totalEl = h('div', { class: 'ppc-total' });
        tableEl = h('table', { class: 'ppc-table' });
        s.main.appendChild(h('div', { class: 'out-card' }, h('div', { class: 'pk-head' }, h('h3', null, 'Pages'), h('div', { class: 'pk-tools' },
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => picker.click() }, PW.icon('plus', 15), 'Add PDFs'), picker)), totalEl, tableEl));
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'seg', key: 'sort', label: 'Order', options: [['added', 'As added'], ['name', 'By name'], ['pages', 'Most pages']] },
          { type: 'note', text: 'Files with a password can still be counted. Nothing is changed or uploaded.' },
        ], panelState, () => { sortBy = panelState.sort; render(); }));
        info = h('div', { class: 'pk-result' });
        const dl = h('button', { type: 'button', class: 'btn btn-block btn-primary btn-download', onClick: () => { if (rows.length) PW.download(new Blob([csv(rows)], { type: 'text/csv' }), 'page-count.csv'); } }, PW.icon('download', 18), h('span', null, 'Download list (CSV)'));
        const cp = h('button', { type: 'button', class: 'btn btn-block btn-soft', onClick: async () => { try { await navigator.clipboard.writeText(rows.map((r) => r.name + '\t' + r.pages).join('\n') + '\nTotal\t' + total()); PW.toast('Copied.'); } catch (e) { PW.toast('Copying is not allowed here. Use the CSV instead.', 'error'); } } }, PW.icon('copy', 17), h('span', null, 'Copy list'));
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Totals')), info, h('div', { class: 'pk-actions' }, dl, cp)));
      },
      async onLoad(files) {
        for (const f of files) rows.push(await countFile(K, f));
        render();
      },
      onReset() { rows = []; render(); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, smp) => {
      if (smp) { try { files = [await K.samplePdf(3, 'sample-a.pdf'), await K.samplePdf(5, 'sample-b.pdf'), await K.samplePdf(8, 'sample-c.pdf')]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };
    return api;
  }

  PW.define('pdf-page-counter', {
    testFiles: ['pages-10.pdf'], mountWait: 1000,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountTool(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    countFile, paperName, csv,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      out.push({ name: 'paper names, turned or not', ok: paperName(595.28, 841.89) === 'A4' && paperName(792, 612) === 'Letter landscape' && paperName(300, 400) === '106 × 141 mm', info: paperName(300, 400) });
      const root = h('div'); document.body.appendChild(root);
      const api = await this.mount(root).ready;
      const junk = new File([new Uint8Array([1, 2, 3])], 'not-a-pdf.pdf', { type: 'application/pdf' });
      await api.load([t.files['pages-10.pdf'], await K.samplePdf(3, 'three.pdf'), junk]);
      const r = api.rows;
      out.push({ name: 'three files listed: 10 and 3 pages, a broken one flagged, total 13', ok: r.length === 3 && r[0].pages === 10 && r[0].paper === 'A4' && r[0].mixed && r[1].pages === 3 && !!r[2].error && api.total === 13, info: r.map((x) => x.name + ':' + x.pages + ':' + x.paper + (x.mixed ? '+' : '')).join(' ') });
      const c = api.csv().split('\r\n');
      out.push({ name: 'CSV has a row per file and a total', ok: c[0].startsWith('File,Pages') && c[1].startsWith('pages-10.pdf,10,') && /^Total,13,/.test(c[4]), info: c[4] });
      api.sort('pages');
      const firstCell = root.querySelector('.ppc-table tbody td');
      out.push({ name: 'sorting by most pages puts the 10-page file first', ok: !!firstCell && /pages-10\.pdf/.test(firstCell.textContent), info: firstCell ? firstCell.textContent : 'none' });
      root.remove();
      return out;
    },
  });
})(window.PW);
