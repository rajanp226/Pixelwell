/* Delete PDF Pages: click the pages to remove (or type them, or pick odd or even), see how many are left,
 * download the rest. The kept pages are not re-encoded, and bookmarks, links and form fields on them stay.
 * Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Remove the given pages (0-based) and return a Blob. */
  async function removePages(bytes, remove) {
    const K = PW.pdfKit;
    const doc = await K.load(bytes), n = doc.getPageCount();
    const set = new Set(remove.filter((i) => i >= 0 && i < n));
    if (set.size >= n) throw new Error('A PDF needs at least one page. Leave one page unmarked.');
    Array.from(set).sort((a, b) => b - a).forEach((i) => doc.removePage(i));
    return K.save(doc);
  }

  function spec(K) {
    return {
      id: 'pdf-delete-pages', title: 'Drop a PDF to remove pages', icon: 'trash-2',
      hint: 'Click the pages you want gone, or type them, then download what is left.',
      grid: { select: 'remove', rangeLabel: 'Remove' },
      selWord: 'marked to remove',
      panelNote: 'Click pages to mark them for removal, or type them in the box above the pages, like 2, 5-7. The other pages stay exactly as they are.',
      summary(c) {
        const n = c.selected.length, left = c.numPages - n;
        if (!n) return 'No pages marked yet.';
        return left < 1 ? 'Every page is marked. Leave at least one page.' : K.plural(n, 'page') + ' will be removed, ' + K.plural(left, 'page') + ' kept.';
      },
      actions: [{
        label: (c) => (c.selected.length ? 'Remove ' + K.plural(c.selected.length, 'page') + ' and download' : 'Mark pages to remove'), icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0 && c.selected.length < c.numPages,
        async run(c) {
          return { blob: await removePages(c.src.bytes, c.selected.map((i) => c.pages[i].index)), name: K.fileName(c.src.base, '-edited') };
        },
      }],
    };
  }

  PW.define('pdf-delete-pages', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    removePages,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const r = await K.inspect(await removePages(bytes, [0, 4, 9]));
      const marks = r.texts.map((s) => (s.match(/Marker P(\d+)/) || [])[1]).join();
      out.push({ name: 'removes pages 1, 5 and 10 and keeps the others in order', ok: r.count === 7 && marks === '02,03,04,06,07,08,09', info: marks });
      out.push({ name: 'kept pages keep their rotation and the title stays', ok: r.frames[2].rot === 90 && r.doc.getTitle() === 'Ten page test', info: r.frames[2].rot + ' ' + r.doc.getTitle() });
      let refused = false;
      try { await removePages(bytes, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); } catch (e) { refused = /at least one page/.test(e.message); }
      out.push({ name: 'removing every page is refused', ok: refused });

      // the real UI: type "2-3", click page 8, download
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const none = m.api.grid.selected().length === 0 && m.host.querySelector('.btn-download').disabled;
      await m.api.bar.setRange('2-3');
      m.host.querySelectorAll('.pk-page')[7].click(); await t.sleep(10);
      const dl = await m.run(0);
      const ui = dl[0] ? await K.inspect(dl[0].blob) : null;
      const um = ui ? ui.texts.map((s) => (s.match(/Marker P(\d+)/) || [])[1]).join() : '';
      out.push({ name: 'UI: typed range and a click mark pages, the download leaves them out', ok: none && !!ui && ui.count === 7 && um === '01,04,05,06,07,09,10' && dl[0].name === 'pages-10-edited.pdf', info: um });
      m.done();

      // a locked PDF gets a clear message
      let msg = '';
      try { await K.load(new Uint8Array(await t.files['locked.pdf'].arrayBuffer())); } catch (e) { msg = e.message; }
      out.push({ name: 'a password-locked PDF gets a plain message', ok: /locked with a password/.test(msg), info: msg });
      return out;
    },
  });
})(window.PW);
