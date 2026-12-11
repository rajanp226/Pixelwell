/* Edge Detection: Sobel, Prewitt, Scharr, Laplacian and Canny (with non-maximum suppression and
 * hysteresis). Pre-blur, threshold, line thickness, colours, transparent background, and an overlay
 * mode that draws the lines over the original photo. */
(function (PW) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  function gaussPlane(src, w, h, sigma) {
    const a = Float32Array.from(src);
    if (sigma < 0.3) return a;
    if (sigma > 3) return boxGauss(a, w, h, sigma);
    const R = Math.ceil(sigma * 3), k = new Float32Array(2 * R + 1); let sum = 0;
    for (let i = -R; i <= R; i++) { k[i + R] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + R]; }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    const tmp = new Float32Array(a.length);
    for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) { let acc = 0; for (let i = -R; i <= R; i++) acc += a[row + clamp(x + i, 0, w - 1)] * k[i + R]; tmp[row + x] = acc; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let acc = 0; for (let i = -R; i <= R; i++) acc += tmp[clamp(y + i, 0, h - 1) * w + x] * k[i + R]; a[y * w + x] = acc; }
    return a;
  }

  /** Large blurs: three box passes approximate a gaussian at a fraction of the cost. */
  function boxGauss(a, w, h, sigma) {
    const r = Math.max(1, Math.round((Math.sqrt((12 * sigma * sigma) / 3 + 1) - 1) / 2)), k = 1 / (2 * r + 1), tmp = new Float32Array(a.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) {
        const row = y * w; let acc = 0;
        for (let x = -r; x <= r; x++) acc += a[row + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) { tmp[row + x] = acc * k; acc += a[row + Math.min(x + r + 1, w - 1)] - a[row + Math.max(x - r, 0)]; }
      }
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = acc * k; acc += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x]; }
      }
    }
    return a;
  }

  /* 3x3 gradient operators as [side weight, centre weight, normaliser so a full black-white step reads 255]. */
  const GRAD = { sobel: [1, 2, 4], prewitt: [1, 1, 3], scharr: [3, 10, 16] };

  /** Gradient magnitude (0..255+) and, if wanted, direction for each pixel. */
  function gradient(G, w, h, op, wantDir) {
    const [s, c, nrm] = GRAD[op] || GRAD.sobel, mag = new Float32Array(w * h), dir = wantDir ? new Float32Array(w * h) : null;
    for (let y = 0; y < h; y++) {
      const ym = Math.max(0, y - 1) * w, y0 = y * w, yp = Math.min(h - 1, y + 1) * w;
      for (let x = 0; x < w; x++) {
        const xm = Math.max(0, x - 1), xp = Math.min(w - 1, x + 1);
        const gx = (s * (G[ym + xp] - G[ym + xm]) + c * (G[y0 + xp] - G[y0 + xm]) + s * (G[yp + xp] - G[yp + xm])) / nrm;
        const gy = (s * (G[yp + xm] - G[ym + xm]) + c * (G[yp + x] - G[ym + x]) + s * (G[yp + xp] - G[ym + xp])) / nrm;
        mag[y0 + x] = Math.sqrt(gx * gx + gy * gy);
        if (dir) dir[y0 + x] = Math.atan2(gy, gx);
      }
    }
    return { mag, dir };
  }
  function laplacian(G, w, h) {
    const mag = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = G[y * w + x];
      const v = G[y * w + Math.max(0, x - 1)] + G[y * w + Math.min(w - 1, x + 1)] + G[Math.max(0, y - 1) * w + x] + G[Math.min(h - 1, y + 1) * w + x] - 4 * c;
      mag[y * w + x] = Math.abs(v);
    }
    return mag;
  }
  /** Canny: Sobel gradient, thin to one pixel by non-maximum suppression, then hysteresis. Returns 0/1. */
  function canny(G, w, h, lo, hi) {
    const { mag, dir } = gradient(G, w, h, 'sobel', true), n = w * h, nms = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = y * w + x, m = mag[p]; if (m === 0) continue;
      let a = dir[p] * 180 / Math.PI; if (a < 0) a += 180;
      let q, r;
      if (a < 22.5 || a >= 157.5) { q = mag[p - 1]; r = mag[p + 1]; }
      else if (a < 67.5) { q = mag[p - w - 1]; r = mag[p + w + 1]; }
      else if (a < 112.5) { q = mag[p - w]; r = mag[p + w]; }
      else { q = mag[p - w + 1]; r = mag[p + w - 1]; }
      // Ties break towards one side so a flat-topped ridge stays one pixel wide.
      if (m >= q && m > r) nms[p] = m;
    }
    const out = new Uint8Array(n), stack = [];
    for (let p = 0; p < n; p++) if (nms[p] >= hi && !out[p]) { out[p] = 1; stack.push(p); }
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx; if (!out[q] && nms[q] >= lo) { out[q] = 1; stack.push(q); }
      }
    }
    return out;
  }
  /** Grow lines with a disc-shaped max filter of radius r. */
  function dilate(e, w, h, r) {
    if (r < 0.5) return e;
    const R = Math.ceil(r), offs = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const dd = Math.hypot(dx, dy); if (dd <= r + 0.5) offs.push([dx, dy, clamp(r + 0.5 - dd, 0, 1)]);
    }
    // Quick reject: pixels with no edge anywhere in their (2R+1) square stay empty.
    const hm = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w; let last;
      // forward pass marks pixels within R after an edge, backward pass within R before.
      last = -1e9; for (let x = 0; x < w; x++) { if (e[row + x] > 0) last = x; if (x - last <= R) hm[row + x] = 1; }
      last = 1e9; for (let x = w - 1; x >= 0; x--) { if (e[row + x] > 0) last = x; if (last - x <= R) hm[row + x] = 1; }
    }
    const near = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) {
      let last = -1e9; for (let y = 0; y < h; y++) { if (hm[y * w + x]) last = y; if (y - last <= R) near[y * w + x] = 1; }
      last = 1e9; for (let y = h - 1; y >= 0; y--) { if (hm[y * w + x]) last = y; if (last - y <= R) near[y * w + x] = 1; }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!near[y * w + x]) continue;
      let m = 0;
      for (let k = 0; k < offs.length; k++) {
        const o = offs[k], xx = x + o[0], yy = y + o[1];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const v = e[yy * w + xx] * o[2]; if (v > m) { m = v; if (m >= 1) break; }
      }
      out[y * w + x] = m;
    }
    return out;
  }

  /** Edge strength 0..1 per pixel for the chosen operator and settings. */
  function edges(srcCanvas, o, scale) {
    const w = srcCanvas.width, h = srcCanvas.height, d = PW.getData(srcCanvas).data, n = w * h;
    let G = new Float32Array(n);
    for (let p = 0; p < n; p++) { const i = p * 4, a = d[i + 3] / 255; G[p] = lum(d[i], d[i + 1], d[i + 2]) * a + 255 * (1 - a); }
    G = gaussPlane(G, w, h, o.blur * scale);
    let e = new Float32Array(n);
    if (o.op === 'canny') {
      const c = canny(G, w, h, Math.min(o.low, o.high), Math.max(o.low, o.high));
      for (let p = 0; p < n; p++) e[p] = c[p];
    } else {
      const mag = o.op === 'laplacian' ? laplacian(G, w, h) : gradient(G, w, h, o.op, false).mag;
      const gain = o.gain / 100, th = o.threshold;
      for (let p = 0; p < n; p++) {
        const m = mag[p] * gain;
        e[p] = m < th ? 0 : o.binary ? 1 : Math.min(1, m / 255);
      }
    }
    const thick = Math.max(0, (o.thickness - 1) / 2) * Math.max(scale, 0.35);
    return dilate(e, w, h, thick);
  }

  function render(srcCanvas, o, scale) {
    const w = srcCanvas.width, h = srcCanvas.height, n = w * h, src = PW.getData(srcCanvas).data;
    const e = edges(srcCanvas, o, scale);
    let L = PW.hexToRgb(o.lineColor), B = PW.hexToRgb(o.bgColor);
    if (o.invert) { const t = L; L = B; B = t; }
    const out = PW.newImageData(w, h), od = out.data, op = o.opacity / 100;
    for (let p = 0; p < n; p++) {
      const i = p * 4, k = e[p];
      if (o.bgMode === 'photo') {
        const a = k * op;
        od[i] = src[i] + (L.r - src[i]) * a; od[i + 1] = src[i + 1] + (L.g - src[i + 1]) * a; od[i + 2] = src[i + 2] + (L.b - src[i + 2]) * a; od[i + 3] = src[i + 3];
      } else if (o.bgMode === 'transparent') {
        od[i] = L.r; od[i + 1] = L.g; od[i + 2] = L.b; od[i + 3] = Math.round(k * 255);
      } else {
        od[i] = B.r + (L.r - B.r) * k; od[i + 1] = B.g + (L.g - B.g) * k; od[i + 2] = B.b + (L.b - B.b) * k; od[i + 3] = 255;
      }
    }
    return out;
  }

  PW.define('edge-detection', PW.simpleTool({
    title: 'Drop an image to find its edges',
    hint: 'Sobel, Prewitt, Scharr, Laplacian or Canny. Draw the lines on a colour, on transparency, or over the photo.',
    defaults: { op: 'sobel', blur: 1, gain: 200, threshold: 20, binary: false, low: 15, high: 40, thickness: 1, lineColor: '#ffffff', bgColor: '#000000', invert: false, bgMode: 'solid', opacity: 100 },
    presets: [
      { label: 'Neon lines', values: { op: 'sobel', blur: 1, gain: 220, threshold: 25, binary: false, lineColor: '#5ef2ff', bgColor: '#0a0f1f', invert: false, bgMode: 'solid', thickness: 1 } },
      { label: 'Line drawing', values: { op: 'canny', blur: 1.6, low: 20, high: 60, lineColor: '#ffffff', bgColor: '#151515', invert: true, bgMode: 'solid', thickness: 2 } },
      { label: 'Blueprint', values: { op: 'scharr', blur: 1, gain: 160, threshold: 30, binary: true, lineColor: '#e6f0ff', bgColor: '#0b3d91', invert: false, bgMode: 'solid', thickness: 1 } },
      { label: 'Outline overlay', values: { op: 'canny', blur: 2, low: 25, high: 70, lineColor: '#ff3b6b', bgMode: 'photo', opacity: 90, thickness: 2, invert: false } },
    ],
    controls: [
      { type: 'select', key: 'op', label: 'Operator', options: [['sobel', 'Sobel'], ['prewitt', 'Prewitt'], ['scharr', 'Scharr'], ['laplacian', 'Laplacian'], ['canny', 'Canny']] },
      { type: 'slider', key: 'blur', label: 'Pre-blur', min: 0, max: 10, step: 0.1, unit: ' px', reset: 1, hint: 'Smooths noise before looking for edges.' },
      { type: 'row', when: (s) => s.op === 'canny', items: [
        { type: 'slider', key: 'low', label: 'Low threshold', min: 0, max: 255, reset: 15 },
        { type: 'slider', key: 'high', label: 'High threshold', min: 0, max: 255, reset: 40 }] },
      { type: 'note', when: (s) => s.op === 'canny', text: 'Strong edges above the high threshold are kept, and weaker ones above the low threshold only where they connect to a strong edge.' },
      { type: 'slider', key: 'gain', label: 'Strength', min: 25, max: 500, unit: '%', reset: 200, when: (s) => s.op !== 'canny' },
      { type: 'slider', key: 'threshold', label: 'Threshold', min: 0, max: 255, reset: 20, when: (s) => s.op !== 'canny', hint: 'Edges weaker than this are dropped.' },
      { type: 'toggle', key: 'binary', label: 'Solid lines', hint: 'Every edge above the threshold at full strength.', when: (s) => s.op !== 'canny' },
      { type: 'slider', key: 'thickness', label: 'Line thickness', min: 1, max: 12, step: 0.5, unit: ' px', reset: 1 },
      { type: 'section', label: 'Colours' },
      { type: 'seg', key: 'bgMode', label: 'Background', options: [['solid', 'Colour'], ['transparent', 'Transparent'], ['photo', 'Original']] },
      { type: 'row', items: [
        { type: 'color', key: 'lineColor', label: 'Lines', swatches: ['#ffffff', '#111111', '#5ef2ff', '#ff3b6b', '#ffd23f'] },
        { type: 'color', key: 'bgColor', label: 'Background', when: (s) => s.bgMode === 'solid', swatches: ['#000000', '#ffffff', '#0a0f1f', '#0b3d91', '#f5efe3'] }] },
      { type: 'toggle', key: 'invert', label: 'Invert', hint: 'Swap the line and background colours, for dark lines on white.' },
      { type: 'slider', key: 'opacity', label: 'Line opacity', min: 0, max: 100, unit: '%', reset: 100, when: (s) => s.bgMode === 'photo' },
    ],
    process(src, o, ctx) { return render(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1); },
    suffix: '-edges',
    caption: (src, out, o) => src.name + ' · ' + ({ sobel: 'Sobel', prewitt: 'Prewitt', scharr: 'Scharr', laplacian: 'Laplacian', canny: 'Canny' })[o.op],
    selfTest(t) {
      const def = this;
      const W = 100, H = 60;
      const step = () => { const c = PW.createCanvas(W, H), x = PW.ctx2d(c); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.fillRect(50, 0, 50, H); return PW.makeSource(c, 'step.png'); };
      const flat = () => { const c = PW.createCanvas(W, H), x = PW.ctx2d(c); x.fillStyle = '#7a8a9a'; x.fillRect(0, 0, W, H); return PW.makeSource(c, 'flat.png'); };
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const lit = (c, lv) => { const d = PW.getData(c).data, cols = []; let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4] > (lv == null ? 127 : lv)) { n++; cols.push(x); } return { n, cols }; };
      return (async () => {
        const res = [];
        const cn = lit(await run(step(), { op: 'canny', blur: 1, low: 20, high: 60 }));
        const near = cn.cols.every((x) => x >= 47 && x <= 52);
        res.push({ name: 'Canny finds a thin line on a hard edge', ok: cn.n >= H * 0.9 && cn.n <= H * 2 && near, info: cn.n + ' px, columns ' + Math.min(...cn.cols) + '..' + Math.max(...cn.cols) });
        const cf = lit(await run(flat(), { op: 'canny', blur: 1, low: 5, high: 10 }));
        res.push({ name: 'Canny finds nothing on a flat area', ok: cf.n === 0 });
        let flatOk = true; const info = [];
        for (const op of ['sobel', 'prewitt', 'scharr', 'laplacian']) {
          const f = lit(await run(flat(), { op, threshold: 0, gain: 500 }), 0).n, e = lit(await run(step(), { op, threshold: 20 }), 30).n;
          info.push(op + ' ' + f + '/' + e);
          if (f || e < H) flatOk = false;
        }
        res.push({ name: 'every operator: edge on the step, nothing on flat', ok: flatOk, info: info.join(', ') });
        const thin = lit(await run(step(), { op: 'canny', thickness: 1 })).n, thick = lit(await run(step(), { op: 'canny', thickness: 7 })).n;
        res.push({ name: 'line thickness widens the lines', ok: thick > thin * 4, info: thin + ' -> ' + thick });
        const tr = PW.getData(await run(flat(), { bgMode: 'transparent' })).data; let clear = true; for (let i = 3; i < tr.length; i += 4) if (tr[i]) { clear = false; break; }
        res.push({ name: 'transparent background has no background pixels', ok: clear });
        const inv = PW.getData(await run(flat(), { invert: true })).data;
        res.push({ name: 'invert gives dark lines on white', ok: inv[0] === 255 && lit(await run(step(), { invert: true })).n > W * H * 0.8 });
        const s = t.small('photo.jpg', 160);
        const d0 = t.diff(await run(s, { bgMode: 'photo', opacity: 0 }), s.canvas), d1 = t.diff(await run(s, { bgMode: 'photo', opacity: 100, op: 'canny', lineColor: '#ff00ff' }), s.canvas);
        res.push({ name: 'overlay at opacity 0 is the original photo, at 100 it adds lines', ok: d0 < 0.002 && d1 > 0.0005, info: d0.toFixed(4) + ' / ' + d1.toFixed(4) });
        return res;
      })();
    },
  }));
})(window.PW);
