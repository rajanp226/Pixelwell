/* Crop PDF: trims the edges of the pages you pick by the amounts you set (in millimetres, for the page as you
 * see it). It sets the page's visible area, so nothing is thrown away and text stays text.
 * Uses tools/_pdf-kit.js. Add PDF Margins (tools/pdf-margins.js) uses the same box helper. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /**
   * New box in page space after moving each edge of the page as shown inwards by t, r, b, l points
   * (negative values move it outwards). Returns { x, y, w, h } or null when nothing would be left.
   */
  function insetBox(K, f, t, r, b, l) {
    const vx0 = l, vy0 = b, vx1 = f.vw - r, vy1 = f.vh - t;
    if (vx1 - vx0 < 1 || vy1 - vy0 < 1) return null;
    const a = K.toPage(f, vx0, vy0), c = K.toPage(f, vx1, vy1);
    const x = Math.min(a.x, c.x), y = Math.min(a.y, c.y);
    return { x, y, w: Math.abs(c.x - a.x), h: Math.abs(c.y - a.y) };
  }

  /** o: { top, right, bottom, left (mm), same, all (mm) } -> sides in points */
  function sides(K, o) {
    if (o.same) { const v = (+o.all || 0) * K.MM; return [v, v, v, v]; }
    return [o.top, o.right, o.bottom, o.left].map((v) => (+v || 0) * K.MM);
  }

  /** Crop pages of a pdf-lib document. Returns how many pages were too small to crop that much. */
  function crop(K, doc, indices, o) {
    const [t, r, b, l] = sides(K, o), pages = doc.getPages();
    let skipped = 0;
    for (const i of indices) {
      const page = pages[i], box = insetBox(K, K.frame(page), t, r, b, l);
      if (!box) { skipped++; continue; }
      page.setCropBox(box.x, box.y, box.w, box.h);
      page.setTrimBox(box.x, box.y, box.w, box.h);
    }
    return skipped;
  }

  function spec(K) {
    const mm = (key, label) => ({ type: 'slider', key, label, min: 0, max: 80, step: 1, unit: ' mm', reset: 10, when: (s) => !s.same });
    return {
      id: 'pdf-crop', title: 'Drop a PDF to crop its pages', icon: 'crop',
      hint: 'Set how much to trim from each edge. The preview shows the result.',
      grid: { select: 'keep', rangeLabel: 'Crop pages' },
      selWord: 'to crop',
      defaults: { same: true, all: 10, top: 10, right: 10, bottom: 10, left: 10 },
      controls: [
        { type: 'section', label: 'Trim' },
        { type: 'toggle', key: 'same', label: 'Same on every side' },
        { type: 'slider', key: 'all', label: 'Every side', min: 0, max: 80, step: 1, unit: ' mm', reset: 10, when: (s) => s.same },
        mm('top', 'Top'), mm('right', 'Right'), mm('bottom', 'Bottom'), mm('left', 'Left'),
        { type: 'note', text: 'Cropping hides the edges. The hidden part stays in the file, so the PDF does not get smaller.' },
      ],
      preview(c, index) {
        if (!c.selected.includes(index)) return K.previewPage(c.doc, index, null, 1000);
        return K.previewPage(c.doc, index, (d) => { crop(K, d, [0], c.o); }, 1000);
      },
      summary: (c) => {
        if (!c.selected.length) return 'Tick at least one page to crop.';
        const f = K.frame(c.doc.getPage(c.selected[0])), [t, r, b, l] = sides(K, c.o);
        return 'Page ' + (c.selected[0] + 1) + ' becomes ' + Math.round((f.vw - l - r) / K.MM) + ' × ' + Math.round((f.vh - t - b) / K.MM) + ' mm.';
      },
      actions: [{
        label: () => 'Crop and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page to crop.');
          const d = await K.load(c.src.bytes), skipped = crop(K, d, c.selected, c.o);
          if (skipped === c.selected.length) throw new Error('That would crop the whole page away. Use smaller amounts.');
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-cropped'), note: K.plural(c.selected.length - skipped, 'page') + ' cropped' + (skipped ? ', ' + skipped + ' too small to crop that much' : '') };
        },
      }],
    };
  }

  PW.define('pdf-crop', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    insetBox, crop, sides,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const near = (a, b, tol) => Math.abs(a - b) < (tol || 1);

      // top 20 mm, left 10 mm, nothing else; check on a normal (1), turned (4) and landscape (10) page
      const d = await K.load(bytes);
      crop(K, d, [0, 3, 9], { same: false, top: 20, right: 0, bottom: 0, left: 10 });
      const r = await K.inspect(await K.save(d));
      const f1 = r.frames[0], f4 = r.frames[3], f10 = r.frames[9];
      out.push({ name: 'shown size shrinks by the trim on normal, turned and landscape pages', ok: near(f1.vw, 595.3 - 10 * K.MM) && near(f1.vh, 841.9 - 20 * K.MM) && near(f4.vw, 595.3 - 10 * K.MM) && near(f4.vh, 841.9 - 20 * K.MM) && near(f10.vw, 792 - 10 * K.MM) && near(f10.vh, 612 - 20 * K.MM), info: [f1, f4, f10].map((f) => f.vw.toFixed(1) + 'x' + f.vh.toFixed(1)).join(' ') });

      // the right part was trimmed: top-left marker text sits closer to the corner on the shown page
      const v = await K.openView(r.bytes), vo = await K.openView(bytes), rel = [];
      for (const [vd, n] of [[vo, 1], [v, 1], [vo, 4], [v, 4]]) {
        const pg = await vd.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => /line is here/.test(x.str)); if (!it) throw new Error('no marker on page ' + n + ': ' + tc.items.slice(0, 6).map((x) => x.str).join('|')); const p = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        rel.push([p[0], p[1]]);
      }
      v.destroy(); vo.destroy();
      const dx1 = rel[0][0] - rel[1][0], dy1 = rel[0][1] - rel[1][1], dx4 = rel[2][0] - rel[3][0], dy4 = rel[2][1] - rel[3][1];
      // page 4 shows its text running down the page, so only the shift across the line is reliable there
      out.push({ name: 'content moves up and left by the trimmed amounts', ok: near(dx1, 10 * K.MM, 1.5) && near(dy1, 20 * K.MM, 1.5) && near(dx4, 10 * K.MM, 1.5), info: [dx1, dy1, dx4, dy4].map((x) => x.toFixed(1)).join(' ') });
      out.push({ name: 'text is still text, other pages untouched', ok: /Marker P01/.test(r.texts[0]) && near(r.frames[1].vw, 595.3), info: r.frames[1].vw.toFixed(1) });
      const big = await K.load(bytes);
      out.push({ name: 'too much trim is refused for that page', ok: crop(K, big, [0], { same: true, all: 200 }) === 1, info: '' });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.bar.setRange('1');
      m.api.set('same', true); m.api.set('all', 15);
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: page 1 cropped 15 mm all round, page 2 not', ok: !!ru && near(ru.frames[0].vw, 595.3 - 30 * K.MM) && near(ru.frames[1].vw, 595.3) && dl[0].name === 'pages-10-cropped.pdf' && c.width > 100, info: ru ? ru.frames[0].vw.toFixed(1) : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
