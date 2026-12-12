/* PDF Screenshot: save a sharp picture of a whole page, or of just the part you drag a box around, at up to
 * 600 DPI, as PNG or JPG. The same area can be taken from every page at once (as a ZIP), and the picture can
 * be copied straight to the clipboard where the browser allows it. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const KIT = 'tools/_pdf-kit.js';
  const SVGNS = 'http://www.w3.org/2000/svg';

  PW.addStyle('pdf-screenshot', `
    .psn-layer { position: absolute; inset: 0; cursor: crosshair; touch-action: none; }
    .psn-layer svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  `);

  /** Area in pixels for a region given as fractions of the page as shown (null = whole page). */
  function areaPx(region, w, hh) {
    if (!region) return { x: 0, y: 0, w: Math.round(w), h: Math.round(hh) };
    const x0 = Math.min(region.x0, region.x1), x1 = Math.max(region.x0, region.x1), y0 = Math.min(region.y0, region.y1), y1 = Math.max(region.y0, region.y1);
    const x = Math.round(x0 * w), y = Math.round(y0 * hh);
    return { x, y, w: Math.max(1, Math.round(x1 * w) - x), h: Math.max(1, Math.round(y1 * hh) - y) };
  }

  /** Draw page n (1-based) of a pdf.js document, or just the region of it, at a DPI. Returns a canvas. */
  async function snap(K, vdoc, n, region, dpi) {
    const kit = await K.view(), lib = await kit.pdfjs(), page = await vdoc.getPage(n);
    let scale = dpi / 72, vp = page.getViewport({ scale });
    let a = areaPx(region, vp.width, vp.height);
    const f = kit.capFactor(a.w, a.h);
    if (f < 1) { scale *= f; vp = page.getViewport({ scale }); a = areaPx(region, vp.width, vp.height); }
    const c = PW.createCanvas(a.w, a.h), x = PW.ctx2d(c);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, a.w, a.h);
    await page.render({ canvasContext: x, viewport: vp, transform: [1, 0, 0, 1, -a.x, -a.y], annotationMode: lib.AnnotationMode.ENABLE_STORAGE }).promise;
    return c;
  }

  function spec(K) {
    const st = { region: null, cur: 0, ctx: null, rect: null };
    const paintRect = () => {
      if (!st.rect) return;
      const r = st.region;
      if (!r) { st.rect.setAttribute('width', 0); st.rect.setAttribute('height', 0); return; }
      st.rect.setAttribute('x', Math.min(r.x0, r.x1)); st.rect.setAttribute('y', Math.min(r.y0, r.y1));
      st.rect.setAttribute('width', Math.abs(r.x1 - r.x0)); st.rect.setAttribute('height', Math.abs(r.y1 - r.y0));
    };
    st.set = (r) => { st.region = r; paintRect(); if (st.ctx) st.ctx.refresh(); };

    function layer(stage) {
      const el = h('div', { class: 'psn-layer', title: 'Drag a box around the part you want' });
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 1 1'); svg.setAttribute('preserveAspectRatio', 'none');
      st.rect = document.createElementNS(SVGNS, 'rect');
      st.rect.setAttribute('fill', '#4dabf7'); st.rect.setAttribute('fill-opacity', '0.15'); st.rect.setAttribute('stroke', '#1c7ed6');
      st.rect.setAttribute('stroke-width', '2'); st.rect.setAttribute('stroke-dasharray', '6 4'); st.rect.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(st.rect); el.appendChild(svg);
      let start = null;
      const frac = (e) => { const c = stage.current(), p = stage.toImage(e); return { x: PW.clamp(p.x / c.width, 0, 1), y: PW.clamp(p.y / c.height, 0, 1) }; };
      el.addEventListener('pointerdown', (e) => { if (!stage.current()) return; e.preventDefault(); el.setPointerCapture && el.setPointerCapture(e.pointerId); start = frac(e); st.region = { x0: start.x, y0: start.y, x1: start.x, y1: start.y }; paintRect(); });
      el.addEventListener('pointermove', (e) => { if (!start) return; const p = frac(e); st.region.x1 = p.x; st.region.y1 = p.y; paintRect(); });
      const end = () => { if (!start) return; start = null; const r = st.region; st.set(Math.abs(r.x1 - r.x0) < 0.01 || Math.abs(r.y1 - r.y0) < 0.01 ? null : r); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      stage.overlay.appendChild(el);
      paintRect();
    }

    const shots = async (c) => {
      const nos = c.o.which === 'all' ? Array.from({ length: c.numPages }, (_, i) => i + 1) : [st.cur + 1];
      const files = [], ext = c.o.format === 'jpeg' ? 'jpg' : 'png', tag = st.region ? '-area' : '-snapshot';
      for (let k = 0; k < nos.length; k++) {
        const canvas = await snap(K, c.vdoc, nos[k], st.region, c.o.dpi);
        files.push({ name: K.fileName(c.src.base, '-page-' + K.pad(nos[k], c.numPages) + tag, ext), blob: await PW.encode(canvas, c.o.format, { quality: 0.92, background: '#ffffff' }), canvas });
        c.progress.set((k + 1) / nos.length, 'Page ' + nos[k]);
      }
      return files;
    };

    return {
      st,
      id: 'pdf-screenshot', title: 'Drop a PDF to take a snapshot', icon: 'camera',
      hint: 'Saves a sharp picture of a page, or of the part you drag a box around.',
      grid: { select: false },
      defaults: { dpi: 300, format: 'png', which: 'this' },
      controls: [
        { type: 'note', text: 'Click a page below to show it. Drag a box on it to take just that part, or leave it to take the whole page.' },
        { type: 'button', label: 'Take the whole page', icon: 'maximize', onClick: () => st.set(null) },
        { type: 'section', label: 'Picture' },
        { type: 'seg', key: 'dpi', label: 'Sharpness', options: [[150, '150 DPI'], [300, '300 DPI'], [600, '600 DPI']] },
        { type: 'seg', key: 'format', label: 'Format', options: [['png', 'PNG'], ['jpeg', 'JPG']] },
        { type: 'seg', key: 'which', label: 'Pages', options: [['this', 'This page'], ['all', 'Every page']] },
        { type: 'note', text: 'Every page takes the same area from each page, as a ZIP.', when: (o) => o.which === 'all' },
      ],
      gridTitle: (c) => 'Pages · ' + c.numPages + ' · click one to show it',
      onLoad(c) {
        st.ctx = c; st.region = null; st.cur = 0;
        const main = c.grid.el.closest('.ws-main'), stage = main && main.querySelector('.stage');
        if (stage && stage.overlay && !stage.overlay.querySelector('.psn-layer')) layer(stage);
        paintRect();
      },
      preview: (c, index) => { st.ctx = c; st.cur = index; return K.thumb(c.vdoc, index + 1, 1400); },
      summary(c) {
        const vp = c.pages[st.cur] ? K.frame(c.doc.getPage(st.cur)) : null;
        const a = vp ? areaPx(st.region, vp.vw * c.o.dpi / 72, vp.vh * c.o.dpi / 72) : null;
        return (st.region ? 'The marked area' : 'The whole page') + (c.o.which === 'all' ? ' of every page' : ' of page ' + (st.cur + 1)) + (a ? ', ' + a.w + ' × ' + a.h + ' px' : '') + '.';
      },
      actions: [
        {
          label: (c) => (c.o.which === 'all' ? 'Download ' + c.numPages + ' pictures' : 'Download picture'), icon: 'download', primary: true,
          enabled: (c) => c.numPages > 0,
          async run(c) { const files = await shots(c); return { files: files.map((f) => ({ name: f.name, blob: f.blob })), name: K.fileName(c.src.base, '-snapshots', 'zip') }; },
        },
        {
          label: () => 'Copy picture', icon: 'copy',
          enabled: (c) => c.numPages > 0 && c.o.which !== 'all',
          async run(c) {
            if (!(navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem === 'function')) throw new Error('This browser does not allow copying pictures. Use Download instead.');
            const canvas = await snap(K, c.vdoc, st.cur + 1, st.region, c.o.dpi);
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': await PW.encode(canvas, 'png') })]);
            PW.toast('Copied. Paste it wherever you need it.');
            return null;
          },
        },
      ],
    };
  }

  PW.define('pdf-screenshot', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => { const s = spec(PW.pdfKit); const api = PW.pdfKit.tool(s).mount(root); api.snapshot = s.st; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    areaPx, snap,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const a = areaPx({ x0: 0.5, y0: 0.6, x1: 0.1, y1: 0.2 }, 1000, 2000);
      out.push({ name: 'a box drawn either way gives the same area', ok: a.x === 100 && a.y === 400 && a.w === 400 && a.h === 800 && areaPx(null, 10.4, 20.6).w === 10, info: JSON.stringify(a) });

      const inkOf = (im) => { const c = PW.createCanvas(im.width, im.height), x = PW.ctx2d(c); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let mn = 255, dark = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; if (v < mn) mn = v; if (v < 128) dark++; } inkOf.last = mn + '/' + dark; return dark > 0; };
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const st = m.api.snapshot;
      st.cur = 3; st.set(null);
      m.api.set('dpi', 150); m.api.set('format', 'png'); m.api.set('which', 'this');
      const dl = await m.run(0), img = dl[0] ? await PW.loadImageElement(dl[0].blob) : null;
      out.push({ name: 'whole turned page 4 at 150 DPI, tall', ok: !!img && dl[0].name === 'pages-10-page-04-snapshot.png' && img.width === 1240 && img.height === 1754 && inkOf(img), info: dl[0] ? dl[0].name + ' ' + img.width + 'x' + img.height + ' ink ' + (img && inkOf(img)) : 'none' });

      st.cur = 0; st.set({ x0: 0, y0: 0, x1: 0.5, y1: 0.25 });
      m.api.set('dpi', 300); m.api.set('format', 'jpeg');
      const dl2 = await m.run(0), img2 = dl2[0] ? await PW.loadImageElement(dl2[0].blob) : null;
      // the corner of page 1 is drawn: not all white
      const inked = !!img2 && inkOf(img2);
      out.push({ name: 'a marked area of page 1 at 300 DPI as JPG, with the page drawn in it', ok: !!img2 && dl2[0].name === 'pages-10-page-01-area.jpg' && Math.abs(img2.width - 1240) <= 2 && Math.abs(img2.height - 877) <= 2 && inked, info: dl2[0] ? dl2[0].name + ' ' + img2.width + 'x' + img2.height + ' inked ' + inked : 'none' });

      m.api.set('which', 'all'); m.api.set('dpi', 150);
      const dl3 = await m.run(0);
      const z = dl3[0] ? (await PW.lib('fflate')).unzipSync(new Uint8Array(await dl3[0].blob.arrayBuffer())) : {};
      out.push({ name: 'every page: the same area from all 10 pages in a ZIP', ok: Object.keys(z).length === 10 && dl3[0].name === 'pages-10-snapshots.zip', info: Object.keys(z).slice(0, 2).join() });
      m.done();
      return out;
    },
  });
})(window.PW);
