/* Resize PDF Pages: puts every page (or the pages you pick) on a new paper size such as A4 or US Letter,
 * scaled to fit, to fill or stretched. Pages keep their text and pictures as they are, only smaller or larger.
 * Uses tools/_pdf-kit.js (K.embedPages, K.placePage). */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Target size in points for a page shown at vw × vh. o: { size, w, h (mm, for custom), orient: auto|portrait|landscape } */
  function target(K, o, vw, vh) {
    let [w, h] = o.size === 'custom' ? [+o.w || 210, +o.h || 297] : (K.PAPER[o.size] || K.PAPER.a4);
    w *= K.MM; h *= K.MM;
    const wantLand = o.orient === 'landscape' || (o.orient === 'auto' && vw > vh);
    if (wantLand !== w > h) [w, h] = [h, w];
    return [w, h];
  }

  /** Build a new document with the picked pages resized; the other pages are copied as they are. */
  async function resize(K, src, picked, o) {
    const out = await (await K.lib()).PDFDocument.create();
    K.copyInfo(src, out);
    const all = src.getPageIndices(), set = new Set(picked);
    const pieces = await K.embedPages(out, src, picked);
    const copied = await out.copyPages(src, all.filter((i) => !set.has(i)));
    let pi = 0, ci = 0;
    const pad = (+o.margin || 0) * K.MM;
    for (const i of all) {
      if (!set.has(i)) { out.addPage(copied[ci++]); continue; }
      const piece = pieces[pi++], [w, h] = target(K, o, piece.f.vw, piece.f.vh);
      const page = out.addPage([w, h]);
      await K.placePage(page, piece, { x: pad, y: pad, w: Math.max(1, w - 2 * pad), h: Math.max(1, h - 2 * pad) }, o.mode);
    }
    return out;
  }

  function spec(K) {
    return {
      id: 'pdf-resize', title: 'Drop a PDF to change its page size', icon: 'scaling',
      hint: 'Pick a paper size. Each page is scaled onto it.',
      grid: { select: 'keep', rangeLabel: 'Resize pages' },
      selWord: 'to resize',
      defaults: { size: 'a4', w: 210, h: 297, orient: 'auto', mode: 'fit', margin: 0 },
      controls: [
        { type: 'section', label: 'New size' },
        { type: 'select', key: 'size', label: 'Paper', options: K.PAPER_OPTIONS.concat([['custom', 'Custom size']]) },
        { type: 'row', when: (s) => s.size === 'custom', items: [
          { type: 'number', key: 'w', label: 'Width (mm)', min: 20, max: 2000, step: 1 },
          { type: 'number', key: 'h', label: 'Height (mm)', min: 20, max: 2000, step: 1 },
        ] },
        { type: 'seg', key: 'orient', label: 'Orientation', options: [['auto', 'Match each page'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
        { type: 'section', label: 'Scaling' },
        { type: 'seg', key: 'mode', label: 'Content', options: [['fit', 'Fit'], ['fill', 'Fill'], ['stretch', 'Stretch']] },
        { type: 'note', text: 'Fit keeps the whole page and may leave white bands. Fill covers the paper and may cut off edges. Stretch fills it exactly and can squash the page.' },
        { type: 'slider', key: 'margin', label: 'White border', min: 0, max: 40, step: 1, unit: ' mm', reset: 0 },
        { type: 'note', text: 'Links and fillable form fields on resized pages do not come along.' },
      ],
      async preview(c, index) {
        const one = await K.subset(c.doc, [index], false);
        const d = c.selected.includes(index) ? await resize(K, one, [0], c.o) : one;
        const v = await K.openView(await d.save());
        try { return await K.thumb(v, 1, 1000); } finally { v.destroy(); }
      },
      summary: (c) => {
        if (!c.selected.length) return 'Tick at least one page to resize.';
        const f = K.frame(c.doc.getPage(c.selected[0])), [w, h] = target(K, c.o, f.vw, f.vh);
        return 'Page ' + (c.selected[0] + 1) + ': ' + Math.round(f.vw / K.MM) + ' × ' + Math.round(f.vh / K.MM) + ' mm becomes ' + Math.round(w / K.MM) + ' × ' + Math.round(h / K.MM) + ' mm.';
      },
      actions: [{
        label: () => 'Resize and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page to resize.');
          c.progress.set(0.2, 'Resizing pages');
          const d = await resize(K, c.doc, c.selected, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-resized'), note: K.plural(c.selected.length, 'page') + ' resized' };
        },
      }],
    };
  }

  PW.define('pdf-resize', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    target, resize,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const near = (a, b, tol) => Math.abs(a - b) < (tol || 1);
      const src = await K.load(bytes);

      const d = await resize(K, src, src.getPageIndices(), { size: 'letter', orient: 'auto', mode: 'fit', margin: 0 });
      const r = await K.inspect(await K.save(d));
      out.push({ name: 'Letter, auto: portrait pages 612 × 792, landscape page 792 × 612, 10 pages', ok: r.count === 10 && near(r.frames[0].vw, 612) && near(r.frames[0].vh, 792) && near(r.frames[3].vw, 612) && near(r.frames[9].vw, 792) && near(r.frames[9].vh, 612), info: [0, 3, 9].map((i) => r.frames[i].vw.toFixed(0) + 'x' + r.frames[i].vh.toFixed(0)).join(' ') });
      out.push({ name: 'text survives, in page order', ok: /Marker P01/.test(r.texts[0]) && /Marker P10/.test(r.texts[9]) && r.texts.every((s, i) => s.includes('P' + K.pad(i + 1, 10))), info: r.texts[3].slice(0, 40) });

      // page 4 is shown turned; after resizing its text must still run the same way on screen
      const dirOf = async (bytesIn) => {
        const v = await K.openView(bytesIn);
        try {
          const pg = await v.getPage(4), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
          const it = tc.items.find((x) => /line is here/.test(x.str));
          const m = [vp.transform[0] * it.transform[0] + vp.transform[2] * it.transform[1], vp.transform[1] * it.transform[0] + vp.transform[3] * it.transform[1]];
          return [Math.sign(Math.round(m[0])), Math.sign(Math.round(m[1]))];
        } finally { v.destroy(); }
      };
      const da = await dirOf(bytes), db = await dirOf(r.bytes);
      out.push({ name: 'turned page 4 stays the same way up', ok: da[0] === db[0] && da[1] === db[1] && (da[0] !== 0 || da[1] !== 0), info: da + ' / ' + db });

      const d2 = await resize(K, src, [1], { size: 'a5', orient: 'landscape', mode: 'stretch', margin: 10 });
      const r2 = await K.inspect(await K.save(d2));
      out.push({ name: 'only the picked page changes (A5 landscape), others copied', ok: r2.count === 10 && near(r2.frames[1].vw, 595.3) && near(r2.frames[1].vh, 419.5) && near(r2.frames[0].vw, 595.3) && near(r2.frames[0].vh, 841.9), info: r2.frames[1].vw.toFixed(1) + 'x' + r2.frames[1].vh.toFixed(1) });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('size', 'custom'); m.api.set('w', 100); m.api.set('h', 100); m.api.set('mode', 'fill');
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: custom 100 × 100 mm, fill', ok: !!ru && ru.count === 10 && near(ru.frames[5].vw, 283.5) && near(ru.frames[5].vh, 283.5) && dl[0].name === 'pages-10-resized.pdf' && c.width > 50, info: ru ? ru.frames[5].vw.toFixed(1) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
