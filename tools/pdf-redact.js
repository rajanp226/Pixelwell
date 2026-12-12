/* Redact PDF: drag boxes over a page, or find words and box every match, then download. Each page with a box
 * is drawn as a picture with the boxes painted in, so the text, pictures and links under a box are gone for good,
 * not just hidden. Pages without boxes stay as they are (or, if chosen, every page becomes a picture).
 * Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Boxes of one page are kept as fractions (0..1) of the page as shown, so they fit any preview size. */
  const toFrac = (r, W, H) => ({ x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H });
  const fromFrac = (r, W, H) => ({ x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H });

  /** Find text on every page. Returns { index: [boxes as fractions] } */
  async function findText(vdoc, query, o) {
    o = o || {};
    const q = String(query || '').trim(), out = {};
    if (!q) return out;
    const norm = (s) => (o.matchCase ? s : s.toLocaleLowerCase());
    const needle = norm(q);
    for (let n = 1; n <= vdoc.numPages; n++) {
      const page = await vdoc.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
      for (const it of tc.items) {
        const str = it.str || '';
        if (!str || str.length < needle.length) continue;
        const hay = norm(str);
        let k = hay.indexOf(needle);
        while (k >= 0) {
          const [a, b, c, d, e, f] = it.transform, la = Math.hypot(a, b) || 1, lc = Math.hypot(c, d) || 1;
          const w = it.width || la * str.length * 0.5, hgt = it.height || lc;
          const s0 = k / str.length, s1 = (k + needle.length) / str.length, ux = a / la, uy = b / la, vx = c / lc, vy = d / lc;
          const pts = [];
          for (const s of [s0, s1]) for (const t of [-0.28, 1.0]) {
            const x = e + ux * w * s + vx * hgt * t, y = f + uy * w * s + vy * hgt * t;
            pts.push(vp.convertToViewportPoint(x, y));
          }
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), pad = 1.5;
          const x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad);
          const x1 = Math.min(vp.width, Math.max(...xs) + pad), y1 = Math.min(vp.height, Math.max(...ys) + pad);
          (out[n - 1] = out[n - 1] || []).push(toFrac({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, vp.width, vp.height));
          k = hay.indexOf(needle, k + needle.length);
        }
      }
    }
    return out;
  }

  /** Draw page n (1-based) at dpi with the boxes painted in. Returns { canvas, width, height } (points). */
  async function paintPage(K, vdoc, n, boxes, o) {
    const kit = await K.view(), page = await vdoc.getPage(n), vp = page.getViewport({ scale: 1 });
    const c = await kit.renderPage(page, { scale: PW.clamp(+o.dpi || 200, 72, 400) / 72, background: '#ffffff', annotations: true });
    const x = PW.ctx2d(c);
    x.fillStyle = o.color === 'white' ? '#ffffff' : '#000000';
    (boxes || []).forEach((b) => { const r = fromFrac(b, c.width, c.height); x.fillRect(Math.floor(r.x), Math.floor(r.y), Math.ceil(r.w) + 1, Math.ceil(r.h) + 1); });
    return { canvas: c, width: vp.width, height: vp.height };
  }

  /** Build the redacted PDF. boxes: { index: [fractions] } */
  async function redact(K, src, vdoc, boxes, o, onProgress) {
    const L = await K.lib(), out = await L.PDFDocument.create(), n = src.getPageCount();
    const marked = (i) => !!(boxes[i] && boxes[i].length);
    const todo = Array.from({ length: n }, (_, i) => i).filter((i) => o.allPages || marked(i));
    const keep = Array.from({ length: n }, (_, i) => i).filter((i) => !todo.includes(i));
    const copied = keep.length ? await out.copyPages(src, keep) : [];
    let done = 0;
    for (let i = 0; i < n; i++) {
      if (!todo.includes(i)) { out.addPage(copied[keep.indexOf(i)]); continue; }
      const p = await paintPage(K, vdoc, i + 1, boxes[i], o);
      const jpg = new Uint8Array(await (await PW.encode(p.canvas, 'jpeg', { quality: 0.9, background: '#ffffff' })).arrayBuffer());
      const img = await out.embedJpg(jpg), page = out.addPage([p.width, p.height]);
      page.drawImage(img, { x: 0, y: 0, width: p.width, height: p.height });
      done++;
      if (onProgress) { onProgress(done / todo.length); await PW.nextFrame(); }
    }
    if (o.clearInfo) { out.setTitle(''); out.setAuthor(''); out.setSubject(''); out.setKeywords([]); out.setCreator('Pocketnimbus'); out.setProducer('Pocketnimbus'); }
    else K.copyInfo(src, out);
    return { doc: out, pictures: todo.length };
  }

  function spec(K) {
    const st = { boxes: {}, cur: 0, R: null, stage: null, ctx: null };
    const count = () => Object.values(st.boxes).reduce((s, l) => s + l.length, 0);
    const pagesMarked = () => Object.values(st.boxes).filter((l) => l.length).length;
    const repaint = () => { if (!st.ctx) return; st.ctx.refresh(); if (st.ctx.grid) st.ctx.grid.render(); };
    const syncFromRegions = (list) => {
      const c = st.stage && st.stage.current();
      if (!c) return;
      st.boxes[st.cur] = list.map((r) => toFrac(r, c.width, c.height));
      repaint();
    };
    const showBoxes = () => {
      if (!st.R || !st.stage || !st.stage.current()) return;
      const c = st.stage.current();
      st.R.list.length = 0;
      (st.boxes[st.cur] || []).forEach((b) => st.R.list.push(fromFrac(b, c.width, c.height)));
      st.R.selected = -1; st.R.paint();
    };
    st.find = async (query, o) => {
      if (!st.ctx || !st.ctx.vdoc) return 0;
      const found = await findText(st.ctx.vdoc, query, o);
      let n = 0;
      Object.keys(found).forEach((i) => { st.boxes[i] = (st.boxes[i] || []).concat(found[i]); n += found[i].length; });
      showBoxes(); repaint();
      return n;
    };
    st.clearPage = () => { st.boxes[st.cur] = []; showBoxes(); repaint(); };
    st.clearAll = () => { st.boxes = {}; showBoxes(); repaint(); };

    return {
      st,
      id: 'pdf-redact', title: 'Drop a PDF to redact', icon: 'eye-off',
      hint: 'Drag boxes over what should go, or find words to black out. Everything stays on your device.',
      grid: { select: false },
      defaults: { find: '', matchCase: false, color: 'black', dpi: 200, allPages: false, clearInfo: true },
      controls: [
        { type: 'section', label: 'Find words' },
        { type: 'text', key: 'find', label: 'Text to black out', placeholder: 'A name, number or word', maxlength: 200 },
        { type: 'toggle', key: 'matchCase', label: 'Match capitals' },
        { type: 'button', label: 'Box every match', onClick: async (o) => {
          const n = await st.find(o.find, o);
          PW.toast(String(o.find || '').trim() ? (n ? 'Boxed ' + (n === 1 ? '1 match' : n + ' matches') + '. Check each page before you download.' : 'No matches found. Text inside scanned pictures can’t be searched.') : 'Type the text to find first.', n ? 'ok' : 'error');
        } },
        { type: 'note', text: 'Or drag on the page to draw a box. Drag a box to move it.' },
        { type: 'section', label: 'Boxes' },
        { type: 'button', label: 'Clear boxes on this page', onClick: () => st.clearPage() },
        { type: 'button', label: 'Clear all boxes', onClick: () => st.clearAll() },
        { type: 'seg', key: 'color', label: 'Box colour', options: [['black', 'Black'], ['white', 'White']] },
        { type: 'section', label: 'Output' },
        { type: 'seg', key: 'dpi', label: 'Picture quality', options: [[150, 'Standard'], [200, 'High'], [300, 'Best']] },
        { type: 'toggle', key: 'allPages', label: 'Turn every page into a picture' },
        { type: 'toggle', key: 'clearInfo', label: 'Clear title, author and other details' },
      ],
      badge: (c, p) => { const l = st.boxes[p.index]; return l && l.length ? String(l.length) : ''; },
      gridTitle: (c) => 'Pages · ' + c.numPages + ' · click one to edit it',
      onLoad(c) {
        st.ctx = c; st.boxes = {}; st.cur = 0;
        const main = c.grid.el.closest('.ws-main');
        st.stage = main && main.querySelector('.stage');
        if (st.stage && !st.R) st.R = PW.ui.regions(st.stage, { onChange: syncFromRegions });
      },
      async preview(c, index) {
        st.ctx = c; st.cur = index;
        const canvas = await K.thumb(c.vdoc, index + 1, 1100);
        setTimeout(showBoxes, 0);
        return canvas;
      },
      summary(c) {
        const n = count(), m = pagesMarked();
        if (!n) return c.o.allPages ? 'No boxes yet. Every page will still become a picture.' : 'No boxes yet. Draw a box or find words.';
        return (n === 1 ? '1 box' : n + ' boxes') + ' on ' + K.plural(m, 'page') + '. ' + (c.o.allPages ? 'Every page' : (m === 1 ? 'That page' : 'Those pages')) + ' will become ' + (c.o.allPages || m > 1 ? 'pictures' : 'a picture') + ', so the covered parts are gone for good.';
      },
      actions: [{
        label: 'Download redacted PDF', icon: 'download', primary: true,
        enabled: () => count() > 0 || (st.ctx && st.ctx.o.allPages),
        async run(c) {
          const r = await redact(K, c.doc, c.vdoc, st.boxes, c.o, (p) => c.progress.set(0.05 + p * 0.85, 'Drawing pages'));
          return { blob: await K.save(r.doc), name: K.fileName(c.src.name.replace(/\.pdf$/i, ''), '-redacted'), note: K.plural(r.pictures, 'page') + ' redacted' };
        },
      }],
    };
  }

  PW.define('pdf-redact', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => { const s = spec(PW.pdfKit), api = PW.pdfKit.tool(s).mount(root); api.marks = s.st; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    findText, paintPage, redact,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const file = t.files['pages-10.pdf'];
      const m = await K.mountForTest(t, this, [file]);
      const api = m.api, st = api.marks;
      await t.sleep(400);

      const n = await st.find('line is here', api.opts);
      const pagesHit = Object.keys(st.boxes).filter((k) => st.boxes[k].length).length;
      const allIn = Object.values(st.boxes).every((l) => l.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= 1.001 && b.y + b.h <= 1.001 && b.w > 0 && b.h > 0));
      out.push({ name: 'find boxes a phrase on every page, inside the page', ok: n >= 10 && pagesHit === 10 && allIn, info: n + ' matches on ' + pagesHit + ' pages' });

      const before = await K.inspect(file);
      const dl = await m.run(0), r = dl[0] ? await K.inspect(dl[0].blob) : null;
      const gone = r && r.texts.every((tx) => !/line is here/.test(tx) && !/\S/.test(tx));
      const sizes = r && r.frames.every((f, i) => Math.abs(f.vw - before.frames[i].vw) < 1 && Math.abs(f.vh - before.frames[i].vh) < 1 && f.rot === 0);
      out.push({ name: 'boxed pages become pictures: no text left, same shape (turned page too)', ok: !!r && r.count === 10 && gone && sizes && /-redacted\.pdf$/.test(dl[0].name), info: r ? r.count + ' pages, text left: ' + r.texts.filter((x) => /\S/.test(x)).length : 'none' });

      // Only page 2 boxed: other pages keep their text
      st.clearAll();
      st.boxes[1] = [{ x: 0.1, y: 0.1, w: 0.5, h: 0.2 }];
      api.refresh();
      const dl2 = await m.run(0), r2 = dl2[0] ? await K.inspect(dl2[0].blob) : null;
      out.push({ name: 'only boxed pages change; the rest keep their text', ok: !!r2 && r2.count === 10 && !/\S/.test(r2.texts[1]) && /line is here/.test(r2.texts[0]) && /line is here/.test(r2.texts[9]), info: r2 ? r2.texts.map((x) => (/\S/.test(x) ? 'T' : '-')).join('') : 'none' });

      // The painted box is solid
      const p = await paintPage(K, await K.openView(before.bytes), 2, [{ x: 0.2, y: 0.3, w: 0.4, h: 0.2 }], { dpi: 72, color: 'black' });
      const px = PW.ctx2d(p.canvas).getImageData(Math.round(p.canvas.width * 0.4), Math.round(p.canvas.height * 0.4), 1, 1).data;
      const pw = PW.ctx2d(p.canvas).getImageData(Math.round(p.canvas.width * 0.05), Math.round(p.canvas.height * 0.95), 1, 1).data;
      out.push({ name: 'the box is painted solid black over the page', ok: px[0] < 10 && px[1] < 10 && px[2] < 10 && pw[0] > 200, info: Array.from(px).join(',') + ' / ' + Array.from(pw).join(',') });

      const titleKept = r2 && r2.doc.getTitle();
      out.push({ name: 'details like the title are cleared by default', ok: !titleKept || titleKept === '', info: 'title: ' + JSON.stringify(titleKept || '') });
      m.done();
      return out;
    },
  });
})(window.PW);
