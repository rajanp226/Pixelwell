/* PDF Structure: what a PDF is built from: its pages, bookmarks, form fields, notes and links, page
 * labels, accessibility tags and the count of every kind of object inside, saved as a JSON outline.
 * Nothing is changed. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  function outline(s) {
    const kinds = Object.entries(s.kinds).sort((a, b) => b[1] - a[1]);
    return {
      pages: s.pages.length, objects: s.objects, bookmarks: s.outline, formFields: s.fields, pageLabels: s.labels, tagged: s.tagged,
      metadata: { xmp: !!s.xmp, title: s.info.title, author: s.info.author },
      fonts: s.fonts.size, images: s.images.size, annotations: s.annots,
      objectKinds: Object.fromEntries(kinds),
      pageList: s.pages.map((p) => ({ page: p.n, widthPt: Math.round(p.w), heightPt: Math.round(p.h), turned: p.rot, fonts: p.fonts.size, images: p.images.size, contentBytes: p.content })),
    };
  }
  function build(s, K, base) {
    const P = PW.pdfScan, o = outline(s), yes = (b) => (b ? 'yes' : 'no');
    const annots = Object.entries(s.annots).filter(([, n]) => n).map(([k, n]) => k + ' ' + n).join(', ');
    const top = [['Pages', o.pages], ['Bookmarks', o.bookmarks || 'none'], ['Form fields', o.formFields || 'none'], ['Notes, links and stamps', annots || 'none'],
      ['Page labels', yes(o.pageLabels)], ['Tagged for screen readers', yes(o.tagged)], ['XMP metadata', yes(o.metadata.xmp)], ['Fonts', o.fonts], ['Pictures', o.images],
      ['Objects', o.objects.total + ' (' + o.objects.streams + ' streams, ' + o.objects.dicts + ' dictionaries, ' + o.objects.arrays + ' arrays)']];
    return {
      verdict: { text: 'A ' + K.plural(o.pages, 'page') + ' PDF built from ' + o.objects.total + ' objects.', sub: [o.bookmarks ? K.plural(o.bookmarks, 'bookmark') : '', o.formFields ? K.plural(o.formFields, 'form field') : '', o.tagged ? 'tagged for screen readers' : 'not tagged for screen readers'].filter(Boolean).join(' · ') },
      cards: [{ title: 'Overview', body: P.kv(top) },
        { title: 'Kinds of object', body: P.table(['Kind', 'Count'], Object.entries(o.objectKinds).map(([k, n]) => [k, n])) },
        { title: 'Pages', body: P.table(['Page', 'Size (pt)', 'Fonts', 'Pictures', 'Content'], o.pageList.map((p) => [p.page, p.widthPt + ' × ' + p.heightPt + (p.turned ? ' · turned ' + p.turned + '°' : ''), p.fonts, p.images, P.size(p.contentBytes)])) }],
      report: { text: JSON.stringify(o, null, 2) + '\n', name: base + '-structure.json', type: 'application/json', label: 'Download outline (JSON)' },
    };
  }
  PW.define('pdf-structure', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to see how it is built', hint: 'Pages, bookmarks, fields, notes and every kind of object inside. Nothing is changed.', icon: 'layers', build })); return { load: async (f, s) => (await r).load(f, s), ready: r }; },
    outline, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const K = PW.pdfKit, out = [];
      const s = await PW.pdfScan.scan(K, new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      const o = outline(s);
      out.push({ name: 'counts pages, objects and kinds', ok: o.pages === 10 && o.objects.total > 20 && o.objectKinds.Page === 10 && o.pageList[3].turned === 90, info: JSON.stringify(o.objectKinds).slice(0, 120) });
      const r = build(s, K, 'pages-10'), j = JSON.parse(r.report.text);
      out.push({ name: 'JSON outline downloads', ok: r.report.name === 'pages-10-structure.json' && j.pageList.length === 10, info: r.verdict.text });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'UI: three cards show', ok: root.querySelectorAll('.out-card').length === 3, info: root.querySelectorAll('.out-card').length + ' cards' });
      root.remove();
      return out;
    },
  });
})(window.PW);
