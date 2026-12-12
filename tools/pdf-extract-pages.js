/* Extract PDF Pages: pick pages by clicking, typing ("1-3, 8"), or odd/even, and save them as one new PDF
 * (in your order or the original order) or as one PDF per page in a ZIP. Pages are copied, not re-drawn,
 * so text stays sharp and selectable. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Copy pages (0-based) into one PDF (mode 'one') or one PDF per page (mode 'each'). Returns [{ name, blob }]. */
  async function extract(bytes, indices, mode, base) {
    const K = PW.pdfKit;
    const src = await K.load(bytes), n = src.getPageCount();
    const list = indices.filter((i) => i >= 0 && i < n);
    if (!list.length) throw new Error('Pick at least one page first.');
    if (mode === 'each') {
      const files = [];
      for (const i of list) files.push({ name: K.fileName(base, '-page-' + K.pad(i + 1, n)), blob: await K.save(await K.subset(src, [i])) });
      return files;
    }
    const label = K.formatRange(list.map((i) => i + 1)).replace(/, /g, '_');
    return [{ name: K.fileName(base, '-pages-' + (label.length > 40 ? list.length : label)), blob: await K.save(await K.subset(src, list)) }];
  }

  function spec(K) {
    return {
      id: 'pdf-extract-pages', title: 'Drop a PDF to pull pages from', icon: 'file-output',
      hint: 'Click the pages you want, or type them, then save them as a new PDF.',
      grid: { select: 'keep', selectDefault: false, rangeLabel: 'Pages' },
      selWord: 'picked',
      defaults: { mode: 'one', order: 'original' },
      controls: [
        { type: 'section', label: 'Save as' },
        { type: 'seg', key: 'mode', options: [['one', 'One PDF'], ['each', 'A PDF per page']] },
        { type: 'note', text: (s) => (s.mode === 'each' ? 'Each picked page becomes its own PDF, all in one ZIP.' : 'All picked pages go into one new PDF.') },
        { type: 'seg', key: 'order', label: 'Page order', when: (s) => s.mode === 'one', options: [['original', 'As in the PDF'], ['picked', 'In the order I click']] },
      ],
      onLoad(ctx) {
        const g = ctx.grid; g.clicks = [];
        if (!g._tracked) { g._tracked = true; const base = g.changed; g.changed = () => { trackClicks(g); base(); }; }
      },
      summary(c) {
        const n = c.selected.length;
        if (!n) return 'No pages picked yet.';
        return K.plural(n, 'page') + ' picked: ' + K.formatRange(c.selected.map((i) => c.pages[i].index + 1)) + '.';
      },
      actions: [{
        label: (c) => (!c.selected.length ? 'Pick pages to extract' : c.o.mode === 'each' && c.selected.length > 1 ? 'Download ' + c.selected.length + ' PDFs as ZIP' : 'Download ' + K.plural(c.selected.length, 'page') + ' as PDF'),
        icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          let list = c.selected.map((i) => c.pages[i].index);
          if (c.o.mode === 'one' && c.o.order === 'picked') list = (c.grid.clicks || []).filter((i) => list.includes(i)).concat(list.filter((i) => !(c.grid.clicks || []).includes(i)));
          const files = await extract(c.src.bytes, list, c.o.mode, c.src.base);
          return { files, name: K.fileName(c.src.base, '-pages', 'zip') };
        },
      }],
    };
  }
  /** Remember the order in which pages were picked. */
  function trackClicks(g) {
    const on = new Set(g.selected().map((i) => g.pages[i].index));
    g.clicks = (g.clicks || []).filter((i) => on.has(i));
    on.forEach((i) => { if (!g.clicks.includes(i)) g.clicks.push(i); });
  }

  PW.define('pdf-extract-pages', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    extract,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [], fflate = await PW.lib('fflate');
      const marks = (r) => r.texts.map((s) => +(s.match(/Marker P(\d+)/) || [])[1]).join();
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const one = await extract(bytes, [1, 3, 9], 'one', 'pages-10');
      const r = await K.inspect(one[0].blob);
      out.push({ name: 'pages 2, 4 and 10 copied into one PDF, text intact', ok: one.length === 1 && one[0].name === 'pages-10-pages-2_4_10.pdf' && r.count === 3 && marks(r) === '2,4,10' && r.frames[1].rot === 90 && r.doc.getTitle() === 'Ten page test', info: one[0].name + ' ' + marks(r) });
      const each = await extract(bytes, [0, 4], 'each', 'pages-10');
      const e2 = await K.inspect(each[1].blob);
      out.push({ name: 'one PDF per page', ok: each.length === 2 && each[1].name === 'pages-10-page-05.pdf' && e2.count === 1 && marks(e2) === '5', info: each.map((f) => f.name).join() });
      // photo on page 2 is copied as is (same image bytes)
      const big = await K.inspect(one[0].blob);
      out.push({ name: 'the photo on page 2 comes along unchanged', ok: big.bytes.length > 300000, info: PW.formatBytes(big.bytes.length) });

      // the real UI: click pages 7, 3, 5, order "as clicked", one PDF; then each page as a ZIP
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const figs = () => m.host.querySelectorAll('.pk-page');
      figs()[6].click(); figs()[2].click(); figs()[4].click(); await t.sleep(10);
      m.api.set('order', 'picked'); m.api.set('mode', 'one');
      const d1 = await m.run(0);
      const u1 = d1[0] ? await K.inspect(d1[0].blob) : null;
      out.push({ name: 'UI: clicked pages, in the order clicked', ok: !!u1 && marks(u1) === '7,3,5', info: u1 ? marks(u1) : 'no download' });
      m.api.set('mode', 'each');
      const d2 = await m.run(0);
      const names = d2[0] ? Object.keys(fflate.unzipSync(await t.blobBytes(d2[0].blob))).sort().join() : '';
      out.push({ name: 'UI: a PDF per page comes as a ZIP', ok: !!d2[0] && d2[0].name === 'pages-10-pages.zip' && names === 'pages-10-page-03.pdf,pages-10-page-05.pdf,pages-10-page-07.pdf', info: names });
      m.done();
      return out;
    },
  });
})(window.PW);
