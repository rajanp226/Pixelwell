/* Shared code for PDF to JPG, PDF to PNG and PDF to WebP: pick pages, pick a sharpness, get one image per
 * page (or a ZIP). Each of those tools is a small file that calls PW.pdfPagesOut.spec(K, format).
 * Rendering is done by pdf.js through the PDF kit, so turned pages come out the right way up. */
(function (PW) {
  'use strict';
  const LABEL = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' };
  const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };

  /** Pixel size of a page at a DPI (page sizes are in points, 72 per inch). */
  function sizeAt(wPt, hPt, dpi) { const s = dpi / 72; return { width: Math.max(1, Math.round(wPt * s)), height: Math.max(1, Math.round(hPt * s)) }; }

  /** Render pages (1-based numbers) of a pdf.js document as image files. */
  async function render(K, vdoc, nos, o, fmt, base, onStep) {
    const kit = await K.view(), files = [], pad = Math.max(2, String(vdoc.numPages).length);
    const transparent = fmt !== 'jpeg' && o.transparent;
    for (let i = 0; i < nos.length; i++) {
      const page = await vdoc.getPage(nos[i]);
      const canvas = await kit.renderPage(page, { scale: o.dpi / 72, background: transparent ? null : o.bg, annotations: o.annotations });
      const blob = await PW.encode(canvas, fmt, { quality: o.quality / 100, background: fmt === 'jpeg' ? o.bg : null });
      files.push({ name: base + '-page-' + String(nos[i]).padStart(pad, '0') + '.' + EXT[fmt], blob, width: canvas.width, height: canvas.height });
      if (onStep) onStep((i + 1) / nos.length);
    }
    return files;
  }

  function spec(K, fmt) {
    const label = LABEL[fmt], id = 'pdf-to-' + EXT[fmt];
    return {
      id, title: 'Drop a PDF to save its pages as ' + label, icon: 'file-image',
      hint: 'Every page you pick becomes its own ' + label + ' file. Several pages come as one ZIP.',
      grid: { select: 'keep', selectDefault: true, rangeLabel: 'Pages to save' }, selWord: 'chosen',
      defaults: { dpi: 150, quality: fmt === 'webp' ? 85 : 90, bg: '#ffffff', transparent: false, annotations: true },
      controls: [
        { type: 'section', label: 'Sharpness' },
        { type: 'seg', key: 'dpi', options: [[72, 'Screen'], [150, 'Standard'], [300, 'Print'], [600, 'Extra sharp']] },
        { type: 'note', text: '72 DPI suits screens and email. 150 is sharp on most screens. 300 is for printing. 600 makes very large files.' },
        fmt === 'png' ? null : { type: 'slider', key: 'quality', label: 'Quality', min: 30, max: 100, unit: '%', reset: fmt === 'webp' ? 85 : 90 },
        { type: 'section', label: 'Page' },
        fmt === 'jpeg' ? null : { type: 'toggle', key: 'transparent', label: 'See-through background', hint: 'Empty parts of the page stay transparent instead of white.' },
        { type: 'color', key: 'bg', label: 'Background colour', when: (o) => fmt === 'jpeg' || !o.transparent, swatches: ['#ffffff', '#f6f2eb', '#000000'] },
        { type: 'toggle', key: 'annotations', label: 'Include notes and form fields', hint: 'Shows comments, stamps and filled-in fields as they look in a PDF reader.' },
      ].filter(Boolean),
      badge: (c, p) => { const s = sizeAt(p.w || 595, p.h || 842, c.o.dpi); return s.width + '×' + s.height; },
      preview: async (c, index) => {
        const kit = await K.view(), page = await c.vdoc.getPage(index + 1);
        const vp = page.getViewport({ scale: 1 }), s = Math.min(c.o.dpi / 72, 1400 / Math.max(vp.width, vp.height));
        const transparent = fmt !== 'jpeg' && c.o.transparent;
        return kit.renderPage(page, { scale: s, background: transparent ? null : c.o.bg, annotations: c.o.annotations });
      },
      summary: (c) => K.plural(c.selected.length, 'page') + ' as ' + label + ' at ' + c.o.dpi + ' DPI' + (c.selected.length > 1 ? ', in one ZIP.' : '.'),
      onLoad: (c) => { c.pages.forEach((p) => { const f = K.frame(c.doc.getPage(p.index)); p.w = f.vw; p.h = f.vh; }); },
      actions: [{
        label: (c) => (c.selected.length > 1 ? 'Download ' + c.selected.length + ' ' + label + ' files' : 'Download ' + label), icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (fmt !== 'png' && !(await PW.canEncode(fmt))) throw new Error('This browser cannot save ' + label + ' images. Try PDF to PNG instead, or another browser.');
          const nos = c.selected.slice().sort((a, b) => a - b).map((i) => i + 1);
          const files = await render(K, c.vdoc, nos, c.o, fmt, c.src.base, (p) => c.progress.set(p, 'Drawing page ' + Math.min(nos.length, Math.ceil(p * nos.length)) + ' of ' + nos.length));
          return { files: files.map((f) => ({ name: f.name, blob: f.blob })), name: K.fileName(c.src.base, '-' + EXT[fmt], 'zip') };
        },
      }],
    };
  }

  /** Shared self-test: page sizes follow the DPI, the turned page comes out tall, choices reach the files. */
  async function selfTest(t, def, fmt) {
    const K = PW.pdfKit, out = [], label = LABEL[fmt];
    const can = fmt === 'png' || await PW.canEncode(fmt);
    const m = await K.mountForTest(t, def, [t.files['pages-10.pdf']]);
    m.api.grid.pages.forEach((pg, i) => { pg.sel = i === 0 || i === 3; });
    m.api.set('dpi', 72);
    const dl = await m.run(0);
    if (!can) {
      out.push({ name: 'a browser that cannot save ' + label + ' gets a clear message and no download', ok: dl.length === 0, info: 'no ' + label + ' encoder here' });
    } else {
      const z = dl[0] && /\.zip$/.test(dl[0].name) ? (await PW.lib('fflate')).unzipSync(new Uint8Array(await dl[0].blob.arrayBuffer())) : {};
      const names = Object.keys(z).sort();
      const dims = await Promise.all(names.map(async (n) => { const img = await PW.loadImageElement(new Blob([z[n]], { type: 'image/' + fmt })); return img.width + 'x' + img.height; }));
      out.push({ name: 'two pages at 72 DPI come as a ZIP of ' + label + ' files, the turned page tall', ok: dl.length === 1 && dl[0].name === 'pages-10-' + EXT[fmt] + '.zip' && names.join() === 'pages-10-page-01.' + EXT[fmt] + ',pages-10-page-04.' + EXT[fmt] && dims[0] === '595x842' && dims[1] === '595x842', info: (dl[0] ? dl[0].name : 'none') + ' ' + names.join() + ' ' + dims.join() });
      m.api.grid.pages.forEach((pg, i) => { pg.sel = i === 1; });
      m.api.set('dpi', 150);
      const one = await m.run(0), img = one[0] ? await PW.loadImageElement(one[0].blob) : null;
      out.push({ name: 'one page at 150 DPI is a single ' + label + ' about twice the size', ok: one.length === 1 && one[0].name === 'pages-10-page-02.' + EXT[fmt] && !!img && img.width === 1240 && img.height === 1754, info: one[0] ? one[0].name + ' ' + (img && img.width + 'x' + img.height) : 'none' });
    }
    out.push({ name: 'sizes worked out from the DPI', ok: sizeAt(595.28, 841.89, 300).width === 2480 && sizeAt(612, 792, 72).height === 792, info: JSON.stringify(sizeAt(595.28, 841.89, 300)) });
    m.done();
    return out;
  }

  PW.pdfPagesOut = { spec, render, sizeAt, selfTest, LABEL, EXT };
})(window.PW);
