/* Remove Solid Background: make a plain (often white) background transparent.
 * Background colour from the borders, white, or picked by clicking. Tolerance, flood fill from the
 * edges or every match, defringe (un-mixes the background colour from edge pixels), shrink or grow,
 * feather, trim, a colour fill and a mask view. */
(function (PW) {
  'use strict';

  /* ---------- small pixel helpers (local to this tool) ---------- */
  function gaussBoxes(sigma) {
    const n = 3, ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let lo = Math.floor(ideal); if (lo % 2 === 0) lo--;
    const m = Math.round((12 * sigma * sigma - n * lo * lo - 4 * n * lo - 3 * n) / (-4 * lo - 4));
    const out = []; for (let i = 0; i < n; i++) out.push(i < m ? lo : lo + 2);
    return out;
  }
  function boxPass(src, dst, w, h, r, horizontal) {
    const len = horizontal ? w : h, lines = horizontal ? h : w, inv = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
      const at = (k) => (horizontal ? l * w + PW.clamp(k, 0, len - 1) : PW.clamp(k, 0, len - 1) * w + l);
      let acc = 0;
      for (let k = -r - 1; k < r; k++) acc += src[at(k)];
      for (let k = 0; k < len; k++) { acc += src[at(k + r)] - src[at(k - r - 1)]; dst[at(k)] = acc * inv; }
    }
  }
  /** In-place gaussian-like blur of a single float channel. */
  function blur1(a, w, h, sigma) {
    if (sigma < 0.3) return a;
    const tmp = new Float32Array(a.length);
    gaussBoxes(sigma).forEach((b) => { const r = (b - 1) >> 1; if (r < 1) return; boxPass(a, tmp, w, h, r, true); boxPass(tmp, a, w, h, r, false); });
    return a;
  }
  /** Square min (shrink) or max (grow) filter on a float channel. Returns { a, from } where from[i] is the pixel the value came from. */
  function morph(a, w, h, r, grow) {
    const n = w * h, t = new Float32Array(n), ti = new Int32Array(n), o = new Float32Array(n), oi = new Int32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; let best = a[i], bi = i;
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) { const v = a[y * w + k]; if (grow ? v > best : v < best) { best = v; bi = y * w + k; } }
      t[i] = best; ti[i] = bi;
    }
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
      const i = y * w + x; let best = t[i], bi = ti[i];
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) { const v = t[k * w + x]; if (grow ? v > best : v < best) { best = v; bi = ti[k * w + x]; } }
      o[i] = best; oi[i] = bi;
    }
    return { a: o, from: oi };
  }
  const pxRadius = (v, scale) => (v ? Math.sign(v) * Math.max(1, Math.round(Math.abs(v) * scale)) : 0);

  /** Most common border colour (5-bit buckets), averaged within the winning bucket. */
  function detectBorder(d, w, h) {
    const counts = new Map(), sums = new Map();
    const add = (x, y) => {
      const i = (y * w + x) * 4; if (d[i + 3] < 128) return;
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      counts.set(k, (counts.get(k) || 0) + 1);
      const s = sums.get(k) || [0, 0, 0]; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; sums.set(k, s);
    };
    const step = Math.max(1, Math.round((w + h) / 1200));
    for (let x = 0; x < w; x += step) { add(x, 0); add(x, h - 1); add(x, Math.min(h - 1, 1)); add(x, Math.max(0, h - 2)); }
    for (let y = 0; y < h; y += step) { add(0, y); add(w - 1, y); add(Math.min(w - 1, 1), y); add(Math.max(0, w - 2), y); }
    let best = -1, bk = null;
    counts.forEach((c, k) => { if (c > best) { best = c; bk = k; } });
    if (bk == null) return { r: 255, g: 255, b: 255 };
    const s = sums.get(bk);
    return { r: Math.round(s[0] / best), g: Math.round(s[1] / best), b: Math.round(s[2] / best) };
  }

  function bgColour(o, d, w, h) {
    if (o.bgMode === 'white') return { r: 255, g: 255, b: 255 };
    if (o.bgMode === 'custom') return PW.hexToRgb(o.bgColor);
    return detectBorder(d, w, h);
  }

  /** The cut-out itself. Returns { alpha: Float32Array 0..1, rgb: Uint8ClampedArray copy with defringed colours, bg }. */
  function cutout(srcData, o, scale) {
    const w = srcData.width, h = srcData.height, n = w * h, s = srcData.data;
    const bg = bgColour(o, s, w, h);
    const MAXD = Math.sqrt(3) * 255;
    const t = o.tolerance, ramp = 1.5 + o.tolerance * 0.25;
    const dist = new Float32Array(n), a = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const dr = s[p] - bg.r, dg = s[p + 1] - bg.g, db = s[p + 2] - bg.b;
      const dd = (Math.sqrt(dr * dr + dg * dg + db * db) / MAXD) * 100;
      dist[i] = dd;
      a[i] = PW.clamp((dd - t) / ramp, 0, 1);
    }
    if (o.method === 'edges') {
      // Flood fill from the border through background-like pixels. Soft pixels are reached but not crossed.
      const seen = new Uint8Array(n), stack = new Int32Array(n); let sp = 0;
      const push = (i) => { if (!seen[i] && a[i] < 1) { seen[i] = 1; stack[sp++] = i; } };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (sp) {
        const i = stack[--sp]; if (a[i] >= 0.5) continue;
        const x = i % w;
        if (x > 0) push(i - 1); if (x < w - 1) push(i + 1);
        if (i >= w) push(i - w); if (i < n - w) push(i + w);
      }
      for (let i = 0; i < n; i++) if (!seen[i]) a[i] = 1;
    }
    const rgb = new Uint8ClampedArray(s);
    if (o.defringe) {
      const B = [bg.r, bg.g, bg.b];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (a[i] <= 0) continue;
        let edge = a[i] < 1;
        if (!edge) for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          if (a[yy * w + xx] < 0.5) { edge = true; break; }
        }
        if (!edge) continue;
        // Reference foreground colour: the most un-background-like pixel within 2 px.
        let best = -1, bi = i;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx; if (a[j] >= 1 && dist[j] > best) { best = dist[j]; bi = j; }
        }
        const p = i * 4, q = bi * 4;
        // mix: how much of the reference colour this pixel holds (projection onto the background-to-reference line).
        let mix = a[i];
        if (bi !== i) {
          let num = 0, den = 0;
          for (let c = 0; c < 3; c++) { const f = s[q + c] - B[c]; num += (s[p + c] - B[c]) * f; den += f * f; }
          if (den > 1) mix = PW.clamp(num / den, 0, 1);
        }
        const est = Math.min(a[i], mix);
        if (est < 0.02) { a[i] = 0; continue; }
        a[i] = est;
        const um = Math.max(mix, est);
        for (let c = 0; c < 3; c++) rgb[p + c] = (s[p + c] - (1 - um) * B[c]) / um;
      }
    }
    let alpha = a, from = null;
    const grow = pxRadius(o.edge, scale);
    if (grow) { const m = morph(alpha, w, h, Math.abs(grow), grow > 0); alpha = m.a; if (grow > 0) from = m.from; }
    if (from) {
      const c2 = new Uint8ClampedArray(rgb);
      for (let i = 0; i < n; i++) if (from[i] !== i) { const p = i * 4, q = from[i] * 4; c2[p] = rgb[q]; c2[p + 1] = rgb[q + 1]; c2[p + 2] = rgb[q + 2]; }
      rgb.set(c2);
    }
    if (o.feather > 0) blur1(alpha, w, h, o.feather * scale * 0.6);
    for (let i = 0; i < n; i++) alpha[i] *= s[i * 4 + 3] / 255;
    return { alpha, rgb, bg, w, h };
  }

  function bounds(alpha, w, h) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 0.02) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  let previewMap = { ox: 0, oy: 0 }; // trim offset of the last preview, for click-to-pick

  function run(src, o, ctx) {
    const scale = ctx && ctx.scale || 1;
    const data = PW.getData(src.canvas);
    const r = cutout(data, o, scale);
    const w = r.w, h = r.h, out = PW.newImageData(w, h), od = out.data;
    const mask = o.view === 'mask';
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const al = r.alpha[i];
      if (mask) { const v = Math.round(al * 255); od[p] = od[p + 1] = od[p + 2] = v; od[p + 3] = 255; }
      else { od[p] = r.rgb[p]; od[p + 1] = r.rgb[p + 1]; od[p + 2] = r.rgb[p + 2]; od[p + 3] = Math.round(al * 255); }
    }
    let canvas = PW.putData(out);
    let ox = 0, oy = 0;
    if (o.trim) {
      const b = bounds(r.alpha, w, h);
      if (b) {
        const m = Math.round(o.margin * scale);
        const c = PW.createCanvas(b.w + m * 2, b.h + m * 2), x = PW.ctx2d(c);
        if (mask) { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(canvas, b.x, b.y, b.w, b.h, m, m, b.w, b.h);
        canvas = c; ox = b.x - m; oy = b.y - m;
      }
    }
    if (!mask && o.output === 'color') canvas = PW.flatten(canvas, o.fill);
    if (!(ctx && ctx.final)) previewMap = { ox, oy, bg: r.bg };
    return canvas;
  }

  const tool = PW.simpleTool({
    title: 'Drop an image with a plain background',
    hint: 'Logos, product shots and scans on white or any solid colour work best.',
    suffix: '-cutout',
    formats: ['png', 'webp', 'avif', 'jpeg'],
    defaults: { bgMode: 'auto', bgColor: '#ffffff', tolerance: 12, method: 'edges', defringe: true, edge: 0, feather: 0, output: 'transparent', fill: '#ffffff', trim: false, margin: 0, view: 'result', backdrop: 'checker' },
    presets: [
      { label: 'White background', values: { bgMode: 'white', tolerance: 10, method: 'edges', defringe: true, edge: 0, feather: 0 } },
      { label: 'Logo with holes', values: { bgMode: 'auto', tolerance: 14, method: 'all', defringe: true, edge: 0, feather: 0 } },
      { label: 'Product photo', values: { bgMode: 'auto', tolerance: 18, method: 'edges', defringe: true, edge: -1, feather: 1 } },
      { label: 'Scan or JPEG', values: { bgMode: 'auto', tolerance: 24, method: 'edges', defringe: true, edge: 0, feather: 1 } },
    ],
    controls: [
      { type: 'section', label: 'Background colour' },
      { type: 'seg', key: 'bgMode', options: [['auto', 'From edges', 'scan'], ['white', 'White', 'square'], ['custom', 'Picked', 'pipette']] },
      { type: 'color', key: 'bgColor', label: 'Picked colour', when: (s) => s.bgMode === 'custom', swatches: ['#ffffff', '#000000', '#f2f2f2', '#00b140', '#0047bb'] },
      { type: 'custom', render: () => PW.h('p', { class: 'panel-note rb-found' }), sync: (el, s) => {
        const bg = previewMap.bg, hex = bg ? PW.rgbToHex(bg.r, bg.g, bg.b) : null;
        PW.clear(el).append(hex ? PW.h('span', { class: 'rb-dot', style: { background: hex } }) : '',
          (hex ? 'Removing ' + hex + '. ' : '') + 'Click the image to pick a different colour.');
      } },
      { type: 'slider', key: 'tolerance', label: 'Tolerance', min: 0, max: 100, unit: '%', reset: 12, hint: 'Raise it until the background is gone.' },
      { type: 'seg', key: 'method', label: 'Remove', options: [['edges', 'Touching the edges'], ['all', 'Every match']] },
      { type: 'section', label: 'Edges' },
      { type: 'toggle', key: 'defringe', label: 'Defringe', hint: 'Takes the background tint out of edge pixels.' },
      { type: 'slider', key: 'edge', label: 'Shrink or grow', min: -5, max: 5, unit: ' px', reset: 0, fmt: (v) => (v > 0 ? '+' : '') + v + ' px' },
      { type: 'slider', key: 'feather', label: 'Edge softness', min: 0, max: 10, step: 0.5, unit: ' px', reset: 0 },
      { type: 'section', label: 'Output' },
      { type: 'seg', key: 'output', options: [['transparent', 'Transparent'], ['color', 'Colour fill']] },
      { type: 'color', key: 'fill', label: 'Fill colour', when: (s) => s.output === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f6b5c', '#e0552e', '#2f6fa8'] },
      { type: 'toggle', key: 'trim', label: 'Trim empty margins' },
      { type: 'slider', key: 'margin', label: 'Margin after trim', min: 0, max: 200, unit: ' px', reset: 0, when: (s) => s.trim },
      { type: 'section', label: 'View' },
      { type: 'seg', key: 'view', label: 'Show', options: [['result', 'Result', 'image'], ['mask', 'Mask', 'eye']], hint: 'The mask view is saved as a black and white mask.' },
      { type: 'seg', key: 'backdrop', label: 'Preview backdrop', options: [['checker', 'Checks'], ['white', 'White'], ['dark', 'Dark'], ['pink', 'Pink']] },
    ],
    process: run,
    caption(src, out, o) {
      const bg = previewMap.bg;
      return src.name + ' · ' + (o.view === 'mask' ? 'mask' : 'removed ' + (bg ? PW.rgbToHex(bg.r, bg.g, bg.b) : 'background')) + ' · ' + out.width + ' × ' + out.height;
    },
    setup(api) {
      const st = api.stage;
      const applyBackdrop = () => { ['checker', 'white', 'dark', 'pink'].forEach((k) => st.classList.toggle('rb-bd-' + k, api.opts.backdrop === k)); };
      applyBackdrop();
      api.__backdrop = applyBackdrop;
      st.view.classList.add('rb-pick');
      st.view.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.compare-handle,.stage-tools')) return;
        const prev = api.__prev; if (!prev || !st.current()) return;
        const p = st.toImage(e);
        const sx = Math.round(p.x + previewMap.ox), sy = Math.round(p.y + previewMap.oy);
        const c = prev.src.canvas; if (sx < 0 || sy < 0 || sx >= c.width || sy >= c.height) return;
        const x0 = Math.max(0, sx - 1), y0 = Math.max(0, sy - 1);
        const d = PW.ctx2d(c, true).getImageData(x0, y0, Math.min(3, c.width - x0), Math.min(3, c.height - y0)).data;
        let r = 0, g = 0, b = 0, k = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; k++; }
        api.opts.bgMode = 'custom'; api.opts.bgColor = PW.rgbToHex(r / k, g / k, b / k);
        api.panel.refresh(); api.render();
      });
    },
    onLoad(api) { api.opts.__compare = !api.opts.trim; },
    onOption(api, k) {
      if (k === 'trim') api.opts.__compare = !api.opts.trim;
      if (k === 'backdrop' && api.__backdrop) api.__backdrop();
    },
    afterRender(api, out, prev) { api.__prev = prev; api.panel.refresh(); },
    selfTest(t) {
      const s = t.small('white-bg.png', 400);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => PW.ctx2d(c, true).getImageData(Math.round(x), Math.round(y), 1, 1).data;
      return (async () => {
        const out = await run({});
        const all = await run({ method: 'all' });
        const removed = async (tol) => { const d = PW.getData(await run({ tolerance: tol, defringe: false })).data; let s2 = 0; for (let i = 3; i < d.length; i += 4) s2 += 255 - d[i]; return s2 / 255; };
        const r0 = await removed(0), r60 = await removed(60);
        const trimmed = await run({ trim: true, margin: 4 });
        const filled = await run({ output: 'color', fill: '#ff0000' });
        const W = s.width, H = s.height;
        const corner = px(out, 2, 2)[3], ring = px(out, W / 2 + W * 0.17, H / 2)[3], hole = px(out, W / 2, H / 2)[3], holeAll = px(all, W / 2, H / 2)[3];
        const cpx = px(filled, 1, 1);
        // Defringe: an anti-aliased edge pixel should not keep a light halo.
        const edgeTest = (() => {
          const c = PW.createCanvas(40, 40), x = PW.ctx2d(c); x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 40);
          const d = x.getImageData(0, 0, 40, 40);
          for (let y = 0; y < 40; y++) for (let xx = 10; xx < 40; xx++) { const i = (y * 40 + xx) * 4; const v = xx === 10 ? 0.5 : 1; d.data[i] = 255 - v * 255; d.data[i + 1] = 255 - v * 155; d.data[i + 2] = 255 - v * 255; }
          x.putImageData(d, 0, 0); return PW.makeSource(c, 'edge.png');
        })();
        const fr = await PW.runProcess(this, edgeTest, Object.assign({}, this.defaults, { bgMode: 'white', tolerance: 5 }), { scale: 1, final: true });
        const e = px(fr, 10, 20);
        return [
          { name: 'corners become transparent', ok: corner === 0, info: 'alpha ' + corner },
          { name: 'subject stays opaque', ok: ring === 255, info: 'alpha ' + ring },
          { name: 'enclosed hole kept when removing from the edges', ok: hole === 255, info: 'alpha ' + hole },
          { name: 'every-match removes the enclosed hole', ok: holeAll === 0, info: 'alpha ' + holeAll },
          { name: 'tolerance 60 removes more than 0', ok: r60 > r0 + 50, info: Math.round(r0) + ' -> ' + Math.round(r60) },
          { name: 'trim crops to the subject plus margin', ok: trimmed.width < W && trimmed.height < H && trimmed.width > W * 0.4, info: trimmed.width + 'x' + trimmed.height },
          { name: 'colour fill replaces the background', ok: cpx[0] > 250 && cpx[1] < 5 && cpx[3] === 255 },
          { name: 'defringe un-mixes the half pixel', ok: e[3] > 100 && e[3] < 160 && e[1] < 120 && e[0] < 30, info: Array.from(e).join(',') },
        ];
      })();
    },
  });

  PW.addStyle('remove-background', `
    .rb-pick .stage-canvas { cursor: crosshair; }
    .rb-found { display: flex; align-items: center; gap: 8px; }
    .rb-dot { flex: none; width: 14px; height: 14px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .2); }
    .stage.rb-bd-white .stage-view { background: #ffffff; }
    .stage.rb-bd-dark .stage-view { background: #24221f; }
    .stage.rb-bd-pink .stage-view { background: #ff5fa8; }
  `);
  PW.define('remove-background', Object.assign(tool, { testSample: 'white-bg.png' }));
})(window.PW);
