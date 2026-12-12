/* Page numbers: adds "Page 3 of 10" (or another style) to the pages you pick, at the top or bottom,
 * left, centre or right, optionally mirrored on facing pages. Numbers follow each page as it is shown,
 * so turned and landscape pages get them in the right place. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  const FORMATS = [['{n}', '3'], ['Page {n}', 'Page 3'], ['Page {n} of {total}', 'Page 3 of 10'], ['{n} of {total}', '3 of 10'], ['{n} / {total}', '3 / 10'], ['- {n} -', '- 3 -'], ['custom', 'Your own']];

  /** The label for one page. */
  function label(o, n, total) {
    const f = o.format === 'custom' ? (o.custom || '{n}') : (o.format || '{n}');
    return f.replace(/\{n\}/g, String(n)).replace(/\{total\}/g, String(total));
  }

  /**
   * Number pages in a pdf-lib document. indices: 0-based pages to number (in page order).
   * o: { format, custom, start, countAll, vertical 'bottom'|'top', align 'left'|'center'|'right', mirror,
   *      font, size, color, margin (mm) }
   * map(i) lets the preview number one copied page as if it were page i of the whole file.
   */
  async function stamp(doc, indices, o, numPages, map) {
    const K = PW.pdfKit;
    const font = await K.font(doc, o.font || 'Helvetica'), color = await K.rgb(o.color || '#222222');
    const size = PW.clamp(+o.size || 11, 4, 72), margin = PW.clamp(+o.margin || 12, 0, 100) * K.MM;
    const start = Math.round(+o.start || 1);
    const total = o.countAll ? numPages + start - 1 : indices.length + start - 1;
    const pages = doc.getPages();
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k], page = map ? pages[0] : pages[i];
      const n = o.countAll ? i + start : k + start;
      const text = K.safeText(font, label(o, n, total));
      const f = K.frame(page);
      let align = o.align || 'center';
      if (o.mirror && align !== 'center' && (i + 1) % 2 === 0) align = align === 'left' ? 'right' : 'left';
      const cx = align === 'left' ? margin : align === 'right' ? f.vw - margin : f.vw / 2;
      const capH = font.heightAtSize(size, { descender: false }) * 0.72;
      const cy = o.vertical === 'top' ? f.vh - margin - capH / 2 : margin + capH / 2;
      await K.drawText(page, text, { font, size, color, cx, cy, align: align === 'left' ? 0 : align === 'right' ? 1 : 0.5 });
    }
  }

  function spec(K) {
    return {
      id: 'pdf-page-numbers', title: 'Drop a PDF to number its pages', icon: 'hash',
      hint: 'Pick where the numbers go and what they say. Untick pages, like a cover, to leave them unnumbered.',
      grid: { select: 'keep', rangeLabel: 'Number pages' },
      selWord: 'get numbers',
      defaults: { format: 'Page {n} of {total}', custom: 'Page {n}', start: 1, countAll: false, vertical: 'bottom', align: 'center', mirror: false, font: 'Helvetica', size: 11, color: '#222222', margin: 12 },
      controls: [
        { type: 'section', label: 'Text' },
        { type: 'select', key: 'format', label: 'Style', options: FORMATS },
        { type: 'text', key: 'custom', label: 'Your own style', placeholder: 'Use {n} for the number and {total} for the count', when: (s) => s.format === 'custom' },
        { type: 'number', key: 'start', label: 'First number', min: -9999, max: 99999, step: 1 },
        { type: 'toggle', key: 'countAll', label: 'Count pages without a number too', hint: 'On: page 2 says 2 even if page 1 has no number. Off: the first numbered page gets the first number.' },
        { type: 'section', label: 'Position' },
        { type: 'seg', key: 'vertical', label: 'Where', options: [['bottom', 'Bottom'], ['top', 'Top']] },
        { type: 'seg', key: 'align', label: 'Line up', options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] },
        { type: 'toggle', key: 'mirror', label: 'Mirror on facing pages', hint: 'Even pages swap left and right, for printing on both sides.', when: (s) => s.align !== 'center' },
        { type: 'slider', key: 'margin', label: 'Distance from the edge', min: 3, max: 40, unit: ' mm', reset: 12 },
        { type: 'section', label: 'Look' },
        { type: 'select', key: 'font', label: 'Font', options: K.FONTS },
        { type: 'slider', key: 'size', label: 'Size', min: 6, max: 36, unit: ' pt', reset: 11 },
        { type: 'color', key: 'color', label: 'Colour', swatches: ['#222222', '#000000', '#555555', '#888888', '#ffffff', '#e0552e', '#2f6fa8', '#2f5d54'] },
      ],
      gridTitle: (c) => 'Pages · ' + c.numPages,
      preview(c, index) {
        const sel = c.selected;
        if (!sel.includes(index)) return K.previewPage(c.doc, index, null, 1000);
        return K.previewPage(c.doc, index, (d) => stamp(d, [index], previewOpts(c, index), c.numPages, true), 1000);
      },
      summary: (c) => c.selected.length ? 'Numbers ' + K.plural(c.selected.length, 'page') + ', from "' + label(c.o, c.o.countAll ? c.selected[0] + (+c.o.start || 1) : (+c.o.start || 1), total(c)) + '".' : 'Tick at least one page to number.',
      actions: [{
        label: () => 'Add numbers and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page to number.');
          const d = await K.load(c.src.bytes);
          await stamp(d, c.selected, c.o, c.numPages);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-numbered'), note: K.plural(c.selected.length, 'page') + ' numbered' };
        },
      }],
    };
  }
  function total(c) { return c.o.countAll ? c.numPages + (+c.o.start || 1) - 1 : c.selected.length + (+c.o.start || 1) - 1; }
  /** For the preview: one copied page should still show the number and count it gets in the full file. */
  function previewOpts(c, index) {
    const k = c.selected.indexOf(index), o = Object.assign({}, c.o);
    const n = o.countAll ? index + (+o.start || 1) : k + (+o.start || 1), tot = total(c);
    o.format = 'custom'; o.custom = label(c.o, n, tot);
    return o;
  }

  PW.define('pdf-page-numbers', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    stamp, label,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());

      // all pages, default style
      let d = await K.load(bytes);
      await stamp(d, [...Array(10).keys()], { format: 'Page {n} of {total}', vertical: 'bottom', align: 'center', size: 11, margin: 12 }, 10);
      let r = await K.inspect(await K.save(d));
      out.push({ name: 'every page says "Page n of 10"', ok: r.texts.every((s, i) => s.includes('Page ' + (i + 1) + ' of 10')), info: r.texts[2].slice(-30) });
      out.push({ name: 'original text is still there', ok: /Marker P05/.test(r.texts[4]), info: r.texts[4].slice(0, 30) });

      // skip the cover, count only numbered pages, start at 1
      d = await K.load(bytes);
      await stamp(d, [1, 2, 3, 4, 5, 6, 7, 8, 9], { format: '{n} / {total}' }, 10);
      r = await K.inspect(await K.save(d));
      out.push({ name: 'cover left out, page 2 says 1 / 9', ok: !/\d+ \/ \d+/.test(r.texts[0]) && r.texts[1].includes('1 / 9') && r.texts[9].includes('9 / 9'), info: r.texts[1].slice(-12) });

      // position: number sits near the bottom centre of the page as shown, also on the turned page 4 and landscape page 10
      const v = await K.openView(r.bytes);
      const pos = [];
      for (const n of [2, 4, 10]) {
        const pg = await v.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => /\d+ \/ 9/.test(x.str));
        const pt = it && vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        pos.push(pt ? { n, x: pt[0] / vp.width, y: pt[1] / vp.height } : { n, x: -1, y: -1 });
      }
      v.destroy();
      out.push({ name: 'numbers sit at the bottom centre, also on turned and landscape pages', ok: pos.every((p) => p.y > 0.93 && p.x > 0.4 && p.x < 0.6), info: pos.map((p) => p.n + ':' + p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' ') });

      // mirror + count all + top right
      d = await K.load(bytes);
      await stamp(d, [2, 3], { format: '{n}', start: 1, countAll: true, vertical: 'top', align: 'right', mirror: true, size: 14 }, 10);
      const v2 = await K.openView(await d.save()); const xs = [];
      for (const n of [3, 4]) {
        const pg = await v2.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const pts = tc.items.filter((x) => x.str.trim() === String(n)).map((it) => vp.convertToViewportPoint(it.transform[4], it.transform[5])).sort((a, b) => a[1] - b[1]);
        xs.push(pts[0] ? [pts[0][0] / vp.width, pts[0][1] / vp.height] : [-1, -1]);
      }
      v2.destroy();
      out.push({ name: 'count all + mirror: page 3 top right, page 4 top left', ok: xs[0][0] > 0.85 && xs[1][0] < 0.15 && xs[0][1] < 0.08 && xs[1][1] < 0.08, info: JSON.stringify(xs.map((a) => a.map((x) => +x.toFixed(2)))) });
      out.push({ name: 'custom style and odd characters', ok: label({ format: 'custom', custom: 'S. {n}/{total}' }, 4, 12) === 'S. 4/12', info: label({ format: 'custom', custom: 'S. {n}/{total}' }, 4, 12) });

      // UI with a page range
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.bar.setRange('3-5');
      m.api.set('format', 'Page {n}');
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: only pages 3-5 numbered, preview drawn', ok: !!ru && ru.texts[2].includes('Page 1') && ru.texts[4].includes('Page 3') && !/Page \d/.test(ru.texts[5]) && dl[0].name === 'pages-10-numbered.pdf' && c.width > 100, info: ru ? ru.texts[2].slice(-8) : 'no download' });
      m.done();
      return out;
    },
  });
})(window.PW);
