/* PDF Viewer: read a PDF in the browser. Pages scroll one after another and are drawn as they come into
 * view, with zoom, a page box, the PDF's own bookmarks, a text search and a button to save the page you are
 * on as a PNG. Password-protected files open after asking for the password. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-viewer', `
    .pv-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px; border-bottom: 1px solid var(--line); font-size: 13px; }
    .pv-bar input[type=number] { width: 58px; }
    .pv-bar .pv-grow { flex: 1; }
    .pv-scroll { height: 70vh; min-height: 420px; overflow: auto; background: var(--surface-2, #ece8e1); padding: 14px; border-radius: 0 0 14px 14px; }
    .pv-page { margin: 0 auto 14px; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.18); position: relative; }
    .pv-page canvas { width: 100%; height: 100%; display: block; }
    .pv-page .pv-no { position: absolute; right: 6px; bottom: 4px; font: 11px var(--mono, monospace); color: #999; }
    .pv-hits { display: grid; gap: 4px; max-height: 260px; overflow: auto; font-size: 12.5px; }
    .pv-hits button { text-align: left; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); cursor: pointer; }
    .pv-hits mark { background: #ffe066; color: inherit; }
    .pv-outline { font-size: 13px; display: grid; gap: 2px; max-height: 300px; overflow: auto; }
    .pv-outline button { text-align: left; background: none; border: 0; padding: 3px 4px; cursor: pointer; color: var(--ink); border-radius: 6px; }
    .pv-outline button:hover { background: var(--surface); }
  `);

  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

  /** Find text in page texts: [{ page, text }] -> [{ page, before, match, after }] (case-insensitive). */
  function search(pages, q, max) {
    const out = [], needle = String(q || '').trim().toLowerCase();
    if (!needle) return out;
    for (const p of pages) {
      const low = p.text.toLowerCase();
      let at = low.indexOf(needle);
      while (at >= 0 && out.length < (max || 200)) {
        out.push({ page: p.page, before: p.text.slice(Math.max(0, at - 30), at), match: p.text.slice(at, at + needle.length), after: p.text.slice(at + needle.length, at + needle.length + 40) });
        at = low.indexOf(needle, at + needle.length);
      }
    }
    return out;
  }

  /** Flatten a pdf.js outline into [{ title, depth, dest }]. */
  function flattenOutline(items, depth, out) {
    out = out || [];
    for (const it of items || []) { out.push({ title: it.title || '(untitled)', depth: depth || 0, dest: it.dest }); flattenOutline(it.items, (depth || 0) + 1, out); }
    return out;
  }

  function mountTool(root) {
    const K = PW.pdfKit;
    const o = Object.assign({ zoom: 'fit' }, PW.store.get('opts:pdf-viewer', {}));
    let vdoc = null, src = null, n = 0, cur = 1, gen = 0, sizes = [], texts = null;
    let scroller, pagesEl, pageInp, ofEl, zoomSel, findInp, hitsEl, outlineEl, info, io = null;
    const drawn = new Map();

    const fitScale = () => {
      const w = (scroller && scroller.clientWidth) || 800;
      const widest = Math.max(1, ...sizes.map((s) => s.w));
      return Math.max(0.25, Math.min(4, (w - 32) / widest));
    };
    const scale = () => (o.zoom === 'fit' ? fitScale() : +o.zoom);

    async function drawPage(k, el) {
      const my = gen, s = scale(), key = k + ':' + s.toFixed(3);
      if (el.dataset.key === key) return;
      el.dataset.key = key;
      const kit = await K.view(), page = await vdoc.getPage(k);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = await kit.renderPage(page, { scale: s * dpr, background: '#ffffff' });
      if (my !== gen || el.dataset.key !== key) return;
      const old = el.querySelector('canvas'); if (old) old.remove();
      el.insertBefore(c, el.firstChild);
      drawn.set(k, c);
    }

    function layout() {
      if (!vdoc) return;
      gen++;
      const s = scale();
      PW.clear(pagesEl); drawn.clear();
      if (io) { io.disconnect(); io = null; }
      if (typeof IntersectionObserver === 'function') {
        io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) drawPage(+e.target.dataset.n, e.target).catch(() => {}); }), { root: scroller, rootMargin: '600px 0px' });
      }
      sizes.forEach((sz, i) => {
        const el = h('div', { class: 'pv-page', 'data-n': String(i + 1), style: 'width:' + Math.round(sz.w * s) + 'px;height:' + Math.round(sz.h * s) + 'px' }, h('span', { class: 'pv-no' }, String(i + 1)));
        pagesEl.appendChild(el);
        if (io) io.observe(el);
      });
      if (!io) for (let k = 1; k <= Math.min(n, 3); k++) drawPage(k, pagesEl.children[k - 1]).catch(() => {});
      paint();
    }

    function go(k) {
      if (!vdoc) return;
      cur = PW.clamp(Math.round(+k) || 1, 1, n);
      const el = pagesEl.children[cur - 1];
      if (el) { scroller.scrollTop = el.offsetTop - pagesEl.offsetTop; if (!io) drawPage(cur, el).catch(() => {}); }
      paint();
    }
    function onScroll() {
      if (!vdoc) return;
      const top = scroller.scrollTop + scroller.clientHeight * 0.3;
      let k = 1;
      for (let i = 0; i < pagesEl.children.length; i++) { if (pagesEl.children[i].offsetTop - pagesEl.offsetTop <= top) k = i + 1; else break; }
      if (k !== cur) { cur = k; paint(); }
    }
    function setZoom(z) { o.zoom = z; PW.store.set('opts:pdf-viewer', o); const keep = cur; layout(); go(keep); }
    function step(dir) {
      const s = scale(), list = ZOOMS;
      const next = dir > 0 ? list.find((z) => z > s + 0.01) : list.slice().reverse().find((z) => z < s - 0.01);
      if (next) setZoom(String(next));
    }
    function paint() {
      if (pageInp) { pageInp.value = n ? cur : ''; pageInp.max = n; }
      if (ofEl) ofEl.textContent = n ? 'of ' + n : '';
      if (zoomSel) zoomSel.value = o.zoom;
      if (info) info.textContent = n ? 'Page ' + cur + ' of ' + n + ' · ' + Math.round(scale() * 100) + '%' + (src ? ' · ' + PW.formatBytes(src.size) : '') : '';
    }

    async function allText() {
      if (texts) return texts;
      const out = [];
      for (let k = 1; k <= n; k++) {
        const tc = await (await vdoc.getPage(k)).getTextContent();
        out.push({ page: k, text: tc.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join('').replace(/\s+/g, ' ') });
      }
      return (texts = out);
    }
    async function find(q) {
      if (!vdoc) return [];
      PW.clear(hitsEl).append(h('span', { class: 'muted' }, 'Searching…'));
      const hits = search(await allText(), q);
      PW.clear(hitsEl);
      if (!String(q || '').trim()) return hits;
      if (!hits.length) hitsEl.append(h('span', { class: 'muted' }, 'No matches. A scanned page has no text to search.'));
      hits.slice(0, 100).forEach((r) => hitsEl.appendChild(h('button', { type: 'button', onClick: () => go(r.page) }, h('b', null, 'Page ' + r.page + ': '), '…' + r.before, h('mark', null, r.match), r.after + '…')));
      if (hits.length > 100) hitsEl.append(h('span', { class: 'muted' }, 'Showing the first 100 of ' + hits.length + ' matches.'));
      return hits;
    }
    async function outline() {
      PW.clear(outlineEl);
      const items = flattenOutline(await vdoc.getOutline().catch(() => null));
      if (!items.length) { outlineEl.append(h('span', { class: 'muted' }, 'This PDF has no bookmarks.')); return items; }
      for (const it of items) {
        outlineEl.appendChild(h('button', { type: 'button', style: 'padding-left:' + (4 + it.depth * 14) + 'px', onClick: async () => {
          try {
            const d = typeof it.dest === 'string' ? await vdoc.getDestination(it.dest) : it.dest;
            if (d && d[0]) go((await vdoc.getPageIndex(d[0])) + 1);
          } catch (e) { PW.toast('That bookmark does not point to a page.', 'error'); }
        } }, it.title));
      }
      return items;
    }
    async function pagePng(k) {
      const kit = await K.view(), page = await vdoc.getPage(k || cur);
      const c = await kit.renderPage(page, { scale: 150 / 72, background: '#ffffff' });
      return { blob: await PW.encode(c, 'png'), name: K.fileName(src.base, '-page-' + K.pad(k || cur, n), 'png') };
    }

    const api = {
      opts: o,
      get count() { return n; }, get current() { return cur; }, get scale() { return scale(); }, get drawn() { return drawn; }, get pages() { return pagesEl; },
      go, setZoom, step, find, outline, pagePng, search,
      load: (f, s) => sh.load(f, s),
    };

    const sh = PW.shell(root, {
      mode: 'file', accept: '.pdf,application/pdf', stage: false, icon: 'book-open',
      title: 'Drop a PDF to read it', hint: 'Opens right here in your browser. Nothing is uploaded.',
      sample: { name: 'Sample PDF' },
      onReady(s) {
        const b = (icon, label, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: fn, 'aria-label': label, title: label }, PW.icon(icon, 16));
        pageInp = h('input', { type: 'number', min: '1', class: 'input', 'aria-label': 'Page number', onChange: () => go(pageInp.value) });
        ofEl = h('span', { class: 'muted' });
        zoomSel = h('select', { class: 'input', 'aria-label': 'Zoom', onChange: () => setZoom(zoomSel.value) },
          h('option', { value: 'fit' }, 'Fit width'), ...ZOOMS.map((z) => h('option', { value: String(z) }, Math.round(z * 100) + '%')));
        const saveBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: async () => { if (!vdoc) return; try { const r = await pagePng(); PW.download(r.blob, r.name); } catch (e) { PW.toast(e.message, 'error'); } } }, PW.icon('download', 16), ' Save page as PNG');
        const bar = h('div', { class: 'pv-bar' }, b('chevron-up', 'Previous page', () => go(cur - 1)), b('chevron-down', 'Next page', () => go(cur + 1)), pageInp, ofEl, h('span', { class: 'pv-grow' }),
          b('minus', 'Zoom out', () => step(-1)), zoomSel, b('plus', 'Zoom in', () => step(1)), saveBtn);
        pagesEl = h('div');
        scroller = h('div', { class: 'pv-scroll', tabindex: '0' }, pagesEl);
        scroller.addEventListener('scroll', PW.debounce ? PW.debounce(onScroll, 60) : onScroll);
        scroller.addEventListener('keydown', (e) => { if (e.key === 'PageDown' && e.ctrlKey) { go(cur + 1); e.preventDefault(); } if (e.key === 'PageUp' && e.ctrlKey) { go(cur - 1); e.preventDefault(); } });
        s.main.appendChild(h('div', { class: 'out-card', style: 'padding:0' }, bar, scroller));
        findInp = h('input', { type: 'search', class: 'input', placeholder: 'Find in the PDF', 'aria-label': 'Find text' });
        hitsEl = h('div', { class: 'pv-hits' });
        const form = h('form', { onSubmit: (e) => { e.preventDefault(); find(findInp.value).catch((err) => PW.toast(err.message, 'error')); } }, findInp);
        outlineEl = h('div', { class: 'pv-outline' });
        s.panelBody.append(h('div', { class: 'panel-section' }, h('span', null, 'Find')), form, hitsEl, h('div', { class: 'panel-section' }, h('span', null, 'Bookmarks')), outlineEl);
        info = h('div', { class: 'pk-result' });
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Reading')), info));
        let lastW = 0;
        window.addEventListener('resize', PW.debounce(() => { if (!root.isConnected || !vdoc || o.zoom !== 'fit') return; const w = scroller.clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; const keep = cur; layout(); go(keep); } }, 200));
      },
      async onLoad(files) {
        try {
          const r = await K.readFile(files[0]);
          if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } }
          vdoc = await K.openView(r.bytes, (wrong) => Promise.resolve(window.prompt(wrong ? 'That password did not work. Try again:' : 'This PDF has a password. Type it to open it:') || null));
          src = r; n = vdoc.numPages; cur = 1; texts = null; sizes = [];
          for (let k = 1; k <= n; k++) { const vp = (await vdoc.getPage(k)).getViewport({ scale: 1 }); sizes.push({ w: vp.width, h: vp.height }); }
          layout(); scroller.scrollTop = 0;
          PW.clear(hitsEl); findInp.value = '';
          await outline();
        } catch (e) { PW.toast(e.message || String(e), 'error'); if (sh.ws) sh.ws.reset.click(); }
      },
      onReset() { if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } } vdoc = null; src = null; n = 0; cur = 1; sizes = []; texts = null; if (pagesEl) PW.clear(pagesEl); if (io) io.disconnect(); paint(); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, smp) => {
      if (smp) { try { files = [await K.samplePdf(5, 'sample.pdf')]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };
    return api;
  }

  PW.define('pdf-viewer', {
    testFiles: ['pages-10.pdf'], mountWait: 1200,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountTool(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    search, flattenOutline,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const out = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const s = search([{ page: 1, text: 'Hello world, hello again' }, { page: 3, text: 'Nothing' }], 'HELLO');
      out.push({ name: 'search finds every match on every page, any case', ok: s.length === 2 && s[0].match === 'Hello' && s[1].before.endsWith('world, ') && search([{ page: 1, text: 'a' }], '  ').length === 0, info: JSON.stringify(s[1]) });
      const fo = flattenOutline([{ title: 'One', items: [{ title: 'One.a', items: [] }] }, { title: 'Two', items: [] }]);
      out.push({ name: 'bookmarks flatten with their depth', ok: fo.map((x) => x.title + x.depth).join() === 'One0,One.a1,Two0', info: fo.map((x) => x.title + x.depth).join() });

      const root = h('div'); document.body.appendChild(root);
      const inst = this.mount(root), api = await inst.ready;
      await api.load([t.files['pages-10.pdf']]);
      for (let k = 0; k < 40 && api.drawn.size < 1; k++) await sleep(100);
      const p4 = api.pages.children[3], p1 = api.pages.children[0];
      out.push({ name: '10 pages laid out, the turned page 4 is tall, first page drawn', ok: api.count === 10 && api.pages.children.length === 10 && parseFloat(p4.style.height) > parseFloat(p4.style.width) && api.drawn.has(1), info: api.count + ' pages, p4 ' + p4.style.width + '×' + p4.style.height });
      api.setZoom('2');
      out.push({ name: 'zoom 200% doubles the page boxes', ok: Math.abs(parseFloat(api.pages.children[0].style.width) - 595 * 2) < 3 && api.scale === 2, info: api.pages.children[0].style.width });
      api.step(-1);
      out.push({ name: 'zoom out steps down to 150%', ok: api.scale === 1.5, info: String(api.scale) });
      api.go(7);
      out.push({ name: 'jump to page 7', ok: api.current === 7, info: String(api.current) });
      const hits = await api.find('Marker P04');
      out.push({ name: 'finds text on the turned page', ok: hits.length === 1 && hits[0].page === 4, info: JSON.stringify(hits[0] || null) });
      const png = await api.pagePng(4), img = await PW.loadImageElement(png.blob);
      out.push({ name: 'saves page 4 as a tall PNG at 150 DPI', ok: png.name === 'pages-10-page-04.png' && img.height > img.width && img.width === 1240, info: png.name + ' ' + img.width + 'x' + img.height });
      root.remove();
      void p1;
      return out;
    },
  });
})(window.PW);
