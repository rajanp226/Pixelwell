/* Split PDF: every page on its own, every N pages, in halves, or by ranges you type ("1-3, 4-8, 9-").
 * Each page shows which new file it goes into before you save. Pages are copied, not re-drawn.
 * One file comes as a PDF, several come in a ZIP. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /**
   * Work out the files: [{ pages: [0-based], label }]
   * o: { mode: 'every' | 'chunks' | 'halves' | 'ranges' | 'odd-even', size, ranges, rest }
   */
  async function plan(o, n) {
    const K = PW.pdfKit, groups = [], bad = [];
    const seq = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
    if (o.mode === 'every') for (let i = 0; i < n; i++) groups.push({ pages: [i], label: 'page-' + K.pad(i + 1, n) });
    else if (o.mode === 'chunks') {
      const size = Math.max(1, Math.round(+o.size || 1));
      for (let i = 0; i < n; i += size) { const p = seq(i, Math.min(n, i + size)); groups.push({ pages: p, label: 'pages-' + (p[0] + 1) + (p.length > 1 ? '-' + (p[p.length - 1] + 1) : '') }); }
    } else if (o.mode === 'halves') {
      const mid = Math.ceil(n / 2);
      groups.push({ pages: seq(0, mid), label: 'part-1' });
      if (mid < n) groups.push({ pages: seq(mid, n), label: 'part-2' });
    } else if (o.mode === 'odd-even') {
      groups.push({ pages: seq(0, n).filter((i) => i % 2 === 0), label: 'odd-pages' });
      if (n > 1) groups.push({ pages: seq(0, n).filter((i) => i % 2 === 1), label: 'even-pages' });
    } else {
      const used = new Set();
      for (const part of String(o.ranges || '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) {
        const r = await K.parseRange(part, n);
        if (r.bad.length || !r.pages.length) { bad.push(part); continue; }
        const p = r.pages.map((x) => x - 1); p.forEach((x) => used.add(x));
        groups.push({ pages: p, label: 'pages-' + K.formatRange(r.pages).replace(/, /g, '_') });
      }
      if (o.rest) {
        const left = seq(0, n).filter((i) => !used.has(i));
        if (left.length) groups.push({ pages: left, label: 'other-pages' });
      }
    }
    return { groups, bad };
  }

  /** Make the files: [{ name, blob }] */
  async function split(bytes, o, base, onProgress) {
    const K = PW.pdfKit;
    const src = await K.load(bytes), n = src.getPageCount();
    const { groups, bad } = await plan(o, n);
    if (!groups.length) throw new Error(bad.length ? 'These ranges do not match any pages: ' + bad.join(', ') + '. This PDF has ' + n + ' pages.' : 'Type at least one range, like 1-3.');
    const files = [];
    for (let k = 0; k < groups.length; k++) {
      files.push({ name: K.fileName(base, '-' + groups[k].label), blob: await K.save(await K.subset(src, groups[k].pages)) });
      if (onProgress) { onProgress((k + 1) / groups.length); await PW.nextFrame(); }
    }
    return files;
  }

  function spec(K) {
    let planned = { groups: [], bad: [] };
    const where = new Map();
    const replan = async (ctx) => {
      planned = await plan(ctx.o, ctx.numPages);
      where.clear(); planned.groups.forEach((g, k) => g.pages.forEach((i) => { if (!where.has(i)) where.set(i, []); where.get(i).push(k + 1); }));
      ctx.grid.render(); ctx.refresh();
    };
    let lastCtx = null, lastKey = '';
    return {
      id: 'pdf-split', title: 'Drop a PDF to split', icon: 'scissors',
      hint: 'Split by ranges, every page, every few pages, in half, or odd and even pages.',
      grid: { select: false },
      defaults: { mode: 'ranges', size: 2, ranges: '1-2, 3-5', rest: true },
      controls: [
        { type: 'section', label: 'Split' },
        { type: 'select', key: 'mode', options: [['ranges', 'By ranges I type'], ['every', 'Every page on its own'], ['chunks', 'Every few pages'], ['halves', 'Into two halves'], ['odd-even', 'Odd pages and even pages']] },
        { type: 'text', key: 'ranges', label: 'Ranges', placeholder: 'For example 1-3, 4-8, 9-', when: (s) => s.mode === 'ranges', hint: 'Each range becomes one file. "9-" means page 9 to the end.' },
        { type: 'toggle', key: 'rest', label: 'Put the other pages in a file too', when: (s) => s.mode === 'ranges' },
        { type: 'number', key: 'size', label: 'Pages in each file', min: 1, max: 500, when: (s) => s.mode === 'chunks' },
      ],
      onLoad(ctx) { lastCtx = ctx; lastKey = ''; },
      gridTitle: (c) => 'Pages · ' + c.numPages,
      badge: (c, p) => (where.has(p.index) ? 'File ' + where.get(p.index).join(', ') : 'Left out'),
      summary(c) {
        const key = [c.o.mode, c.o.ranges, c.o.size, c.o.rest, c.numPages].join('|');
        if (lastCtx && key !== lastKey) { lastKey = key; replan(lastCtx); }
        const n = planned.groups.length;
        return (n ? K.plural(n, 'file') + ' will be made.' : 'No files yet.') + (planned.bad.length ? ' Skipped ' + planned.bad.join(', ') + '.' : '');
      },
      actions: [{
        label: () => (planned.groups.length === 1 ? 'Download 1 PDF' : 'Download ' + planned.groups.length + ' PDFs as ZIP'), icon: 'download', primary: true,
        enabled: () => planned.groups.length > 0,
        async run(c) {
          const files = await split(c.src.bytes, c.o, c.src.base, (p) => c.progress.set(p, 'Making file ' + Math.round(p * planned.groups.length) + ' of ' + planned.groups.length));
          return { files, name: K.fileName(c.src.base, '-split', 'zip') };
        },
      }],
    };
  }

  PW.define('pdf-split', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    plan, split,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [], fflate = await PW.lib('fflate');
      const marks = (r) => r.texts.map((s) => +(s.match(/Marker P(\d+)/) || [])[1]).join();
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const sizes = async (o) => (await plan(o, 10)).groups.map((g) => g.pages.length).join();
      out.push({ name: 'plans: every page, every 3, halves, odd and even', ok: (await sizes({ mode: 'every' })) === '1,1,1,1,1,1,1,1,1,1' && (await sizes({ mode: 'chunks', size: 3 })) === '3,3,3,1' && (await sizes({ mode: 'halves' })) === '5,5' && (await sizes({ mode: 'odd-even' })) === '5,5' });
      const pr = await plan({ mode: 'ranges', ranges: '1-3, 8-, 40', rest: true }, 10);
      out.push({ name: 'ranges with the other pages, bad ranges skipped', ok: pr.groups.map((g) => g.pages.map((i) => i + 1).join('.')).join(' ') === '1.2.3 8.9.10 4.5.6.7' && pr.bad.join() === '40', info: pr.groups.map((g) => g.label).join() });
      const files = await split(bytes, { mode: 'ranges', ranges: '2-3, 9-10', rest: false }, 'pages-10');
      const a = await K.inspect(files[0].blob), b = await K.inspect(files[1].blob);
      out.push({ name: 'files hold the right pages and names', ok: files.length === 2 && files[0].name === 'pages-10-pages-2-3.pdf' && marks(a) === '2,3' && marks(b) === '9,10' && b.frames[1].vw > b.frames[1].vh, info: files.map((f) => f.name).join() + ' ' + marks(a) + ' ' + marks(b) });

      // the real UI: every 4 pages -> ZIP with three PDFs; badges show the file of each page
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('mode', 'chunks'); m.api.set('size', 4); await t.sleep(60);
      const badges = Array.from(m.host.querySelectorAll('.pk-badge')).map((b) => b.textContent);
      const dl = await m.run(0);
      const zf = dl[0] ? fflate.unzipSync(await t.blobBytes(dl[0].blob)) : {};
      const names = Object.keys(zf).sort();
      const last = names.length ? await K.inspect(zf[names[2]]) : null;
      out.push({ name: 'UI: badges show the file for each page', ok: badges[0] === 'File 1' && badges[4] === 'File 2' && badges[9] === 'File 3', info: badges.join('|') });
      out.push({ name: 'UI: ZIP of three PDFs, the last with pages 9 and 10', ok: !!dl[0] && dl[0].name === 'pages-10-split.zip' && names.join() === 'pages-10-pages-1-4.pdf,pages-10-pages-5-8.pdf,pages-10-pages-9-10.pdf' && !!last && marks(last) === '9,10', info: names.join() });
      m.done();
      return out;
    },
  });
})(window.PW);
