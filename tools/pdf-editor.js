/* PDF Editor: write on a PDF. Click a page to add text, a typed signature, a tick or a cross, or drag
 * to cover something with a white box or mark it with a highlight. Every mark can be undone before
 * saving, and turned pages are handled. The result is a normal PDF with real text. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const DRAG = ['whiteout', 'highlight'];

  PW.addStyle('pdf-editor', `
    .ped-layer { position: absolute; inset: 0; cursor: crosshair; touch-action: none; }
    .ped-layer svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .ped-layer text { font-family: Helvetica, Arial, sans-serif; }
  `);

  /** Add the marks to a pdf-lib document. items: [{ page, kind, x, y, x2, y2 (0..1 of the page as shown, from top-left), text, size, colour, bold }] */
  async function apply(K, doc, items) {
    const L = await K.lib(), fonts = {};
    const font = async (k) => fonts[k] || (fonts[k] = await K.font(doc, k));
    for (const it of items) {
      const page = doc.getPage(it.page), f = K.frame(page), vx = it.x * f.vw, vy = (1 - it.y) * f.vh, col = await K.rgb(it.colour || '#000000');
      if (it.kind === 'text' || it.kind === 'signature') {
        const fn = it.kind === 'signature' ? 'TimesRomanBoldItalic' : it.bold ? 'HelveticaBold' : 'Helvetica';
        const fo = L.StandardFonts[fn] ? await doc.embedFont(L.StandardFonts[fn]) : await font('Helvetica');
        const lines = String(it.text || '').split('\n');
        for (let i = 0; i < lines.length; i++) await K.drawText(page, K.safeText(fo, lines[i]), { font: fo, size: it.size, color: col, cx: vx, cy: vy - i * it.size * 1.25, align: 0 });
      } else if (it.kind === 'check' || it.kind === 'cross') {
        const s = it.size, pts = it.kind === 'check' ? [[[-0.45, 0], [-0.1, -0.4]], [[-0.1, -0.4], [0.5, 0.45]]] : [[[-0.4, 0.4], [0.4, -0.4]], [[-0.4, -0.4], [0.4, 0.4]]];
        for (const [a, b] of pts) { const p1 = K.toPage(f, vx + a[0] * s, vy + a[1] * s), p2 = K.toPage(f, vx + b[0] * s, vy + b[1] * s); page.drawLine({ start: p1, end: p2, thickness: Math.max(1.2, s / 9), color: col }); }
      } else if (DRAG.includes(it.kind)) {
        const a = K.toPage(f, Math.min(it.x, it.x2) * f.vw, (1 - Math.min(it.y, it.y2)) * f.vh), b = K.toPage(f, Math.max(it.x, it.x2) * f.vw, (1 - Math.max(it.y, it.y2)) * f.vh);
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), hh = Math.abs(a.y - b.y);
        if (it.kind === 'whiteout') page.drawRectangle({ x, y, width: w, height: hh, color: L.rgb(1, 1, 1) });
        else page.drawRectangle({ x, y, width: w, height: hh, color: await K.rgb(it.colour || '#ffe066'), opacity: 0.4 });
      }
    }
    return doc;
  }

  function spec(K) {
    const st = { items: [], cur: 0, ctx: null };
    let svg = null, drag = null;
    const paint = () => {
      if (!svg || !st.ctx) return;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      const c = st.ctx, page = c.doc && c.doc.getPage(st.cur), f = page ? K.frame(page) : { vw: 600, vh: 800 };
      svg.setAttribute('viewBox', '0 0 ' + f.vw + ' ' + f.vh);
      const add = (tag, attrs, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; };
      st.items.concat(drag ? [drag] : []).filter((it) => it.page === st.cur).forEach((it) => {
        const x = it.x * f.vw, y = it.y * f.vh;
        if (it.kind === 'text' || it.kind === 'signature') String(it.text).split('\n').forEach((ln, i) => add('text', { x, y: y + it.size * 0.36 + i * it.size * 1.25, 'font-size': it.size, fill: it.colour, 'font-weight': it.bold ? 700 : 400, 'font-style': it.kind === 'signature' ? 'italic' : 'normal', 'font-family': it.kind === 'signature' ? 'Times New Roman, serif' : '' }, ln));
        else if (it.kind === 'check') add('path', { d: 'M' + (x - 0.45 * it.size) + ' ' + y + ' L' + (x - 0.1 * it.size) + ' ' + (y + 0.4 * it.size) + ' L' + (x + 0.5 * it.size) + ' ' + (y - 0.45 * it.size), stroke: it.colour, 'stroke-width': Math.max(1.2, it.size / 9), fill: 'none' });
        else if (it.kind === 'cross') add('path', { d: 'M' + (x - 0.4 * it.size) + ' ' + (y - 0.4 * it.size) + ' L' + (x + 0.4 * it.size) + ' ' + (y + 0.4 * it.size) + ' M' + (x - 0.4 * it.size) + ' ' + (y + 0.4 * it.size) + ' L' + (x + 0.4 * it.size) + ' ' + (y - 0.4 * it.size), stroke: it.colour, 'stroke-width': Math.max(1.2, it.size / 9), fill: 'none' });
        else add('rect', { x: Math.min(it.x, it.x2) * f.vw, y: Math.min(it.y, it.y2) * f.vh, width: Math.abs(it.x2 - it.x) * f.vw, height: Math.abs(it.y2 - it.y) * f.vh, fill: it.kind === 'whiteout' ? '#ffffff' : it.colour, 'fill-opacity': it.kind === 'whiteout' ? 1 : 0.4, stroke: it.kind === 'whiteout' ? '#adb5bd' : 'none', 'stroke-dasharray': '4 3' });
      });
    };
    const item = (o, x, y) => ({ page: st.cur, kind: o.mode, x, y, x2: x, y2: y, text: o.mode === 'signature' ? (o.signature || 'Your name') : (o.text || 'Text'), size: o.mode === 'check' || o.mode === 'cross' ? Math.max(12, o.size) : o.size, colour: o.mode === 'highlight' ? '#ffe066' : o.colour, bold: !!o.bold });
    st.add = (it) => { st.items.push(it); paint(); if (st.ctx) st.ctx.refresh(); };
    st.undo = () => { st.items.pop(); paint(); if (st.ctx) st.ctx.refresh(); };
    st.clearPage = () => { st.items = st.items.filter((i) => i.page !== st.cur); paint(); if (st.ctx) st.ctx.refresh(); };
    st.item = item;

    function layer(stage) {
      const el = h('div', { class: 'ped-layer', title: 'Click to add, or drag for a box' });
      svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('preserveAspectRatio', 'none'); el.appendChild(svg);
      const frac = (e) => { const c = stage.current(), p = stage.toImage(e); return { x: PW.clamp(p.x / c.width, 0, 1), y: PW.clamp(p.y / c.height, 0, 1) }; };
      el.addEventListener('pointerdown', (e) => {
        if (!stage.current() || !st.ctx) return;
        e.preventDefault();
        const p = frac(e), o = st.ctx.o;
        if (DRAG.includes(o.mode)) { el.setPointerCapture && el.setPointerCapture(e.pointerId); drag = item(o, p.x, p.y); paint(); }
        else st.add(item(o, p.x, p.y));
      });
      el.addEventListener('pointermove', (e) => { if (!drag) return; const p = frac(e); drag.x2 = p.x; drag.y2 = p.y; paint(); });
      const end = () => { if (!drag) return; const d = drag; drag = null; if (Math.abs(d.x2 - d.x) > 0.005 && Math.abs(d.y2 - d.y) > 0.005) st.add(d); else paint(); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      stage.overlay.appendChild(el);
    }

    return {
      st,
      id: 'pdf-editor', title: 'Drop a PDF to write on it', icon: 'pen-tool',
      hint: 'Add text, a signature, ticks and crosses, or cover things up. Click the page to place each one.',
      grid: { select: false },
      defaults: { mode: 'text', text: 'Text', signature: '', size: 14, colour: '#1f1c18', bold: false },
      controls: [
        { type: 'seg', key: 'mode', label: 'Add', options: [['text', 'Text'], ['signature', 'Signature'], ['check', 'Tick'], ['cross', 'Cross'], ['whiteout', 'White box'], ['highlight', 'Highlight']] },
        { type: 'note', text: 'Click the page to place it. For a white box or highlight, drag across the area.' },
        { type: 'textarea', key: 'text', label: 'Text', rows: 2, when: (o) => o.mode === 'text' },
        { type: 'text', key: 'signature', label: 'Your name', placeholder: 'Type your name', when: (o) => o.mode === 'signature' },
        { type: 'slider', key: 'size', label: 'Size', min: 6, max: 72, step: 1, unit: 'pt', when: (o) => !DRAG.includes(o.mode) },
        { type: 'toggle', key: 'bold', label: 'Bold', when: (o) => o.mode === 'text' },
        { type: 'color', key: 'colour', label: 'Colour', when: (o) => o.mode !== 'whiteout' && o.mode !== 'highlight' },
        { type: 'button', label: 'Undo last', icon: 'undo-2', onClick: () => st.undo() },
        { type: 'button', label: 'Clear this page', icon: 'eraser', onClick: () => st.clearPage() },
      ],
      gridTitle: (c) => 'Pages · ' + c.numPages + ' · click one to edit it',
      badge: (c, p, i) => { const n = st.items.filter((x) => x.page === i).length; return n ? n + ' added' : ''; },
      onLoad(c) {
        st.ctx = c; st.items = []; st.cur = 0;
        const main = c.grid.el.closest('.ws-main'), stage = main && main.querySelector('.stage');
        if (stage && stage.overlay && !stage.overlay.querySelector('.ped-layer')) layer(stage);
        paint();
      },
      preview: (c, index) => { st.ctx = c; st.cur = index; setTimeout(paint, 0); return K.thumb(c.vdoc, index + 1, 1400); },
      summary: () => (st.items.length ? K.plural(st.items.length, 'mark') + ' on ' + K.plural(new Set(st.items.map((i) => i.page)).size, 'page') + '.' : 'Nothing added yet. Click the page to start.'),
      actions: [{
        label: () => 'Download edited PDF', icon: 'download', primary: true,
        enabled: (c) => st.items.length > 0,
        async run(c) { const doc = await K.load(c.src.bytes); await apply(K, doc, st.items); return { blob: new Blob([await K.save(doc)], { type: 'application/pdf' }), name: K.fileName(c.src.base, '-edited', 'pdf'), note: K.plural(st.items.length, 'mark') }; },
      }],
    };
  }

  PW.define('pdf-editor', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => { const s = spec(PW.pdfKit); const api = PW.pdfKit.tool(s).mount(root); api.editor = s.st; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    apply,
    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const st = m.api.editor, o = { mode: 'text', text: 'Approved by Rajan\nSecond line', size: 16, colour: '#c00000', bold: true, signature: 'R. Patel' };
      st.cur = 0; st.add(st.item(o, 0.1, 0.1));
      st.add(st.item({ ...o, mode: 'signature' }, 0.5, 0.8));
      st.cur = 3; st.add(st.item({ ...o, mode: 'check', size: 20 }, 0.2, 0.2));
      const box = st.item({ ...o, mode: 'whiteout' }, 0.1, 0.5); box.x2 = 0.6; box.y2 = 0.6; st.add(box);
      st.undo(); st.add(box);
      out.push({ name: 'marks are kept per page and undo removes the last', ok: st.items.length === 4 && st.items.filter((i) => i.page === 3).length === 2, info: st.items.map((i) => i.page + ':' + i.kind).join(' ') });
      const dl = await m.run(0), bytes = dl[0] ? new Uint8Array(await dl[0].blob.arrayBuffer()) : null;
      const vdoc = bytes ? await K.openView(bytes) : null, t1 = vdoc ? (await (await vdoc.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ') : '';
      out.push({ name: 'the text and signature are real text on page 1', ok: !!dl[0] && dl[0].name === 'pages-10-edited.pdf' && /Approved by Rajan/.test(t1) && /Second line/.test(t1) && /R\. Patel/.test(t1), info: t1.slice(0, 120) });
      // the white box on turned page 4 covers the middle: render and look for white where the marker text was
      const c = await K.thumb(vdoc, 4, 600), x = PW.ctx2d(c), d = x.getImageData(Math.round(c.width * 0.15), Math.round(c.height * 0.52), Math.round(c.width * 0.4), Math.round(c.height * 0.06)).data;
      let white = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245) white++;
      const tick = x.getImageData(Math.round(c.width * 0.15), Math.round(c.height * 0.15), Math.round(c.width * 0.1), Math.round(c.height * 0.1)).data;
      let red = 0; for (let i = 0; i < tick.length; i += 4) if (tick[i] > 150 && tick[i + 1] < 90) red++;
      out.push({ name: 'on the turned page the white box and tick land where they were placed', ok: white / (d.length / 4) > 0.97 && red > 5, info: 'white ' + (white / (d.length / 4)).toFixed(3) + ' red ' + red });
      m.done();
      return out;
    },
  });
})(window.PW);
