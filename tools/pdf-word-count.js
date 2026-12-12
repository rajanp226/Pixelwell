/* PDF Word Counter: reads the selectable text of a PDF and counts words, characters and lines, for the
 * whole file and for each page, with an estimated reading time. Scanned pages without a text layer count
 * as empty. The table can be saved as a CSV file. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’_-]*/gu;

  /** Counts for one piece of text. */
  function count(text) {
    const t = String(text || '');
    return {
      words: (t.match(WORD) || []).length,
      chars: Array.from(t.replace(/\n/g, '')).length,
      noSpaces: Array.from(t.replace(/\s/g, '')).length,
      lines: t.split('\n').filter((l) => l.trim()).length,
    };
  }

  /** Text of one pdf.js page, with line breaks where the PDF has them. */
  async function pageText(vdoc, n) {
    const tc = await (await vdoc.getPage(n)).getTextContent();
    return tc.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : '')).join('');
  }

  /** Counts for every page: { pages: [{ n, words, chars, noSpaces, lines }], total } */
  async function countAll(vdoc, onPage) {
    const pages = [], total = { words: 0, chars: 0, noSpaces: 0, lines: 0 };
    for (let n = 1; n <= vdoc.numPages; n++) {
      const c = count(await pageText(vdoc, n));
      pages.push(Object.assign({ n }, c));
      Object.keys(total).forEach((k) => { total[k] += c[k]; });
      if (onPage) onPage(n, vdoc.numPages);
    }
    return { pages, total };
  }

  const minutes = (words, wpm) => Math.max(words ? 1 : 0, Math.round(words / (wpm || 230)));
  const fmt = (n) => Number(n).toLocaleString();

  function toCsv(r) {
    const rows = [['Page', 'Words', 'Characters', 'Characters without spaces', 'Lines']];
    r.pages.forEach((p) => rows.push([p.n, p.words, p.chars, p.noSpaces, p.lines]));
    rows.push(['Total', r.total.words, r.total.chars, r.total.noSpaces, r.total.lines]);
    return rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
  }

  function spec(K) {
    const st = { r: null, p: null };
    return {
      id: 'pdf-word-count', title: 'Drop a PDF to count its words', icon: 'whole-word',
      hint: 'Counts the selectable text. Scanned pages without text count as empty.',
      grid: { select: false },
      defaults: { wpm: 230 },
      controls: [
        { type: 'section', label: 'Reading time' },
        { type: 'slider', key: 'wpm', label: 'Reading speed', min: 100, max: 400, step: 10, unit: ' words a minute', reset: 230 },
      ],
      badge: (c, p) => (st.r && st.r.pages[p.index] ? K.plural(st.r.pages[p.index].words, 'word') : null),
      onLoad(c) {
        st.r = null;
        const host = c.grid.el.closest('.out-card').parentNode;
        let card = host.querySelector('.pwc-card');
        if (!card) { card = h('div', { class: 'out-card pwc-card' }); host.insertBefore(card, host.firstChild); }
        PW.clear(card).append(h('h3', null, 'Counting…'));
        st.p = countAll(c.vdoc, (n, of) => c.progress.set(n / of, 'Reading page ' + n + ' of ' + of)).then((r) => {
          c.progress.done();
          st.r = r;
          const t = r.total;
          PW.clear(card).append(h('h3', null, 'Totals'), h('table', { class: 'kv' }, h('tbody', null,
            [['Words', fmt(t.words)], ['Characters', fmt(t.chars)], ['Characters without spaces', fmt(t.noSpaces)], ['Lines of text', fmt(t.lines)],
              ['Pages with text', r.pages.filter((p) => p.words).length + ' of ' + r.pages.length],
              ['Words per page', r.pages.length ? fmt(Math.round(t.words / r.pages.length)) : '0'],
              ['Reading time', 'About ' + K.plural(minutes(t.words, c.o.wpm), 'minute')]].map(([k, v]) => h('tr', null, h('th', null, k), h('td', { class: k === 'Reading time' ? 'pwc-time' : null }, v))))),
          r.total.words ? null : h('p', { class: 'panel-note' }, 'No selectable text was found. This may be a scan.'));
          c.refresh();
          c.grid.changed();
          return r;
        }, (e) => { c.progress.done(); PW.clear(card).append(h('p', null, 'The text could not be read: ' + (e.message || e))); });
      },
      summary: (c) => {
        if (!st.r) return 'Reading the text…';
        const cell = document.querySelector('.pwc-time');
        if (cell) cell.textContent = 'About ' + K.plural(minutes(st.r.total.words, c.o.wpm), 'minute');
        return fmt(st.r.total.words) + ' words, about ' + K.plural(minutes(st.r.total.words, c.o.wpm), 'minute') + ' to read.';
      },
      actions: [
        {
          label: () => 'Download the counts (CSV)', icon: 'download', primary: true,
          enabled: () => !!st.r,
          async run(c) {
            if (!st.r) throw new Error('Still counting. Try again in a moment.');
            return { blob: new Blob([toCsv(st.r)], { type: 'text/csv' }), name: K.fileName(c.src.base, '-word-count', 'csv') };
          },
        },
        {
          label: () => 'Copy the totals', icon: 'copy',
          enabled: () => !!st.r,
          async run(c) {
            const t = st.r.total;
            await PW.copyText(c.src.name + ': ' + fmt(t.words) + ' words, ' + fmt(t.chars) + ' characters, ' + K.plural(st.r.pages.length, 'page'));
            return null;
          },
        },
      ],
      _st: st,
    };
  }

  PW.define('pdf-word-count', {
    testFiles: ['pages-10.pdf'], mountWait: 2000,
    mount(root) {
      let sp;
      const ready = PW.loadScript(KIT).then(() => { sp = spec(PW.pdfKit); const api = PW.pdfKit.tool(sp).mount(root); api.counted = () => sp._st.p; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    count, countAll, toCsv,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const c1 = count("It's a well-known fact.\nCafé costs 4 euros.");
      out.push({ name: 'counts words with apostrophes, hyphens, accents and numbers', ok: c1.words === 8 && c1.lines === 2 && c1.noSpaces === 36, info: JSON.stringify(c1) });

      // a PDF with known text on two pages and an empty third page
      const d = await L.PDFDocument.create(), font = await d.embedFont(L.StandardFonts.Helvetica);
      const p1 = d.addPage([595, 842]); p1.drawText('One two three four five', { x: 50, y: 700, size: 14, font }); p1.drawText('six seven', { x: 50, y: 670, size: 14, font });
      const p2 = d.addPage([595, 842]); p2.drawText('Eight nine ten', { x: 50, y: 700, size: 14, font });
      d.addPage([595, 842]);
      const file = new File([await d.save()], 'known.pdf', { type: 'application/pdf' });

      const m = await K.mountForTest(t, this, [file]);
      const r = await m.api.counted();
      out.push({ name: 'page counts 7, 3 and 0; total 10 words', ok: !!r && r.pages.map((p) => p.words).join() === '7,3,0' && r.total.words === 10 && r.pages[0].lines === 2, info: r ? r.pages.map((p) => p.words + '/' + p.lines).join(' ') : 'none' });
      await t.sleep(20);
      const dl = await m.run(0);
      const csv = dl[0] ? new TextDecoder().decode(await t.blobBytes(dl[0].blob)) : '';
      out.push({ name: 'CSV has a row per page and a total', ok: /^Page,Words/.test(csv) && /\r\n1,7,/.test(csv) && /\r\nTotal,10,/.test(csv) && dl[0].name === 'known-word-count.csv', info: csv.split('\r\n').slice(0, 2).join(' | ') });
      out.push({ name: 'totals card shows the reading time', ok: /About 1 minute/.test(m.host.textContent) && /2 of 3/.test(m.host.textContent), info: '' });
      m.done();
      return out;
    },
  });
})(window.PW);
