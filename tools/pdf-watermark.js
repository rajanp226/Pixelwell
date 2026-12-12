/* Watermark PDF: puts see-through text such as CONFIDENTIAL or DRAFT across the pages you pick,
 * once in the middle or repeated in a pattern. The text follows each page as it is shown, so turned
 * and landscape pages look right. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /**
   * Add the watermark to pages of a pdf-lib document. indices: 0-based pages.
   * o: { text, font, fit (size from the page), size, color, opacity (%), angle, layout 'center'|'tile', gap (%) }
   */
  async function mark(doc, indices, o) {
    const K = PW.pdfKit;
    const font = await K.font(doc, o.font || 'HelveticaBold'), color = await K.rgb(o.color || '#e0552e');
    const text = K.safeText(font, String(o.text || '').trim() || 'CONFIDENTIAL');
    const opacity = PW.clamp(+o.opacity || 25, 2, 100) / 100, angle = +o.angle || 0;
    const pages = doc.getPages();
    for (const i of indices) {
      const page = pages[i], f = K.frame(page);
      let size = PW.clamp(+o.size || 60, 6, 400);
      if (o.fit || o.layout !== 'tile') {
        if (o.fit) {
          // as large as fits across the page at this angle, leaving a margin
          const w1 = font.widthOfTextAtSize(text, 1), h1 = font.heightAtSize(1, { descender: false });
          const a = Math.abs(angle * Math.PI / 180), cw = w1 * Math.cos(a) + h1 * Math.sin(a), ch = w1 * Math.sin(a) + h1 * Math.cos(a);
          size = Math.max(6, Math.min(f.vw * 0.8 / cw, f.vh * 0.8 / ch));
        }
      }
      if (o.layout === 'tile') {
        const tw = font.widthOfTextAtSize(text, size), gap = 1 + PW.clamp(+o.gap || 60, 10, 300) / 100;
        const stepX = tw * gap, stepY = size * 2.2 * gap;
        const diag = Math.hypot(f.vw, f.vh);
        for (let y = -diag / 2, row = 0; y <= diag / 2; y += stepY, row++) {
          for (let x = -diag / 2 + (row % 2 ? stepX / 2 : 0); x <= diag / 2; x += stepX) {
            const a = angle * Math.PI / 180;
            const cx = f.vw / 2 + x * Math.cos(a) - y * Math.sin(a), cy = f.vh / 2 + x * Math.sin(a) + y * Math.cos(a);
            if (cx < -tw || cx > f.vw + tw || cy < -tw || cy > f.vh + tw) continue;
            await K.drawText(page, text, { font, size, color, opacity, cx, cy, angle });
          }
        }
      } else {
        await K.drawText(page, text, { font, size, color, opacity, cx: f.vw / 2, cy: f.vh / 2, angle });
      }
    }
  }

  function spec(K) {
    return {
      id: 'pdf-watermark', title: 'Drop a PDF to add a watermark', icon: 'stamp',
      hint: 'Type the words, pick the look, and untick any page that should stay clean.',
      grid: { select: 'keep', rangeLabel: 'Mark pages' },
      selWord: 'get the mark',
      defaults: { text: 'CONFIDENTIAL', font: 'HelveticaBold', fit: true, size: 60, color: '#e0552e', opacity: 25, angle: 45, layout: 'center', gap: 60 },
      controls: [
        { type: 'section', label: 'Text' },
        { type: 'text', key: 'text', label: 'Words', placeholder: 'CONFIDENTIAL', maxlength: 80 },
        { type: 'chips', key: 'text', label: 'Quick picks', options: ['CONFIDENTIAL', 'DRAFT', 'COPY', 'SAMPLE', 'DO NOT COPY'].map((v) => ({ label: v, value: v })) },
        { type: 'note', text: 'Standard PDF fonts only cover Latin letters. Other characters show as "?".' },
        { type: 'section', label: 'Layout' },
        { type: 'seg', key: 'layout', label: 'Placement', options: [['center', 'Once, in the middle'], ['tile', 'Repeated']] },
        { type: 'slider', key: 'angle', label: 'Angle', min: -90, max: 90, unit: '°', reset: 45 },
        { type: 'toggle', key: 'fit', label: 'Fit the size to the page', when: (s) => s.layout === 'center' },
        { type: 'slider', key: 'size', label: 'Size', min: 10, max: 200, unit: ' pt', reset: 60, when: (s) => s.layout === 'tile' || !s.fit },
        { type: 'slider', key: 'gap', label: 'Space between', min: 10, max: 200, unit: '%', reset: 60, when: (s) => s.layout === 'tile' },
        { type: 'section', label: 'Look' },
        { type: 'select', key: 'font', label: 'Font', options: K.FONTS },
        { type: 'color', key: 'color', label: 'Colour', swatches: ['#e0552e', '#c0392b', '#888888', '#000000', '#2f6fa8', '#2f5d54', '#c9a227', '#ffffff'] },
        { type: 'slider', key: 'opacity', label: 'Strength', min: 5, max: 100, unit: '%', reset: 25 },
      ],
      gridTitle: (c) => 'Pages · ' + c.numPages,
      preview(c, index) {
        if (!c.selected.includes(index)) return K.previewPage(c.doc, index, null, 1000);
        return K.previewPage(c.doc, index, (d) => mark(d, [0], c.o), 1000);
      },
      summary: (c) => c.selected.length ? 'Marks ' + K.plural(c.selected.length, 'page') + ' with "' + (String(c.o.text || '').trim() || 'CONFIDENTIAL') + '".' : 'Tick at least one page to mark.',
      actions: [{
        label: () => 'Add watermark and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page to mark.');
          const d = await K.load(c.src.bytes);
          await mark(d, c.selected, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-watermarked'), note: K.plural(c.selected.length, 'page') + ' marked' };
        },
      }],
    };
  }

  PW.define('pdf-watermark', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    mark,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const count = (s, w) => (s.match(new RegExp(w, 'g')) || []).length;

      let d = await K.load(bytes);
      await mark(d, [...Array(10).keys()], { text: 'DRAFT', fit: true, opacity: 25, angle: 45, layout: 'center', color: '#e0552e' });
      let r = await K.inspect(await K.save(d));
      out.push({ name: 'every page carries DRAFT once, text kept', ok: r.texts.every((s) => count(s, 'DRAFT') === 1) && /Marker P07/.test(r.texts[6]), info: r.texts[0].slice(-20) });

      // the mark is see-through and changes the middle of the page, not the edges
      const vo = await K.openView(bytes), co = await K.thumb(vo, 1, 300); vo.destroy();
      const vm = await K.openView(r.bytes), cm = await K.thumb(vm, 1, 300); vm.destroy();
      const mid = (c) => { const x = PW.ctx2d(c).getImageData(Math.round(c.width * 0.4), Math.round(c.height * 0.45), Math.round(c.width * 0.2), Math.round(c.height * 0.1)); return x; };
      const a = mid(co).data, b = mid(cm).data; let changed = 0, darkest = 255;
      for (let k = 0; k < a.length; k += 4) { if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 20) changed++; darkest = Math.min(darkest, b[k + 1]); }
      out.push({ name: 'the mark shows in the middle and is see-through', ok: changed > 50 && darkest > 60, info: changed + ' px changed, darkest green ' + darkest });

      // centred on turned and landscape pages, at the chosen angle
      const v = await K.openView(r.bytes), pos = [];
      for (const n of [1, 4, 10]) {
        const pg = await v.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => x.str === 'DRAFT');
        const ang = it ? Math.round(Math.atan2(it.transform[1], it.transform[0]) * 180 / Math.PI) : 999;
        // centre of the text: start point + half its width along the angle
        const w = it ? it.width : 0, ar = ang * Math.PI / 180;
        const cx = it ? it.transform[4] + w / 2 * Math.cos(ar) : -1, cy = it ? it.transform[5] + w / 2 * Math.sin(ar) : -1;
        const p = vp.convertToViewportPoint(cx, cy);
        pos.push({ n, x: p[0] / vp.width, y: p[1] / vp.height, ang, rot: pg.rotate });
      }
      v.destroy();
      out.push({ name: 'mark is centred on normal, turned and landscape pages', ok: pos.every((p) => Math.abs(p.x - 0.5) < 0.08 && Math.abs(p.y - 0.5) < 0.08), info: pos.map((p) => p.n + ':' + p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' ') });

      // tile
      d = await K.load(bytes);
      await mark(d, [0], { text: 'COPY', size: 30, layout: 'tile', angle: 30, gap: 60 });
      r = await K.inspect(await K.save(d));
      out.push({ name: 'repeated layout puts many copies on the page', ok: count(r.texts[0], 'COPY') >= 10 && !/COPY/.test(r.texts[1]), info: count(r.texts[0], 'COPY') + ' copies' });

      // UI: pages 2 and 4 only, quick pick
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.bar.setRange('2, 4');
      m.api.set('text', 'SAMPLE');
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: only pages 2 and 4 marked', ok: !!ru && /SAMPLE/.test(ru.texts[1]) && /SAMPLE/.test(ru.texts[3]) && !/SAMPLE/.test(ru.texts[0]) && dl[0].name === 'pages-10-watermarked.pdf' && c.width > 100, info: ru ? ru.texts.map((s) => /SAMPLE/.test(s) ? 1 : 0).join('') : 'no download' });
      m.done();
      return out;
    },
  });
})(window.PW);
