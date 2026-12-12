/* Add PDF Margins: makes the pages you pick larger by the amounts you set (in millimetres, for the page as you
 * see it), leaving the content where it was with blank space around it. Handy for binding, hole punching
 * or room for notes. Text stays text. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** o: { same, all, top, right, bottom, left (mm), mirror } -> sides in points [t, r, b, l] for page index i */
  function sides(K, o, i) {
    let s = o.same ? [o.all, o.all, o.all, o.all] : [o.top, o.right, o.bottom, o.left];
    s = s.map((v) => Math.max(0, +v || 0) * K.MM);
    // mirrored: the inside edge swaps on even pages (page 2, 4 ... counted from 1)
    if (o.mirror && !o.same && i % 2 === 1) s = [s[0], s[3], s[2], s[1]];
    return s;
  }

  /** Grow pages of a pdf-lib document outwards. */
  function addMargins(K, doc, indices, o) {
    const pages = doc.getPages();
    for (const i of indices) {
      const page = pages[i], f = K.frame(page), [t, r, b, l] = sides(K, o, i);
      const a = K.toPage(f, -l, -b), c = K.toPage(f, f.vw + r, f.vh + t);
      const x = Math.min(a.x, c.x), y = Math.min(a.y, c.y), w = Math.abs(c.x - a.x), h = Math.abs(c.y - a.y);
      page.setMediaBox(x, y, w, h);
      page.setCropBox(x, y, w, h);
      page.setTrimBox(x, y, w, h);
      page.setBleedBox(x, y, w, h);
      page.setArtBox(x, y, w, h);
    }
  }

  function spec(K) {
    const mm = (key, label) => ({ type: 'slider', key, label, min: 0, max: 100, step: 1, unit: ' mm', reset: 15, when: (s) => !s.same });
    return {
      id: 'pdf-margins', title: 'Drop a PDF to add margins', icon: 'square-dashed',
      hint: 'Adds blank space around the pages you pick. The content stays the same size.',
      grid: { select: 'keep', rangeLabel: 'Add to pages' },
      selWord: 'to widen',
      defaults: { same: true, all: 15, top: 15, right: 15, bottom: 15, left: 25, mirror: false },
      controls: [
        { type: 'section', label: 'Margins' },
        { type: 'toggle', key: 'same', label: 'Same on every side' },
        { type: 'slider', key: 'all', label: 'Every side', min: 0, max: 100, step: 1, unit: ' mm', reset: 15, when: (s) => s.same },
        mm('top', 'Top'), mm('right', 'Right'), mm('bottom', 'Bottom'), mm('left', 'Left'),
        { type: 'toggle', key: 'mirror', label: 'Mirror left and right on even pages (for binding)', when: (s) => !s.same },
      ],
      preview(c, index) {
        if (!c.selected.includes(index)) return K.previewPage(c.doc, index, null, 1000);
        const [t, r, b, l] = sides(K, c.o, index).map((v) => v / K.MM);
        return K.previewPage(c.doc, index, (d) => { addMargins(K, d, [0], { same: false, top: t, right: r, bottom: b, left: l }); }, 1000);
      },
      summary: (c) => {
        if (!c.selected.length) return 'Tick at least one page.';
        const i = c.selected[0], f = K.frame(c.doc.getPage(i)), [t, r, b, l] = sides(K, c.o, i);
        return 'Page ' + (i + 1) + ' becomes ' + Math.round((f.vw + l + r) / K.MM) + ' × ' + Math.round((f.vh + t + b) / K.MM) + ' mm.';
      },
      actions: [{
        label: () => 'Add margins and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page.');
          const d = await K.load(c.src.bytes);
          addMargins(K, d, c.selected, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-margins'), note: 'Margins added to ' + K.plural(c.selected.length, 'page') };
        },
      }],
    };
  }

  PW.define('pdf-margins', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    addMargins, sides,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const near = (a, b, tol) => Math.abs(a - b) < (tol || 1);
      const L = (n) => n * K.MM;

      const d = await K.load(bytes);
      addMargins(K, d, [0, 3, 9], { same: false, top: 10, right: 0, bottom: 0, left: 20 });
      const r = await K.inspect(await K.save(d));
      const f1 = r.frames[0], f4 = r.frames[3], f10 = r.frames[9];
      out.push({ name: 'shown size grows by the margins on normal, turned and landscape pages', ok: near(f1.vw, 595.3 + L(20)) && near(f1.vh, 841.9 + L(10)) && near(f4.vw, 595.3 + L(20)) && near(f4.vh, 841.9 + L(10)) && near(f10.vw, 792 + L(20)) && near(f10.vh, 612 + L(10)), info: [f1, f4, f10].map((f) => f.vw.toFixed(1) + 'x' + f.vh.toFixed(1)).join(' ') });

      // the content moves right and down by the margins on the shown page
      const v = await K.openView(r.bytes), vo = await K.openView(bytes), pos = [];
      for (const [vd, n] of [[vo, 1], [v, 1], [vo, 4], [v, 4]]) {
        const pg = await vd.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => /line is here/.test(x.str));
        pos.push(it ? vp.convertToViewportPoint(it.transform[4], it.transform[5]) : [NaN, NaN]);
      }
      v.destroy(); vo.destroy();
      const dx1 = pos[1][0] - pos[0][0], dy1 = pos[1][1] - pos[0][1], dx4 = pos[3][0] - pos[2][0];
      // page 4 shows its text running down the page, so only the shift across the line is reliable there
      out.push({ name: 'content moves right and down by the margins', ok: near(dx1, L(20), 1.5) && near(dy1, L(10), 1.5) && near(dx4, L(20), 1.5), info: [dx1, dy1, dx4].map((x) => x.toFixed(1)).join(' ') });
      out.push({ name: 'text is still text, other pages untouched', ok: /Marker P01/.test(r.texts[0]) && near(r.frames[1].vw, 595.3), info: r.frames[1].vw.toFixed(1) });

      const s2 = sides(K, { same: false, top: 0, right: 5, bottom: 0, left: 30, mirror: true }, 1);
      out.push({ name: 'mirror swaps the inside edge on even pages', ok: near(s2[1], L(30)) && near(s2[3], L(5)), info: s2.map((x) => x.toFixed(1)).join(' ') });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('same', true); m.api.set('all', 12);
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: every page gets 12 mm all round', ok: !!ru && near(ru.frames[0].vw, 595.3 + L(24)) && near(ru.frames[9].vh, 612 + L(24)) && dl[0].name === 'pages-10-margins.pdf' && c.width > 100, info: ru ? ru.frames[0].vw.toFixed(1) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
