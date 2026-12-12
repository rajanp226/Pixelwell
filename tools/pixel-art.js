/* Pixel Art Maker: average the image into blocks, map it to a retro palette (or an automatic one),
 * dither if wanted, add an outline and grid lines, and save at pixel size or scaled up with hard edges. */
(function (PW) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const hx = (list) => list.map((s) => { const c = PW.hexToRgb(s); return [c.r, c.g, c.b]; });
  const uniq = (list) => Array.from(new Set(list.map((s) => s.toLowerCase())));

  const NES = uniq(['#7c7c7c', '#0000fc', '#0000bc', '#4428bc', '#940084', '#a80020', '#a81000', '#881400', '#503000', '#007800', '#006800', '#005800', '#004058', '#000000',
    '#bcbcbc', '#0078f8', '#0058f8', '#6844fc', '#d800cc', '#e40058', '#f83800', '#e45c10', '#ac7c00', '#00b800', '#00a800', '#00a844', '#008888',
    '#f8f8f8', '#3cbcfc', '#6888fc', '#9878f8', '#f878f8', '#f85898', '#f87858', '#fca044', '#f8b800', '#b8f818', '#58d854', '#58f898', '#00e8d8', '#787878',
    '#fcfcfc', '#a4e4fc', '#b8b8f8', '#d8b8f8', '#f8b8f8', '#f8a4c0', '#f0d0b0', '#fce0a8', '#f8d878', '#d8f878', '#b8f8b8', '#b8f8d8', '#00fcfc', '#f8d8f8']);
  const PALETTES = {
    gameboy: { label: 'Game Boy', colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'] },
    nes: { label: 'NES', colors: NES },
    pico8: { label: 'PICO-8', colors: ['#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa'] },
    cga: { label: 'CGA', colors: ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa', '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'] },
    c64: { label: 'Commodore 64', colors: ['#000000', '#ffffff', '#68372b', '#70a4b2', '#6f3d86', '#588d43', '#352879', '#b8c76f', '#6f4f25', '#433900', '#9a6759', '#444444', '#6c6c6c', '#9ad284', '#6c5eb5', '#959595'] },
    pw32: { label: 'Pocketnimbus 32', colors: [
      '#1a1423', '#2e2238', '#4a3352', '#6e4a6b', '#9a6b86', '#c793a4', '#f0c7c4', '#fff4e6',
      '#3b1f1f', '#6b2b26', '#a63c2f', '#d9603b', '#f2934a', '#f7c26b', '#fbe39b',
      '#1f3b2a', '#2f5e3a', '#4a8c43', '#7cbf4e', '#b8e070',
      '#14263d', '#1f4a6b', '#2f77a0', '#4cb0cf', '#8ee0e8',
      '#3d2f2a', '#6b5444', '#a07d5e', '#cfae86', '#5a5f6b', '#9aa0aa', '#e8e9ec'] },
    onebit: { label: '1-bit', colors: ['#000000', '#ffffff'] },
  };
  const PALETTE_OPTS = [['original', 'Original colours'], ['auto', 'Automatic (best colours)'], ['gameboy', 'Game Boy (4)'], ['nes', 'NES (' + NES.length + ')'], ['pico8', 'PICO-8 (16)'],
    ['cga', 'CGA (16)'], ['c64', 'Commodore 64 (16)'], ['grayscale', 'Grayscale'], ['onebit', '1-bit (black and white)'], ['pw32', 'Pocketnimbus 32']];

  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  /** Perceptual-ish colour distance ("redmean"), squared. */
  function dist2(r1, g1, b1, r2, g2, b2) {
    const rm = (r1 + r2) / 2, dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
    return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
  }
  function nearestFn(pal) {
    const cache = new Int16Array(1 << 18).fill(-1);
    return (r, g, b) => {
      r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
      const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      const hit = cache[key]; if (hit >= 0) return hit;
      // Search at the cell centre of the cache key so every colour in the key gets the same answer.
      const cr = (r >> 2) * 4 + 2, cg = (g >> 2) * 4 + 2, cb = (b >> 2) * 4 + 2;
      let best = 0, bd = Infinity;
      for (let k = 0; k < pal.length; k++) { const p = pal[k], dd = dist2(cr, cg, cb, p[0], p[1], p[2]); if (dd < bd) { bd = dd; best = k; } }
      cache[key] = best; return best;
    };
  }

  /** Automatic palette: median cut, then a few rounds of k-means. Deterministic. */
  function autoPalette(px, k) {
    const pts = px.filter((p) => p[3] >= 128);
    if (!pts.length) return [[0, 0, 0]];
    let boxes = [pts];
    while (boxes.length < k) {
      let bi = -1, bestRange = 0, bestCh = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) { let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } if (hi - lo > bestRange) { bestRange = hi - lo; bi = i; bestCh = c; } }
      });
      if (bi < 0 || bestRange === 0) break;
      const b = boxes[bi].slice().sort((p, q) => p[bestCh] - q[bestCh]), mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    let cent = boxes.map((b) => { const s = [0, 0, 0]; for (const p of b) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map((v) => v / b.length); });
    for (let it = 0; it < 8; it++) {
      const sum = cent.map(() => [0, 0, 0, 0]);
      for (const p of pts) {
        let best = 0, bd = Infinity;
        for (let j = 0; j < cent.length; j++) { const c = cent[j], dd = dist2(p[0], p[1], p[2], c[0], c[1], c[2]); if (dd < bd) { bd = dd; best = j; } }
        const s = sum[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
      }
      cent = cent.map((c, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : c));
    }
    return cent.map((c) => c.map(Math.round));
  }

  /* Block averages are cached per source and block size so slider moves stay quick. */
  let cache = { src: null, b: 0, data: null };
  function blocks(full, b) {
    if (cache.src === full && cache.b === b) return cache.data;
    const W = full.width, H = full.height, d = PW.getData(full.canvas).data;
    const gw = Math.ceil(W / b), gh = Math.ceil(H / b), acc = new Float64Array(gw * gh * 5);
    for (let y = 0; y < H; y++) {
      const gy = ((y / b) | 0) * gw;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, a = d[i + 3], k = (gy + ((x / b) | 0)) * 5;
        acc[k] += d[i] * a; acc[k + 1] += d[i + 1] * a; acc[k + 2] += d[i + 2] * a; acc[k + 3] += a; acc[k + 4]++;
      }
    }
    const px = new Array(gw * gh);
    for (let p = 0; p < gw * gh; p++) {
      const k = p * 5, a = acc[k + 3];
      px[p] = a ? [acc[k] / a, acc[k + 1] / a, acc[k + 2] / a, a / acc[k + 4]] : [0, 0, 0, 0];
    }
    cache = { src: full, b, data: { gw, gh, px } };
    return cache.data;
  }

  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const BAYER8 = (() => { const m = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) m.push(BAYER4[(y & 3) * 4 + (x & 3)] * 4 + [0, 2, 3, 1][((y >> 2) & 1) * 2 + ((x >> 2) & 1)]); return m; })();

  /** Build the pixel grid: returns { gw, gh, rgba: Uint8ClampedArray, used: number of colours }. */
  function pixelGrid(full, o) {
    const b = Math.max(1, Math.round(o.block));
    const { gw, gh, px } = blocks(full, b), n = gw * gh;
    // Tone and colour adjustments on the averaged cells.
    const sat = 1 + o.saturation / 100, con = 1 + o.contrast / 100;
    const cells = px.map((p) => {
      let r = p[0], g = p[1], bl = p[2];
      if (sat !== 1) { const y = lum(r, g, bl); r = y + (r - y) * sat; g = y + (g - y) * sat; bl = y + (bl - y) * sat; }
      if (con !== 1) { r = 128 + (r - 128) * con; g = 128 + (g - 128) * con; bl = 128 + (bl - 128) * con; }
      return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(bl, 0, 255), p[3] >= 128 ? 255 : 0];
    });
    let pal = null;
    const count = Math.round(clamp(o.colors, 2, 64));
    if (o.palette === 'auto') pal = autoPalette(cells, count);
    else if (o.palette === 'grayscale') { pal = []; for (let i = 0; i < count; i++) { const v = Math.round((i * 255) / (count - 1)); pal.push([v, v, v]); } }
    else if (PALETTES[o.palette]) pal = hx(PALETTES[o.palette].colors);

    const rgba = new Uint8ClampedArray(n * 4);
    if (!pal) {
      for (let p = 0; p < n; p++) { const c = cells[p]; rgba[p * 4] = Math.round(c[0]); rgba[p * 4 + 1] = Math.round(c[1]); rgba[p * 4 + 2] = Math.round(c[2]); rgba[p * 4 + 3] = c[3]; }
    } else {
      const near = nearestFn(pal);
      const grey = o.palette === 'grayscale' || o.palette === 'onebit';
      const work = cells.map((c) => (grey ? [lum(c[0], c[1], c[2]), lum(c[0], c[1], c[2]), lum(c[0], c[1], c[2]), c[3]] : c.slice()));
      const spread = (grey ? 255 / (pal.length - 1) : 255 / Math.max(1.5, Math.cbrt(pal.length))) * (o.ditherAmt / 100);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const p = y * gw + x, c = work[p];
        if (!c[3]) continue;
        let r = c[0], g = c[1], bl = c[2];
        if (o.dither === 'bayer4' || o.dither === 'bayer8') {
          const big = o.dither === 'bayer8', m = big ? BAYER8 : BAYER4, sz = big ? 8 : 4, t = ((m[(y % sz) * sz + (x % sz)] + 0.5) / (sz * sz) - 0.5) * spread;
          r += t; g += t; bl += t;
        }
        const k = near(Math.round(r), Math.round(g), Math.round(bl)), q = pal[k];
        rgba[p * 4] = q[0]; rgba[p * 4 + 1] = q[1]; rgba[p * 4 + 2] = q[2]; rgba[p * 4 + 3] = 255;
        if (o.dither === 'fs') {
          const s = o.ditherAmt / 100, er = (r - q[0]) * s, eg = (g - q[1]) * s, eb = (bl - q[2]) * s;
          const push = (xx, yy, f) => { if (xx < 0 || xx >= gw || yy >= gh) return; const w2 = work[yy * gw + xx]; if (!w2[3]) return; w2[0] += er * f; w2[1] += eg * f; w2[2] += eb * f; };
          push(x + 1, y, 7 / 16); push(x - 1, y + 1, 3 / 16); push(x, y + 1, 5 / 16); push(x + 1, y + 1, 1 / 16);
        }
      }
    }

    if (o.outline) {
      // Darkest palette colour, or a darkened cell colour for the original palette.
      let oc = null;
      if (pal) { oc = pal.reduce((a, c) => (lum(c[0], c[1], c[2]) < lum(a[0], a[1], a[2]) ? c : a), pal[0]); }
      const src = rgba.slice(), sens = o.outlineSens;
      const L = (p) => lum(src[p * 4], src[p * 4 + 1], src[p * 4 + 2]);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const p = y * gw + x; if (!src[p * 4 + 3]) continue;
        let edge = false;
        const nb = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
        for (const [xx, yy] of nb) {
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const q = yy * gw + xx;
          if (!src[q * 4 + 3]) { edge = true; break; }
          // Inside the shape: outline the darker side of strong edges.
          if (sens > 0 && L(q) - L(p) > 255 * (1 - sens / 100) * 0.6 + 12) { edge = true; break; }
        }
        if (!edge) continue;
        const c = oc || [src[p * 4] * 0.35, src[p * 4 + 1] * 0.35, src[p * 4 + 2] * 0.35];
        rgba[p * 4] = c[0]; rgba[p * 4 + 1] = c[1]; rgba[p * 4 + 2] = c[2];
      }
    }
    const used = new Set(); for (let p = 0; p < n; p++) if (rgba[p * 4 + 3]) used.add((rgba[p * 4] << 16) | (rgba[p * 4 + 1] << 8) | rgba[p * 4 + 2]);
    return { gw, gh, rgba, used: used.size, b };
  }

  /** Scale the grid up by an integer factor with hard edges, drawing grid lines if asked. */
  function upscale(grid, f, o, cropW, cropH) {
    const { gw, gh, rgba } = grid;
    const W = cropW || gw * f, H = cropH || gh * f, out = PW.newImageData(W, H), od = out.data;
    const gc = PW.hexToRgb(o.gridColor), ga = o.gridOpacity / 100, lines = o.grid && f >= 3;
    for (let y = 0; y < H; y++) {
      const gy = (y / f) | 0, onY = lines && (y % f === 0);
      for (let x = 0; x < W; x++) {
        const gx = (x / f) | 0, p = (gy * gw + gx) * 4, i = (y * W + x) * 4;
        let r = rgba[p], g = rgba[p + 1], b = rgba[p + 2], a = rgba[p + 3];
        if (lines && (onY || x % f === 0)) {
          if (a) { r += (gc.r - r) * ga; g += (gc.g - g) * ga; b += (gc.b - b) * ga; }
          else { r = gc.r; g = gc.g; b = gc.b; a = Math.round(ga * 255); }
        }
        od[i] = r; od[i + 1] = g; od[i + 2] = b; od[i + 3] = a;
      }
    }
    return out;
  }

  function factorFor(o, grid) { return o.scaleOut === 'match' ? grid.b : Math.max(1, Math.round(+o.scaleOut)); }

  let lastInfo = '';
  PW.define('pixel-art', PW.simpleTool({
    title: 'Drop an image to make pixel art',
    hint: 'Pick a block size and a retro palette. The PNG can be saved at true pixel size or scaled up with crisp edges.',
    compare: true,
    defaults: { block: 8, palette: 'pico8', colors: 16, dither: 'none', ditherAmt: 100, saturation: 10, contrast: 5, outline: false, outlineSens: 0, grid: false, gridColor: '#000000', gridOpacity: 25, scaleOut: 'match' },
    presets: [
      { label: 'Game Boy', values: { block: 6, palette: 'gameboy', dither: 'bayer4', ditherAmt: 70, scaleOut: 'match' } },
      { label: 'NES', values: { block: 8, palette: 'nes', dither: 'none', saturation: 20 } },
      { label: 'PICO-8', values: { block: 10, palette: 'pico8', dither: 'fs', ditherAmt: 60 } },
      { label: 'Sprite', values: { block: 12, palette: 'auto', colors: 12, dither: 'none', outline: true, outlineSens: 40, grid: true } },
      { label: 'Newsprint 1-bit', values: { block: 3, palette: 'onebit', dither: 'bayer8', ditherAmt: 100 } },
    ],
    controls: [
      { type: 'slider', key: 'block', label: 'Block size', min: 2, max: 64, unit: ' px', reset: 8, hint: 'Each pixel of the art covers this many pixels of the original.' },
      { type: 'select', key: 'palette', label: 'Palette', options: PALETTE_OPTS },
      { type: 'custom', render: () => PW.h('div', { class: 'swatches', id: 'pxa-swatches', style: { flexWrap: 'wrap' } }),
        sync: (el, s) => {
          PW.clear(el);
          const list = PALETTES[s.palette] ? PALETTES[s.palette].colors : s.palette === 'grayscale' ? Array.from({ length: Math.round(s.colors) }, (_, i) => { const v = Math.round((i * 255) / (Math.round(s.colors) - 1)); return PW.rgbToHex(v, v, v); }) : [];
          list.slice(0, 64).forEach((c) => el.appendChild(PW.h('span', { class: 'swatch', title: c, style: { background: c, cursor: 'default' } })));
          el.hidden = !list.length;
        } },
      { type: 'slider', key: 'colors', label: 'Colour count', min: 2, max: 64, reset: 16, when: (s) => s.palette === 'auto' || s.palette === 'grayscale' },
      { type: 'select', key: 'dither', label: 'Dithering', options: [['none', 'None'], ['fs', 'Floyd–Steinberg'], ['bayer4', 'Bayer 4×4'], ['bayer8', 'Bayer 8×8']], when: (s) => s.palette !== 'original' },
      { type: 'slider', key: 'ditherAmt', label: 'Dither strength', min: 0, max: 100, unit: '%', reset: 100, when: (s) => s.palette !== 'original' && s.dither !== 'none' },
      { type: 'row', items: [
        { type: 'slider', key: 'saturation', label: 'Saturation', min: -100, max: 100, reset: 10 },
        { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 5 }] },
      { type: 'section', label: 'Lines' },
      { type: 'toggle', key: 'outline', label: 'Outline', hint: 'Dark edge pixels around shapes, in the darkest palette colour.' },
      { type: 'slider', key: 'outlineSens', label: 'Inner outlines', min: 0, max: 100, unit: '%', reset: 0, when: (s) => s.outline, hint: 'At 0, only edges next to transparency are outlined.' },
      { type: 'toggle', key: 'grid', label: 'Grid lines', hint: 'Shown when each art pixel is 3 or more pixels wide.' },
      { type: 'row', when: (s) => s.grid, items: [
        { type: 'color', key: 'gridColor', label: 'Grid colour' },
        { type: 'slider', key: 'gridOpacity', label: 'Grid opacity', min: 5, max: 100, unit: '%', reset: 25 }] },
      { type: 'section', label: 'Output' },
      { type: 'select', key: 'scaleOut', label: 'Output size', options: [['match', 'Same size as the original'], [1, '1× (one pixel per block)'], [2, '2×'], [3, '3×'], [4, '4×'], [6, '6×'], [8, '8×'], [10, '10×'], [12, '12×'], [16, '16×']] },
      { type: 'custom', render: () => PW.h('p', { class: 'panel-note', id: 'pxa-info' }, 'Scaling always uses nearest neighbour, so pixels stay sharp.') },
    ],
    formats: ['png'],
    format: 'png',
    suffix: '-pixel-art',
    process(src, o, ctx) {
      const full = src.full || src;
      const grid = pixelGrid(full, o);
      const f = factorFor(o, grid);
      const match = o.scaleOut === 'match';
      if (ctx && ctx.final) return upscale(grid, f, o, match ? full.width : 0, match ? full.height : 0);
      // Preview: same grid, scaled to fit the preview size (never more than the export factor).
      const outW = match ? full.width : grid.gw * f;
      lastInfo = grid.gw + ' × ' + grid.gh + ' art pixels, ' + grid.used + ' colours used. Saves at ' + outW + ' × ' + (match ? full.height : grid.gh * f) + ' px.';
      const pf = Math.max(1, Math.min(f, Math.floor(1400 / Math.max(grid.gw, grid.gh)) || 1));
      return upscale(grid, pf, o, match && pf === f ? full.width : 0, match && pf === f ? full.height : 0);
    },
    afterRender(api) { const n = api.panel && api.panel.querySelector('#pxa-info'); if (n && lastInfo) n.textContent = lastInfo + ' Scaling uses nearest neighbour, so pixels stay sharp.'; },
    caption: (src, out, o) => src.name + ' · ' + (PALETTES[o.palette] ? PALETTES[o.palette].label : o.palette === 'auto' ? o.colors + ' automatic colours' : o.palette === 'grayscale' ? o.colors + ' greys' : 'original colours') + ', ' + o.block + ' px blocks',
    selfTest(t) {
      const def = this;
      const s = t.small('photo.jpg', 200);
      const run = (o, src) => PW.runProcess(def, src || s, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const colours = (c) => { const d = PW.getData(c).data, set = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3]) set.add(PW.rgbToHex(d[i], d[i + 1], d[i + 2])); return set; };
      return (async () => {
        const res = [];
        const gbSet = new Set(PALETTES.gameboy.colors);
        let gbOk = true;
        for (const dith of ['none', 'fs', 'bayer4', 'bayer8']) for (const outline of [false, true]) { const cs = colours(await run({ palette: 'gameboy', dither: dith, outline, outlineSens: 50 })); if ([...cs].some((c) => !gbSet.has(c))) gbOk = false; }
        res.push({ name: 'Game Boy palette uses only its 4 colours (all dithers, outline)', ok: gbOk });
        const nes = new Set(NES); res.push({ name: 'NES output stays in the NES palette', ok: [...colours(await run({ palette: 'nes', dither: 'fs' }))].every((c) => nes.has(c)) });
        const one = colours(await run({ palette: 'onebit', dither: 'bayer8' }));
        res.push({ name: '1-bit is black and white only', ok: [...one].every((c) => c === '#000000' || c === '#ffffff') && one.size === 2 });
        const auto = colours(await run({ palette: 'auto', colors: 6 }));
        res.push({ name: 'automatic palette with 6 colours uses at most 6', ok: auto.size <= 6 && auto.size >= 3, info: auto.size + ' colours' });
        const gw = Math.ceil(s.width / 8), gh = Math.ceil(s.height / 8);
        const one1 = await run({ scaleOut: 1 }), four = await run({ scaleOut: 4 }), match = await run({ scaleOut: 'match' });
        res.push({ name: 'output sizes: 1×, 4× and original size', ok: one1.width === gw && one1.height === gh && four.width === gw * 4 && four.height === gh * 4 && match.width === s.width && match.height === s.height, info: one1.width + '×' + one1.height + ', ' + four.width + '×' + four.height });
        // Scaled-up pixels are crisp: every 4x4 block is one colour.
        const fd = PW.getData(four).data; let crisp = true;
        for (let y = 0; y < four.height && crisp; y += 4) for (let x = 0; x < four.width; x += 4) { const i = (y * four.width + x) * 4, j = ((y + 3) * four.width + x + 3) * 4; if (fd[i] !== fd[j] || fd[i + 1] !== fd[j + 1]) { crisp = false; break; } }
        res.push({ name: 'upscaling is nearest neighbour', ok: crisp });
        // Grid lines change the first row and column of each block only.
        const gridOut = PW.getData(await run({ scaleOut: 8, grid: true, gridColor: '#ff00ff', gridOpacity: 100 })).data, W8 = gw * 8;
        res.push({ name: 'grid lines sit on block borders', ok: gridOut[0] === 255 && gridOut[2] === 255 && gridOut[1] === 0 && !(gridOut[(4 * W8 + 4) * 4] === 255 && gridOut[(4 * W8 + 4) * 4 + 1] === 0) });
        // Dithering changes the result.
        res.push({ name: 'dithering methods differ from none', ok: t.diff(await run({ palette: 'gameboy', dither: 'fs' }), await run({ palette: 'gameboy', dither: 'none' })) > 0.003 && t.diff(await run({ palette: 'gameboy', dither: 'bayer4' }), await run({ palette: 'gameboy', dither: 'bayer8' })) > 0.002 });
        // Outline around transparency on the logo sample.
        const logo = t.small('logo.png', 160);
        const blacks = (c) => { const d = PW.getData(c).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && !d[i] && !d[i + 1] && !d[i + 2]) k++; return k; };
        const b0 = blacks(await run({ palette: 'pico8', outline: false, scaleOut: 1, block: 4 }, logo)), b1 = blacks(await run({ palette: 'pico8', outline: true, scaleOut: 1, block: 4 }, logo));
        res.push({ name: 'outline adds edge pixels in the darkest palette colour', ok: b1 > b0 + 20, info: b0 + ' -> ' + b1 });
        return res;
      })();
    },
  }));
})(window.PW);
