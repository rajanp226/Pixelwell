/* Odd or Even Pages: keeps only the odd pages (1, 3, 5 ...) or only the even ones (2, 4, 6 ...), for
 * example to print two-sided by hand. The kept pages are not changed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Pages to keep (0-based). o: { which: odd|even, reverse } */
  function pick(n, o) {
    const list = [...Array(n).keys()].filter((i) => (o.which === 'even' ? i % 2 === 1 : i % 2 === 0));
    return o.reverse ? list.reverse() : list;
  }

  function spec(K) {
    return {
      id: 'pdf-odd-even', title: 'Drop a PDF to keep its odd or even pages', icon: 'list-ordered',
      hint: 'Page 1 counts as odd.',
      grid: { select: false },
      defaults: { which: 'odd', reverse: false },
      controls: [
        { type: 'section', label: 'Keep' },
        { type: 'seg', key: 'which', label: 'Pages', options: [['odd', 'Odd (1, 3, 5)'], ['even', 'Even (2, 4, 6)']] },
        { type: 'toggle', key: 'reverse', label: 'Last page first', hint: 'Some printers need the second side in reverse order.' },
        { type: 'note', text: 'To print two-sided by hand, print the odd pages, put the stack back in, then print the even pages.' },
      ],
      summary: (c) => {
        const keep = pick(c.numPages, c.o);
        return keep.length ? 'Keeps ' + K.plural(keep.length, 'page') + ': ' + keep.slice(0, 8).map((i) => i + 1).join(', ') + (keep.length > 8 ? ' …' : '') + '.' : 'This PDF has no even pages.';
      },
      actions: [{
        label: (c) => 'Download the ' + (c.o.which === 'even' ? 'even' : 'odd') + ' pages', icon: 'download', primary: true,
        enabled: (c) => pick(c.numPages, c.o).length > 0,
        async run(c) {
          const keep = pick(c.numPages, c.o);
          if (!keep.length) throw new Error('This PDF has no even pages.');
          const d = await K.subset(c.doc, keep, true);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-' + (c.o.which === 'even' ? 'even' : 'odd')), note: K.plural(keep.length, 'page') };
        },
      }],
    };
  }

  PW.define('pdf-odd-even', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    pick,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const marks = (r) => r.texts.map((s) => (s.match(/Marker P(\d+)/) || [])[1]).join();
      out.push({ name: 'odd, even and reversed even of 5 pages', ok: pick(5, { which: 'odd' }).join() === '0,2,4' && pick(5, { which: 'even' }).join() === '1,3' && pick(5, { which: 'even', reverse: true }).join() === '3,1' && pick(1, { which: 'even' }).length === 0 });
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('which', 'odd'); m.api.set('reverse', false);
      const d1 = await m.run(0);
      m.api.set('which', 'even'); m.api.set('reverse', true);
      const d2 = await m.run(0);
      const r1 = d1[0] ? await K.inspect(d1[0].blob) : null, r2 = d2[0] ? await K.inspect(d2[0].blob) : null;
      out.push({ name: 'UI: odd pages 1, 3, 5, 7, 9', ok: !!r1 && marks(r1) === '01,03,05,07,09' && d1[0].name === 'pages-10-odd.pdf', info: r1 ? marks(r1) : 'none' });
      out.push({ name: 'UI: even pages, last first, page 4 still turned', ok: !!r2 && marks(r2) === '10,08,06,04,02' && r2.frames[3].rot === 90 && d2[0].name === 'pages-10-even.pdf', info: r2 ? marks(r2) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
