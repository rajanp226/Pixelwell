/* Blur & Redact: mark areas (rectangles or ellipses) and blur, pixelate or black them out.
 * Each area keeps its own mode and settings. The preview runs at preview size with sizes scaled to match;
 * the export redacts the full-size image, and pixelate and solid boxes replace every covered pixel. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const MODES = [['blur', 'Blur', 'droplet'], ['pixelate', 'Pixelate', 'grid-3x3'], ['solid', 'Solid box', 'square']];
  const SHAPES = [['rect', 'Rectangle', 'square-dashed'], ['ellipse', 'Ellipse', 'circle-dashed']];
  const MODE_LABEL = { blur: 'Blur', pixelate: 'Pixelate', solid: 'Box' };
  const SEL_KEYS = { __mode: 'mode', __shape: 'shape', __strength: 'strength', __block: 'block', __color: 'color', __feather: 'feather' };

  /** Pixel bounds of a region (normalized coords) in a W x H image, rounded outward. */
  function bounds(r, W, H) {
    const x0 = PW.clamp(Math.floor(r.x * W), 0, W), y0 = PW.clamp(Math.floor(r.y * H), 0, H);
    const x1 = PW.clamp(Math.ceil((r.x + r.w) * W), 0, W), y1 = PW.clamp(Math.ceil((r.y + r.h) * H), 0, H);
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }
  /** Inside test for pixel centres. Returns a function (px, py) -> boolean in image coords. */
  function insideFn(r, b) {
    if (r.shape !== 'ellipse') return (px, py) => px >= b.x0 && px < b.x1 && py >= b.y0 && py < b.y1;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = Math.max(0.5, b.w / 2), ry = Math.max(0.5, b.h / 2);
    return (px, py) => { const nx = (px + 0.5 - cx) / rx, ny = (py + 0.5 - cy) / ry; return nx * nx + ny * ny <= 1; };
  }
  /** Distance (px) from a pixel centre to the shape, 0 inside. */
  function outsideDist(r, b) {
    if (r.shape !== 'ellipse') return (px, py) => { const x = px + 0.5, y = py + 0.5; const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1); return Math.hypot(dx, dy); };
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = Math.max(0.5, b.w / 2), ry = Math.max(0.5, b.h / 2);
    return (px, py) => {
      const dx = px + 0.5 - cx, dy = py + 0.5 - cy, n = Math.hypot(dx / rx, dy / ry);
      if (n <= 1) return 0;
      // Distance along the ray from the centre: close to the true distance for gentle ellipses.
      return Math.hypot(dx, dy) * (1 - 1 / n);
    };
  }

  function applySolid(x, r, b) {
    const img = x.getImageData(b.x0, b.y0, b.w, b.h), d = img.data, c = PW.hexToRgb(r.color || '#000000'), inside = insideFn(r, b);
    for (let y = 0; y < b.h; y++) for (let xx = 0; xx < b.w; xx++) {
      if (!inside(b.x0 + xx, b.y0 + y)) continue;
      const i = (y * b.w + xx) * 4; d[i] = c.r; d[i + 1] = c.g; d[i + 2] = c.b; d[i + 3] = 255;
    }
    x.putImageData(img, b.x0, b.y0);
  }
  function applyPixelate(x, r, b, sc) {
    const bs = Math.max(2, Math.round((r.block || 16) * sc));
    const img = x.getImageData(b.x0, b.y0, b.w, b.h), d = img.data, inside = insideFn(r, b);
    for (let by = 0; by < b.h; by += bs) for (let bx = 0; bx < b.w; bx += bs) {
      const ex = Math.min(bx + bs, b.w), ey = Math.min(by + bs, b.h);
      let R = 0, G = 0, B = 0, A = 0, n = 0;
      for (let y = by; y < ey; y++) for (let xx = bx; xx < ex; xx++) {
        const i = (y * b.w + xx) * 4, a = d[i + 3];
        R += d[i] * a; G += d[i + 1] * a; B += d[i + 2] * a; A += a; n++;
      }
      const ar = A ? R / A : 0, ag = A ? G / A : 0, ab = A ? B / A : 0, aa = n ? A / n : 0;
      for (let y = by; y < ey; y++) for (let xx = bx; xx < ex; xx++) {
        if (!inside(b.x0 + xx, b.y0 + y)) continue;
        const i = (y * b.w + xx) * 4; d[i] = ar; d[i + 1] = ag; d[i + 2] = ab; d[i + 3] = aa;
      }
    }
    x.putImageData(img, b.x0, b.y0);
  }
  function applyBlur(x, r, b, sc, W, H) {
    const radius = Math.max(0.5, (r.strength || 20) * sc), f = Math.max(0, (r.feather || 0) * sc);
    const pad = Math.ceil(radius * 3 + f) + 1;
    const ox = Math.max(0, b.x0 - pad), oy = Math.max(0, b.y0 - pad), ow = Math.min(W, b.x1 + pad) - ox, oh = Math.min(H, b.y1 + pad) - oy;
    const img = x.getImageData(ox, oy, ow, oh), blurred = PW.px.blur(img, radius), d = img.data, s = blurred.data;
    const dist = outsideDist(r, b);
    // Hard edge: only pixels inside the shape. Soft edge: fully blurred inside, fading out over f pixels outside.
    const fx0 = Math.max(0, Math.floor(b.x0 - f) - ox), fy0 = Math.max(0, Math.floor(b.y0 - f) - oy);
    const fx1 = Math.min(ow, Math.ceil(b.x1 + f) - ox), fy1 = Math.min(oh, Math.ceil(b.y1 + f) - oy);
    for (let y = fy0; y < fy1; y++) for (let xx = fx0; xx < fx1; xx++) {
      const dd = dist(ox + xx, oy + y);
      const m = dd <= 0 ? 1 : f > 0 ? Math.max(0, 1 - dd / f) : 0;
      if (m <= 0) continue;
      const i = (y * ow + xx) * 4;
      if (m >= 1) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3]; }
      else for (let k = 0; k < 4; k++) d[i + k] = d[i + k] + (s[i + k] - d[i + k]) * m;
    }
    x.putImageData(img, ox, oy);
  }

  function process(src, o, ctx) {
    const W = src.width, H = src.height, sc = (ctx && ctx.scale) || 1;
    const out = PW.cloneCanvas(src.canvas), x = PW.ctx2d(out, true);
    (o.__regions || []).forEach((r) => {
      const b = bounds(r, W, H);
      if (b.w < 1 || b.h < 1) return;
      if (r.mode === 'solid') applySolid(x, r, b);
      else if (r.mode === 'pixelate') applyPixelate(x, r, b, sc);
      else applyBlur(x, r, b, sc, W, H);
    });
    return out;
  }

  PW.addStyle('blur-redact', `
    .ov-region.rd-ellipse { border-radius: 50%; }
    .ov-region .rd-badge { position: absolute; left: 4px; top: 4px; font: 600 10.5px/1 var(--font); color: #fff; background: rgba(0,0,0,.55); padding: 3px 6px; border-radius: 999px; pointer-events: none; white-space: nowrap; }
    .ov-region.rd-ellipse .rd-badge { left: 50%; top: 50%; transform: translate(-50%, -50%); }
    .ov-region .rd-h { position: absolute; width: 12px; height: 12px; background: #fff; border: 2px solid var(--persimmon); border-radius: 3px; touch-action: none; }
    .ov-region .rd-h[data-k="nw"] { left: -7px; top: -7px; cursor: nwse-resize; }
    .ov-region .rd-h[data-k="ne"] { right: -7px; top: -7px; cursor: nesw-resize; }
    .ov-region .rd-h[data-k="sw"] { left: -7px; bottom: -7px; cursor: nesw-resize; }
    .ov-region .rd-h[data-k="se"] { right: -7px; bottom: -7px; cursor: nwse-resize; }
    .rd-hide .ov-region { border-color: transparent !important; box-shadow: none; }
    .rd-hide .ov-region .rd-badge, .rd-hide .ov-region .rd-h { display: none; }
  `);

  const tool = PW.simpleTool({
    title: 'Drop an image to blur or redact',
    hint: 'Then drag over faces, names, plates or numbers to hide them.',
    compare: false,
    previewMax: 1600,
    suffix: '-redacted',
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'source',
    quality: 92,
    defaults: { mode: 'pixelate', shape: 'rect', strength: 24, block: 24, color: '#000000', feather: 0, outlines: true },
    controls: [
      { type: 'note', text: 'Drag on the image to mark an area. Click an area to select it, drag to move it, or pull a corner to resize.' },
      { type: 'section', label: 'Selected area', aside: 'edits this area only', when: (s) => s.__sel >= 0 },
      { type: 'seg', key: '__mode', label: 'Effect', options: MODES, when: (s) => s.__sel >= 0 },
      { type: 'seg', key: '__shape', label: 'Shape', options: SHAPES, when: (s) => s.__sel >= 0 },
      { type: 'slider', key: '__strength', label: 'Blur strength', min: 2, max: 100, unit: ' px', reset: 24, when: (s) => s.__sel >= 0 && s.__mode === 'blur' },
      { type: 'slider', key: '__feather', label: 'Soft edge', min: 0, max: 60, unit: ' px', reset: 0, when: (s) => s.__sel >= 0 && s.__mode === 'blur', hint: 'Fades the blur out past the edge. The area itself stays fully blurred.' },
      { type: 'slider', key: '__block', label: 'Block size', min: 4, max: 100, unit: ' px', reset: 24, when: (s) => s.__sel >= 0 && s.__mode === 'pixelate' },
      { type: 'color', key: '__color', label: 'Box colour', when: (s) => s.__sel >= 0 && s.__mode === 'solid', swatches: ['#000000', '#ffffff', '#1f1c18', '#e2553b', '#ffd400', '#3a7bd5'] },
      { type: 'row', when: (s) => s.__sel >= 0, items: [
        { type: 'button', label: 'Delete area', icon: 'trash-2', onClick: (s, emit) => { s.__cmd = 'delete'; emit('__cmd'); } },
        { type: 'button', label: 'Deselect', icon: 'x', onClick: (s, emit) => { s.__cmd = 'deselect'; emit('__cmd'); } },
      ] },
      { type: 'section', label: 'New areas', aside: 'used for the next one you draw' },
      { type: 'seg', key: 'mode', label: 'Effect', options: MODES },
      { type: 'seg', key: 'shape', label: 'Shape', options: SHAPES },
      { type: 'slider', key: 'strength', label: 'Blur strength', min: 2, max: 100, unit: ' px', reset: 24, when: (s) => s.mode === 'blur' },
      { type: 'slider', key: 'feather', label: 'Soft edge', min: 0, max: 60, unit: ' px', reset: 0, when: (s) => s.mode === 'blur' },
      { type: 'slider', key: 'block', label: 'Block size', min: 4, max: 100, unit: ' px', reset: 24, when: (s) => s.mode === 'pixelate' },
      { type: 'color', key: 'color', label: 'Box colour', when: (s) => s.mode === 'solid', swatches: ['#000000', '#ffffff', '#1f1c18', '#e2553b', '#ffd400', '#3a7bd5'] },
      { type: 'button', label: 'Use these settings for every area', icon: 'layers', onClick: (s, emit) => { s.__cmd = 'all'; emit('__cmd'); } },
      { type: 'section', label: 'Areas' },
      { type: 'row', items: [
        { type: 'button', label: 'Add area', icon: 'plus', onClick: (s, emit) => { s.__cmd = 'add'; emit('__cmd'); } },
        { type: 'button', label: 'Undo', icon: 'undo-2', onClick: (s, emit) => { s.__cmd = 'undo'; emit('__cmd'); } },
      ] },
      { type: 'button', label: 'Clear all areas', icon: 'eraser', style: 'btn-ghost', onClick: (s, emit) => { s.__cmd = 'clear'; emit('__cmd'); } },
      { type: 'toggle', key: 'outlines', label: 'Show area outlines', hint: 'Turn off to see the result clean. Outlines are never saved.' },
      { type: 'note', tone: 'warn', text: 'For text and numbers, use a solid box or large pixel blocks. Light blur can sometimes be undone. The saved file is a new image, so the hidden pixels and the photo\'s metadata are gone.' },
    ],
    process,
    onLoad(api) { if (api.__reset) api.__reset(); },
    setup(api) {
      const o = api.opts, st = api.stage;
      const model = []; o.__regions = model; o.__sel = -1;
      const history = []; let lastTag = '', lastAt = 0;
      let R = null;
      const snap = () => JSON.stringify(model);
      function remember(tag) {
        const now = Date.now();
        if (tag && tag === lastTag && now - lastAt < 900) { lastAt = now; return; }
        history.push(snap()); if (history.length > 100) history.shift();
        lastTag = tag || ''; lastAt = now;
      }
      const newRegion = (r) => Object.assign({ mode: o.mode, shape: o.shape, strength: o.strength, block: o.block, color: o.color, feather: o.feather }, r);
      function toList() {
        const c = st.current(); if (!c || !R) return;
        R.list.length = 0;
        model.forEach((m) => R.list.push({ x: m.x * c.width, y: m.y * c.height, w: m.w * c.width, h: m.h * c.height }));
      }
      function select(i) {
        o.__sel = i;
        if (R) R.selected = i;
        const m = model[i];
        if (m) for (const k in SEL_KEYS) o[k] = m[SEL_KEYS[k]];
        api.panel.refresh();
      }
      function repaint() { if (!R) return; toList(); R.selected = o.__sel; R.paint(); decorate(); }
      function decorate() {
        if (!R) return;
        R.el.parentNode.classList.toggle('rd-hide', !o.outlines);
        const els = PW.$$('.ov-region', R.el);
        els.forEach((el, i) => {
          const m = model[i]; if (!m) return;
          el.classList.toggle('rd-ellipse', m.shape === 'ellipse');
          el.appendChild(h('span', { class: 'rd-badge' }, MODE_LABEL[m.mode] || ''));
          if (i === o.__sel) ['nw', 'ne', 'sw', 'se'].forEach((k) => el.appendChild(handle(el, i, k)));
        });
      }
      function handle(el, i, k) {
        const hd = h('span', { class: 'rd-h', dataset: { k } });
        hd.addEventListener('pointerdown', (e) => {
          e.stopPropagation(); e.preventDefault(); hd.setPointerCapture(e.pointerId);
          const c = st.current(), r = R.list[i], p0 = st.toImage(e), a = Object.assign({}, r);
          hd.onpointermove = (ev) => {
            const p = st.toImage(ev), dx = p.x - p0.x, dy = p.y - p0.y;
            let x1 = a.x, y1 = a.y, x2 = a.x + a.w, y2 = a.y + a.h;
            if (k[1] === 'w') x1 = PW.clamp(a.x + dx, 0, x2 - 6); else x2 = PW.clamp(x2 + dx, x1 + 6, c.width);
            if (k[0] === 'n') y1 = PW.clamp(a.y + dy, 0, y2 - 6); else y2 = PW.clamp(y2 + dy, y1 + 6, c.height);
            Object.assign(r, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
            Object.assign(el.style, { left: (x1 / c.width) * 100 + '%', top: (y1 / c.height) * 100 + '%', width: ((x2 - x1) / c.width) * 100 + '%', height: ((y2 - y1) / c.height) * 100 + '%' });
          };
          hd.onpointerup = () => { hd.onpointermove = null; hd.onpointerup = null; fromList(); };
        });
        return hd;
      }
      /** The overlay changed (drawn, moved or resized): copy it into the model. */
      function fromList() {
        const c = st.current(); if (!c) return;
        const before = snap();
        R.list.forEach((r, i) => {
          const n = { x: r.x / c.width, y: r.y / c.height, w: r.w / c.width, h: r.h / c.height };
          if (!model[i]) model[i] = newRegion(n); else Object.assign(model[i], n);
        });
        model.length = R.list.length;
        if (snap() !== before) { history.push(before); lastTag = ''; }
        select(R.selected);
        repaint(); api.render();
      }
      function command(cmd) {
        if (cmd === 'add') {
          remember();
          const c = st.current(), aspect = c ? c.width / c.height : 1;
          const w = 0.3, hh = Math.min(0.6, 0.2 * aspect);
          model.push(newRegion({ x: (1 - w) / 2, y: (1 - hh) / 2, w, h: hh }));
          select(model.length - 1);
        } else if (cmd === 'delete' && o.__sel >= 0) { remember(); model.splice(o.__sel, 1); select(-1); }
        else if (cmd === 'deselect') select(-1);
        else if (cmd === 'clear' && model.length) { remember(); model.length = 0; select(-1); }
        else if (cmd === 'undo') {
          if (!history.length) { PW.toast('Nothing to undo'); return; }
          const prev = JSON.parse(history.pop());
          model.length = 0; prev.forEach((m) => model.push(m)); lastTag = '';
          select(o.__sel < model.length ? o.__sel : -1);
        } else if (cmd === 'all' && model.length) {
          remember();
          model.forEach((m) => Object.assign(m, { mode: o.mode, shape: o.shape, strength: o.strength, block: o.block, color: o.color, feather: o.feather }));
          if (o.__sel >= 0) select(o.__sel);
        }
        repaint();
      }
      api.__onOpt = (k) => {
        if (k === '__cmd') { command(o.__cmd); o.__cmd = null; return; }
        if (SEL_KEYS[k] && o.__sel >= 0 && model[o.__sel]) {
          remember(k + o.__sel);
          model[o.__sel][SEL_KEYS[k]] = o[k];
          repaint();
        }
        if (k === 'outlines') decorate();
      };
      api.__sync = () => {
        if (!R && st.current()) {
          R = PW.ui.regions(st, { onChange: fromList, onSelect: (i) => select(i) });
          R.el.addEventListener('pointerdown', (e) => { if (e.target === R.el && o.__sel >= 0) { o.__sel = -1; R.selected = -1; api.panel.refresh(); } });
        }
        repaint();
      };
      api.__reset = () => { model.length = 0; history.length = 0; select(-1); if (R) repaint(); };
      api.__model = model;
      api.__command = command;
      const onKey = (e) => {
        if (!document.body.contains(st)) { document.removeEventListener('keydown', onKey); return; }
        const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        if ((e.key === 'Delete' || e.key === 'Backspace') && o.__sel >= 0) { e.preventDefault(); command('delete'); api.render(); }
        else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); command('undo'); api.render(); }
        else if (e.key === 'Escape' && o.__sel >= 0) command('deselect');
      };
      document.addEventListener('keydown', onKey);
    },
    afterRender(api) { if (api.__sync) api.__sync(); },
    onOption(api, k) { if (api.__onOpt) api.__onOpt(k); },
    caption(src, out, o) {
      const n = (o.__regions || []).length;
      return src.name + ' · ' + src.width + ' × ' + src.height + ' · ' + (n ? n + (n === 1 ? ' area' : ' areas') : 'drag on the image to add an area');
    },

    async selfTest(t) {
      const res = [];
      const ok = (name, cond, info) => res.push({ name, ok: !!cond, info: info || '' });
      const s = t.small('photo.jpg', 400), W = s.width, H = s.height;
      const run = (regions, src, scale) => PW.runProcess(this, src || s, Object.assign({}, this.defaults, { __regions: regions }), { scale: scale || 1, final: !scale || scale === 1 });
      const A = PW.getData(s.canvas).data;
      const reg = { x: 0.25, y: 0.1, w: 0.4, h: 0.3 };
      const bx = { x0: Math.floor(0.25 * W), y0: Math.floor(0.1 * H), x1: Math.ceil(0.65 * W), y1: Math.ceil(0.4 * H) };
      const inBox = (x, y) => x >= bx.x0 && x < bx.x1 && y >= bx.y0 && y < bx.y1;

      const solid = PW.getData(await run([Object.assign({ mode: 'solid', shape: 'rect', color: '#00ff00' }, reg)])).data;
      let allGreen = true, outsideSame = true;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (inBox(x, y)) { if (solid[i] !== 0 || solid[i + 1] !== 255 || solid[i + 2] !== 0 || solid[i + 3] !== 255) allGreen = false; }
        else if (solid[i] !== A[i] || solid[i + 1] !== A[i + 1] || solid[i + 2] !== A[i + 2]) outsideSame = false;
      }
      ok('solid box replaces every pixel in the area', allGreen);
      ok('pixels outside the area are untouched', outsideSame);

      const bs = 12, pix = PW.getData(await run([Object.assign({ mode: 'pixelate', shape: 'rect', block: bs }, reg)])).data;
      let uniform = true, changed = 0, total = 0;
      for (let y = bx.y0; y < bx.y1; y++) for (let x = bx.x0; x < bx.x1; x++) {
        const i = (y * W + x) * 4, j = ((bx.y0 + Math.floor((y - bx.y0) / bs) * bs) * W + bx.x0 + Math.floor((x - bx.x0) / bs) * bs) * 4;
        if (pix[i] !== pix[j] || pix[i + 1] !== pix[j + 1] || pix[i + 2] !== pix[j + 2]) uniform = false;
        total++; if (pix[i] !== A[i] || pix[i + 1] !== A[i + 1] || pix[i + 2] !== A[i + 2]) changed++;
      }
      ok('pixelate fills each block with one colour', uniform);
      ok('pixelate replaces the original detail', changed / total > 0.7, Math.round((changed / total) * 100) + '% of pixels differ');

      const variance = (d) => { let sum = 0, sq = 0, n = 0; for (let y = bx.y0; y < bx.y1; y++) for (let x = bx.x0; x < bx.x1; x++) { const v = d[(y * W + x) * 4 + 1]; sum += v; sq += v * v; n++; } return sq / n - (sum / n) ** 2; };
      const blurHard = await run([Object.assign({ mode: 'blur', shape: 'rect', strength: 10, feather: 0 }, reg)]);
      const blurSoft = await run([Object.assign({ mode: 'blur', shape: 'rect', strength: 10, feather: 20 }, reg)]);
      const vb = variance(PW.getData(blurHard).data), va = variance(A);
      // Just outside the area: unchanged with a hard edge, changed with a soft one.
      const edge = (d) => { let s2 = 0; for (let y = bx.y0; y < bx.y1; y++) { const i = (y * W + bx.x1 + 3) * 4; s2 += Math.abs(d[i] - A[i]) + Math.abs(d[i + 1] - A[i + 1]); } return s2; };
      ok('blur smooths the area', vb < va * 0.6, va.toFixed(0) + ' -> ' + vb.toFixed(0));
      ok('soft edge fades past the border, hard edge does not', edge(PW.getData(blurHard).data) === 0 && edge(PW.getData(blurSoft).data) > 0);

      const ell = PW.getData(await run([Object.assign({ mode: 'solid', shape: 'ellipse', color: '#ff0000' }, reg)])).data;
      const at = (x, y) => (y * W + x) * 4;
      const cxp = Math.floor((bx.x0 + bx.x1) / 2), cyp = Math.floor((bx.y0 + bx.y1) / 2);
      ok('ellipse covers the centre and leaves the corners', ell[at(cxp, cyp)] === 255 && ell[at(cxp, cyp) + 1] === 0 && ell[at(bx.x0, bx.y0)] === A[at(bx.x0, bx.y0)] && ell[at(bx.x1 - 1, bx.y1 - 1) + 1] === A[at(bx.x1 - 1, bx.y1 - 1) + 1]);

      // Preview at half size scales block size and blur radius, so it matches the export.
      const half = PW.makeSource(PW.cloneCanvas(s.canvas, Math.round(W / 2), Math.round(H / 2)), 'half.png');
      const regs = [Object.assign({ mode: 'pixelate', shape: 'rect', block: 24 }, reg), { x: 0.1, y: 0.55, w: 0.3, h: 0.3, mode: 'blur', shape: 'ellipse', strength: 16, feather: 0 }];
      const prev = await run(regs, half, 0.5), full = await run(regs);
      const dPrev = t.diff(prev, PW.cloneCanvas(full, prev.width, prev.height));
      ok('preview matches the full-size export', dPrev < 0.03, dPrev.toFixed(4));

      // UI: add an area with the button, export, undo.
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host, {});
      await api.load(null, t.small('photo.jpg', 320));
      await t.sleep(80);
      api.opts.mode = 'solid'; api.opts.color = '#000000';
      api.__command('add'); api.__command('add');
      const outUI = await api.exportBar.makeBlob();
      const img = await PW.loadImageElement(outUI), c = PW.cloneCanvas(img), d = PW.getData(c).data;
      const mid = ((Math.floor(c.height / 2)) * c.width + Math.floor(c.width / 2)) * 4;
      api.__command('undo');
      ok('UI areas are applied to the export, and undo works', d[mid] < 8 && d[mid + 1] < 8 && api.__model.length === 1 && host.querySelectorAll('.ov-region').length === 1, 'centre ' + d[mid] + ', areas ' + api.__model.length);
      host.remove();
      return res;
    },
  });
  PW.define('blur-redact', tool);
})(window.PW);
