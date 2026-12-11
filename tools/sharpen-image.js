/* Sharpen Image: unsharp mask (amount, radius, threshold) or high-pass overlay sharpening for a
 * clarity look, with an option to sharpen brightness only so edges never pick up colour fringes. */
(function (PW) {
  'use strict';

  /* Gaussian blur of one float plane, in place. Exact kernel for small sigma, three box passes above. */
  function boxH(src, dst, w, hh, r) {
    const inv = 1 / (r + r + 1);
    for (let y = 0; y < hh; y++) {
      const row = y * w; let acc = 0;
      for (let x = -r - 1; x < r; x++) acc += src[row + (x < 0 ? 0 : x > w - 1 ? w - 1 : x)];
      for (let x = 0; x < w; x++) { acc += src[row + Math.min(x + r, w - 1)] - src[row + Math.max(x - r - 1, 0)]; dst[row + x] = acc * inv; }
    }
  }
  function boxV(src, dst, w, hh, r) {
    const inv = 1 / (r + r + 1);
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r - 1; y < r; y++) acc += src[(y < 0 ? 0 : y > hh - 1 ? hh - 1 : y) * w + x];
      for (let y = 0; y < hh; y++) { acc += src[Math.min(y + r, hh - 1) * w + x] - src[Math.max(y - r - 1, 0) * w + x]; dst[y * w + x] = acc * inv; }
    }
  }
  function gaussPlane(p, w, hh, sigma, tmp) {
    if (sigma <= 4) {
      const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(r * 2 + 1); let sum = 0;
      for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + r]; }
      for (let i = 0; i < k.length; i++) k[i] /= sum;
      for (let y = 0; y < hh; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let acc = 0;
          for (let i = -r; i <= r; i++) { let xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; acc += p[row + xx] * k[i + r]; }
          tmp[row + x] = acc;
        }
      }
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) { let yy = y + i; yy = yy < 0 ? 0 : yy >= hh ? hh - 1 : yy; acc += tmp[yy * w + x] * k[i + r]; }
        p[y * w + x] = acc;
      }
      return;
    }
    const n = 3, wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    for (let i = 0; i < n; i++) { const r = ((i < m ? wl : wl + 2) - 1) / 2; boxH(p, tmp, w, hh, r); boxV(tmp, p, w, hh, r); }
  }

  /** Blur several planes; when the image has transparency, weight by alpha so clear pixels do not bleed in. */
  function blurPlanes(planes, alpha, w, hh, sigma) {
    const tmp = new Float32Array(w * hh);
    if (!alpha) return planes.map((p) => { const q = new Float32Array(p); gaussPlane(q, w, hh, sigma, tmp); return q; });
    const wa = new Float32Array(alpha); gaussPlane(wa, w, hh, sigma, tmp);
    return planes.map((p) => {
      const q = new Float32Array(p.length);
      for (let i = 0; i < q.length; i++) q[i] = p[i] * alpha[i];
      gaussPlane(q, w, hh, sigma, tmp);
      for (let i = 0; i < q.length; i++) q[i] = wa[i] > 1e-4 ? q[i] / wa[i] : p[i];
      return q;
    });
  }

  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

  function sharpen(canvas, o, scale) {
    const d = PW.getData(canvas), s = d.data, w = d.width, hh = d.height, n = w * hh;
    const out = PW.newImageData(w, hh), od = out.data;
    od.set(s);
    const amount = o.amount / 100;
    if (amount <= 0) return out;
    const hp = o.mode === 'highpass';
    const sigma = Math.max(0.4, (hp ? o.hpRadius : o.radius) * scale);
    const t = o.threshold;
    let hasAlpha = false;
    for (let i = 3; i < s.length; i += 4) if (s[i] < 255) { hasAlpha = true; break; }
    const alpha = hasAlpha ? (() => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = s[i * 4 + 3] / 255; return a; })() : null;

    // Detail -> change, for one value v (0..255) with its blurred value b.
    const change = (v, b) => {
      let diff = v - b;
      if (t > 0) diff *= smooth((Math.abs(diff) - t * 0.5) / (t * 0.5));
      if (hp) { const x = v / 255; return amount * 2 * diff * (x < 0.5 ? x : 1 - x); } // overlay of a high-pass layer
      return amount * diff;
    };

    if (o.lumaOnly) {
      const L = new Float32Array(n);
      for (let i = 0; i < n; i++) L[i] = PW.luma(s[i * 4], s[i * 4 + 1], s[i * 4 + 2]);
      const B = blurPlanes([L], alpha, w, hh, sigma)[0];
      for (let i = 0; i < n; i++) {
        const dl = change(L[i], B[i]); if (!dl) continue;
        const j = i * 4;
        od[j] = s[j] + dl; od[j + 1] = s[j + 1] + dl; od[j + 2] = s[j + 2] + dl;
      }
    } else {
      const P = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
      for (let i = 0; i < n; i++) { P[0][i] = s[i * 4]; P[1][i] = s[i * 4 + 1]; P[2][i] = s[i * 4 + 2]; }
      const B = blurPlanes(P, alpha, w, hh, sigma);
      for (let c = 0; c < 3; c++) {
        const p = P[c], b = B[c];
        for (let i = 0; i < n; i++) od[i * 4 + c] = p[i] + change(p[i], b[i]);
      }
    }
    return out;
  }

  const tool = PW.simpleTool({
    title: 'Drop a photo to sharpen',
    hint: 'Drag the before and after handle to compare. Zoom to 1:1 to judge fine detail.',
    suffix: '-sharpened',
    previewMax: 2400,
    defaults: { mode: 'usm', amount: 100, radius: 1, hpRadius: 4, threshold: 2, lumaOnly: true },
    presets: [
      { label: 'Gentle', values: { mode: 'usm', amount: 50, radius: 0.8, threshold: 4, lumaOnly: true } },
      { label: 'Standard', values: { mode: 'usm', amount: 100, radius: 1, threshold: 2, lumaOnly: true } },
      { label: 'Strong', values: { mode: 'usm', amount: 200, radius: 1.5, threshold: 1, lumaOnly: true } },
      { label: 'Web output', values: { mode: 'usm', amount: 80, radius: 0.5, threshold: 0, lumaOnly: true } },
      { label: 'Portrait safe', values: { mode: 'usm', amount: 90, radius: 1.4, threshold: 14, lumaOnly: true } },
      { label: 'Clarity', values: { mode: 'highpass', amount: 70, hpRadius: 24, threshold: 0, lumaOnly: true } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Method', options: [['usm', 'Unsharp mask'], ['highpass', 'High pass']] },
      { type: 'note', text: 'Classic sharpening. Small radius for fine detail, bigger radius for punch.', when: (s) => s.mode === 'usm' },
      { type: 'note', text: 'Blends a high-pass layer in overlay mode. It eases off in deep shadows and bright highlights. A large radius gives a clarity look.', when: (s) => s.mode === 'highpass' },
      { type: 'slider', key: 'amount', label: 'Amount', min: 0, max: 500, unit: '%', reset: 100 },
      { type: 'slider', key: 'radius', label: 'Radius', min: 0.2, max: 10, step: 0.1, unit: ' px', reset: 1, when: (s) => s.mode === 'usm' },
      { type: 'slider', key: 'hpRadius', label: 'Radius', min: 1, max: 80, step: 0.5, unit: ' px', reset: 4, when: (s) => s.mode === 'highpass' },
      { type: 'slider', key: 'threshold', label: 'Threshold', min: 0, max: 64, unit: '', reset: 2, hint: 'Skips small differences, so skin, sky and noise stay smooth.' },
      { type: 'toggle', key: 'lumaOnly', label: 'Sharpen brightness only', hint: 'Avoids coloured fringes along edges.' },
    ],
    process(src, o, ctx) {
      return sharpen(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1);
    },
    caption(src, out, o) {
      return src.name + ' · ' + (o.mode === 'highpass' ? 'high pass ' + o.hpRadius + ' px' : 'unsharp mask ' + o.radius + ' px') + ', ' + o.amount + '% · ' + src.width + ' × ' + src.height;
    },
    selfTest(t) {
      const run = (src, o) => PW.runProcess(tool, src, Object.assign({}, tool.defaults, o), { scale: 1, final: true });
      // A soft grey step edge with a little texture on the left half.
      const edge = (() => {
        const c = PW.createCanvas(80, 40), x = PW.ctx2d(c);
        x.fillStyle = 'rgb(80,80,80)'; x.fillRect(0, 0, 80, 40); x.fillStyle = 'rgb(170,170,170)'; x.fillRect(40, 0, 40, 40);
        const d = x.getImageData(0, 0, 80, 40), r = PW.rng(3);
        const L = new Float32Array(80 * 40); for (let i = 0; i < L.length; i++) L[i] = d.data[i * 4];
        gaussPlane(L, 80, 40, 1, new Float32Array(L.length));
        for (let i = 0; i < L.length; i++) { const v = L[i] + ((i % 80) < 25 ? (r() - 0.5) * 4 : 0); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; }
        x.putImageData(d, 0, 0); return PW.makeSource(c, 'edge.png');
      })();
      const colour = (() => {
        const c = PW.createCanvas(60, 20), x = PW.ctx2d(c);
        x.fillStyle = '#c83c28'; x.fillRect(0, 0, 30, 20); x.fillStyle = '#2850c8'; x.fillRect(30, 0, 30, 20);
        return PW.makeSource(c, 'colour.png');
      })();
      const row = (c, y) => { const d = PW.getData(c).data, w = c.width, out = []; for (let x = 0; x < w; x++) out.push(d[(y * w + x) * 4]); return out; };
      const slope = (r) => { let m = 0; for (let i = 1; i < r.length; i++) m = Math.max(m, Math.abs(r[i] - r[i - 1])); return m; };
      const region = (a, b, x0, x1) => { const da = PW.getData(a).data, db = PW.getData(b).data, w = a.width; let m = 0; for (let y = 0; y < a.height; y++) for (let x = x0; x < x1; x++) m = Math.max(m, Math.abs(da[(y * w + x) * 4] - db[(y * w + x) * 4])); return m; };
      return (async () => {
        const base = row(edge.canvas, 20);
        const usm = await run(edge, { amount: 150, radius: 1.5, threshold: 0 });
        const r1 = row(usm, 20);
        const zero = await run(edge, { amount: 0 });
        const thr = await run(edge, { amount: 150, radius: 1.5, threshold: 8 });
        const hp = await run(edge, { mode: 'highpass', amount: 100, hpRadius: 4, threshold: 0 });
        const lum = await run(colour, { amount: 150, radius: 1.5, threshold: 0, lumaOnly: true });
        const rgb = await run(colour, { amount: 150, radius: 1.5, threshold: 0, lumaOnly: false });
        const deltas = (c) => { const a = PW.getData(colour.canvas).data, b = PW.getData(c).data; let spread = 0, moved = 0; for (let i = 0; i < a.length; i += 4) { const d0 = b[i] - a[i], d1 = b[i + 1] - a[i + 1], d2 = b[i + 2] - a[i + 2]; if (d0 || d1 || d2) moved++; spread = Math.max(spread, Math.max(d0, d1, d2) - Math.min(d0, d1, d2)); } return { spread, moved }; };
        const dl = deltas(lum), dr = deltas(rgb);
        return [
          { name: 'unsharp mask raises edge contrast', ok: slope(r1) > slope(base) * 1.25 && Math.max(...r1.slice(40)) > Math.max(...base.slice(40)) + 5, info: slope(base).toFixed(1) + ' -> ' + slope(r1).toFixed(1) + ', peak ' + Math.max(...base.slice(40)) + ' -> ' + Math.max(...r1.slice(40)) },
          { name: 'amount 0 leaves the image unchanged', ok: t.diff(zero, edge.canvas) === 0 },
          { name: 'threshold keeps fine texture untouched but still sharpens the edge', ok: region(thr, edge.canvas, 0, 22) === 0 && region(thr, edge.canvas, 36, 44) > 5, info: region(thr, edge.canvas, 0, 22) + ' / ' + region(thr, edge.canvas, 36, 44) },
          { name: 'high pass raises edge contrast', ok: slope(row(hp, 20)) > slope(base) * 1.2 },
          { name: 'brightness-only sharpening adds no colour fringes', ok: dl.moved > 0 && dl.spread <= 1 && dr.spread > 10, info: 'spread ' + dl.spread + ' vs ' + dr.spread },
        ];
      })();
    },
  });

  PW.define('sharpen-image', tool);
})(window.PW);
