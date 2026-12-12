/* Organize PDF: one place to sort out the pages of a PDF. Drag to reorder, turn, remove, duplicate a page,
 * add a blank page, or bring in the pages of another PDF, then download it all as one file.
 * Click a page to see it larger and to pick where duplicates and blank pages go. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const KIT = 'tools/_pdf-kit.js';
  let seq = 0;

  /**
   * Build the new PDF. main: the loaded pdf-lib document. pages: [{ from (pdf-lib doc, default main),
   * n (1-based), rot (extra quarter turns in degrees), blank: { w, h } }]. Returns a pdf-lib document.
   */
  async function build(K, main, pages) {
    const L = await K.lib();
    const out = await L.PDFDocument.create({ updateMetadata: false });
    K.copyInfo(main, out);
    for (const p of pages) {
      let page;
      if (p.blank) page = out.addPage([p.blank.w, p.blank.h]);
      else { [page] = await out.copyPages(p.from || main, [p.n - 1]); out.addPage(page); }
      if (p.rot) page.setRotation(L.degrees((K.rotationOf(page) + p.rot) % 360));
    }
    return out;
  }

  async function blankView(K, w, hh) {
    const L = await K.lib(), d = await L.PDFDocument.create();
    d.addPage([w, hh]);
    return K.openView(await d.save());
  }

  function spec(K) {
    let ctxFn = null, original = [];
    const extra = []; // documents brought in: { vdoc, doc }
    const curPage = (c) => c.pages[Math.min(c.grid.cur, c.pages.length - 1)];
    const sizeOf = async (c, p) => {
      if (!p) return { w: 595.28, h: 841.89 };
      if (p.blank) return { w: p.blank.w, h: p.blank.h };
      const vp = (await p.vdoc.getPage(p.n)).getViewport({ scale: 1 });
      return { w: vp.width, h: vp.height };
    };
    // grid.set draws thumbnails for pages it has not seen yet (blank pages, other PDFs)
    const repaint = (c, cur) => { c.grid.set(c.pages); c.grid.cur = cur; c.grid.changed(); };
    const tools = {
      async duplicate(c) {
        const p = curPage(c); if (!p) return;
        const i = c.pages.indexOf(p);
        c.pages.splice(i + 1, 0, Object.assign({}, p, { copy: true, sel: false }));
        c.grid.cur = i + 1; c.grid.changed();
      },
      async blank(c) {
        const p = curPage(c), sz = await sizeOf(c, p);
        const vdoc = await blankView(K, sz.w, sz.h), i = p ? c.pages.indexOf(p) + 1 : c.pages.length;
        c.pages.splice(i, 0, { key: 'blank' + (++seq), vdoc, n: 1, index: -1, rot: 0, blank: { w: sz.w, h: sz.h }, label: 'Blank page' });
        repaint(c, i);
      },
      async addFile(c, file) {
        const r = await K.readFile(file), doc = await K.load(r.bytes), vdoc = await K.openView(r.bytes);
        extra.push({ doc, vdoc });
        const key = 'x' + (++seq), n = doc.getPageCount();
        for (let k = 1; k <= n; k++) c.pages.push({ key, vdoc, n: k, index: -1, rot: 0, from: doc, label: r.base.slice(0, 14) + ' · ' + k });
        repaint(c, c.grid.cur);
        PW.toast('Added ' + K.plural(n, 'page') + ' from ' + r.name + '.');
        return n;
      },
      reverse(c) { c.pages.reverse(); c.grid.changed(); },
      reset(c) { c.pages.splice(0, c.pages.length, ...original.map((p) => Object.assign({}, p, { rot: 0 }))); c.grid.cur = 0; c.grid.changed(); },
    };
    const run = (fn, arg) => { const c = ctxFn && ctxFn(); if (!c || !c.doc) return; Promise.resolve(tools[fn](c, arg)).catch((e) => PW.toast(e.message || String(e), 'error')); };

    return {
      id: 'pdf-organize', title: 'Drop a PDF to organize its pages', icon: 'layout-grid',
      hint: 'Reorder, turn, remove, duplicate and add pages, then download one PDF.',
      grid: {
        select: false, reorder: true, rotate: true, remove: true,
        tools: (ctx) => {
          ctxFn = ctx;
          const fileIn = h('input', { type: 'file', accept: '.pdf,application/pdf', multiple: true, hidden: true, onChange: async () => { for (const f of Array.from(fileIn.files)) await new Promise((res) => { const c = ctxFn(); tools.addFile(c, f).then(res, (e) => { PW.toast(e.message || 'That PDF could not be added.', 'error'); res(); }); }); fileIn.value = ''; } });
          const tb = (label, icon, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: fn }, PW.icon(icon, 15), label);
          return h('div', { class: 'pk-tools' },
            tb('Duplicate page', 'copy', () => run('duplicate')),
            tb('Blank page after', 'plus', () => run('blank')),
            tb('Add a PDF', 'files', () => fileIn.click()), fileIn,
            tb('Reverse', 'arrow-down-up', () => run('reverse')),
            tb('Start over', 'undo-2', () => run('reset')));
        },
      },
      panelNote: 'Click a page to pick it, then use the buttons above the pages. Each page has its own buttons to turn it, move it or remove it. You can also drag pages.',
      onLoad(c) { original = c.pages.map((p) => Object.assign({}, p)); extra.splice(0).forEach((x) => { try { x.vdoc.destroy(); } catch (e) { /* ignore */ } }); },
      preview: async (c) => {
        const p = curPage(c); if (!p) return null;
        return K.turn(await K.thumb(p.vdoc, p.n, 1200), p.rot || 0);
      },
      gridTitle: (c) => 'Pages · ' + c.pages.length,
      badge: (c, p) => (p.blank ? 'blank' : p.copy ? 'copy' : p.from ? 'added' : null),
      summary(c) {
        const parts = [];
        const removed = original.filter((o) => !c.pages.some((p) => p.key === o.key && p.n === o.n)).length;
        const added = c.pages.filter((p) => p.blank || p.from || p.copy).length, turned = c.pages.filter((p) => p.rot).length;
        const moved = c.pages.some((p, i) => !p.blank && !p.from && !p.copy && p.index !== i);
        if (moved) parts.push('pages moved');
        if (turned) parts.push(K.plural(turned, 'page') + ' turned');
        if (removed) parts.push(removed + ' removed');
        if (added) parts.push(added + ' added');
        return K.plural(c.pages.length, 'page') + (parts.length ? ': ' + parts.join(', ') + '.' : '. Nothing changed yet.');
      },
      actions: [{
        label: () => 'Download organized PDF', icon: 'download', primary: true,
        enabled: (c) => c.pages.length > 0,
        async run(c) {
          const d = await build(K, c.doc, c.pages.map((p) => ({ from: p.from, n: p.n, rot: p.rot, blank: p.blank })));
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-organized'), note: K.plural(d.getPageCount(), 'page') };
        },
      }],
      _tools: tools, _ctx: () => ctxFn && ctxFn(),
    };
  }

  let lastSpec = null;
  PW.define('pdf-organize', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => { lastSpec = spec(PW.pdfKit); const api = PW.pdfKit.tool(lastSpec).mount(root); api.organize = lastSpec; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    build,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const marks = (r) => r.texts.map((s) => +(s.match(/Marker P(\d+)/) || [0, 0])[1]).join();
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const main = await K.load(bytes);
      const d = await build(K, main, [{ n: 3 }, { n: 1, rot: 90 }, { blank: { w: 300, h: 400 } }, { n: 4, rot: 270 }]);
      const r = await K.inspect(await K.save(d));
      out.push({ name: 'build: picked pages, a turn, a blank page, the turned page turned back', ok: r.count === 4 && marks(r) === '3,1,0,4' && r.frames[1].rot === 90 && r.frames[3].rot === 0 && Math.round(r.frames[2].w) === 300 && r.doc.getTitle() === 'Ten page test', info: marks(r) + ' rot ' + r.frames.map((f) => f.rot) });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const sp = m.api.organize, c = sp._ctx(), g = c.grid;
      g.cur = 0; await sp._tools.duplicate(c);                 // 1,1,2..10
      g.cur = 2; await sp._tools.blank(c);                     // 1,1,2,blank,3..10
      m.host.querySelectorAll('.pk-page')[4].querySelector('[title="Remove this page"]').click(); await t.sleep(10); // remove 3
      m.host.querySelectorAll('.pk-page')[0].querySelector('[title="Turn right"]').click(); await t.sleep(10);
      const added = await sp._tools.addFile(c, t.files['pages-10.pdf']);
      const dl = await m.run(0), ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      const want = '1,1,2,0,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10';
      out.push({ name: 'UI: duplicate, blank page, remove, turn and another PDF all reach the download', ok: !!ru && added === 10 && ru.count === 21 && marks(ru) === want && ru.frames[0].rot === 90 && ru.frames[1].rot === 0 && dl[0].name === 'pages-10-organized.pdf', info: ru ? marks(ru) + ' / rot0 ' + ru.frames[0].rot : 'none' });
      sp._tools.reset(c);
      out.push({ name: 'Start over brings back the 10 pages in order', ok: g.pages.length === 10 && g.pages.map((p) => p.n).join() === '1,2,3,4,5,6,7,8,9,10', info: g.pages.map((p) => p.n).join() });
      m.done();
      return out;
    },
  });
})(window.PW);
