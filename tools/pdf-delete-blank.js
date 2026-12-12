/* Delete Blank Pages: draws every page small, measures how much of it is ink, and ticks the pages that look
 * empty so you can check them and remove them in one go. Scans of empty backs often carry a little dust or
 * a grey edge, so the sensitivity and an "ignore the edges" option can be set. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const SIZE = 240;   // longest side of the drawing used for measuring, in pixels

  /** Share (0..1) of pixels darker than the paper, leaving out `edge` (0..0.2) of each side. */
  function inkOf(canvas, edge) {
    const w = canvas.width, h = canvas.height, ctx = PW.ctx2d(canvas), d = ctx.getImageData(0, 0, w, h).data;
    const x0 = Math.floor(w * edge), x1 = Math.ceil(w * (1 - edge)), y0 = Math.floor(h * edge), y1 = Math.ceil(h * (1 - edge));
    let ink = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const k = (y * w + x) * 4;
        // light grey from scanners and paper tone counts as paper
        if (0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2] < 215) ink++;
        n++;
      }
    }
    return n ? ink / n : 0;
  }

  /** Sensitivity 1..10 -> the most ink a page may carry and still count as blank. 5 -> 0.1 %. */
  const limitOf = (s) => 0.001 * Math.pow(2, (5 - (+s || 5)) / 1.5);

  function spec(K) {
    const st = { ink: [], scanP: null, gen: 0 };
    const blankOf = (o) => st.ink.map((v) => v != null && v <= limitOf(o.sens));

    async function scan(c) {
      const my = ++st.gen, n = c.numPages;
      st.c = c; st.sens = c.o.sens; st.edges = !!c.o.edges;
      st.ink = new Array(n).fill(null);
      for (let i = 1; i <= n; i++) {
        if (my !== st.gen || !c.vdoc) return;
        try { st.ink[i - 1] = inkOf(await K.thumb(c.vdoc, i, SIZE), c.o.edges ? 0.06 : 0); } catch (e) { st.ink[i - 1] = null; }
        if (i % 5 === 0 || i === n) c.progress.set(i / n, 'Checking page ' + i + ' of ' + n);
      }
      c.progress.done();
      if (my !== st.gen) return;
      mark(c);
    }
    function mark(c) {
      const blank = blankOf(c.o);
      c.grid.pages.forEach((p) => { p.sel = !!blank[p.index]; });
      c.grid.changed();
    }

    return {
      id: 'pdf-delete-blank', title: 'Drop a PDF to find blank pages', icon: 'file-x',
      hint: 'Empty pages are ticked for you. Check them, then download without them.',
      grid: { select: 'remove', rangeLabel: 'Remove pages' },
      selWord: 'to remove',
      defaults: { sens: 5, edges: true },
      controls: [
        { type: 'section', label: 'Finding blank pages' },
        { type: 'slider', key: 'sens', label: 'How empty a page must be', min: 1, max: 10, step: 1, reset: 5, fmt: (v) => (v <= 3 ? 'Almost empty is fine' : v >= 8 ? 'Completely empty' : 'Balanced') },
        { type: 'toggle', key: 'edges', label: 'Ignore the edges of the page', hint: 'Scans often have a dark border or punch holes there.' },
        { type: 'button', label: 'Tick blank pages again', onClick: () => { if (st.c) st.scanP = scan(st.c); } },
        { type: 'note', text: 'Pages are only removed when you download. Untick any page you want to keep.' },
      ],
      badge: (c, p) => {
        const v = st.ink[p.index];
        if (v == null) return null;
        return v <= limitOf(c.o.sens) ? 'Blank' : (v < 0.01 ? (v * 100).toFixed(2) : (v * 100).toFixed(1)) + '% ink';
      },
      onLoad(c) { st.scanP = scan(c); },
      summary: (c) => {
        // a changed setting ticks the pages again (a changed edge setting measures them again)
        if (st.c && !st.ink.some((v) => v == null)) {
          if (!!c.o.edges !== st.edges) { st.edges = !!c.o.edges; setTimeout(() => { st.scanP = scan(st.c); }, 0); }
          else if (c.o.sens !== st.sens) { st.sens = c.o.sens; setTimeout(() => mark(st.c), 0); }
        }
        if (st.ink.some((v) => v == null)) return 'Checking pages…';
        const found = blankOf(c.o).filter(Boolean).length;
        return (found ? K.plural(found, 'page') + ' look blank. ' : 'No blank pages found. ') + (c.selected.length ? K.plural(c.selected.length, 'page') + ' ticked to remove.' : '');
      },
      actions: [{
        label: (c) => c.selected.length ? 'Remove ' + K.plural(c.selected.length, 'page') + ' and download' : 'Nothing to remove',
        icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0 && c.selected.length < c.numPages,
        async run(c) {
          if (c.selected.length >= c.numPages) throw new Error('That would remove every page.');
          const gone = new Set(c.selected), keep = c.doc.getPageIndices().filter((i) => !gone.has(i));
          const d = await K.subset(c.doc, keep, true);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-no-blanks'), note: K.plural(gone.size, 'page') + ' removed, ' + K.plural(keep.length, 'page') + ' left' };
        },
      }],
      _st: st,
    };
  }

  PW.define('pdf-delete-blank', {
    testFiles: ['pages-10.pdf'], mountWait: 2500,
    mount(root) {
      let sp = null;
      const ready = PW.loadScript(KIT).then(() => {
        sp = spec(PW.pdfKit);
        const api = PW.pdfKit.tool(sp).mount(root);
        api.scanned = () => sp._st.scanP;
        return api;
      });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    inkOf, limitOf,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      // a test file: pages-10 with an empty page after page 3, a page with a speck, and an empty page at the end
      const d = await K.load(new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      d.insertPage(3, [595.28, 841.89]);
      const speck = d.addPage([595.28, 841.89]); speck.drawRectangle({ x: 300, y: 400, width: 2, height: 2, color: L.rgb(0, 0, 0) });
      d.addPage([595.28, 841.89]);
      const grey = d.addPage([595.28, 841.89]); grey.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: L.rgb(0.94, 0.94, 0.92) });
      const file = new File([await d.save()], 'scan.pdf', { type: 'application/pdf' });
      // pages now: 1-3, blank (4), 4-10 (5-11), speck (12), blank (13), paper tone (14)

      const m = await K.mountForTest(t, this, [file]);
      await m.api.scanned();
      await t.sleep(30);
      const ticked = m.api.grid.selected().map((i) => i + 1);
      out.push({ name: 'empty pages, a speck and paper tone are ticked; text pages are not', ok: ticked.join(',') === '4,12,13,14', info: ticked.join(',') });

      const v = await K.openView(new Uint8Array(await file.arrayBuffer()));
      const text = inkOf(await K.thumb(v, 1, 240), 0.06), photo = inkOf(await K.thumb(v, 2, 240), 0.06), empty = inkOf(await K.thumb(v, 4, 240), 0);
      v.destroy();
      out.push({ name: 'ink measure: empty 0, text page above the default limit, photo page far above', ok: empty === 0 && text > limitOf(5) && photo > 0.05, info: [empty, text, photo].map((x) => (x * 100).toFixed(3) + '%').join(' ') });
      out.push({ name: 'stricter setting only takes truly empty pages', ok: limitOf(10) < limitOf(5) && limitOf(1) > limitOf(5) && limitOf(10) > 0, info: [1, 5, 10].map((s) => (limitOf(s) * 100).toFixed(3)).join(' ') });

      const dl = await m.run(0);
      const r = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'download keeps the 10 real pages in order', ok: !!r && r.count === 10 && r.texts.every((s, i) => s.includes('P' + K.pad(i + 1, 10))) && dl[0].name === 'scan-no-blanks.pdf', info: r ? r.count + ' pages' : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
