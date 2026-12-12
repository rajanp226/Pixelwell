/* Bates Numbering: stamps a running label like CASE-000101 on each page, used to give every page of a
 * set of documents its own number (common in legal work). Prefix, start number, digits, suffix, corner,
 * size and an optional white box behind the label can be set. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const SPOTS = { br: ['bottom', 1], bc: ['bottom', 0.5], bl: ['bottom', 0], tr: ['top', 1], tc: ['top', 0.5], tl: ['top', 0] };

  /** The label for the k-th stamped page (0-based). o: { prefix, start, digits, suffix } */
  function label(o, k) {
    const n = Math.max(0, Math.round(+o.start || 1)) + k, d = PW.clamp(Math.round(+o.digits || 6), 1, 12);
    return String(o.prefix || '') + String(n).padStart(d, '0') + String(o.suffix || '');
  }

  /** Stamp pages. indices: 0-based pages in order. map: { k } stamps the one page of a preview copy as label k. */
  async function stamp(K, doc, indices, o, map) {
    const L = await K.lib(), font = await K.font(doc, o.font || 'Helvetica'), color = await K.rgb(o.color || '#000000');
    const size = PW.clamp(+o.size || 10, 5, 36), margin = PW.clamp(+o.margin || 8, 0, 60) * K.MM;
    const [where, align] = SPOTS[o.spot] || SPOTS.br, pages = doc.getPages();
    for (let k = 0; k < indices.length; k++) {
      const page = map ? pages[0] : pages[indices[k]], f = K.frame(page);
      const text = K.safeText(font, label(o, map ? map.k : k));
      const tw = font.widthOfTextAtSize(text, size), capH = font.heightAtSize(size, { descender: false }) * 0.72;
      const cx = align === 0 ? margin : align === 1 ? f.vw - margin : f.vw / 2;
      const cy = where === 'top' ? f.vh - margin - capH / 2 : margin + capH / 2;
      if (o.box) {
        // white box behind the label, in shown-page space turned into page space
        const pad = size * 0.35, x0 = cx - tw * align - pad, y0 = cy - capH / 2 - pad, x1 = x0 + tw + 2 * pad, y1 = y0 + capH + 2 * pad;
        const a = K.toPage(f, x0, y0), b = K.toPage(f, x1, y1);
        page.drawRectangle({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), color: L.rgb(1, 1, 1) });
      }
      await K.drawText(page, text, { font, size, color, cx, cy, align });
    }
  }

  function spec(K) {
    return {
      id: 'pdf-bates', title: 'Drop a PDF to add Bates numbers', icon: 'hash',
      hint: 'Each page gets its own running label, like CASE-000101.',
      grid: { select: 'keep', rangeLabel: 'Number pages' },
      selWord: 'to number',
      defaults: { prefix: 'CASE-', start: 1, digits: 6, suffix: '', spot: 'br', size: 10, font: 'Helvetica', color: '#000000', margin: 8, box: true },
      controls: [
        { type: 'section', label: 'Label' },
        { type: 'text', key: 'prefix', label: 'Before the number', placeholder: 'CASE-', maxlength: 40 },
        { type: 'row', items: [
          { type: 'number', key: 'start', label: 'First number', min: 0, max: 999999999, step: 1 },
          { type: 'number', key: 'digits', label: 'Digits', min: 1, max: 12, step: 1 },
        ] },
        { type: 'text', key: 'suffix', label: 'After the number', placeholder: 'Optional', maxlength: 40 },
        { type: 'section', label: 'Placement' },
        { type: 'select', key: 'spot', label: 'Corner', options: [['br', 'Bottom right'], ['bc', 'Bottom centre'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tc', 'Top centre'], ['tl', 'Top left']] },
        { type: 'slider', key: 'margin', label: 'Distance from the edge', min: 0, max: 40, step: 1, unit: ' mm', reset: 8 },
        { type: 'section', label: 'Look' },
        { type: 'select', key: 'font', label: 'Font', options: K.FONTS },
        { type: 'slider', key: 'size', label: 'Size', min: 6, max: 24, step: 0.5, unit: ' pt', reset: 10 },
        { type: 'color', key: 'color', label: 'Colour' },
        { type: 'toggle', key: 'box', label: 'White box behind the label', hint: 'Keeps it readable on top of text or pictures.' },
      ],
      preview(c, index) {
        const k = c.selected.indexOf(index);
        if (k < 0) return K.previewPage(c.doc, index, null, 1000);
        return K.previewPage(c.doc, index, (d) => stamp(K, d, [0], c.o, { k }), 1000);
      },
      summary: (c) => c.selected.length ? 'From ' + label(c.o, 0) + ' to ' + label(c.o, c.selected.length - 1) + '. Next file can start at ' + (Math.round(+c.o.start || 1) + c.selected.length) + '.' : 'Tick at least one page.',
      actions: [{
        label: () => 'Add numbers and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          const d = await K.load(c.src.bytes);
          await stamp(K, d, c.selected, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-bates'), note: label(c.o, 0) + ' to ' + label(c.o, c.selected.length - 1) };
        },
      }],
    };
  }

  PW.define('pdf-bates', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    label, stamp,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      out.push({ name: 'labels pad and count up', ok: label({ prefix: 'ABC-', start: 99, digits: 4, suffix: '/X' }, 2) === 'ABC-0101/X' && label({ start: 5, digits: 1 }, 0) === '5', info: label({ prefix: 'ABC-', start: 99, digits: 4, suffix: '/X' }, 2) });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      Object.entries({ prefix: 'DOC', start: 101, digits: 6, suffix: '', spot: 'br', box: true }).forEach(([k, v]) => m.api.set(k, v));
      const pv = await m.api.preview();
      const dl = await m.run(0);
      const r = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'every page gets its own label, 101 to 110', ok: !!r && r.texts.every((s, i) => s.includes('DOC000' + (101 + i))) && dl[0].name === 'pages-10-bates.pdf' && pv.width > 50, info: r ? r.texts.map((s) => (s.match(/DOC\d+/) || [''])[0]).join(' ') : 'none' });

      // the label sits in the bottom right corner of the page as shown, also on the turned page
      const v = await K.openView(r.bytes), spots = [];
      for (const n of [1, 4, 10]) {
        const pg = await v.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => /DOC\d+/.test(x.str));
        const p = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        spots.push([p[0] / vp.width, p[1] / vp.height]);
      }
      v.destroy();
      out.push({ name: 'bottom right on normal, turned and landscape pages', ok: spots.every(([x, y]) => x > 0.7 && y > 0.9), info: spots.map((p) => p.map((x) => x.toFixed(2)).join(':')).join(' ') });
      m.done();
      return out;
    },
  });
})(window.PW);
