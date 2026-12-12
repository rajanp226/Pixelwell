/* PDF Page Sizes: the width and height of every page, in millimetres, inches, points or pixels, with the
 * paper name (A4, Letter…), which way up it is and whether it is turned. Pages of the same size are grouped,
 * so odd ones stand out, and the list can be saved as a CSV file. Nothing is changed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const PAPERS = [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148],
    ['B4', 250, 353], ['B5', 176, 250], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8], ['Executive', 184.2, 266.7]];
  const UNITS = { mm: [25.4 / 72, 'mm', 1], in: [1 / 72, 'in', 2], pt: [1, 'pt', 0], px: [96 / 72, 'px', 0] };

  function paper(wPt, hPt) {
    const mm = 25.4 / 72, a = Math.min(wPt, hPt) * mm, b = Math.max(wPt, hPt) * mm;
    const hit = PAPERS.find(([, x, y]) => Math.abs(a - x) < 2.5 && Math.abs(b - y) < 2.5);
    return hit ? hit[0] : '';
  }
  const fmt = (v, unit) => { const [f, , dp] = UNITS[unit] || UNITS.mm; return (v * f).toFixed(dp).replace(/\.0+$/, ''); };
  /** "1-3, 5, 7-8" from 1-based numbers. */
  function ranges(nums) {
    const out = []; let a = null, b = null;
    for (const n of nums) { if (a == null) { a = b = n; } else if (n === b + 1) b = n; else { out.push(a === b ? String(a) : a + '-' + b); a = b = n; } }
    if (a != null) out.push(a === b ? String(a) : a + '-' + b);
    return out.join(', ');
  }

  /** Facts for each page of a pdf-lib document, as shown (crop box and turn applied). */
  function measure(K, doc) {
    return doc.getPages().map((p, i) => {
      const f = K.frame(p), mb = p.getMediaBox();
      return { n: i + 1, w: f.vw, h: f.vh, rot: f.rot, paper: paper(f.vw, f.vh), orient: Math.abs(f.vw - f.vh) < 1 ? 'square' : f.vw > f.vh ? 'landscape' : 'portrait', cropped: Math.abs(mb.width - f.w) > 0.5 || Math.abs(mb.height - f.h) > 0.5 };
    });
  }
  /** Group pages by size as shown: [{ label, pages: [n], paper, orient }] largest group first. */
  function groups(list, unit) {
    const map = new Map();
    for (const p of list) {
      const key = fmt(p.w, unit) + ' × ' + fmt(p.h, unit) + ' ' + UNITS[unit][1];
      if (!map.has(key)) map.set(key, { label: key, pages: [], paper: p.paper, orient: p.orient });
      map.get(key).pages.push(p.n);
    }
    return [...map.values()].sort((a, b) => b.pages.length - a.pages.length);
  }
  function csv(list, unit) {
    const u = UNITS[unit][1], lines = [['Page', 'Width (' + u + ')', 'Height (' + u + ')', 'Paper', 'Orientation', 'Turned', 'Cropped'].join(',')];
    list.forEach((p) => lines.push([p.n, fmt(p.w, unit), fmt(p.h, unit), p.paper, p.orient, p.rot ? p.rot + '°' : 'no', p.cropped ? 'yes' : 'no'].join(',')));
    return lines.join('\r\n') + '\r\n';
  }

  function spec(K) {
    let list = [];
    return {
      id: 'pdf-page-sizes', title: 'Drop a PDF to see its page sizes', icon: 'ruler',
      hint: 'Shows the size of every page and groups the ones that match. Nothing is changed.',
      grid: { select: false },
      defaults: { unit: 'mm' },
      controls: [
        { type: 'seg', key: 'unit', label: 'Units', options: [['mm', 'mm'], ['in', 'inches'], ['pt', 'points'], ['px', 'pixels']] },
        { type: 'note', text: 'Pixels are at 96 per inch, the usual screen size. Sizes are as the page is shown, so a turned page counts as turned.' },
      ],
      onLoad(c) { list = measure(K, c.doc); },
      gridTitle: (c) => 'Pages · ' + c.numPages,
      badge: (c, p) => { const m = list[p.index]; return m ? (m.paper ? m.paper + (m.orient === 'landscape' ? ' ⟷' : '') : fmt(m.w, c.o.unit) + '×' + fmt(m.h, c.o.unit)) : ''; },
      summary(c) {
        const g = groups(list, c.o.unit);
        if (!g.length) return '';
        if (g.length === 1) return 'Every page is ' + g[0].label + (g[0].paper ? ' (' + g[0].paper + ' ' + g[0].orient + ')' : '') + '.';
        return K.plural(g.length, 'size') + ': ' + g.map((x) => x.label + (x.paper ? ' (' + x.paper + ' ' + x.orient + ')' : '') + ' on ' + (x.pages.length === 1 ? 'page ' : 'pages ') + ranges(x.pages)).join('; ') + '.';
      },
      actions: [{
        label: () => 'Download size list (CSV)', icon: 'download', primary: true,
        enabled: (c) => c.numPages > 0,
        async run(c) { return { blob: new Blob([csv(list, c.o.unit)], { type: 'text/csv' }), name: K.fileName(c.src.base, '-page-sizes', 'csv'), note: K.plural(list.length, 'page') }; },
      }],
    };
  }

  PW.define('pdf-page-sizes', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    paper, measure, groups, csv, ranges,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      out.push({ name: 'paper names and page ranges', ok: paper(595.28, 841.89) === 'A4' && paper(1008, 612) === 'Legal' && paper(500, 500) === '' && ranges([1, 2, 3, 5, 7, 8]) === '1-3, 5, 7-8', info: ranges([1, 2, 3, 5, 7, 8]) });
      const doc = await K.load(new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      const list = measure(K, doc), g = groups(list, 'mm');
      out.push({ name: 'the turned page 4 counts as portrait A4, page 10 stands out as landscape', ok: list[3].paper === 'A4' && list[3].orient === 'portrait' && list[3].rot === 90 && list[9].orient === 'landscape' && g.length === 2 && g[0].label === '210 × 297 mm' && g[1].pages.join() === '10', info: g.map((x) => x.label + ':' + x.pages).join(' | ') });
      const c = csv(list, 'in').split('\r\n');
      out.push({ name: 'CSV in inches, one row per page', ok: c.length === 12 && c[0] === 'Page,Width (in),Height (in),Paper,Orientation,Turned,Cropped' && c[1] === '1,8.27,11.69,A4,portrait,no,no' && /^4,8\.27,11\.69,A4,portrait,90°/.test(c[4]), info: c[4] });
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.set('unit', 'pt');
      const dl = await m.run(0), text = dl[0] ? await dl[0].blob.text() : '';
      out.push({ name: 'UI: the list downloads in the chosen unit', ok: dl[0] && dl[0].name === 'pages-10-page-sizes.csv' && /^1,595,842,A4/m.test(text), info: text.split('\r\n')[1] || 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
