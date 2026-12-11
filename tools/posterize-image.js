/* Posterize: reduce each colour channel to a few flat levels. Same or separate levels per channel,
 * optional smoothing first, grayscale mode, and dithering (ordered Bayer, Floyd-Steinberg, Atkinson). */
(function (PW) {
  'use strict';

  /** Normalised Bayer matrix (side 2^k), values centred on 0 in -0.5..0.5. */
  function bayer(side) {
    let m = [[0]];
    while (m.length < side) {
      const n = m.length, o = [];
      for (let y = 0; y < n * 2; y++) { o.push([]); for (let x = 0; x < n * 2; x++) { const v = 4 * m[y % n][x % n]; o[y].push(v + [[0, 2], [3, 1]][y < n ? 0 : 1][x < n ? 0 : 1]); } }
      m = o;
    }
    const f = new Float32Array(side * side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) f[y * side + x] = (m[y][x] + 0.5) / (side * side) - 0.5;
    return f;
  }
  const BAYER4 = bayer(4), BAYER8 = bayer(8);

  /** Quantise a float value 0..255 to n levels. */
  const quant = (v, n) => { const s = 255 / (n - 1); const q = Math.round(Math.round(PW.clamp(v, 0, 255) / s) * s); return q > 255 ? 255 : q; };

  function render(canvas, o, scale) {
    let id = PW.getData(canvas);
    const sm = (o.smooth || 0) * scale;
    if (sm >= 0.5) id = PW.px.blur(id, sm);
    const d = id.data, w = id.width, h = id.height, n = w * h;
    const lv = o.perChannel ? [o.levelsR, o.levelsG, o.levelsB] : [o.levels, o.levels, o.levels];
    for (let c = 0; c < 3; c++) lv[c] = Math.round(PW.clamp(lv[c], 2, 64));
    if (o.gray) {
      for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = l; }
      lv[1] = lv[2] = lv[0];
    }
    const str = PW.clamp(o.ditherAmount, 0, 100) / 100;
    if (o.dither === 'bayer4' || o.dither === 'bayer8') {
      const m = o.dither === 'bayer4' ? BAYER4 : BAYER8, side = o.dither === 'bayer4' ? 4 : 8;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, off = m[(y % side) * side + (x % side)] * str;
        for (let c = 0; c < 3; c++) d[i + c] = quant(d[i + c] + off * (255 / (lv[c] - 1)), lv[c]);
      }
    } else if (o.dither === 'fs' || o.dither === 'atkinson') {
      const buf = new Float32Array(n * 3);
      for (let p = 0; p < n; p++) { buf[p * 3] = d[p * 4]; buf[p * 3 + 1] = d[p * 4 + 1]; buf[p * 3 + 2] = d[p * 4 + 2]; }
      const fs = o.dither === 'fs';
      const push = (x, y, c, e) => { if (x >= 0 && x < w && y < h) buf[(y * w + x) * 3 + c] += e; };
      for (let y = 0; y < h; y++) {
        const ltr = !o.serpentine || (y % 2 === 0);
        for (let xi = 0; xi < w; xi++) {
          const x = ltr ? xi : w - 1 - xi, dir = ltr ? 1 : -1, p = y * w + x;
          for (let c = 0; c < 3; c++) {
            const old = buf[p * 3 + c], nv = quant(old, lv[c]);
            buf[p * 3 + c] = nv;
            const e = (old - nv) * str;
            if (!e) continue;
            if (fs) {
              push(x + dir, y, c, e * 7 / 16); push(x - dir, y + 1, c, e * 3 / 16);
              push(x, y + 1, c, e * 5 / 16); push(x + dir, y + 1, c, e * 1 / 16);
            } else {
              const a = e / 8;
              push(x + dir, y, c, a); push(x + 2 * dir, y, c, a); push(x - dir, y + 1, c, a);
              push(x, y + 1, c, a); push(x + dir, y + 1, c, a); push(x, y + 2, c, a);
            }
          }
        }
      }
      for (let p = 0; p < n; p++) { d[p * 4] = buf[p * 3]; d[p * 4 + 1] = buf[p * 3 + 1]; d[p * 4 + 2] = buf[p * 3 + 2]; }
    } else {
      const luts = lv.map((l) => { const t = new Uint8Array(256); for (let v = 0; v < 256; v++) t[v] = quant(v, l); return t; });
      for (let i = 0; i < d.length; i += 4) { d[i] = luts[0][d[i]]; d[i + 1] = luts[1][d[i + 1]]; d[i + 2] = luts[2][d[i + 2]]; }
    }
    // Keep the original alpha (a smoothing pass may have softened it).
    if (sm >= 0.5) { const a = PW.getData(canvas).data; for (let i = 3; i < d.length; i += 4) d[i] = a[i]; }
    return id;
  }

  const lvl = { min: 2, max: 32, step: 1 };

  PW.define('posterize-image', PW.simpleTool({
    title: 'Drop images to posterize',
    hint: 'Add one image or a whole batch. Every image gets the same levels, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { levels: 4, perChannel: false, levelsR: 4, levelsG: 4, levelsB: 4, gray: false, dither: 'none', ditherAmount: 100, serpentine: true, smooth: 0 },
    presets: [
      { label: 'Pop art', values: { levels: 3, perChannel: false, gray: false, dither: 'none', smooth: 2 } },
      { label: 'Screen print', values: { levels: 2, perChannel: false, gray: false, dither: 'none', smooth: 3 } },
      { label: 'Retro 8-bit', values: { levels: 4, perChannel: false, gray: false, dither: 'bayer4', ditherAmount: 100, smooth: 0 } },
      { label: 'Comic', values: { levels: 5, perChannel: false, gray: false, dither: 'none', smooth: 4 } },
      { label: 'Gameboy-ish', values: { levels: 4, gray: true, perChannel: false, dither: 'bayer8', ditherAmount: 80, smooth: 0 } },
      { label: 'Subtle banding', values: { levels: 10, perChannel: false, gray: false, dither: 'none', smooth: 0 } },
      { label: 'Warm print', values: { perChannel: true, levelsR: 6, levelsG: 4, levelsB: 3, gray: false, dither: 'fs', ditherAmount: 60, smooth: 1 } },
    ],
    controls: [
      { type: 'slider', key: 'levels', label: 'Levels per channel', ...lvl, reset: 4, when: (s) => !s.perChannel, hint: '2 gives the boldest poster look. Higher keeps more detail.' },
      { type: 'toggle', key: 'perChannel', label: 'Separate levels for red, green and blue' },
      { type: 'slider', key: 'levelsR', label: 'Red levels', ...lvl, reset: 4, when: (s) => s.perChannel && !s.gray },
      { type: 'slider', key: 'levelsG', label: 'Green levels', ...lvl, reset: 4, when: (s) => s.perChannel && !s.gray },
      { type: 'slider', key: 'levelsB', label: 'Blue levels', ...lvl, reset: 4, when: (s) => s.perChannel && !s.gray },
      { type: 'toggle', key: 'gray', label: 'Grayscale first', hint: 'Flat gray tones only. Uses the red levels when levels are separate.' },
      { type: 'slider', key: 'smooth', label: 'Smooth first', min: 0, max: 12, step: 0.5, unit: ' px', reset: 0, hint: 'Softens noise so the flat areas come out cleaner.' },
      { type: 'section', label: 'Dithering' },
      { type: 'select', key: 'dither', label: 'Pattern', options: [['none', 'None (flat areas)'], ['bayer4', 'Ordered 4 × 4'], ['bayer8', 'Ordered 8 × 8'], ['fs', 'Floyd-Steinberg'], ['atkinson', 'Atkinson']],
        hint: 'Dithering mixes neighbouring levels to fake the tones in between.' },
      { type: 'slider', key: 'ditherAmount', label: 'Dither strength', min: 0, max: 100, unit: '%', reset: 100, when: (s) => s.dither !== 'none' },
      { type: 'toggle', key: 'serpentine', label: 'Serpentine scan', hint: 'Alternates direction each row to avoid streaks.', when: (s) => s.dither === 'fs' || s.dither === 'atkinson' },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-posterized',
    process: (src, o, ctx) => render(src.canvas, o, (ctx && ctx.scale) || 1),
    caption: (src, out, o) => src.name + ' · ' + (o.perChannel && !o.gray ? o.levelsR + '/' + o.levelsG + '/' + o.levelsB : o.levels) + ' levels' + (o.dither !== 'none' ? ', dithered' : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const values = (c, ch) => { const d = PW.getData(c).data, set = new Set(); for (let i = ch; i < d.length; i += 4) set.add(d[i]); return set; };
      const only = (set, allowed) => [...set].every((v) => allowed.includes(v));
      return (async () => {
        const s = t.small('photo.jpg', 200);
        const two = await run(s, { levels: 2 });
        const four = await run(s, { levels: 4 });
        const sep = await run(s, { perChannel: true, levelsR: 2, levelsG: 3, levelsB: 32 });
        const gc = PW.createCanvas(64, 64), gx = PW.ctx2d(gc); gx.fillStyle = 'rgb(128,128,128)'; gx.fillRect(0, 0, 64, 64);
        const fs = await run(PW.makeSource(gc, 'g.png'), { levels: 2, dither: 'fs' });
        const fsStats = t.stats(fs), fsVals = values(fs, 0);
        const all2 = [0, 1, 2].every((c) => only(values(two, c), [0, 255]));
        return [
          { name: '2 levels gives only 0 and 255', ok: all2 },
          { name: '4 levels gives only 0, 85, 170, 255', ok: [0, 1, 2].every((c) => only(values(four, c), [0, 85, 170, 255])) },
          { name: 'separate levels: red has 2 values, green has 3', ok: only(values(sep, 0), [0, 255]) && only(values(sep, 1), [0, 128, 255]) && values(sep, 2).size > 3, info: [...values(sep, 1)].join(',') },
          { name: 'Floyd-Steinberg on mid gray mixes black and white to about 50%', ok: only(fsVals, [0, 255]) && Math.abs(fsStats.mean - 128) < 6, info: fsStats.mean.toFixed(1) },
        ];
      })();
    },
  }));
})(window.PW);
