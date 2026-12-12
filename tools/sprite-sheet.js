/* Sprite Sheet Generator: pack icons or frames into one image, with CSS and JSON.
 * Row, column, grid or packed (MaxRects) layouts, padding, uniform cells, trimming of transparent
 * edges, power-of-two sizes, 1x/2x density with an optional @2x media query, and a ZIP of it all. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------- shared multi-image shell (strip + panel + stage + export) ---------- */
  function multiShell(root, cfg) {
    const id = cfg.id;
    const saved = PW.store.get('opts:' + id, {});
    const opts = Object.assign({}, cfg.defaults);
    for (const k in saved) if (k in cfg.defaults && typeof saved[k] === typeof cfg.defaults[k]) opts[k] = saved[k];
    const ex = Object.assign({ format: cfg.format || 'png', quality: 90 }, PW.store.get('export:' + id, {}));
    const save = PW.debounce(() => {
      const o = {}; for (const k in cfg.defaults) o[k] = opts[k];
      PW.store.set('opts:' + id, o); PW.store.set('export:' + id, { format: ex.format, quality: ex.quality });
    }, 400);
    const api = { opts, ex, render: null, panel: null, bar: null, stage: null, last: null };
    let errBox, strip, token = 0;
    const sh = PW.shell(root, {
      multiple: true, title: cfg.title, hint: cfg.hint, icon: cfg.icon,
      onReady(s) {
        api.stage = s.stage;
        strip = PW.ui.fileStrip({ reorder: true,
          onAdd: (f) => s.load(f),
          onRemove: (i) => { s.items.splice(i, 1); if (!s.items.length) { s.ws.reset.click(); return; } changed(); },
          onReorder: (a, b) => { const [m] = s.items.splice(a, 1); s.items.splice(b, 0, m); changed(); } });
        s.main.insertBefore(strip, s.stage);
        s.main.insertBefore(h('p', { class: 'tiny ms-tip' }, cfg.tip || 'Drag the thumbnails to change the order.'), s.stage);
        api.panel = PW.ui.panel(cfg.controls, opts, (k) => { if (cfg.onOption) cfg.onOption(api, k); api.render(); save(); });
        s.panelBody.appendChild(api.panel);
        errBox = h('div'); s.panelBody.appendChild(errBox);
        api.bar = PW.ui.exportBar(Object.assign({ state: ex, formats: cfg.formats,
          getCanvas: async () => { try { return await cfg.output(s.items, opts, api); } catch (e) { PW.toast(e.message, 'error'); return null; } },
          filename: () => cfg.filename(s.items),
          onChange: () => { save(); if (cfg.onExport) cfg.onExport(api); } }, cfg.exportOpts || {}));
        s.footer.appendChild(api.bar);
        if (cfg.setup) cfg.setup(api);
      },
      async onLoad() { changed(); },
    });
    function changed() { strip.render(sh.items, -1); api.render(); }
    api.sh = sh;
    api.load = sh.load;
    api.items = () => sh.items;
    api.render = PW.rafThrottle(async () => {
      if (!sh.items.length || !api.stage) return;
      const my = ++token;
      api.stage.busy(true);
      try {
        const out = await cfg.preview(sh.items, opts, api);
        if (my !== token) return;
        api.last = out; PW.clear(errBox);
        api.stage.show(out);
        api.stage.caption(cfg.caption(sh.items, opts, out, api));
        api.bar.estimate();
        if (cfg.afterRender) cfg.afterRender(api, out);
      } catch (e) {
        PW.clear(errBox).appendChild(PW.ui.error(e.message || String(e)));
      } finally { api.stage.busy(false); }
    });
    return api;
  }

  /** Smaller copy of a source for fast previews (cached on the source). */
  function previewOf(src) {
    if (!src.__prev) {
      const f = PW.fit(src.width, src.height, 1600, 1600);
      src.__prev = f.scale < 1 ? PW.cloneCanvas(src.canvas, f.width, f.height) : src.canvas;
    }
    return src.__prev;
  }

  /* ---------- names ---------- */
  function slug(s) { return String(s).toLowerCase().replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'sprite'; }
  function uniqueNames(items) {
    const used = {};
    return items.map((s) => { let n = slug(s.name), k = n, i = 1; while (used[k]) k = n + '-' + (++i); used[k] = 1; return k; });
  }

  /* ---------- trimming ---------- */
  /** Bounding box of pixels with alpha > 0, or the full image if nothing is transparent. */
  function opaqueBox(src) {
    if (src.__box) return src.__box;
    const d = PW.getData(src.canvas).data, w = src.width, hh = src.height;
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    src.__box = x1 < 0 ? { x: 0, y: 0, w: 1, h: 1, empty: true } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    return src.__box;
  }

  /* ---------- packing ---------- */
  /** MaxRects with a bottom-left rule in a bin of fixed width and open height. rects: [{w,h,i}] -> [{x,y}] by i. */
  function maxRects(binW, rects) {
    let free = [{ x: 0, y: 0, w: binW, h: 1e9 }];
    const out = [];
    for (const r of rects) {
      let best = null, bs = Infinity, bx = Infinity;
      for (const f of free) {
        if (r.w > f.w || r.h > f.h) continue;
        const s = f.y + r.h;
        if (s < bs || (s === bs && f.x < bx)) { best = f; bs = s; bx = f.x; }
      }
      if (!best) return null;
      const n = { x: best.x, y: best.y, w: r.w, h: r.h };
      out[r.i] = { x: n.x, y: n.y };
      const nf = [];
      for (const f of free) {
        if (n.x >= f.x + f.w || n.x + n.w <= f.x || n.y >= f.y + f.h || n.y + n.h <= f.y) { nf.push(f); continue; }
        if (n.x > f.x) nf.push({ x: f.x, y: f.y, w: n.x - f.x, h: f.h });
        if (n.x + n.w < f.x + f.w) nf.push({ x: n.x + n.w, y: f.y, w: f.x + f.w - n.x - n.w, h: f.h });
        if (n.y > f.y) nf.push({ x: f.x, y: f.y, w: f.w, h: n.y - f.y });
        if (n.y + n.h < f.y + f.h) nf.push({ x: f.x, y: n.y + n.h, w: f.w, h: f.y + f.h - n.y - n.h });
      }
      const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
      free = nf.filter((a, i) => !nf.some((b, j) => j !== i && inside(a, b) && (j < i || !inside(b, a))));
    }
    return out;
  }
  const pow2 = (v) => { let p = 1; while (p < v) p *= 2; return p; };

  /** Try several bin widths and keep the smallest sheet. sizes: [{w,h}] (padding included). */
  function pack(sizes, wantPow2) {
    const maxW = Math.max(...sizes.map((s) => s.w)), sumW = sizes.reduce((a, s) => a + s.w, 0);
    const area = sizes.reduce((a, s) => a + s.w * s.h, 0);
    const order = sizes.map((s, i) => ({ w: s.w, h: s.h, i })).sort((a, b) => b.h - a.h || b.w - a.w);
    const widths = new Set([maxW, sumW]);
    [0.75, 0.9, 1, 1.1, 1.25, 1.5, 2, 3].forEach((f) => widths.add(Math.max(maxW, Math.ceil(Math.sqrt(area) * f))));
    if (wantPow2) for (let p = pow2(maxW); p <= pow2(sumW); p *= 2) widths.add(p);
    let best = null;
    widths.forEach((bw) => {
      if (bw > sumW && bw !== maxW) return;
      const pos = maxRects(bw, order);
      if (!pos) return;
      let W = 0, H = 0;
      sizes.forEach((s, i) => { W = Math.max(W, pos[i].x + s.w); H = Math.max(H, pos[i].y + s.h); });
      const aw = wantPow2 ? pow2(W) : W, ah = wantPow2 ? pow2(H) : H, a = aw * ah, sq = Math.max(aw, ah);
      if (!best || a < best.a || (a === best.a && sq < best.sq)) best = { a, sq, pos, W, H };
    });
    return best;
  }

  /* ---------- build ---------- */
  /** Everything about the sheet: frames, sheet size and the canvas. */
  function build(items, o) {
    const names = uniqueNames(items);
    const even = o.density === 2 && o.retina;          // the 1x sheet must be an exact half
    const ev = (v) => (even ? v + (v % 2) : v);
    let p = Math.max(0, Math.round(+o.padding || 0)); p = ev(p);
    let boxes = items.map((s) => (o.trim ? opaqueBox(s) : { x: 0, y: 0, w: s.width, h: s.height }));
    if (o.trim && o.uniform) {
      // One shared trim box keeps animation frames lined up.
      const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
      boxes = items.map((s) => { const x = Math.min(x0, s.width - 1), y = Math.min(y0, s.height - 1); return { x, y, w: Math.max(1, Math.min(x1, s.width) - x), h: Math.max(1, Math.min(y1, s.height) - y) }; });
    }
    const cellW = o.uniform ? ev(Math.max(...boxes.map((b) => b.w))) : 0, cellH = o.uniform ? ev(Math.max(...boxes.map((b) => b.h))) : 0;
    const cells = boxes.map((b) => (o.uniform ? { w: cellW, h: cellH } : { w: ev(b.w), h: ev(b.h) }));
    const n = items.length;
    let pos = [];
    if (o.layout === 'row' || o.layout === 'column') {
      let a = 0;
      cells.forEach((c) => { pos.push(o.layout === 'row' ? { x: a, y: 0 } : { x: 0, y: a }); a += (o.layout === 'row' ? c.w : c.h) + p; });
    } else if (o.layout === 'grid') {
      const cols = Math.max(1, Math.min(n, Math.round(+o.columns) || 4)), rows = Math.ceil(n / cols);
      const cw = new Array(cols).fill(0), rh = new Array(rows).fill(0);
      cells.forEach((c, i) => { cw[i % cols] = Math.max(cw[i % cols], c.w); rh[Math.floor(i / cols)] = Math.max(rh[Math.floor(i / cols)], c.h); });
      const cx = [], ry = []; let a = 0; cw.forEach((w) => { cx.push(a); a += w + p; }); a = 0; rh.forEach((hh) => { ry.push(a); a += hh + p; });
      pos = cells.map((c, i) => ({ x: cx[i % cols], y: ry[Math.floor(i / cols)] }));
    } else {
      const res = pack(cells.map((c) => ({ w: c.w + p, h: c.h + p })), !!o.pow2);
      pos = res.pos.map((q) => ({ x: q.x, y: q.y }));
    }
    let W = p, H = p;
    const frames = items.map((src, i) => {
      const c = cells[i], b = boxes[i], fx = p + pos[i].x, fy = p + pos[i].y;
      W = Math.max(W, fx + c.w + p); H = Math.max(H, fy + c.h + p);
      const dx = o.uniform ? Math.floor((c.w - b.w) / 2) : 0, dy = o.uniform ? Math.floor((c.h - b.h) / 2) : 0;
      return {
        src, name: names[i], key: src.name, x: fx, y: fy, w: c.w, h: c.h, drawX: fx + dx, drawY: fy + dy, box: b,
        trimmed: c.w !== src.width || c.h !== src.height || b.x - dx !== 0 || b.y - dy !== 0,
        spriteSourceSize: { x: b.x - dx, y: b.y - dy, w: c.w, h: c.h }, sourceSize: { w: src.width, h: src.height },
      };
    });
    if (o.pow2) { W = pow2(W); H = pow2(H); }
    return { frames, W, H, padding: p };
  }

  function drawSheet(b) {
    const c = PW.createCanvas(b.W, b.H), x = PW.ctx2d(c);
    b.frames.forEach((f) => x.drawImage(f.src.canvas, f.box.x, f.box.y, f.box.w, f.box.h, f.drawX, f.drawY, f.box.w, f.box.h));
    return c;
  }
  function halfSheet(c) {
    const out = PW.createCanvas(Math.max(1, Math.round(c.width / 2)), Math.max(1, Math.round(c.height / 2))), x = PW.ctx2d(out);
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, out.width, out.height);
    return out;
  }

  /* ---------- text outputs ---------- */
  const num = (v) => (Math.round(v * 100) / 100).toString();
  const pxv = (v) => (v === 0 ? '0' : num(v) + 'px');
  function fileNames(o, fmt) {
    const base = slug(o.sheetName || 'sprites'), ext = fmt === 'webp' ? 'webp' : 'png';
    const retina = o.density === 2 && o.retina;
    return { base, main: base + '.' + ext, hi: base + '@2x.' + ext, retina, ext };
  }
  function makeCss(b, o, fmt) {
    const pre = slug(o.prefix || 'sprite'), d = o.density === 2 ? 2 : 1, fn = fileNames(o, fmt);
    const lines = [];
    lines.push('/* ' + b.frames.length + ' sprites, made with Pocketnimbus */');
    lines.push('.' + pre + ' {', '  display: inline-block;', "  background-image: url('" + (fn.retina ? fn.main : (d === 2 ? fn.hi : fn.main)) + "');", '  background-repeat: no-repeat;');
    if (d === 2) lines.push('  background-size: ' + pxv(b.W / 2) + ' ' + pxv(b.H / 2) + ';');
    lines.push('}');
    b.frames.forEach((f) => {
      lines.push('.' + pre + '-' + f.name + ' { width: ' + pxv(f.w / d) + '; height: ' + pxv(f.h / d) + '; background-position: ' + pxv(-f.x / d) + ' ' + pxv(-f.y / d) + '; }');
    });
    if (fn.retina) {
      lines.push('', '@media (-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi) {', '  .' + pre + " { background-image: url('" + fn.hi + "'); }", '}');
    }
    return lines.join('\n') + '\n';
  }
  function makeJson(b, o, fmt) {
    const frames = {}, fn = fileNames(o, fmt);
    b.frames.forEach((f) => {
      let k = f.key, i = 1; while (frames[k]) k = PW.baseName(f.key) + '-' + (++i) + '.' + (PW.extOf(f.key) || 'png');
      frames[k] = { frame: { x: f.x, y: f.y, w: f.w, h: f.h }, rotated: false, trimmed: f.trimmed,
        spriteSourceSize: f.spriteSourceSize, sourceSize: f.sourceSize, css: slug(o.prefix || 'sprite') + '-' + f.name };
    });
    return JSON.stringify({ frames, meta: { app: 'Pocketnimbus', version: '1.0', image: o.density === 2 && !fn.retina ? fn.hi : (fn.retina ? fn.hi : fn.main),
      format: 'RGBA8888', size: { w: b.W, h: b.H }, scale: String(o.density === 2 ? 2 : 1) } }, null, 2) + '\n';
  }
  function makeHtml(b, o, fmt) {
    const pre = slug(o.prefix || 'sprite'), fn = fileNames(o, fmt);
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>' + esc(fn.base) + ' sprites</title>\n<link rel="stylesheet" href="' + esc(fn.base) + '.css">\n' +
      '<style>body{font:14px system-ui,sans-serif;margin:24px;background:#f6f2eb}figure{display:inline-flex;flex-direction:column;align-items:center;gap:6px;margin:8px;padding:10px;background:#fff;border-radius:10px}figcaption{font:12px monospace;color:#555}</style>\n</head>\n<body>\n' +
      b.frames.map((f) => '<figure><i class="' + pre + ' ' + pre + '-' + esc(f.name) + '"></i><figcaption>.' + pre + '-' + esc(f.name) + '</figcaption></figure>').join('\n') + '\n</body>\n</html>\n';
  }

  async function makeZip(items, o, fmt) {
    const b = build(items, o), sheet = drawSheet(b), fn = fileNames(o, fmt), d = o.density === 2;
    const files = [];
    if (fn.retina) {
      files.push({ name: fn.main, blob: await PW.encode(halfSheet(sheet), fmt) });
      files.push({ name: fn.hi, blob: await PW.encode(sheet, fmt) });
    } else files.push({ name: d ? fn.hi : fn.main, blob: await PW.encode(sheet, fmt) });
    files.push({ name: fn.base + '.css', data: makeCss(b, o, fmt) });
    files.push({ name: fn.base + '.json', data: makeJson(b, o, fmt) });
    files.push({ name: fn.base + '-preview.html', data: makeHtml(b, o, fmt) });
    return PW.zip(files);
  }

  const DEFAULTS = { layout: 'packed', columns: 4, padding: 2, trim: false, uniform: false, pow2: false, density: 1, retina: true, prefix: 'sprite', sheetName: 'sprites' };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['icon-1.png', 'icon-2.png', 'icon-3.png', 'icon-4.png'],
    build, drawSheet, halfSheet, makeCss, makeJson, makeZip, maxRects, pack,
    mount(root) {
      let layer, cssBox, jsonBox, current = null;
      const download = (text, name, type) => PW.download(new Blob([text], { type }), name);
      const textCard = (title, ext, type) => {
        const ta = h('textarea', { class: 'code', readonly: true, rows: 10, spellcheck: false });
        const copy = h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(ta.value) }, PW.icon('copy', 14), 'Copy');
        const save = h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => download(ta.value, fileNames(api.opts, api.ex.format).base + '.' + ext, type) }, PW.icon('download', 14), 'Save .' + ext);
        return { ta, el: h('div', { class: 'out-card sp-card' }, h('div', { class: 'sp-head' }, h('h3', null, title), h('div', { class: 'sp-btns' }, copy, save)), ta) };
      };
      const api = multiShell(root, {
        id: 'sprite-sheet', title: 'Drop icons or frames for a sprite sheet', icon: 'boxes',
        hint: 'PNG with transparency works best. Each file becomes one sprite, named after the file.',
        tip: 'Drag the thumbnails to change the order. Hover the sheet to see sprite names.',
        defaults: DEFAULTS, formats: ['png', 'webp'],
        controls: [
          { type: 'seg', key: 'layout', label: 'Layout', options: [['packed', 'Packed', 'boxes'], ['grid', 'Grid', 'grid-2x2'], ['row', 'Row', 'columns-3'], ['column', 'Column', 'rows-3']] },
          { type: 'slider', key: 'columns', label: 'Columns', min: 1, max: 32, reset: 4, when: (s) => s.layout === 'grid' },
          { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 32, unit: ' px', reset: 2, hint: 'Space between sprites and around the edge, so neighbours never bleed.' },
          { type: 'toggle', key: 'trim', label: 'Trim transparent edges', hint: 'The JSON keeps the offsets, like common atlas formats.' },
          { type: 'toggle', key: 'uniform', label: 'Same size for every cell', hint: 'Good for animation frames. Trimming then uses one shared box.' },
          { type: 'toggle', key: 'pow2', label: 'Power-of-two sheet size', hint: 'Rounds the sheet up to 64, 128, 256 and so on, for older GPUs.' },
          { type: 'section', label: 'Pixel density' },
          { type: 'seg', key: 'density', label: 'Images are made for', options: [[1, '1x screens'], [2, '2x (retina)']] },
          { type: 'toggle', key: 'retina', label: 'Add a 1x sheet with an @2x media query', when: (s) => s.density === 2, hint: 'Saves both sheets. Positions are kept on even pixels so the small sheet stays sharp.' },
          { type: 'section', label: 'Names' },
          { type: 'row', items: [
            { type: 'text', key: 'prefix', label: 'CSS class prefix', placeholder: 'sprite', maxlength: 40 },
            { type: 'text', key: 'sheetName', label: 'File name', placeholder: 'sprites', maxlength: 60 },
          ] },
        ],
        exportOpts: {
          fullName: (f) => { const fn = fileNames(api.opts, f); return api.opts.density === 2 ? fn.hi : fn.main; },
          onDownloadAll: async (st) => PW.download(await makeZip(api.items(), api.opts, st.format), fileNames(api.opts, st.format).base + '.zip'),
          allLabel: 'Download PNG, CSS and JSON as ZIP',
        },
        setup(a) {
          layer = h('div', { class: 'sp-layer' });
          a.stage.overlay.appendChild(layer);
          cssBox = textCard('CSS', 'css', 'text/css');
          jsonBox = textCard('JSON', 'json', 'application/json');
          a.sh.main.appendChild(h('div', { class: 'sp-outs' }, cssBox.el, jsonBox.el));
        },
        preview(items, o) {
          current = build(items, o);
          const sheet = drawSheet(current), m = Math.max(sheet.width, sheet.height);
          return m > 2400 ? halfSheet(sheet) : sheet;
        },
        output(items, o) { return drawSheet(build(items, o)); },
        onExport(a) { a.render(); },
        afterRender(a) {
          if (!current) return;
          PW.clear(layer);
          const W = current.W, H = current.H, pre = slug(a.opts.prefix || 'sprite');
          current.frames.forEach((f) => {
            layer.appendChild(h('div', { class: 'sp-frame', title: '.' + pre + '-' + f.name + '  ' + f.w + ' × ' + f.h,
              style: { left: (f.x / W) * 100 + '%', top: (f.y / H) * 100 + '%', width: (f.w / W) * 100 + '%', height: (f.h / H) * 100 + '%' } },
            h('span', { class: 'sp-name mono' }, f.name)));
          });
          cssBox.ta.value = makeCss(current, a.opts, a.ex.format);
          jsonBox.ta.value = makeJson(current, a.opts, a.ex.format);
        },
        caption(items, o) {
          if (!current) return '';
          const fill = current.frames.reduce((s, f) => s + f.w * f.h, 0) / (current.W * current.H);
          return items.length + ' sprites · ' + current.W + ' × ' + current.H + ' px · ' + Math.round(fill * 100) + '% filled';
        },
        filename: () => slug(api.opts.sheetName || 'sprites'),
      });
      return api;
    },
    selfTest(t) {
      const icons = ['icon-1.png', 'icon-2.png', 'icon-3.png', 'icon-4.png'].map((n) => t.sources[n]);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      return (async () => {
        // Trimmed and packed: each frame's pixels must equal the source pixels at its offset.
        const tb = build(icons, o({ layout: 'packed', trim: true, padding: 3 }));
        const sheet = drawSheet(tb);
        const json = JSON.parse(makeJson(tb, o({ trim: true }), 'png'));
        let match = true;
        Object.keys(json.frames).forEach((k, i) => {
          const fr = json.frames[k], src = icons.find((s) => s.name === k);
          const a = PW.createCanvas(fr.frame.w, fr.frame.h); PW.ctx2d(a).drawImage(sheet, fr.frame.x, fr.frame.y, fr.frame.w, fr.frame.h, 0, 0, fr.frame.w, fr.frame.h);
          const b = PW.createCanvas(fr.frame.w, fr.frame.h); PW.ctx2d(b).drawImage(src.canvas, fr.spriteSourceSize.x, fr.spriteSourceSize.y, fr.frame.w, fr.frame.h, 0, 0, fr.frame.w, fr.frame.h);
          if (t.diff(a, b) !== 0) match = false;
        });
        const overlap = tb.frames.some((f, i) => tb.frames.some((g, j) => j !== i && f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.h && g.y < f.y + f.h));
        const inside = tb.frames.every((f) => f.x >= 3 && f.y >= 3 && f.x + f.w <= tb.W - 3 && f.y + f.h <= tb.H - 3);
        const row = build(icons, o({ layout: 'row', padding: 4 }));
        const grid = build(icons, o({ layout: 'grid', columns: 3, padding: 0 }));
        const p2 = build(icons, o({ layout: 'packed', pow2: true, trim: true }));
        const isP2 = (v) => (v & (v - 1)) === 0;
        const css = makeCss(row, o({ layout: 'row', padding: 4 }), 'png');
        const ro = o({ density: 2, retina: true, padding: 3, trim: true });
        const rb = build(icons, ro), rcss = makeCss(rb, ro, 'png');
        const fflate = await PW.lib('fflate');
        const zipNames = Object.keys(fflate.unzipSync(await t.blobBytes(await makeZip(icons, ro, 'png')))).sort();
        const bigList = []; for (let i = 0; i < 40; i++) { const c = PW.createCanvas(10 + (i * 7) % 50, 10 + (i * 13) % 40); PW.ctx2d(c).fillRect(0, 0, c.width, c.height); bigList.push(PW.makeSource(c, 'b' + i + '.png')); }
        const pk = build(bigList, o({ layout: 'packed', padding: 1 })), area = bigList.reduce((s, b) => s + (b.width + 1) * (b.height + 1), 0);
        return [
          { name: 'JSON frames match the sprite pixels (trimmed, packed)', ok: match && Object.keys(json.frames).length === 4 && json.frames['icon-1.png'].frame.w === 48 && json.frames['icon-1.png'].spriteSourceSize.x === 8, info: JSON.stringify(json.frames['icon-1.png'].frame) },
          { name: 'packed frames do not overlap and keep the padding', ok: !overlap && inside },
          { name: 'row width = sum of widths + padding', ok: row.W === 4 * 64 + 5 * 4 && row.H === 64 + 8, info: row.W + 'x' + row.H },
          { name: 'grid of 3 columns makes 2 rows', ok: grid.W === 192 && grid.H === 128 },
          { name: 'power-of-two sheet', ok: isP2(p2.W) && isP2(p2.H), info: p2.W + 'x' + p2.H },
          { name: 'CSS has a rule per sprite with positions', ok: /\.sprite-icon-2 \{ width: 64px; height: 64px; background-position: -72px -4px; \}/.test(css), info: css.split('\n')[6] },
          { name: '@2x: half-size CSS, even positions, media query', ok: /background-size:/.test(rcss) && /min-resolution: 192dpi/.test(rcss) && rb.frames.every((f) => f.x % 2 === 0 && f.y % 2 === 0), info: rcss.split('\n')[7] },
          { name: 'ZIP holds 1x and 2x sheets, CSS, JSON and a preview page', ok: zipNames.join() === ['sprites-preview.html', 'sprites.css', 'sprites.json', 'sprites.png', 'sprites@2x.png'].join(), info: zipNames.join(', ') },
          { name: 'packer fills at least 70% of the sheet', ok: area / ((pk.W - 1) * (pk.H - 1)) > 0.7, info: Math.round(100 * area / ((pk.W - 1) * (pk.H - 1))) + '%' },
        ];
      })();
    },
  };

  PW.addStyle('sprite-sheet', `
    .ms-tip { margin: -4px 2px 0; color: var(--muted); }
    .sp-layer { position: absolute; inset: 0; }
    .sp-frame { position: absolute; outline: 1px dashed rgba(31,28,24,.18); }
    .sp-frame:hover { outline: 2px solid var(--persimmon); z-index: 2; background: rgba(224,85,46,.08); }
    .sp-name { position: absolute; left: 50%; bottom: 100%; transform: translate(-50%, -4px); white-space: nowrap; font-size: 11px; padding: 2px 6px; border-radius: 6px; background: var(--ink); color: var(--paper); opacity: 0; pointer-events: none; transition: opacity .15s; }
    .sp-frame:hover .sp-name { opacity: 1; }
    .sp-outs { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
    .sp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .sp-head h3 { margin: 0; }
    .sp-btns { display: flex; gap: 6px; }
  `);
  PW.define('sprite-sheet', def);
})(window.PW);
