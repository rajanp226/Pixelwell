/* Duplicate PDF Pages: repeats the pages you pick, either each page right after itself (1, 1, 2, 2 ...)
 * or the whole set again (1, 2, 3, 1, 2, 3). Handy for printing two copies on one run or making
 * practice sheets. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Page order (0-based) for n pages. picked: pages to repeat. o: { copies (total, 2..10), mode: each|set } */
  function order(n, picked, o) {
    const copies = Math.max(2, Math.min(10, Math.round(+o.copies || 2))), set = new Set(picked), out = [];
    if (o.mode === 'set') {
      // pages that are not repeated stay once, at the front
      const all = [...Array(n).keys()], head = all.filter((i) => !set.has(i)), rep = all.filter((i) => set.has(i));
      return head.concat(...Array.from({ length: copies }, () => rep));
    }
    for (let i = 0; i < n; i++) { out.push(i); if (set.has(i)) for (let k = 1; k < copies; k++) out.push(i); }
    return out;
  }

  function spec(K) {
    return {
      id: 'pdf-duplicate-pages', title: 'Drop a PDF to repeat its pages', icon: 'copy',
      hint: 'Pick the pages to repeat and how many copies of each you want.',
      grid: { select: 'keep', rangeLabel: 'Repeat pages' },
      selWord: 'to repeat',
      defaults: { copies: 2, mode: 'each' },
      controls: [
        { type: 'section', label: 'Copies' },
        { type: 'slider', key: 'copies', label: 'Copies of each page', min: 2, max: 10, step: 1, reset: 2 },
        { type: 'seg', key: 'mode', label: 'Order', options: [['each', 'Each page twice in a row'], ['set', 'The whole set again']] },
        { type: 'note', text: 'With "the whole set again", pages you did not pick stay once, at the front.' },
      ],
      summary: (c) => {
        if (!c.selected.length) return 'Tick at least one page to repeat.';
        const ord = order(c.numPages, c.selected, c.o);
        return K.plural(ord.length, 'page') + ': ' + ord.slice(0, 10).map((i) => i + 1).join(', ') + (ord.length > 10 ? ' …' : '') + '.';
      },
      actions: [{
        label: () => 'Repeat and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page to repeat.');
          const ord = order(c.numPages, c.selected, c.o);
          if (ord.length > 5000) throw new Error('That would make more than 5000 pages. Pick fewer pages or copies.');
          const d = await K.subset(c.doc, ord, true);
          return { blob: await K.save(d, { objectStreams: true }), name: K.fileName(c.src.base, '-copies'), note: K.plural(ord.length, 'page') };
        },
      }],
    };
  }

  PW.define('pdf-duplicate-pages', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    order,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const marks = (r) => r.texts.map((s) => (s.match(/Marker P(\d+)/) || [])[1]).join();
      const a = order(3, [0, 1, 2], { copies: 2, mode: 'each' }).join(), b = order(3, [0, 1, 2], { copies: 2, mode: 'set' }).join(), c = order(4, [1, 2], { copies: 3, mode: 'set' }).join();
      out.push({ name: 'each page in a row, the whole set, and a partial set', ok: a === '0,0,1,1,2,2' && b === '0,1,2,0,1,2' && c === '0,3,1,2,1,2,1,2', info: [a, b, c].join(' | ') });
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      await m.api.bar.setRange('1, 4');
      m.api.set('copies', 3); m.api.set('mode', 'each');
      const dl = await m.run(0);
      const r = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: pages 1 and 4 three times each, 14 pages, copies of page 4 stay turned', ok: !!r && r.count === 14 && marks(r) === '01,01,01,02,03,04,04,04,05,06,07,08,09,10' && r.frames[5].rot === 90 && r.frames[7].rot === 90 && dl[0].name === 'pages-10-copies.pdf', info: r ? marks(r) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
