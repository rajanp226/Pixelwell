/* Sign PDF: draw, type or upload a signature, then place it on the pages you pick: in a corner or wherever
 * you click on the preview, with an optional date under it. The signature is added as a picture with a
 * see-through background. Nothing leaves your device. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const SCRIPT_FONTS = {
    script: "'Segoe Script', 'Brush Script MT', 'Lucida Handwriting', 'Apple Chancery', cursive",
    italic: "'Georgia', 'Times New Roman', serif",
    plain: "'Helvetica Neue', 'Arial', sans-serif",
  };
  const SPOTS = { tl: [0, 1], tc: [0.5, 1], tr: [1, 1], ml: [0, 0.5], mc: [0.5, 0.5], mr: [1, 0.5], bl: [0, 0], bc: [0.5, 0], br: [1, 0] };

  PW.addStyle('pdf-sign', `
    .ps-card .ps-pad { display: block; width: 100%; max-width: 560px; aspect-ratio: 3 / 1; border: 1.5px dashed var(--line-strong, #c9c9c9); border-radius: 10px; background: #fff; touch-action: none; cursor: crosshair; }
    .ps-card .ps-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 8px; font-size: 12.5px; color: var(--muted); }
    .ps-card .ps-show { max-width: 260px; max-height: 90px; background: repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 0 0 / 14px 14px; border-radius: 6px; }
    .ps-card [hidden] { display: none !important; }
  `);

  /** Crop a canvas to where there is ink (alpha), with a small border. Returns a new canvas or null. */
  function trim(c) {
    const W = c.width, H = c.height, d = PW.ctx2d(c).getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03) + 2;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const out = PW.createCanvas(x1 - x0 + 1, y1 - y0 + 1);
    PW.ctx2d(out).drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  /** Strokes ([[{x,y}]] in 0..1 of a 3:1 pad) -> canvas with see-through background. */
  function drawStrokes(strokes, color, weight) {
    const W = 1200, H = 400, c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    x.strokeStyle = color || '#1a2a6c'; x.fillStyle = x.strokeStyle; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = (weight || 3) * 3;
    for (const s of strokes) {
      if (!s.length) continue;
      if (s.length === 1) { x.beginPath(); x.arc(s[0].x * W, s[0].y * H, x.lineWidth / 2, 0, Math.PI * 2); x.fill(); continue; }
      x.beginPath(); x.moveTo(s[0].x * W, s[0].y * H);
      for (let i = 1; i < s.length - 1; i++) { const mx = (s[i].x + s[i + 1].x) / 2, my = (s[i].y + s[i + 1].y) / 2; x.quadraticCurveTo(s[i].x * W, s[i].y * H, mx * W, my * H); }
      const e = s[s.length - 1]; x.lineTo(e.x * W, e.y * H); x.stroke();
    }
    return trim(c);
  }

  /** Typed name -> canvas. */
  function drawTyped(text, style, color) {
    const t = String(text || '').trim();
    if (!t) return null;
    const c = PW.createCanvas(1600, 360), x = PW.ctx2d(c);
    let size = 190;
    const font = () => (style === 'plain' ? '' : 'italic ') + size + 'px ' + (SCRIPT_FONTS[style] || SCRIPT_FONTS.script);
    x.font = font();
    while (size > 40 && x.measureText(t).width > 1500) { size -= 10; x.font = font(); }
    x.fillStyle = color || '#1a2a6c'; x.textBaseline = 'middle';
    x.fillText(t, 50, 185);
    return trim(c);
  }

  /** Uploaded picture -> canvas, with a white background made see-through if asked. */
  function fromPicture(img, removeWhite) {
    const max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
    const c = PW.createCanvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s))), x = PW.ctx2d(c);
    x.drawImage(img, 0, 0, c.width, c.height);
    if (removeWhite) {
      const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        if (lum > 225) d[i + 3] = 0; else if (lum > 170) d[i + 3] = Math.round(d[i + 3] * (225 - lum) / 55);
      }
      x.putImageData(id, 0, 0);
    }
    return trim(c) || c;
  }

  /** Place the signature on one page. o: { width (% of page width), margin (mm), spot, cx, cy (0..1 from top-left, for 'custom'), date, dateText } */
  async function placeOn(K, doc, page, img, aspect, o, font) {
    const L = await K.lib(), f = K.frame(page), m = (+o.margin || 0) * K.MM;
    const w = PW.clamp(+o.width || 30, 3, 100) / 100 * f.vw, hgt = w / aspect;
    const dateSize = o.date ? Math.max(6, Math.min(14, hgt * 0.22)) : 0, block = hgt + (o.date ? dateSize * 1.6 : 0);
    let cx, top;
    if (o.spot === 'custom') { cx = PW.clamp(+o.cx, 0, 1) * f.vw; top = f.vh - PW.clamp(+o.cy, 0, 1) * f.vh + block / 2; }
    else {
      const [ax, ay] = SPOTS[o.spot] || SPOTS.br;
      cx = m + w / 2 + ax * (f.vw - 2 * m - w);
      top = m + block + ay * (f.vh - 2 * m - block);
    }
    cx = PW.clamp(cx, w / 2, f.vw - w / 2); top = PW.clamp(top, block, f.vh);
    const vx = cx - w / 2, vy = top - hgt;
    const p = K.toPage(f, vx, vy);
    page.drawImage(img, { x: p.x, y: p.y, width: w, height: hgt, rotate: L.degrees(f.rot) });
    if (o.date && font) {
      const text = K.safeText(font, o.dateText || '');
      if (text) await K.drawText(page, text, { font, size: dateSize, color: L.rgb(0.25, 0.25, 0.25), cx, cy: vy - dateSize * 0.9, align: 0.5 });
    }
    return { vx, vy, w, h: hgt };
  }

  async function sign(K, src, canvas, indices, o) {
    const out = await K.subset(src, src.getPageIndices(), true);
    const png = new Uint8Array(await (await PW.encode(canvas, 'png')).arrayBuffer());
    const img = await out.embedPng(png), font = o.date ? await K.font(out, 'Helvetica') : null;
    const pages = out.getPages(), aspect = canvas.width / canvas.height;
    for (const i of indices) await placeOn(K, out, pages[i], img, aspect, o, font);
    return out;
  }

  const today = () => { try { return new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }); } catch (e) { return new Date().toISOString().slice(0, 10); } };

  function spec(K) {
    const st = { strokes: [], picture: null, sig: null, ctx: null, pad: null };
    const build = () => {
      const o = st.ctx ? st.ctx.o : null;
      if (!o) return null;
      if (o.mode === 'type') st.sig = drawTyped(o.typed, o.style, o.ink);
      else if (o.mode === 'upload') st.sig = st.picture ? fromPicture(st.picture, o.removeWhite) : null;
      else st.sig = st.strokes.length ? drawStrokes(st.strokes, o.ink, o.weight) : null;
      return st.sig;
    };
    st.build = build;
    let showEl, padWrap, typeNote, upWrap, upName, padCanvas;
    const paintPad = () => {
      if (!padCanvas) return;
      const r = padCanvas.getBoundingClientRect(), W = Math.max(300, Math.round((r.width || 600) * (window.devicePixelRatio || 1))), H = Math.round(W / 3);
      if (padCanvas.width !== W) { padCanvas.width = W; padCanvas.height = H; }
      const x = PW.ctx2d(padCanvas);
      x.clearRect(0, 0, W, H);
      x.strokeStyle = '#d0d0d0'; x.lineWidth = 1; x.beginPath(); x.moveTo(W * 0.06, H * 0.78); x.lineTo(W * 0.94, H * 0.78); x.stroke();
      const o = st.ctx ? st.ctx.o : {};
      x.strokeStyle = o.ink || '#1a2a6c'; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = (o.weight || 3) * W / 400;
      for (const s of st.strokes) { x.beginPath(); s.forEach((p, i) => (i ? x.lineTo(p.x * W, p.y * H) : x.moveTo(p.x * W, p.y * H))); if (s.length === 1) x.lineTo(s[0].x * W + 0.5, s[0].y * H); x.stroke(); }
    };
    const update = () => {
      const o = st.ctx ? st.ctx.o : {};
      if (padWrap) { padWrap.hidden = o.mode !== 'draw'; typeNote.hidden = o.mode !== 'type'; upWrap.hidden = o.mode !== 'upload'; }
      const s = build();
      if (showEl) { PW.clear(showEl); if (s) { s.classList && s.classList.add('ps-show'); showEl.appendChild(s); } else showEl.appendChild(h('span', null, o.mode === 'type' ? 'Type your name in the panel.' : o.mode === 'upload' ? 'Choose a picture of your signature.' : 'Sign in the box above.')); }
      if (st.ctx) st.ctx.refresh();
    };
    st.update = update;
    st.addStroke = (pts) => { st.strokes.push(pts); paintPad(); update(); st.repreview && st.repreview(); };
    st.clear = () => { st.strokes = []; paintPad(); update(); st.repreview && st.repreview(); };

    function card(c) {
      padCanvas = h('canvas', { class: 'ps-pad', 'aria-label': 'Draw your signature here' });
      let cur = null;
      const at = (e) => { const r = padCanvas.getBoundingClientRect(); return { x: PW.clamp((e.clientX - r.left) / (r.width || 1), 0, 1), y: PW.clamp((e.clientY - r.top) / (r.height || 1), 0, 1) }; };
      padCanvas.addEventListener('pointerdown', (e) => { e.preventDefault(); padCanvas.setPointerCapture(e.pointerId); cur = [at(e)]; st.strokes.push(cur); paintPad(); });
      padCanvas.addEventListener('pointermove', (e) => { if (!cur) return; cur.push(at(e)); paintPad(); });
      const end = () => { if (!cur) return; cur = null; update(); st.repreview && st.repreview(); };
      padCanvas.addEventListener('pointerup', end); padCanvas.addEventListener('pointercancel', end);
      padWrap = h('div', null, padCanvas, h('div', { class: 'ps-row' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { st.strokes.pop(); paintPad(); update(); st.repreview && st.repreview(); } }, PW.icon('undo-2', 14), 'Undo'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => st.clear() }, PW.icon('eraser', 14), 'Clear'),
        h('span', null, 'Sign with your mouse, finger or pen.')));
      typeNote = h('p', { class: 'ps-row', hidden: true }, 'Type your name in the panel on the right. The look depends on the fonts on this device.');
      const picker = h('input', { type: 'file', accept: 'image/*', hidden: true });
      upName = h('span', null, 'PNG with a see-through background works best.');
      picker.addEventListener('change', async () => {
        const f = picker.files[0]; picker.value = '';
        if (!f) return;
        try { st.picture = (await PW.readImage(f, { maxPixels: 12e6 })).canvas; upName.textContent = f.name; update(); st.repreview && st.repreview(); } catch (e) { PW.toast((f.name || 'That file') + ' could not be opened as a picture.', 'error'); }
      });
      upWrap = h('div', { class: 'ps-row', hidden: true }, h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('image-up', 15), 'Choose a picture'), picker, upName);
      showEl = h('div', { class: 'ps-row' });
      const el = h('div', { class: 'out-card ps-card' }, h('div', { class: 'pk-head' }, h('h3', null, 'Your signature')), padWrap, typeNote, upWrap,
        h('div', { class: 'ps-row' }, h('b', null, 'Will be placed:')), showEl);
      const host = c.grid.el.closest('.out-card').parentNode;
      host.insertBefore(el, host.firstChild);
      setTimeout(paintPad, 0);
      update();
    }

    return {
      st,
      id: 'pdf-sign', title: 'Drop a PDF to sign', icon: 'signature',
      hint: 'Draw, type or upload your signature and place it on the page. Everything stays on your device.',
      grid: { select: 'keep', selectDefault: false, rangeLabel: 'Pages to sign' },
      selWord: 'to sign',
      defaults: { mode: 'draw', typed: '', style: 'script', ink: '#1a2a6c', weight: 3, removeWhite: true, spot: 'br', cx: 0.75, cy: 0.85, width: 30, margin: 15, date: false },
      controls: [
        { type: 'seg', key: 'mode', label: 'Signature', options: [['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload']] },
        { type: 'text', key: 'typed', label: 'Your name', placeholder: 'Type your name', maxlength: 80 },
        { type: 'seg', key: 'style', label: 'Lettering', options: [['script', 'Script'], ['italic', 'Italic'], ['plain', 'Plain']] },
        { type: 'color', key: 'ink', label: 'Ink' },
        { type: 'slider', key: 'weight', label: 'Pen width', min: 1, max: 8, step: 0.5, reset: 3 },
        { type: 'toggle', key: 'removeWhite', label: 'Make a white background see-through' },
        { type: 'section', label: 'Placement' },
        { type: 'select', key: 'spot', label: 'Where', options: [['br', 'Bottom right'], ['bc', 'Bottom centre'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tc', 'Top centre'], ['tl', 'Top left'], ['mc', 'Middle'], ['custom', 'Where I click on the preview']] },
        { type: 'slider', key: 'width', label: 'Size', min: 5, max: 80, step: 1, unit: '% of page width', reset: 30 },
        { type: 'slider', key: 'margin', label: 'Distance from edge', min: 0, max: 50, step: 1, unit: ' mm', reset: 15 },
        { type: 'toggle', key: 'date', label: 'Add today’s date under it' },
        { type: 'note', text: 'Tick the pages to sign below. Click the preview to put the signature exactly there. A drawn signature is a picture, not a certified digital signature.' },
      ],
      badge: (c, p) => (p.sel ? 'sign' : ''),
      gridTitle: (c) => 'Pages · ' + c.numPages,
      onLoad(c) {
        st.ctx = c;
        const ws = c.grid.el.closest('.ws-main');
        if (!ws || !ws.querySelector('.ps-card')) card(c); else update();
        // the last page is the usual place to sign
        const last = c.grid.pages[c.grid.pages.length - 1];
        if (last && !c.grid.selected().length) { last.sel = true; c.grid.cur = c.grid.pages.length - 1; c.grid.changed(); }
        const main = c.grid.el.closest('.ws-main'), stage = main && main.querySelector('.stage');
        if (stage && stage.overlay && !stage.overlay.querySelector('.ps-click')) {
          const layer = h('div', { class: 'ps-click', style: { position: 'absolute', inset: '0', cursor: 'copy' }, title: 'Click to put the signature here' });
          layer.addEventListener('click', (e) => {
            const cv = stage.current(); if (!cv) return;
            const p = stage.toImage(e);
            Object.assign(st.ctx.o, { spot: 'custom', cx: PW.clamp(p.x / cv.width, 0, 1), cy: PW.clamp(p.y / cv.height, 0, 1) });
            st.panelRefresh && st.panelRefresh();
            st.repreview && st.repreview();
          });
          stage.overlay.appendChild(layer);
        }
      },
      async preview(c, index) {
        st.ctx = c;
        const s = build();
        return K.previewPage(c.doc, index, s ? async (d, page) => {
          const png = new Uint8Array(await (await PW.encode(s, 'png')).arrayBuffer());
          await placeOn(K, d, page, await d.embedPng(png), s.width / s.height, Object.assign({}, c.o, { dateText: today() }), c.o.date ? await K.font(d, 'Helvetica') : null);
        } : null, 1100);
      },
      summary(c) {
        if (!st.sig) return 'Make your signature first.';
        if (!c.selected.length) return 'Tick at least one page to sign.';
        return 'Signs ' + K.plural(c.selected.length, 'page') + '.';
      },
      actions: [{
        label: (c) => 'Download signed PDF', icon: 'download', primary: true,
        enabled: (c) => !!st.sig && c.selected.length > 0,
        async run(c) {
          const s = build();
          if (!s) return null;
          const indices = c.selected.map((i) => c.pages[i].index);
          c.progress.set(0.4, 'Placing your signature');
          const d = await sign(K, c.doc, s, indices, Object.assign({}, c.o, { dateText: today() }));
          return { blob: await K.save(d), name: K.fileName(c.src.name.replace(/\.pdf$/i, ''), '-signed'), note: K.plural(indices.length, 'page') + ' signed' };
        },
      }],
    };
  }

  PW.define('pdf-sign', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => {
        const s = spec(PW.pdfKit), api = PW.pdfKit.tool(s).mount(root);
        s.st.repreview = () => { api.refresh(); api.set('spot', api.opts.spot); };
        s.st.panelRefresh = () => api.set('spot', api.opts.spot);
        api.sig = s.st;
        return api;
      });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    trim, drawStrokes, drawTyped, fromPicture, placeOn, sign,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const file = t.files['pages-10.pdf'];

      const c = drawStrokes([[{ x: 0.2, y: 0.5 }, { x: 0.4, y: 0.3 }, { x: 0.6, y: 0.6 }, { x: 0.8, y: 0.4 }]], '#000080', 3);
      const corner = PW.ctx2d(c).getImageData(0, 0, 1, 1).data[3];
      out.push({ name: 'a drawn signature is trimmed and has a see-through background', ok: !!c && c.width > 600 && c.width < 800 && c.height < 160 && corner === 0, info: c ? c.width + 'x' + c.height + ' corner alpha ' + corner : 'none' });

      // A white picture with a dark mark: white becomes see-through
      const pic = PW.createCanvas(300, 120), px = PW.ctx2d(pic);
      px.fillStyle = '#ffffff'; px.fillRect(0, 0, 300, 120); px.fillStyle = '#111111'; px.fillRect(100, 50, 100, 20);
      const up = fromPicture(pic, true), ud = PW.ctx2d(up).getImageData(0, 0, up.width, up.height).data;
      out.push({ name: 'an uploaded picture loses its white background and is trimmed', ok: up.width < 130 && up.height < 40 && ud[3] === 0 && ud[((up.height >> 1) * up.width + (up.width >> 1)) * 4 + 3] === 255, info: up.width + 'x' + up.height });

      // Find the image placement matrices in each page's content
      const placements = async (blob) => {
        const doc = await L.PDFDocument.load(await blob.arrayBuffer());
        return doc.getPages().map((p) => {
          const cs = p.node.Contents(), arr = cs instanceof L.PDFArray ? cs.asArray().map((r) => p.doc.context.lookup(r)) : [cs];
          const text = arr.map((s) => new TextDecoder('latin1').decode(L.decodePDFRawStream(s).decode())).join('\n');
          const at = text.search(/\/[A-Za-z0-9-]+ Do/);
          if (at < 0) return null;
          const seg = text.slice(text.lastIndexOf('q', at), at), mats = [...seg.matchAll(/([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) cm/g)].map((x) => x.slice(1).map(Number));
          const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
          return mats.reduce((acc, mm) => mul(mm, acc), [1, 0, 0, 1, 0, 0]);
        });
      };

      const m = await K.mountForTest(t, this, [file]);
      const api = m.api;
      await t.sleep(300);
      api.sig.addStroke([{ x: 0.1, y: 0.6 }, { x: 0.3, y: 0.2 }, { x: 0.5, y: 0.7 }, { x: 0.9, y: 0.3 }]);
      const lastOnly = api.grid.selected().join();
      api.grid.pages.forEach((p, i) => { p.sel = i === 0 || i === 3; });
      api.grid.changed();
      Object.assign(api.opts, { spot: 'br', width: 30, margin: 10, date: false });
      const dl = await m.run(0), r = dl[0] ? await K.inspect(dl[0].blob) : null;
      const pl = dl[0] ? await placements(dl[0].blob) : [];
      const f0 = r && r.frames[0], w0 = f0 && f0.vw * 0.3, mm10 = 10 * K.MM;
      const p0 = pl[0], p3 = pl[3];
      const okP0 = p0 && Math.abs(p0[0] - w0) < 0.5 && Math.abs(p0[4] - (f0.x + f0.vw - mm10 - w0)) < 1 && Math.abs(p0[5] - (f0.y + mm10)) < 1;
      const okP3 = p3 && Math.abs(p3[0]) < 0.01 && Math.abs(Math.abs(p3[1]) - r.frames[3].vw * 0.3) < 0.5;
      out.push({ name: 'the last page is picked to start, and the signature lands bottom right on picked pages only', ok: lastOnly === '9' && !!r && r.count === 10 && okP0 && okP3 && pl.filter(Boolean).length === 2 && /-signed\.pdf$/.test(dl[0].name), info: 'start ' + lastOnly + ', p1 ' + JSON.stringify(p0 && p0.map((v) => Math.round(v))) + ', p4 ' + JSON.stringify(p3 && p3.map((v) => Math.round(v))) });

      // Text of the page is kept, date is added under the signature
      Object.assign(api.opts, { date: true, spot: 'custom', cx: 0.5, cy: 0.5 });
      api.grid.pages.forEach((p, i) => { p.sel = i === 1; }); api.grid.changed();
      const dl2 = await m.run(0), r2 = dl2[0] ? await K.inspect(dl2[0].blob) : null, pl2 = dl2[0] ? await placements(dl2[0].blob) : [];
      const f1 = r2 && r2.frames[1], mid = pl2[1] && pl2[1][4] + pl2[1][0] / 2;
      const yr = String(new Date().getFullYear());
      out.push({ name: 'click placement centres it, keeps the page text and adds the date', ok: !!r2 && Math.abs(mid - (f1.x + f1.vw / 2)) < 1 && r2.texts[1].includes(yr) && /line is here/.test(r2.texts[1]), info: r2 ? r2.texts[1].slice(-60) : 'none' });

      api.sig.clear();
      out.push({ name: 'download stays off until there is a signature', ok: api.shell.footer.querySelector('.btn-download').disabled === true, info: 'disabled: ' + api.shell.footer.querySelector('.btn-download').disabled });
      m.done();
      return out;
    },
  });
})(window.PW);
