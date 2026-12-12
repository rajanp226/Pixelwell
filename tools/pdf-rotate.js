/* Rotate PDF: turn pages by 90, 180 or 270 degrees.
 * Turn every page at once, odd or even pages, landscape or portrait pages, or a range like "2-4, 9";
 * or turn single pages with the buttons on each thumbnail. The thumbnails show the result before you save.
 * Rotation is stored in the page itself, so text stays sharp and selectable. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Turn each page by rots[i] degrees (added to the page's own rotation). Returns a Blob. */
  async function rotate(bytes, rots) {
    const K = PW.pdfKit, L = await K.lib();
    const doc = await K.load(bytes);
    doc.getPages().forEach((p, i) => {
      const r = ((rots[i] || 0) % 360 + 360) % 360;
      if (r) p.setRotation(L.degrees((K.rotationOf(p) + r) % 360));
    });
    return K.save(doc);
  }

  /** Which page indices (0-based) a scope picks. frames: K.frame of each page; pages: 1-based list for 'range'. */
  function scopeIndices(scope, frames, pages) {
    const out = [];
    frames.forEach((f, i) => {
      const land = f.vw > f.vh;
      if (scope === 'all' || (scope === 'odd' && i % 2 === 0) || (scope === 'even' && i % 2 === 1) ||
        (scope === 'landscape' && land) || (scope === 'portrait' && !land) || (scope === 'range' && pages.includes(i + 1))) out.push(i);
    });
    return out;
  }

  function spec(K) {
    let frames = [];
    const turn = async (ctx, deg) => {
      const pages = ctx.o.scope === 'range' ? (await K.parseRange(ctx.o.range, ctx.numPages)).pages : [];
      const pick = scopeIndices(ctx.o.scope, ctx.grid.pages.map((p) => frames[p.index]), pages);
      pick.forEach((i) => { const p = ctx.grid.pages[i]; p.rot = ((p.rot || 0) + deg + 360) % 360; });
      ctx.grid.changed();
    };
    let lastCtx = null;
    const withCtx = (fn) => () => { if (lastCtx) fn(lastCtx()); };
    return {
      id: 'pdf-rotate', title: 'Drop a PDF to rotate', icon: 'rotate-cw',
      hint: 'Turn every page, some pages or single pages. The thumbnails show the result before you save.',
      grid: { select: false, rotate: true },
      defaults: { scope: 'all', range: '' },
      controls: [
        { type: 'section', label: 'Which pages' },
        { type: 'select', key: 'scope', options: [['all', 'All pages'], ['odd', 'Odd pages (1, 3, 5 …)'], ['even', 'Even pages (2, 4, 6 …)'], ['landscape', 'Landscape pages'], ['portrait', 'Portrait pages'], ['range', 'Pages I type']] },
        { type: 'text', key: 'range', label: 'Pages', placeholder: 'For example 2-4, 9', when: (s) => s.scope === 'range' },
        { type: 'section', label: 'Turn them' },
        { type: 'row', items: [
          { type: 'button', label: 'Left', icon: 'rotate-ccw', style: 'btn-soft', onClick: withCtx((c) => turn(c, -90)) },
          { type: 'button', label: '180°', icon: 'refresh-cw', style: 'btn-soft', onClick: withCtx((c) => turn(c, 180)) },
          { type: 'button', label: 'Right', icon: 'rotate-cw', style: 'btn-soft', onClick: withCtx((c) => turn(c, 90)) },
        ] },
        { type: 'button', label: 'Undo all turns', icon: 'undo-2', style: 'btn-ghost', onClick: withCtx((c) => { c.grid.pages.forEach((p) => { p.rot = 0; }); c.grid.changed(); }) },
        { type: 'note', text: 'You can also turn single pages with the buttons on each thumbnail.' },
      ],
      onLoad(ctx) { frames = ctx.doc.getPages().map(K.frame); lastCtx = () => Object.assign({}, ctx, { o: ctx.o, numPages: ctx.numPages }); },
      gridTitle: (c) => 'Pages · ' + c.numPages,
      summary(c) {
        const n = c.pages.filter((p) => p.rot).length;
        return n ? K.plural(n, 'page') + ' will be turned.' : 'No pages turned yet. Pick pages and a direction, or use the buttons on a page.';
      },
      actions: [{
        label: (c) => 'Download rotated PDF', icon: 'download', primary: true,
        enabled: (c) => c.pages.some((p) => p.rot),
        async run(c) {
          const rots = []; c.pages.forEach((p) => { rots[p.index] = p.rot || 0; });
          return { blob: await rotate(c.src.bytes, rots), name: K.fileName(c.src.base, '-rotated') };
        },
      }],
    };
  }

  PW.define('pdf-rotate', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    rotate, scopeIndices,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      // page 4 of the sample is a landscape sheet stored with a 90 degree turn, so it shows as portrait
      const rots = [90, 0, 180, 90, 0, 0, 0, 0, 0, 270];
      const r = await K.inspect(await rotate(bytes, rots));
      const got = r.frames.map((f) => f.rot).join();
      out.push({ name: 'each page turns by its own amount, on top of its own rotation', ok: r.head === '%PDF-' && r.count === 10 && got === '90,0,180,180,0,0,0,0,0,270', info: got });
      out.push({ name: 'text stays text after turning', ok: /Marker P01/.test(r.texts[0]) && /Marker P10/.test(r.texts[9]), info: r.texts[0].slice(0, 40) });
      const fr = (await K.inspect(bytes)).frames;
      out.push({ name: 'scopes pick the right pages', ok: scopeIndices('odd', fr).join() === '0,2,4,6,8' && scopeIndices('landscape', fr).join() === '9' && scopeIndices('portrait', fr).includes(3) && scopeIndices('range', fr, [2, 3]).join() === '1,2', info: scopeIndices('landscape', fr).join() });

      // the real UI: turn all pages right, then page 1 back left with its own button, download
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const g = m.api.grid;
      const noTurn = m.host.querySelector('.btn-download').disabled;
      const rightBtn = Array.from(m.host.querySelectorAll('.ws-panel button')).find((b) => /Right/.test(b.textContent));
      rightBtn.click(); await t.sleep(20);
      m.host.querySelector('.pk-page [title="Turn left"]').click(); await t.sleep(20);
      const dl = await m.run(0);
      const ui = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: buttons turn pages and the download has them turned', ok: noTurn && g.pages[0].rot === 0 && g.pages[1].rot === 90 && !!ui && ui.frames[0].rot === 0 && ui.frames[1].rot === 90 && ui.frames[3].rot === 180 && dl[0].name === 'pages-10-rotated.pdf', info: ui ? ui.frames.map((f) => f.rot).join() : 'no download' });
      m.done();
      return out;
    },
  });
})(window.PW);
