/* PDF Booklet: rearranges the pages two to a side so that, printed on both sides (flip on the short edge),
 * folded in the middle and stapled, the stack reads as a booklet. Blank pages are added at the end so the
 * page count is a multiple of four. Uses tools/_pdf-kit.js (K.embedPages, K.placePage). */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /**
   * Sides of the printed sheets in order: [[left, right], ...] with 0-based page numbers, or -1 for a blank.
   * n: page count. o: { rtl } for books bound on the right.
   */
  function sides(n, o) {
    const total = Math.max(4, Math.ceil(n / 4) * 4), pg = (i) => (i < n ? i : -1), out = [];
    for (let s = 0; s < total / 4; s++) {
      const front = [pg(total - 1 - 2 * s), pg(2 * s)], back = [pg(2 * s + 1), pg(total - 2 - 2 * s)];
      out.push(o && o.rtl ? front.reverse() : front, o && o.rtl ? back.reverse() : back);
    }
    return out;
  }

  /** o: { size: 'auto' | paper key, rtl, margin (mm), creep } -> { doc, sheets, blanks } */
  async function booklet(K, src, o) {
    const L = await K.lib(), out = await L.PDFDocument.create();
    K.copyInfo(src, out);
    const n = src.getPageCount(), plan = sides(n, o);
    const pieces = await K.embedPages(out, src, src.getPageIndices());
    let w, hgt;
    if (o.size && o.size !== 'auto' && K.PAPER[o.size]) {
      const [a, b] = K.PAPER[o.size].map((v) => v * K.MM); w = Math.max(a, b); hgt = Math.min(a, b);
    } else {
      // a sheet twice as wide as the largest page
      const fw = Math.max(...pieces.map((p) => p.f.vw)), fh = Math.max(...pieces.map((p) => p.f.vh));
      w = fw * 2; hgt = fh;
    }
    const m = (+o.margin || 0) * K.MM, half = w / 2;
    for (const [left, right] of plan) {
      const sheet = out.addPage([w, hgt]);
      if (left >= 0) await K.placePage(sheet, pieces[left], { x: m, y: m, w: half - 2 * m, h: hgt - 2 * m }, 'fit');
      if (right >= 0) await K.placePage(sheet, pieces[right], { x: half + m, y: m, w: half - 2 * m, h: hgt - 2 * m }, 'fit');
      if (o.foldLine) sheet.drawLine({ start: { x: half, y: 0 }, end: { x: half, y: 6 }, thickness: 0.4, color: L.rgb(0.6, 0.6, 0.6) });
    }
    return { doc: out, sheets: plan.length / 2, blanks: plan.length * 2 - n };
  }

  function spec(K) {
    return {
      id: 'pdf-booklet', title: 'Drop a PDF to make a booklet', icon: 'book-open',
      hint: 'Print both sides, flip on the short edge, fold in the middle.',
      grid: { select: false },
      defaults: { size: 'auto', rtl: false, margin: 0, foldLine: false },
      controls: [
        { type: 'section', label: 'Sheet' },
        { type: 'select', key: 'size', label: 'Paper', options: [['auto', 'Twice the page width']].concat(K.PAPER_OPTIONS) },
        { type: 'slider', key: 'margin', label: 'Margin around each page', min: 0, max: 20, step: 1, unit: ' mm', reset: 0 },
        { type: 'toggle', key: 'rtl', label: 'Bound on the right', hint: 'For languages read right to left.' },
        { type: 'toggle', key: 'foldLine', label: 'Small fold mark at the middle' },
        { type: 'note', text: 'A4 paper makes A5 booklet pages; US Letter makes half-letter pages. Print on both sides and choose "flip on short edge".' },
      ],
      async preview(c, index) {
        const r = await booklet(K, c.doc, c.o), v = await K.openView(await r.doc.save());
        // show the sheet side that holds the picked page
        const plan = sides(c.numPages, c.o), side = Math.max(0, plan.findIndex((s) => s.includes(index)));
        try { return await K.thumb(v, side + 1, 1200); } finally { v.destroy(); }
      },
      summary: (c) => {
        const plan = sides(c.numPages, c.o), blanks = plan.length * 2 - c.numPages;
        return K.plural(plan.length / 2, 'sheet') + ' of paper, printed on both sides' + (blanks ? ', with ' + K.plural(blanks, 'blank page') + ' at the end' : '') + '.';
      },
      actions: [{
        label: () => 'Make booklet and download', icon: 'download', primary: true,
        async run(c) {
          c.progress.set(0.2, 'Placing pages');
          const r = await booklet(K, c.doc, c.o);
          return { blob: await K.save(r.doc), name: K.fileName(c.src.base, '-booklet'), note: K.plural(r.sheets, 'sheet') };
        },
      }],
    };
  }

  PW.define('pdf-booklet', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    sides, booklet,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const s8 = sides(8, {}).map((p) => p.map((x) => x + 1).join('|')).join(' ');
      out.push({ name: '8 pages: sheet order 8|1 2|7 6|3 4|5', ok: s8 === '8|1 2|7 6|3 4|5', info: s8 });
      const s3 = sides(3, { rtl: true }).map((p) => p.map((x) => x + 1).join('|')).join(' ');
      out.push({ name: '3 pages bound on the right pad to 4 with a blank', ok: s3 === '1|0 3|2', info: s3 });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('size', 'a4'); m.api.set('rtl', false);
      const dl = await m.run(0);
      const r = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: '10 pages make 3 A4 landscape sheets (6 sides)', ok: !!r && r.count === 6 && Math.abs(r.frames[0].vw - 841.9) < 1 && Math.abs(r.frames[0].vh - 595.3) < 1 && dl[0].name === 'pages-10-booklet.pdf', info: r ? r.count + ' ' + r.frames[0].vw.toFixed(0) + 'x' + r.frames[0].vh.toFixed(0) : 'none' });

      // side 3 (front of sheet 2) holds page 10 on the left and page 3 on the right
      const v = await K.openView(r.bytes), pg = await v.getPage(3), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      const xOf = (re) => { const it = tc.items.find((x) => re.test(x.str)); return it ? vp.convertToViewportPoint(it.transform[4], it.transform[5])[0] / vp.width : NaN; };
      const x10 = xOf(/Marker P10/), x3 = xOf(/Marker P03/);
      v.destroy();
      out.push({ name: 'front of sheet 2: page 10 left, page 3 right', ok: x10 < 0.5 && x3 > 0.5, info: x10.toFixed(2) + ' ' + x3.toFixed(2) });
      m.done();
      return out;
    },
  });
})(window.PW);
