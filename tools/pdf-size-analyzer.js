/* PDF Size Analyzer: where a PDF's file size goes. Splits the bytes between pictures, fonts, page
 * content, attachments, metadata and structure, lists the biggest pictures and fonts, and shows each
 * page's size and share, with tips on what would shrink it. Nothing is changed. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  const PARTS = [['images', 'Pictures', 'var(--persimmon)'], ['fonts', 'Fonts', 'var(--plum)'], ['content', 'Page content', 'var(--pine)'], ['attachments', 'Attached files', 'var(--ochre)'], ['metadata', 'Metadata', 'var(--sky)'], ['other', 'Structure and other', 'var(--line-2)']];
  function split(s) {
    const b = { ...s.bytesBy }, streams = Object.values(b).reduce((a, x) => a + x, 0);
    b.other += Math.max(0, s.fileSize - streams);
    return PARTS.map(([k, label, colour]) => ({ key: k, label, colour, bytes: b[k], share: s.fileSize ? b[k] / s.fileSize : 0 })).filter((p) => p.bytes > 0);
  }
  function pages(s) {
    const firstUse = new Map();
    s.pages.forEach((p) => p.images.forEach((k) => { if (!firstUse.has(k)) firstUse.set(k, p.n); }));
    return s.pages.map((p) => { let img = 0; p.images.forEach((k) => { if (firstUse.get(k) === p.n) img += s.images.get(k).bytes; }); return { n: p.n, w: p.w, h: p.h, content: p.content, images: img, total: p.content + img }; });
  }
  function build(s, K, base) {
    const P = PW.pdfScan, h = PW.h, parts = split(s), pg = pages(s), big = parts.slice().sort((a, b) => b.bytes - a.bytes)[0];
    const pct = (x) => (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%';
    const tips = [];
    if (big && big.key === 'images' && big.share > 0.4) tips.push('Pictures take most of the space. Compress PDF can shrink them.');
    if (big && big.key === 'fonts' && big.share > 0.3) tips.push('Fonts take a lot of space. Fully embedded fonts are bigger than subsets; saving again from the original app with font subsetting on helps.');
    if (s.bytesBy.attachments > s.fileSize * 0.2) tips.push('Attached files make up a large part. PDF Attachments can show and remove them.');
    if (s.updates > 1) tips.push('The file holds ' + (s.updates - 1) + ' later save' + (s.updates > 2 ? 's' : '') + ' on top of the original. Saving it again as a fresh copy often makes it smaller.');
    if (s.bytesBy.metadata > 50000) tips.push('The metadata is unusually large. Remove PDF Metadata clears it.');
    const bar = h('div', null, h('div', { class: 'psc-bar' }, parts.map((p) => h('span', { style: { width: (p.share * 100).toFixed(2) + '%', background: p.colour }, title: p.label }))),
      h('div', { class: 'psc-legend' }, parts.map((p) => h('span', null, h('i', { style: { background: p.colour } }), p.label + ' ' + P.size(p.bytes) + ' · ' + pct(p.share)))));
    const imgs = [...s.images.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 10).map((im) => [P.size(im.bytes), im.w + ' × ' + im.h, im.filter, K.formatRange([...im.pages].sort((a, b) => a - b))]);
    const fonts = [...s.fonts.values()].filter((f) => f.bytes).sort((a, b) => b.bytes - a.bytes).slice(0, 10).map((f) => [P.size(f.bytes), f.name, f.subset ? 'subset' : 'full']);
    const csv = ['Page,Width (pt),Height (pt),Content bytes,Picture bytes (first use),Total bytes'].concat(pg.map((p) => [p.n, Math.round(p.w), Math.round(p.h), p.content, p.images, p.total].join(','))).join('\r\n') + '\r\n';
    return {
      verdict: { text: P.size(s.fileSize) + ' in all' + (big ? ', and ' + big.label.toLowerCase() + ' take the most (' + pct(big.share) + ').' : '.'), sub: tips[0] || 'Nothing stands out as wasted space.', tone: tips.length ? 'warn' : '' },
      cards: [{ title: 'Where the size goes', body: bar },
        { title: 'Biggest pictures', body: imgs.length ? P.table(['Size', 'Pixels', 'Stored as', 'Pages'], imgs) : h('p', null, 'No pictures.') },
        { title: 'Embedded fonts', body: fonts.length ? P.table(['Size', 'Font', 'Kind'], fonts) : h('p', null, 'No embedded font files.') },
        { title: 'Pages', body: P.table(['Page', 'Size (pt)', 'Content', 'Pictures', 'Total'], pg.map((p) => [p.n, Math.round(p.w) + ' × ' + Math.round(p.h), P.size(p.content), P.size(p.images), P.size(p.total)])) },
        { title: 'Tips', body: tips.length ? h('ul', { class: 'pin-list' }, tips.map((x) => h('li', null, x))) : h('p', null, 'This file is already lean.') }],
      report: { text: csv, name: base + '-size-report.csv', type: 'text/csv', label: 'Download page sizes (CSV)' },
    };
  }
  PW.define('pdf-size-analyzer', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to see where its size goes', hint: 'Splits the file size between pictures, fonts and pages, with tips to make it smaller.', icon: 'file-box', build })); return { load: async (f, s) => (await r).load(f, s), ready: r }; },
    split, pages, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const d = await L.PDFDocument.create();
      const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); for (let i = 0; i < 300; i += 3) { g.fillStyle = 'hsl(' + i + ',70%,50%)'; g.fillRect(i, 0, 3, 200); }
      const png = await d.embedPng(await (await PW.encode(c, 'png')).arrayBuffer());
      d.addPage().drawImage(png, { x: 10, y: 10, width: 300, height: 200 }); d.addPage().drawText('Second page');
      const bytes = await d.save(), s = await PW.pdfScan.scan(K, bytes), parts = split(s);
      const sum = parts.reduce((a, p) => a + p.bytes, 0), img = parts.find((p) => p.key === 'images');
      out.push({ name: 'shares add up to the file size, with the picture counted', ok: sum === bytes.length && img && img.bytes > 500, info: parts.map((p) => p.key + ':' + p.bytes).join(' ') + ' / ' + bytes.length });
      const pg = pages(s);
      out.push({ name: 'the picture counts on page 1 only', ok: pg[0].images === img.bytes && pg[1].images === 0, info: pg.map((p) => p.total).join(',') });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'UI: size bar and five cards show', ok: !!root.querySelector('.psc-bar span') && root.querySelectorAll('.out-card').length === 5, info: root.querySelector('.psc-verdict') ? root.querySelector('.psc-verdict').textContent.slice(0, 80) : 'none' });
      root.remove();
      return out;
    },
  });
})(window.PW);
