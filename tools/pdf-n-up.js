/* N-up PDF: puts 2, 4, 6, 8, 9 or 16 pages on each sheet, in a grid, to save paper when printing handouts.
 * Each page is scaled to fit its cell and keeps its text. Uses tools/_pdf-kit.js (K.embedPages, K.placePage). */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const GRID = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 8: [4, 2], 9: [3, 3], 16: [4, 4] };

  /**
   * Sheet layout. o: { per, size, orient: auto|portrait|landscape }, first: frame of the first page.
   * Returns { w, h, cols, rows } in points. Auto orientation turns the sheet when that fits the pages better.
   */
  function layout(K, o, first) {
    const per = GRID[o.per] ? +o.per : 4;
    let [cols, rows] = GRID[per];
    let [w, h] = (K.PAPER[o.size] || K.PAPER.a4).map((v) => v * K.MM);
    let land;
    if (o.orient === 'landscape') land = true;
    else if (o.orient === 'portrait') land = false;
    else {
      // pick the orientation whose cells are closest to the page shape
      const pr = first ? first.vw / first.vh : 0.707;
      const score = (sw, sh, c, r) => { const cr = (sw / c) / (sh / r); return Math.abs(Math.log(cr / pr)); };
      const short = Math.min(w, h), long = Math.max(w, h);
      land = score(long, short, cols, rows) <= score(short, long, rows, cols);
    }
    if (land) { if (w < h) [w, h] = [h, w]; } else { if (w > h) [w, h] = [h, w]; [cols, rows] = [rows, cols]; }
    if (per === 4 || per === 9 || per === 16) [cols, rows] = GRID[per];
    return { w, h, cols, rows, per };
  }

  /** Cell box for slot s (0-based) on a sheet. o: { order: across|down, margin, gap (mm) } */
  function cell(K, L, o, s) {
    const m = (+o.margin || 0) * K.MM, g = (+o.gap || 0) * K.MM;
    const cw = (L.w - 2 * m - g * (L.cols - 1)) / L.cols, ch = (L.h - 2 * m - g * (L.rows - 1)) / L.rows;
    const col = o.order === 'down' ? Math.floor(s / L.rows) : s % L.cols;
    const row = o.order === 'down' ? s % L.rows : Math.floor(s / L.cols);
    return { x: m + col * (cw + g), y: L.h - m - (row + 1) * ch - row * g, w: cw, h: ch };
  }

  async function nUp(K, src, indices, o) {
    const lib = await K.lib(), out = await lib.PDFDocument.create();
    K.copyInfo(src, out);
    const pieces = await K.embedPages(out, src, indices);
    const L = layout(K, o, pieces[0] && pieces[0].f);
    let sheet = null;
    for (let i = 0; i < pieces.length; i++) {
      const s = i % L.per;
      if (s === 0) sheet = out.addPage([L.w, L.h]);
      const box = cell(K, L, o, s), drawn = await K.placePage(sheet, pieces[i], box, 'fit');
      if (o.border) sheet.drawRectangle({ x: drawn.x, y: drawn.y, width: drawn.w, height: drawn.h, borderColor: lib.rgb(0.6, 0.6, 0.6), borderWidth: 0.6 });
    }
    return { doc: out, sheets: out.getPageCount(), layout: L };
  }

  function spec(K) {
    return {
      id: 'pdf-n-up', title: 'Drop a PDF to put several pages on each sheet', icon: 'layout-grid',
      hint: 'Pick how many pages go on each sheet. Good for printing handouts.',
      grid: { select: 'keep', rangeLabel: 'Pages to include' },
      selWord: 'to include',
      defaults: { per: '4', size: 'a4', orient: 'auto', order: 'across', margin: 8, gap: 4, border: true },
      controls: [
        { type: 'section', label: 'Layout' },
        { type: 'seg', key: 'per', label: 'Pages per sheet', options: [['2', '2'], ['4', '4'], ['6', '6'], ['8', '8'], ['9', '9'], ['16', '16']] },
        { type: 'select', key: 'size', label: 'Sheet size', options: K.PAPER_OPTIONS },
        { type: 'seg', key: 'orient', label: 'Sheet', options: [['auto', 'Best fit'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
        { type: 'seg', key: 'order', label: 'Order', options: [['across', 'Across, then down'], ['down', 'Down, then across']] },
        { type: 'section', label: 'Spacing' },
        { type: 'slider', key: 'margin', label: 'Sheet margin', min: 0, max: 30, step: 1, unit: ' mm', reset: 8 },
        { type: 'slider', key: 'gap', label: 'Gap between pages', min: 0, max: 20, step: 1, unit: ' mm', reset: 4 },
        { type: 'toggle', key: 'border', label: 'Thin line around each page' },
        { type: 'note', text: 'Links and fillable form fields do not come along.' },
      ],
      async preview(c, index) {
        const pos = c.selected.indexOf(index), from = pos < 0 ? 0 : pos - (pos % (GRID[c.o.per] ? +c.o.per : 4));
        const per = GRID[c.o.per] ? +c.o.per : 4, pick = c.selected.slice(from, from + per);
        if (!pick.length) return K.previewPage(c.doc, index, null, 1000);
        const r = await nUp(K, c.doc, pick, c.o);
        const v = await K.openView(await r.doc.save());
        try { return await K.thumb(v, 1, 1000); } finally { v.destroy(); }
      },
      summary: (c) => {
        if (!c.selected.length) return 'Tick at least one page.';
        const per = GRID[c.o.per] ? +c.o.per : 4;
        return K.plural(c.selected.length, 'page') + ' on ' + K.plural(Math.ceil(c.selected.length / per), 'sheet') + '.';
      },
      actions: [{
        label: () => 'Make sheets and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page.');
          c.progress.set(0.2, 'Placing pages');
          const r = await nUp(K, c.doc, c.selected, c.o);
          return { blob: await K.save(r.doc), name: K.fileName(c.src.base, '-' + r.layout.per + '-up'), note: K.plural(c.selected.length, 'page') + ' on ' + K.plural(r.sheets, 'sheet') };
        },
      }],
    };
  }

  PW.define('pdf-n-up', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    layout, cell, nUp,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const near = (a, b, tol) => Math.abs(a - b) < (tol || 1);
      const src = await K.load(bytes), all = src.getPageIndices();
      const portrait = { vw: 595, vh: 842 };

      const L2 = layout(K, { per: 2, size: 'a4', orient: 'auto' }, portrait), L4 = layout(K, { per: 4, size: 'a4', orient: 'auto' }, portrait);
      out.push({ name: '2-up of portrait pages is a landscape sheet of 2 × 1, 4-up is portrait 2 × 2', ok: L2.w > L2.h && L2.cols === 2 && L2.rows === 1 && L4.w < L4.h && L4.cols === 2 && L4.rows === 2, info: [L2.cols, L2.rows, L4.cols, L4.rows].join(',') });

      const r = await nUp(K, src, all, { per: 4, size: 'a4', orient: 'auto', order: 'across', margin: 8, gap: 4, border: true });
      const ri = await K.inspect(await K.save(r.doc));
      out.push({ name: '10 pages 4-up make 3 A4 sheets', ok: ri.count === 3 && near(ri.frames[0].vw, 595.3) && near(ri.frames[0].vh, 841.9), info: ri.count + ' ' + ri.frames[0].vw.toFixed(0) });
      out.push({ name: 'sheet 1 holds pages 1 to 4, sheet 3 holds 9 and 10', ok: ['01', '02', '03', '04'].every((n) => ri.texts[0].includes('Marker P' + n)) && !ri.texts[0].includes('P05') && ri.texts[2].includes('P09') && ri.texts[2].includes('P10'), info: ri.texts[2].slice(0, 60) });

      // order: across puts page 2 to the right of page 1; down puts it below
      const pos = async (doc, n) => {
        const v = await K.openView(await doc.save()), pg = await v.getPage(1), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => x.str.includes('Test page ' + n));
        const p = it ? vp.convertToViewportPoint(it.transform[4], it.transform[5]) : [NaN, NaN];
        v.destroy(); return p;
      };
      const a1 = await pos(r.doc, 1), a2 = await pos(r.doc, 2);
      const rd = await nUp(K, src, all, { per: 4, size: 'a4', orient: 'auto', order: 'down', margin: 8, gap: 4 });
      const d1 = await pos(rd.doc, 1), d2 = await pos(rd.doc, 2);
      out.push({ name: 'across puts page 2 beside page 1, down puts it under', ok: a2[0] > a1[0] + 100 && near(a2[1], a1[1], 3) && d2[1] > d1[1] + 100 && near(d2[0], d1[0], 3), info: [a1, a2, d1, d2].map((p) => p.map((x) => Math.round(x)).join(':')).join(' ') });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('per', '9'); m.api.set('size', 'letter');
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: 9-up on Letter gives 2 sheets', ok: !!ru && ru.count === 2 && near(Math.min(ru.frames[0].vw, ru.frames[0].vh), 612) && dl[0].name === 'pages-10-9-up.pdf' && c.width > 50, info: ru ? ru.count + ' ' + ru.frames[0].vw.toFixed(0) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
