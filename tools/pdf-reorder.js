/* Reorder PDF Pages: drag thumbnails into a new order (or use the arrows on each page), reverse the order,
 * put odd pages before even ones, or type the order you want, like "3, 1, 2, 4-10".
 * Pages are moved, not copied, so bookmarks, links and form fields keep working. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const KIT = 'tools/_pdf-kit.js';

  /** Put the pages (0-based) in the given order. order must use every page once. Returns a Blob. */
  async function reorder(bytes, order) {
    const K = PW.pdfKit;
    const doc = await K.load(bytes), n = doc.getPageCount();
    const seen = new Set(order);
    if (order.length !== n || seen.size !== n || order.some((i) => i < 0 || i >= n)) throw new Error('The new order must use every page once.');
    const pages = doc.getPages();
    for (let i = n - 1; i >= 0; i--) doc.removePage(i);
    order.forEach((i) => doc.addPage(pages[i]));
    return K.save(doc);
  }

  /** "3, 1, 2, 4-10" -> 0-based order using every page once. Pages left out are added at the end in their old order. */
  async function parseOrder(text, n) {
    const K = PW.pdfKit, out = [], seen = new Set(), bad = [];
    for (const part of String(text || '').split(/[,;\s]+/).filter(Boolean)) {
      const r = await K.parseRange(part, n);
      if (r.bad.length || !r.pages.length) { bad.push(part); continue; }
      let list = r.pages;
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m && +m[1] > +m[2]) list = list.slice().reverse();      // "8-5" counts down
      list.forEach((p) => { if (!seen.has(p)) { seen.add(p); out.push(p - 1); } });
    }
    for (let i = 0; i < n; i++) if (!seen.has(i + 1)) out.push(i);
    return { order: out, bad };
  }

  function spec(K) {
    return {
      id: 'pdf-reorder', title: 'Drop a PDF to reorder', icon: 'arrow-down-up',
      hint: 'Drag pages into the order you want, then download.',
      grid: {
        select: false, reorder: true,
        tools: (ctx, grid) => {
          const tb = (label, icon, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { if (grid.pages.length) { fn(); grid.changed(); } } }, PW.icon(icon, 15), label);
          return h('div', { class: 'pk-tools' },
            tb('Reverse', 'arrow-down-up', () => grid.pages.reverse()),
            tb('Odd, then even', 'shuffle', () => { const odd = grid.pages.filter((p) => p.index % 2 === 0), even = grid.pages.filter((p) => p.index % 2 === 1); grid.pages.splice(0, grid.pages.length, ...odd, ...even); }),
            tb('Original order', 'undo-2', () => grid.pages.sort((a, b) => a.index - b.index)));
        },
      },
      defaults: { order: '' },
      controls: [
        { type: 'section', label: 'Type an order' },
        { type: 'text', key: 'order', label: 'New order', placeholder: 'For example 3, 1, 2, 4-10' },
        { type: 'note', text: 'Pages you leave out go at the end. "8-5" counts down.' },
        { type: 'button', label: 'Use this order', icon: 'check', style: 'btn-soft', onClick: () => {} },
        { type: 'note', text: 'Or drag the pages on the left. Each page also has arrows to move it one place.' },
      ],
      onLoad(ctx) {
        // wire the "Use this order" button to this workspace
        const btn = Array.from(ctx.grid.el.closest('.workspace').querySelectorAll('.ws-panel button')).find((b) => /Use this order/.test(b.textContent));
        if (btn && !btn._pk) {
          btn._pk = true;
          btn.addEventListener('click', async () => {
            const g = ctx.grid, n = g.pages.length, r = await parseOrder(ctx.o.order, n);
            if (r.bad.length) PW.toast('Skipped ' + r.bad.join(', ') + '. This PDF has ' + n + ' pages.', 'error');
            const byIndex = new Map(g.pages.map((p) => [p.index, p]));
            g.pages.splice(0, n, ...r.order.map((i) => byIndex.get(i)));
            g.changed();
          });
        }
      },
      gridTitle: (c) => 'Pages · ' + c.numPages,
      badge: (c, p, i) => (p.index !== i ? 'was ' + (p.index + 1) : null),
      summary(c) {
        const moved = c.pages.filter((p, i) => p.index !== i).length;
        return moved ? K.plural(moved, 'page') + ' moved. New order: ' + c.pages.map((p) => p.index + 1).join(', ').slice(0, 120) : 'Nothing moved yet. Drag a page to start.';
      },
      actions: [{
        label: () => 'Download reordered PDF', icon: 'download', primary: true,
        enabled: (c) => c.pages.some((p, i) => p.index !== i),
        async run(c) { return { blob: await reorder(c.src.bytes, c.pages.map((p) => p.index)), name: K.fileName(c.src.base, '-reordered') }; },
      }],
    };
  }

  PW.define('pdf-reorder', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    reorder, parseOrder,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const marks = (r) => r.texts.map((s) => +(s.match(/Marker P(\d+)/) || [])[1]).join();
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const r = await K.inspect(await reorder(bytes, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]));
      out.push({ name: 'reversed order, with each page keeping its size and turn', ok: r.count === 10 && marks(r) === '10,9,8,7,6,5,4,3,2,1' && r.frames[0].vw > r.frames[0].vh && r.frames[6].rot === 90, info: marks(r) });
      const p1 = await parseOrder('3, 1, 2', 10), p2 = await parseOrder('10-8, x', 10);
      out.push({ name: 'typed orders: left-out pages go last, ranges can count down', ok: p1.order.join() === '2,0,1,3,4,5,6,7,8,9' && p2.order.slice(0, 4).join() === '9,8,7,0' && p2.bad.join() === 'x', info: p1.order + ' / ' + p2.order });
      let refused = false;
      try { await reorder(bytes, [0, 0, 1, 2, 3, 4, 5, 6, 7, 8]); } catch (e) { refused = true; }
      out.push({ name: 'an order that repeats a page is refused', ok: refused });

      // the real UI: move page 1 later with its arrow, drag page 10 to the front, download
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const g = m.api.grid;
      m.host.querySelectorAll('.pk-page')[0].querySelector('[title="Move later"]').click(); await t.sleep(10);
      const figs = m.host.querySelectorAll('.pk-page');
      const ev = (type) => { const e = new t.window.Event(type, { bubbles: true, cancelable: true }); e.dataTransfer = { setData() {}, effectAllowed: '' }; return e; };
      figs[9].dispatchEvent(ev('dragstart')); figs[0].dispatchEvent(ev('dragover')); figs[0].dispatchEvent(ev('drop'));
      await t.sleep(10);
      const dl = await m.run(0);
      const ui = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: arrows and dragging move pages, the download follows', ok: !!ui && marks(ui) === '10,2,1,3,4,5,6,7,8,9' && dl[0].name === 'pages-10-reordered.pdf', info: ui ? marks(ui) : g.pages.map((p) => p.index + 1).join() });
      // typed order through the panel
      m.api.set('order', '5-1');
      Array.from(m.host.querySelectorAll('.ws-panel button')).find((b) => /Use this order/.test(b.textContent)).click();
      await t.sleep(30);
      out.push({ name: 'UI: typed order is applied to the pages', ok: g.pages.slice(0, 6).map((p) => p.index + 1).join() === '5,4,3,2,1,6', info: g.pages.map((p) => p.index + 1).join() });
      m.done();
      return out;
    },
  });
})(window.PW);
