/* Reverse PDF: puts the pages in the opposite order, last page first. Handy for scans that came out
 * back to front. The pages themselves are not changed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** New page order (0-based) for n pages. o: { keepFirst, keepLast } leave the cover or back page in place. */
  function order(n, o) {
    const all = [...Array(n).keys()];
    const head = o.keepFirst && n > 1 ? [0] : [], tail = o.keepLast && n > 2 ? [n - 1] : [];
    const mid = all.slice(head.length, n - tail.length).reverse();
    return head.concat(mid, tail);
  }

  async function reverse(K, bytes, o) {
    const src = await K.load(bytes);
    return K.subset(src, order(src.getPageCount(), o), true);
  }

  function spec(K) {
    return {
      id: 'pdf-reverse', title: 'Drop a PDF to reverse its pages', icon: 'arrow-down-up',
      hint: 'The last page comes first. Nothing else about the pages changes.',
      grid: { select: false },
      defaults: { keepFirst: false, keepLast: false },
      controls: [
        { type: 'section', label: 'Order' },
        { type: 'toggle', key: 'keepFirst', label: 'Leave the first page first', hint: 'For a cover page.' },
        { type: 'toggle', key: 'keepLast', label: 'Leave the last page last', hint: 'For a back cover.' },
      ],
      summary: (c) => {
        const ord = order(c.numPages, c.o), show = ord.slice(0, 8).map((i) => i + 1);
        return 'New order: ' + show.join(', ') + (ord.length > 8 ? ' …' : '') + '.';
      },
      actions: [{
        label: () => 'Reverse and download', icon: 'download', primary: true,
        enabled: (c) => c.numPages > 1,
        async run(c) {
          const d = await reverse(K, c.src.bytes, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-reversed'), note: K.plural(d.getPageCount(), 'page') };
        },
      }],
    };
  }

  PW.define('pdf-reverse', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    order, reverse,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const marks = (r) => r.texts.map((s) => (s.match(/Marker P(\d+)/) || [])[1]).join();
      out.push({ name: 'order with cover and back kept', ok: order(5, { keepFirst: true, keepLast: true }).join() === '0,3,2,1,4' && order(1, { keepFirst: true }).join() === '0', info: order(5, { keepFirst: true, keepLast: true }).join() });
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const r = await K.inspect(await K.save(await reverse(K, bytes, {})));
      out.push({ name: '10 pages come out 10 to 1, the turned page stays turned, title kept', ok: marks(r) === '10,09,08,07,06,05,04,03,02,01' && r.frames[6].rot === 90 && r.doc.getTitle() === 'Ten page test', info: marks(r) });
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('keepFirst', true); m.api.set('keepLast', false);
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: cover kept, rest reversed', ok: !!ru && marks(ru) === '01,10,09,08,07,06,05,04,03,02' && dl[0].name === 'pages-10-reversed.pdf', info: ru ? marks(ru) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
