/* Film Grain: seeded analog grain in mono or colour, with size, roughness, softness and a tone response.
 * The export builds grain at full resolution. The preview builds it at preview size with matched
 * strength, so what you see is what you save. */
(function (PW) {
  'use strict';

  /* ---------------- noise ---------------- */
  function hash(x, y, s) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  /** Roughly normal value (mean 0, sd 1) for a lattice point. */
  const gval = (x, y, s) => (hash(x, y, s) + hash(x, y, s + 7919) + hash(x, y, s + 15887) - 1.5) * 2;

  /** Value-noise field with cells of `cell` pixels (1 = one value per pixel). */
  function field(w, hh, cell, seed) {
    const out = new Float32Array(w * hh);
    if (cell <= 1.0001) {
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) out[y * w + x] = gval(x, y, seed);
      return out;
    }
    // Lattice turned by an odd angle so the cells never line up with the pixel grid.
    const ca = Math.cos(0.4636), sa = Math.sin(0.4636), inv = 1 / cell;
    const us = [0, w * ca, hh * sa, w * ca + hh * sa].map((v) => v * inv), vs = [0, -w * sa, hh * ca, -w * sa + hh * ca].map((v) => v * inv);
    const u0 = Math.floor(Math.min(...us)) - 1, v0 = Math.floor(Math.min(...vs)) - 1;
    const lw = Math.ceil(Math.max(...us)) - u0 + 3, lh = Math.ceil(Math.max(...vs)) - v0 + 3, lat = new Float32Array(lw * lh);
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) lat[j * lw + i] = gval(i + u0, j + v0, seed);
    for (let y = 0; y < hh; y++) {
      let u = (y * sa) * inv - u0, v = (y * ca) * inv - v0;
      const du = ca * inv, dv = -sa * inv;
      for (let x = 0; x < w; x++, u += du, v += dv) {
        const i = u | 0, j = v | 0; let fx = u - i, fy = v - j;
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        const r0 = j * lw + i, r1 = r0 + lw;
        const a = lat[r0], b = lat[r0 + 1], c = lat[r1], d = lat[r1 + 1];
        out[y * w + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
      }
    }
    return out;
  }
  function gaussPlane(p, w, hh, sigma) {
    if (sigma < 0.3) return;
    const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(r * 2 + 1), tmp = new Float32Array(p.length); let sum = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      let acc = 0; for (let i = -r; i <= r; i++) { let xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; acc += p[y * w + xx] * k[i + r]; }
      tmp[y * w + x] = acc;
    }
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      let acc = 0; for (let i = -r; i <= r; i++) { let yy = y + i; yy = yy < 0 ? 0 : yy >= hh ? hh - 1 : yy; acc += tmp[yy * w + x] * k[i + r]; }
      p[y * w + x] = acc;
    }
  }
  function normalise(p) {
    let s = 0, s2 = 0; const n = p.length;
    for (let i = 0; i < n; i++) { s += p[i]; s2 += p[i] * p[i]; }
    const m = s / n, sd = Math.sqrt(Math.max(1e-9, s2 / n - m * m));
    for (let i = 0; i < n; i++) p[i] = (p[i] - m) / sd;
    return p;
  }

  /** One grain layer at pixel scale `px` (1 at full size, below 1 in previews), sd 1 at full size. */
  function grainLayer(w, hh, o, seed, px) {
    const cell = Math.max(1, o.size * px), rough = o.roughness / 100;
    const g = field(w, hh, cell, seed);
    if (rough > 0) {
      const coarse = field(w, hh, Math.max(1, o.size * 2.6 * px), seed + 101);
      const clump = field(w, hh, Math.max(1, o.size * 6 * px), seed + 202);
      for (let i = 0; i < g.length; i++) g[i] = g[i] * (1 - 0.45 * rough) * (1 + 0.5 * rough * clump[i]) + coarse[i] * 0.8 * rough;
    }
    gaussPlane(g, w, hh, (o.softness / 100) * o.size * 0.7 * px);
    return normalise(g);
  }

  /** How much grain survives when a full-size grain image is shrunk by `scale` (measured, cached). */
  const attCache = {};
  function attenuation(o, scale) {
    if (scale >= 0.98) return 1;
    const b = Math.max(1, Math.round(1 / scale));
    const key = [o.size, o.roughness, o.softness, b].join('|');
    if (attCache[key]) return attCache[key];
    const n = Math.min(1024, 48 * b) - (Math.min(1024, 48 * b) % b), g = grainLayer(n, n, o, 4242, 1), m = n / b;
    const small = new Float32Array(m * m);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) small[((y / b) | 0) * m + ((x / b) | 0)] += g[y * n + x] / (b * b);
    let s = 0, s2 = 0; for (let i = 0; i < small.length; i++) { s += small[i]; s2 += small[i] * small[i]; }
    const mean = s / small.length;
    return (attCache[key] = Math.sqrt(Math.max(0, s2 / small.length - mean * mean)));
  }

  function weight(resp, L) {
    if (resp === 'shadows') return 0.25 + 1.5 * (1 - L) * (1 - L);
    if (resp === 'highlights') return 0.25 + 1.5 * L * L;
    if (resp === 'midtones') return 0.25 + 3 * L * (1 - L);
    return 1;
  }

  function addGrain(canvas, o, scale) {
    const d = PW.getData(canvas), s = d.data, w = d.width, hh = d.height, n = w * hh;
    const out = PW.newImageData(w, hh), od = out.data; od.set(s);
    const amp = (o.amount / 100) * 48 * attenuation(o, scale);
    if (amp <= 0) return out;
    const seed = (o.seed | 0) * 7 + 1;
    const mono = grainLayer(w, hh, o, seed, scale);
    let ch = null;
    if (o.color === 'colour') {
      const c = o.chroma / 100, k = 1 / Math.sqrt((1 - c) * (1 - c) + c * c);
      ch = [11, 23, 37].map((off) => {
        const g = grainLayer(w, hh, o, seed + off * 1009, scale);
        for (let i = 0; i < n; i++) g[i] = (mono[i] * (1 - c) + g[i] * c) * k;
        return g;
      });
    }
    for (let i = 0; i < n; i++) {
      const j = i * 4, a = amp * weight(o.response, PW.luma(s[j], s[j + 1], s[j + 2]) / 255);
      if (ch) { od[j] = s[j] + a * ch[0][i]; od[j + 1] = s[j + 1] + a * ch[1][i]; od[j + 2] = s[j + 2] + a * ch[2][i]; }
      else { const v = a * mono[i]; od[j] = s[j] + v; od[j + 1] = s[j + 1] + v; od[j + 2] = s[j + 2] + v; }
    }
    return out;
  }

  const tool = PW.simpleTool({
    title: 'Drop a photo to add film grain',
    suffix: '-grain',
    previewMax: 1400,
    defaults: { amount: 30, size: 1.6, roughness: 40, softness: 20, color: 'mono', chroma: 50, response: 'midtones', seed: 1 },
    presets: [
      { label: 'Fine 35mm', values: { amount: 16, size: 1.1, roughness: 20, softness: 30, color: 'mono', response: 'midtones' } },
      { label: '400 speed', values: { amount: 30, size: 1.6, roughness: 40, softness: 20, color: 'mono', response: 'midtones' } },
      { label: '3200 push', values: { amount: 58, size: 2.6, roughness: 78, softness: 8, color: 'mono', response: 'shadows' } },
      { label: 'Colour negative', values: { amount: 28, size: 1.8, roughness: 45, softness: 25, color: 'colour', chroma: 60, response: 'shadows' } },
    ],
    controls: [
      { type: 'slider', key: 'amount', label: 'Amount', min: 0, max: 100, unit: '%', reset: 30 },
      { type: 'slider', key: 'size', label: 'Grain size', min: 1, max: 6, step: 0.1, unit: ' px', reset: 1.6 },
      { type: 'slider', key: 'roughness', label: 'Roughness', min: 0, max: 100, unit: '%', reset: 40, hint: 'Higher values clump the grain unevenly, like fast film.' },
      { type: 'slider', key: 'softness', label: 'Softness', min: 0, max: 100, unit: '%', reset: 20 },
      { type: 'seg', key: 'color', label: 'Grain', options: [['mono', 'Mono'], ['colour', 'Colour']] },
      { type: 'slider', key: 'chroma', label: 'Colour strength', min: 0, max: 100, unit: '%', reset: 50, when: (s) => s.color === 'colour' },
      { type: 'seg', key: 'response', label: 'Most grain in', options: [['shadows', 'Shadows'], ['midtones', 'Midtones'], ['even', 'Even'], ['highlights', 'Highlights']] },
      { type: 'section', label: 'Pattern' },
      { type: 'row', items: [
        { type: 'number', key: 'seed', label: 'Seed', min: 1, max: 999999, step: 1 },
        { type: 'button', label: 'New grain', icon: 'dices', onClick: (s, emit) => { s.seed = 1 + Math.floor(Math.random() * 999998); emit('seed'); } },
      ] },
      { type: 'note', text: 'The same seed always gives the same grain, so a batch of photos can match.' },
    ],
    process(src, o, ctx) {
      return addGrain(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1);
    },
    caption(src, out, o) {
      return src.name + ' · ' + (o.color === 'colour' ? 'colour' : 'mono') + ' grain, ' + o.amount + '% · seed ' + o.seed + ' · ' + src.width + ' × ' + src.height;
    },
    selfTest(t) {
      const run = (src, o, scale) => PW.runProcess(tool, src, Object.assign({}, tool.defaults, o), { scale: scale || 1, final: !scale });
      const s = t.small('photo.jpg', 360);
      const resid = (a, b, x0, x1) => { // mean and sd of a - b (luma) in columns x0..x1
        const da = PW.getData(a).data, db = PW.getData(b).data, w = a.width; let n = 0, m = 0, m2 = 0;
        x0 = x0 || 0; x1 = x1 || w;
        for (let y = 0; y < a.height; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, v = PW.luma(da[i], da[i + 1], da[i + 2]) - PW.luma(db[i], db[i + 1], db[i + 2]); n++; m += v; m2 += v * v; }
        m /= n; return { mean: m, sd: Math.sqrt(m2 / n - m * m) };
      };
      const boxDown = (c, b) => { // exact area average by an integer factor
        const d = PW.getData(c), w = Math.floor(d.width / b), hh = Math.floor(d.height / b), o = PW.newImageData(w, hh);
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
          let acc = 0; for (let yy = 0; yy < b; yy++) for (let xx = 0; xx < b; xx++) acc += d.data[((y * b + yy) * d.width + x * b + xx) * 4 + k];
          o.data[(y * w + x) * 4 + k] = acc / (b * b);
        }
        return PW.putData(o);
      };
      // A flat grey card, dark on the left and light on the right.
      const card = PW.createCanvas(200, 100), cx = PW.ctx2d(card);
      cx.fillStyle = 'rgb(40,40,40)'; cx.fillRect(0, 0, 100, 100); cx.fillStyle = 'rgb(215,215,215)'; cx.fillRect(100, 0, 100, 100);
      const cardSrc = PW.makeSource(card, 'card.png');
      return (async () => {
        const g = await run(s, { amount: 40, seed: 5 });
        const r = resid(g, s.canvas), base = t.stats(s.canvas), after = t.stats(g);
        const again = await run(s, { amount: 40, seed: 5 }), other = await run(s, { amount: 40, seed: 6 });
        const none = await run(s, { amount: 0 });
        const sh = await run(cardSrc, { amount: 40, response: 'shadows' }), hi = await run(cardSrc, { amount: 40, response: 'highlights' });
        const shD = resid(sh, card, 0, 100).sd, shL = resid(sh, card, 100, 200).sd, hiD = resid(hi, card, 0, 100).sd, hiL = resid(hi, card, 100, 200).sd;
        const mono = await run(cardSrc, { amount: 40, color: 'mono' }), col = await run(cardSrc, { amount: 40, color: 'colour', chroma: 80 });
        const chan = (c) => { const d = PW.getData(c).data; let diff = 0; for (let i = 0; i < d.length; i += 4) diff = Math.max(diff, Math.abs(d[i] - d[i + 2])); return diff; };
        // Preview vs export: full-size grain shrunk by 2 should match grain made directly on the half-size preview.
        const big = t.small('photo.jpg', 720), bigOut = await run(big, { amount: 40, size: 1.5, seed: 9 });
        const half = boxDown(big.canvas, 2), shrunk = boxDown(bigOut, 2);
        const prev = await run(PW.makeSource(half, 'half.png'), { amount: 40, size: 1.5, seed: 9 }, 0.5);
        const sdFull = resid(shrunk, half).sd, sdPrev = resid(prev, half).sd;
        return [
          { name: 'grain adds variance', ok: r.sd > 4, info: 'sd ' + r.sd.toFixed(2) },
          { name: 'grain keeps the mean brightness', ok: Math.abs(after.mean - base.mean) < 1.5, info: base.mean.toFixed(2) + ' -> ' + after.mean.toFixed(2) },
          { name: 'same seed gives the same grain, a new seed does not', ok: t.diff(g, again) === 0 && t.diff(g, other) > 0.005 },
          { name: 'amount 0 leaves the image unchanged', ok: t.diff(none, s.canvas) === 0 },
          { name: 'tone response moves the grain', ok: shD > shL * 1.5 && hiL > hiD * 1.5, info: shD.toFixed(1) + '/' + shL.toFixed(1) + ', ' + hiD.toFixed(1) + '/' + hiL.toFixed(1) },
          { name: 'mono grain is neutral, colour grain is not', ok: chan(mono) === 0 && chan(col) > 10 },
          { name: 'preview grain matches the shrunk full-size grain', ok: sdPrev / sdFull > 0.8 && sdPrev / sdFull < 1.25, info: sdFull.toFixed(2) + ' vs ' + sdPrev.toFixed(2) },
        ];
      })();
    },
  });

  PW.define('film-grain', tool);
})(window.PW);
