/* Annotate PDF: add notes, highlights, boxes and arrows on pages by drawing on the preview. Marks are drawn
 * into the page, so they show in every PDF app and print as they look. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const COLORS = { yellow: '#ffd43b', red: '#e03131', blue: '#1c7ed6', green: '#2f9e44', black: '#212529' };

  PW.addStyle('pdf-annotate', `
    .pan-layer { position: absolute; inset: 0; cursor: crosshair; touch-action: none; }
    .pan-layer svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  `);

  /** Draw items on one page. Items use fractions (0..1) of the page as shown, from the top left. */
  async function drawItems(K, doc, page, items, cache) {
    const L = await K.lib(), f = K.frame(page);
    const font = cache.font || (cache.font = await doc.embedFont(L.StandardFonts.Helvetica));
    const P = (x, y) => K.toPage(f, x * f.vw, (1 - y) * f.vh); // fraction -> page space
    const rect = (x0, y0, x1, y1) => { const a = P(x0, y0), b = P(x1, y1); return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }; };
    const unit = Math.min(f.vw, f.vh) / 600; // line widths and text grow with the page
    for (const it of items) {
      const c = await K.rgb(COLORS[it.color] || it.color || '#e03131');
      const x0 = Math.min(it.x0, it.x1), x1 = Math.max(it.x0, it.x1), y0 = Math.min(it.y0, it.y1), y1 = Math.max(it.y0, it.y1);
      if (it.type === 'highlight') page.drawRectangle(Object.assign(rect(x0, y0, x1, y1), { color: c, opacity: 0.38 }));
      else if (it.type === 'box') page.drawRectangle(Object.assign(rect(x0, y0, x1, y1), { borderColor: c, borderWidth: 2.2 * unit }));
      else if (it.type === 'arrow') {
        const ax = it.x0 * f.vw, ay = it.y0 * f.vh, bx = it.x1 * f.vw, by = it.y1 * f.vh;
        const ang = Math.atan2(by - ay, bx - ax), len = 14 * unit, th = 2.4 * unit;
        const vis = (x, y) => K.toPage(f, x, f.vh - y);
        page.drawLine({ start: vis(ax, ay), end: vis(bx, by), thickness: th, color: c, lineCap: L.LineCapStyle ? L.LineCapStyle.Round : undefined });
        [-0.45, 0.45].forEach((d) => page.drawLine({ start: vis(bx, by), end: vis(bx - len * Math.cos(ang + d), by - len * Math.sin(ang + d)), thickness: th, color: c, lineCap: L.LineCapStyle ? L.LineCapStyle.Round : undefined }));
      } else if (it.type === 'text') {
        const size = Math.max(6, (+it.size || 12) * unit * 1.1), lh = size * 1.25, pad = size * 0.5;
        const maxW = f.vw * 0.42;
        const lines = [];
        String(it.text || '').split('\n').forEach((para) => {
          let line = '';
          K.safeText(font, para).split(' ').forEach((w) => {
            const t = line ? line + ' ' + w : w;
            if (font.widthOfTextAtSize(t, size) > maxW && line) { lines.push(line); line = w; } else line = t;
          });
          lines.push(line);
        });
        const w = Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size))) + 2 * pad, hgt = lines.length * lh + 2 * pad - (lh - size);
        let vx = it.x0 * f.vw, vtop = it.y0 * f.vh;
        vx = Math.min(Math.max(0, vx), f.vw - w); vtop = Math.min(Math.max(0, vtop), f.vh - hgt);
        if (it.note !== false) page.drawRectangle(Object.assign(rect(vx / f.vw, vtop / f.vh, (vx + w) / f.vw, (vtop + hgt) / f.vh), { color: await K.rgb('#fff3bf'), borderColor: await K.rgb('#f08c00'), borderWidth: 0.8 * unit }));
        for (let i = 0; i < lines.length; i++) {
          const cy = f.vh - (vtop + pad + i * lh + size * 0.5);
          await K.drawText(page, lines[i], { font, size, color: it.note === false ? c : await K.rgb('#212529'), cx: vx + pad, cy, align: 0 });
        }
      }
    }
  }

  async function annotate(K, src, marks) {
    const doc = await K.subset(src, src.getPageIndices(), true), cache = {};
    const pages = doc.getPages();
    for (const k of Object.keys(marks)) if (marks[k].length && pages[k]) await drawItems(K, doc, pages[k], marks[k], cache);
    return doc;
  }

  function spec(K) {
    const st = { marks: {}, cur: 0, ctx: null, stage: null, svg: null };
    const count = () => Object.values(st.marks).reduce((s, l) => s + l.length, 0);
    st.add = (index, item) => { (st.marks[index] = st.marks[index] || []).push(item); st.changed(); };
    st.changed = () => { if (st.ctx) { st.ctx.refresh(); st.ctx.grid.render(); } if (st.repreview) st.repreview(); };
    st.undo = () => { const l = st.marks[st.cur]; if (l && l.length) { l.pop(); st.changed(); } };
    st.clearPage = () => { st.marks[st.cur] = []; st.changed(); };
    st.clearAll = () => { st.marks = {}; st.changed(); };

    function layer(stage) {
      const el = h('div', { class: 'pan-layer', title: 'Draw on the page' });
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 1 1'); svg.setAttribute('preserveAspectRatio', 'none');
      el.appendChild(svg);
      let start = null, ghost = null;
      const frac = (e) => { const c = stage.current(), p = stage.toImage(e); return { x: PW.clamp(p.x / c.width, 0, 1), y: PW.clamp(p.y / c.height, 0, 1) }; };
      el.addEventListener('pointerdown', (e) => {
        if (!stage.current()) return;
        e.preventDefault(); el.setPointerCapture && el.setPointerCapture(e.pointerId);
        const o = st.ctx.o, p = frac(e);
        if (o.tool === 'text') {
          if (!String(o.text || '').trim()) { PW.toast('Type the note in the panel first, then click the page.'); return; }
          st.add(st.cur, { type: 'text', x0: p.x, y0: p.y, x1: p.x, y1: p.y, text: o.text, size: o.size, color: o.color, note: o.noteBox });
          return;
        }
        start = p;
        ghost = document.createElementNS(SVGNS, o.tool === 'arrow' ? 'line' : 'rect');
        ghost.setAttribute('fill', o.tool === 'highlight' ? COLORS[o.color] || '#ffd43b' : 'none');
        ghost.setAttribute('fill-opacity', '0.38');
        ghost.setAttribute('stroke', o.tool === 'highlight' ? 'none' : COLORS[o.color] || '#e03131');
        ghost.setAttribute('stroke-width', '2'); ghost.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(ghost);
      });
      el.addEventListener('pointermove', (e) => {
        if (!start || !ghost) return;
        const p = frac(e);
        if (ghost.tagName === 'line') { ghost.setAttribute('x1', start.x); ghost.setAttribute('y1', start.y); ghost.setAttribute('x2', p.x); ghost.setAttribute('y2', p.y); }
        else { ghost.setAttribute('x', Math.min(p.x, start.x)); ghost.setAttribute('y', Math.min(p.y, start.y)); ghost.setAttribute('width', Math.abs(p.x - start.x)); ghost.setAttribute('height', Math.abs(p.y - start.y)); }
      });
      const end = (e) => {
        if (!start) return;
        const p = frac(e), o = st.ctx.o, s = start;
        start = null; if (ghost) ghost.remove(); ghost = null;
        if (Math.abs(p.x - s.x) < 0.006 && Math.abs(p.y - s.y) < 0.006) return;
        st.add(st.cur, { type: o.tool, x0: s.x, y0: s.y, x1: p.x, y1: p.y, color: o.color });
      };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { start = null; if (ghost) ghost.remove(); ghost = null; });
      stage.overlay.appendChild(el);
    }

    return {
      st,
      id: 'pdf-annotate', title: 'Drop a PDF to annotate', icon: 'message-square-plus',
      hint: 'Add notes, highlights, boxes and arrows. Everything stays on your device.',
      grid: { select: false },
      defaults: { tool: 'highlight', color: 'yellow', text: '', size: 12, noteBox: true },
      controls: [
        { type: 'seg', key: 'tool', label: 'Tool', options: [['highlight', 'Highlight'], ['box', 'Box'], ['arrow', 'Arrow'], ['text', 'Note']] },
        { type: 'seg', key: 'color', label: 'Colour', options: [['yellow', 'Yellow'], ['red', 'Red'], ['blue', 'Blue'], ['green', 'Green'], ['black', 'Black']] },
        { type: 'textarea', key: 'text', label: 'Note text', placeholder: 'Type the note, then click the page', rows: 3, when: (o) => o.tool === 'text' },
        { type: 'slider', key: 'size', label: 'Note size', min: 8, max: 28, step: 1, unit: ' pt', reset: 12, when: (o) => o.tool === 'text' },
        { type: 'toggle', key: 'noteBox', label: 'Yellow note box', when: (o) => o.tool === 'text' },
        { type: 'note', text: 'Drag on the page to draw. For a note, type it above and click where it goes. Pick another page below.' },
        { type: 'button', label: 'Undo last on this page', icon: 'undo-2', onClick: () => st.undo() },
        { type: 'button', label: 'Clear this page', onClick: () => st.clearPage() },
        { type: 'button', label: 'Clear all pages', onClick: () => st.clearAll() },
      ],
      badge: (c, p) => { const l = st.marks[p.index]; return l && l.length ? String(l.length) : ''; },
      gridTitle: (c) => 'Pages · ' + c.numPages + ' · click one to annotate it',
      onLoad(c) {
        st.ctx = c; st.marks = {}; st.cur = 0;
        const main = c.grid.el.closest('.ws-main'), stage = main && main.querySelector('.stage');
        if (stage && stage.overlay && !stage.overlay.querySelector('.pan-layer')) layer(stage);
      },
      async preview(c, index) {
        st.ctx = c; st.cur = index;
        const items = st.marks[index] || [];
        return K.previewPage(c.doc, index, items.length ? (d, page) => drawItems(K, d, page, items, {}) : null, 1100);
      },
      summary: () => { const n = count(); return n ? (n === 1 ? '1 mark' : n + ' marks') + ' on ' + K.plural(Object.values(st.marks).filter((l) => l.length).length, 'page') + '.' : 'Nothing added yet. Draw on the page.'; },
      actions: [{
        label: 'Download annotated PDF', icon: 'download', primary: true,
        enabled: () => count() > 0,
        async run(c) {
          c.progress.set(0.4, 'Adding your marks');
          const d = await annotate(K, c.doc, st.marks);
          return { blob: await K.save(d), name: K.fileName(c.src.name.replace(/\.pdf$/i, ''), '-annotated'), note: count() === 1 ? '1 mark' : count() + ' marks' };
        },
      }],
    };
  }

  PW.define('pdf-annotate', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => {
        const s = spec(PW.pdfKit), api = PW.pdfKit.tool(s).mount(root);
        s.st.repreview = () => api.set('tool', api.opts.tool);
        api.marks = s.st;
        return api;
      });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    drawItems, annotate,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      const api = m.api, st = api.marks;
      await t.sleep(300);
      const btn = () => api.shell.footer.querySelector('.btn-download');
      const offEmpty = btn().disabled;
      st.add(0, { type: 'text', x0: 0.1, y0: 0.1, x1: 0.1, y1: 0.1, text: 'Check this figure', size: 12, color: 'red', note: true });
      st.add(0, { type: 'highlight', x0: 0.05, y0: 0.9, x1: 0.6, y1: 0.95, color: 'yellow' });
      st.add(0, { type: 'arrow', x0: 0.3, y0: 0.3, x1: 0.5, y1: 0.5, color: 'red' });
      st.add(3, { type: 'text', x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.5, text: 'Turned page note', size: 12, color: 'blue', note: false });
      st.add(5, { type: 'box', x0: 0.2, y0: 0.2, x1: 0.4, y1: 0.3, color: 'blue' });
      const dl = await m.run(0), r = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'download waits for a mark, then the notes are real text on their pages', ok: offEmpty && !!r && r.count === 10 && /Check this figure/.test(r.texts[0]) && /Turned page note/.test(r.texts[3].replace(/\s+/g, ' ')) && /-annotated\.pdf$/.test(dl[0].name), info: r ? r.texts[0].slice(0, 60) : 'none' });

      // Where the note landed on page 1: top left area of the page as shown
      const v = await K.openView(new Uint8Array(await dl[0].blob.arrayBuffer()));
      const page = await v.getPage(1), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
      const it = tc.items.find((x) => /Check this/.test(x.str));
      const pos = it ? vp.convertToViewportPoint(it.transform[4], it.transform[5]) : null;
      out.push({ name: 'the note sits where it was placed (top left)', ok: !!pos && pos[0] > vp.width * 0.09 && pos[0] < vp.width * 0.2 && pos[1] > vp.height * 0.09 && pos[1] < vp.height * 0.18, info: pos ? pos.map((x) => Math.round(x)).join(',') + ' of ' + Math.round(vp.width) + 'x' + Math.round(vp.height) : 'not found' });
      const p4 = await v.getPage(4), vp4 = p4.getViewport({ scale: 1 }), it4 = (await p4.getTextContent()).items.find((x) => /Turned page/.test(x.str));
      const pos4 = it4 ? vp4.convertToViewportPoint(it4.transform[4], it4.transform[5]) : null;
      const dir4 = it4 ? vp4.convertToViewportPoint(it4.transform[4] + it4.transform[0], it4.transform[5] + it4.transform[1]) : null;
      out.push({ name: 'on the turned page the note reads left to right at the click point', ok: !!pos4 && Math.abs(pos4[0] - vp4.width * 0.5) < vp4.width * 0.06 && dir4[0] > pos4[0] && Math.abs(dir4[1] - pos4[1]) < 1, info: pos4 ? pos4.map((x) => Math.round(x)).join(',') + ' dir ' + dir4.map((x) => Math.round(x)).join(',') : 'not found' });
      v.destroy();

      // Highlight is see-through, box is an outline
      const doc = await L.PDFDocument.load(await dl[0].blob.arrayBuffer());
      const content = (p) => { const cs = p.node.Contents(), arr = cs instanceof L.PDFArray ? cs.asArray().map((x) => doc.context.lookup(x)) : [cs]; return arr.map((s) => new TextDecoder('latin1').decode(L.decodePDFRawStream(s).decode())).join('\n'); };
      const c1 = content(doc.getPage(0)), c6 = content(doc.getPage(5));
      out.push({ name: 'the highlight uses transparency and the box is drawn as an outline', ok: /\/GS-?\w*\s+gs/.test(c1) && /\bre\b/.test(c6) && /\bS\b/.test(c6), info: (c1.match(/\/[\w-]+ gs/) || ['no gs'])[0] });
      m.done();
      return out;
    },
  });
})(window.PW);
