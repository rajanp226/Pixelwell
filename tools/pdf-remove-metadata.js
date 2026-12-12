/* Remove PDF Metadata: shows the details stored in a PDF (title, author, subject, keywords, the app that made
 * it, dates, XMP data) and removes them, or lets you type new ones. The pages are not changed.
 * Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = PW.h;

  /** What a pdf-lib document says about itself. */
  function read(doc, L) {
    const g = (fn) => { try { const v = doc[fn](); return v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : (v || ''); } catch (e) { return ''; } };
    const xmp = doc.catalog.get(L.PDFName.of('Metadata'));
    return {
      Title: g('getTitle'), Author: g('getAuthor'), Subject: g('getSubject'), Keywords: g('getKeywords'),
      'Made with': g('getCreator'), 'PDF made by': g('getProducer'), Created: g('getCreationDate'), Changed: g('getModificationDate'),
      'XMP data': xmp ? 'yes' : '',
    };
  }

  /**
   * o: { mode: 'clear'|'edit', title, author, subject, keywords }
   * clear removes the information dictionary, XMP metadata and per-page editing data.
   */
  async function clean(bytes, o) {
    const K = PW.pdfKit, L = await K.lib(), doc = await K.load(bytes), ctx = doc.context;
    const N = (s) => L.PDFName.of(s);
    const infoRef = ctx.trailerInfo.Info;
    ctx.trailerInfo.Info = undefined;
    if (infoRef instanceof L.PDFRef) ctx.delete(infoRef);
    const xmp = doc.catalog.get(N('Metadata'));
    doc.catalog.delete(N('Metadata'));
    if (xmp instanceof L.PDFRef) ctx.delete(xmp);
    doc.catalog.delete(N('PieceInfo'));
    doc.getPages().forEach((p) => { p.node.delete(N('PieceInfo')); p.node.delete(N('Metadata')); });
    if (o.mode === 'edit') {
      if (o.title) doc.setTitle(String(o.title));
      if (o.author) doc.setAuthor(String(o.author));
      if (o.subject) doc.setSubject(String(o.subject));
      if (String(o.keywords || '').trim()) doc.setKeywords(String(o.keywords).split(/\s*,\s*/).filter(Boolean));
    }
    return doc;
  }

  function spec(K) {
    let L = null;
    return {
      id: 'pdf-remove-metadata', title: 'Drop a PDF to see and remove its details', icon: 'eraser',
      hint: 'Title, author, the app that made it, dates and more. The pages stay exactly the same.',
      grid: { select: false },
      defaults: { mode: 'clear', title: '', author: '', subject: '', keywords: '' },
      controls: [
        { type: 'seg', key: 'mode', label: 'What to do', options: [['clear', 'Remove everything'], ['edit', 'Remove, then type new details']] },
        { type: 'note', text: (s) => (s.mode === 'clear' ? 'Removes the title, author, subject, keywords, app names, dates and XMP data.' : 'Everything is removed first. Only the boxes you fill in are saved.') },
        { type: 'text', key: 'title', label: 'Title', maxlength: 200, when: (s) => s.mode === 'edit' },
        { type: 'text', key: 'author', label: 'Author', maxlength: 200, when: (s) => s.mode === 'edit' },
        { type: 'text', key: 'subject', label: 'Subject', maxlength: 200, when: (s) => s.mode === 'edit' },
        { type: 'text', key: 'keywords', label: 'Keywords', placeholder: 'Separated by commas', maxlength: 200, when: (s) => s.mode === 'edit' },
      ],
      async onLoad(c) {
        L = await K.lib();
        const info = read(c.doc, L), host = c.grid.el.closest('.out-card').parentNode;
        let card = host.querySelector('.prm-card');
        if (!card) { card = h('div', { class: 'out-card prm-card' }); host.insertBefore(card, host.firstChild); }
        const rows = Object.entries(info).filter(([, v]) => v);
        PW.clear(card).append(h('h3', null, 'Details stored in this PDF'),
          rows.length ? h('table', { class: 'kv' }, h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v)))))) : h('p', null, 'This PDF has no stored details.'));
      },
      gridTitle: (c) => 'Pages · ' + c.numPages,
      summary: (c) => c.o.mode === 'clear' ? 'Removes every stored detail.' : 'Removes every stored detail and saves the ones you typed.',
      actions: [{
        label: (c) => (c.o.mode === 'clear' ? 'Remove details and download' : 'Save details and download'), icon: 'download', primary: true,
        async run(c) {
          const d = await clean(c.src.bytes, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-clean') };
        },
      }],
    };
  }

  PW.define('pdf-remove-metadata', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    clean, read,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      // add XMP so we can see it go
      const src = await K.load(bytes);
      src.catalog.set(L.PDFName.of('Metadata'), src.context.register(src.context.stream('<x:xmpmeta xmlns:x="adobe:ns:meta/"><secret>Pixel</secret></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' })));
      const withXmp = await src.save();
      const before = read(await K.load(withXmp), L);
      out.push({ name: 'reads title, author and XMP', ok: before.Title === 'Ten page test' && before.Author === 'Pixelwell tests' && before['XMP data'] === 'yes', info: before.Title + ' / ' + before.Author });

      const d = await clean(withXmp, { mode: 'clear' });
      const bytes2 = await d.save({ useObjectStreams: false });
      const after = read(await K.load(bytes2), L), raw = new TextDecoder('latin1').decode(bytes2);
      out.push({ name: 'everything removed, even from the raw file', ok: Object.values(after).every((v) => !v) && !/Ten page test|Pixelwell tests|<secret>/.test(raw), info: JSON.stringify(after).slice(0, 80) });
      const r = await K.inspect(bytes2);
      out.push({ name: 'pages unchanged', ok: r.count === 10 && /Marker P10/.test(r.texts[9]), info: r.count + ' pages' });

      const e = await clean(withXmp, { mode: 'edit', title: 'Fresh', author: 'Me', keywords: 'a, b' });
      const ae = read(await K.load(await e.save()), L);
      out.push({ name: 'edit mode saves only the new details', ok: ae.Title === 'Fresh' && ae.Author === 'Me' && /a/.test(ae.Keywords) && !ae.Subject && !ae['PDF made by'], info: JSON.stringify(ae).slice(0, 90) });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const shown = m.host.querySelector('.prm-card') ? m.host.querySelector('.prm-card').textContent : '';
      const dl = await m.run(0);
      const au = dl[0] ? read(await K.load(await K.bytesOf(dl[0].blob)), L) : null;
      out.push({ name: 'UI: shows the details, download has none', ok: /Ten page test/.test(shown) && !!au && !au.Title && dl[0].name === 'pages-10-clean.pdf', info: shown.slice(0, 60) });
      m.done();
      return out;
    },
  });
})(window.PW);
