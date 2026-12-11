/* Image Effects: 28 effects, each with its own settings, picked from a searchable grid
 * that shows each effect on your own photo. A mix slider blends the result with the original. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('image-effects', [
    '.fx-search{position:relative;margin-bottom:8px}',
    '.fx-search .pw-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--faint);pointer-events:none}',
    '.fx-search input{padding-left:32px}',
    '.fx-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-height:340px;overflow:auto;padding:2px}',
    '.fx-chip{display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:4px 4px 5px;border:1px solid var(--line);border-radius:10px;background:var(--surface);cursor:pointer;font:500 11.5px/1.2 var(--font);color:var(--ink-2);text-align:center;transition:border-color .2s,transform .2s var(--spring),background .2s}',
    '.fx-chip:hover{border-color:var(--line-2);transform:translateY(-1px)}',
    '.fx-chip.on{border-color:var(--ink);background:var(--ink);color:var(--paper)}',
    '.fx-chip canvas{width:100%;aspect-ratio:1;border-radius:7px;display:block;background:var(--paper-2)}',
    '.fx-chip span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.fx-empty{grid-column:1/-1;color:var(--muted);font-size:13px;padding:10px 4px}',
    '@media (max-width:420px){.fx-grid{grid-template-columns:repeat(3,1fr)}}',
  ].join(''));

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const c255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function hash(x, y, s) { let n = (x * 374761393 + y * 668265263 + (s | 0) * 1442695041) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
  const copy = (d) => PW.px.copy(d);
  function mapPx(d, fn) {
    const o = copy(d), a = o.data;
    for (let i = 0; i < a.length; i += 4) fn(a, i);
    return o;
  }
  /** Bilinear sample of ImageData at (x, y) with edge clamping; writes 4 channels into out at oi. */
  function sample(s, w, hh, x, y, out, oi) {
    x = clamp(x, 0, w - 1); y = clamp(y, 0, hh - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, hh - 1);
    const fx = x - x0, fy = y - y0;
    const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
    for (let c = 0; c < 4; c++) {
      const top = s[i00 + c] + (s[i10 + c] - s[i00 + c]) * fx, bot = s[i01 + c] + (s[i11 + c] - s[i01 + c]) * fx;
      out[oi + c] = top + (bot - top) * fy;
    }
  }
  /** Generic inverse-mapping distortion: fn(x, y) -> [sx, sy]. */
  function warp(d, fn) {
    const w = d.width, hh = d.height, s = d.data, o = PW.newImageData(w, hh), od = o.data;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const p = fn(x + 0.5, y + 0.5);
      sample(s, w, hh, p[0] - 0.5, p[1] - 0.5, od, (y * w + x) * 4);
    }
    return o;
  }
  const mirror = (v, n) => { const p = 2 * n; v = ((v % p) + p) % p; return v >= n ? p - v - 0.001 : v; };

  /* ------------------------------------------------------------------ *
   * The effects. Each: id, label, tags, controls (keys unique per effect),
   * defaults, fn(imageData, opts, s) where s scales pixel sizes (preview < 1).
   * ------------------------------------------------------------------ */
  const EFFECTS = [
    { id: 'grayscale', label: 'Grayscale', tags: 'black white mono greyscale',
      defaults: { gsMode: 'luminosity' },
      controls: [{ type: 'seg', key: 'gsMode', label: 'Method', options: [['luminosity', 'Luminosity'], ['average', 'Average'], ['desaturate', 'Desaturate']] }],
      fn: (d, o) => mapPx(d, (a, i) => {
        const r = a[i], g = a[i + 1], b = a[i + 2];
        const v = o.gsMode === 'average' ? (r + g + b) / 3 : o.gsMode === 'desaturate' ? (Math.max(r, g, b) + Math.min(r, g, b)) / 2 : 0.299 * r + 0.587 * g + 0.114 * b;
        a[i] = a[i + 1] = a[i + 2] = Math.round(v);
      }) },
    { id: 'sepia', label: 'Sepia', tags: 'vintage old brown',
      defaults: { sepiaAmt: 100 },
      controls: [{ type: 'slider', key: 'sepiaAmt', label: 'Amount', min: 0, max: 100, unit: '%', reset: 100 }],
      fn: (d, o) => { const k = o.sepiaAmt / 100; return mapPx(d, (a, i) => {
        const r = a[i], g = a[i + 1], b = a[i + 2];
        a[i] = c255(r + (0.393 * r + 0.769 * g + 0.189 * b - r) * k);
        a[i + 1] = c255(g + (0.349 * r + 0.686 * g + 0.168 * b - g) * k);
        a[i + 2] = c255(b + (0.272 * r + 0.534 * g + 0.131 * b - b) * k);
      }); } },
    { id: 'invert', label: 'Invert', tags: 'negative',
      defaults: {}, controls: [],
      fn: (d) => mapPx(d, (a, i) => { a[i] = 255 - a[i]; a[i + 1] = 255 - a[i + 1]; a[i + 2] = 255 - a[i + 2]; }) },
    { id: 'posterize', label: 'Posterize', tags: 'levels poster flat',
      defaults: { posterLevels: 4 },
      controls: [{ type: 'slider', key: 'posterLevels', label: 'Levels per channel', min: 2, max: 32, reset: 4 }],
      fn: (d, o) => { const n = Math.round(o.posterLevels) - 1, lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = Math.round(Math.round((v / 255) * n) * 255 / n); return mapPx(d, (a, i) => { a[i] = lut[a[i]]; a[i + 1] = lut[a[i + 1]]; a[i + 2] = lut[a[i + 2]]; }); } },
    { id: 'threshold', label: 'Threshold', tags: 'two tone stencil black white',
      defaults: { thLevel: 128, thDark: '#111111', thLight: '#ffffff' },
      controls: [
        { type: 'slider', key: 'thLevel', label: 'Level', min: 0, max: 255, reset: 128 },
        { type: 'row', items: [
          { type: 'color', key: 'thDark', label: 'Dark colour' },
          { type: 'color', key: 'thLight', label: 'Light colour' }] },
      ],
      fn: (d, o) => { const A = PW.hexToRgb(o.thDark), B = PW.hexToRgb(o.thLight); return mapPx(d, (a, i) => { const c = lum(a[i], a[i + 1], a[i + 2]) >= o.thLevel ? B : A; a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }); } },
    { id: 'duotone', label: 'Duotone', tags: 'two tone gradient map colour',
      defaults: { duoDark: '#1d2b53', duoLight: '#ff9f7a' },
      controls: [{ type: 'row', items: [
        { type: 'color', key: 'duoDark', label: 'Shadows' },
        { type: 'color', key: 'duoLight', label: 'Highlights' }] }],
      fn: (d, o) => { const A = PW.hexToRgb(o.duoDark), B = PW.hexToRgb(o.duoLight); return mapPx(d, (a, i) => { const t = lum(a[i], a[i + 1], a[i + 2]) / 255; a[i] = A.r + (B.r - A.r) * t; a[i + 1] = A.g + (B.g - A.g) * t; a[i + 2] = A.b + (B.b - A.b) * t; }); } },
    { id: 'halftone', label: 'Halftone', tags: 'dots comic print newspaper',
      defaults: { htCell: 10, htAngle: 45, htInk: '#151515', htPaper: '#fbf7ef' },
      controls: [
        { type: 'slider', key: 'htCell', label: 'Dot spacing', min: 3, max: 60, unit: ' px', reset: 10 },
        { type: 'slider', key: 'htAngle', label: 'Screen angle', min: 0, max: 90, unit: '°', reset: 45 },
        { type: 'row', items: [
          { type: 'color', key: 'htInk', label: 'Ink' },
          { type: 'color', key: 'htPaper', label: 'Paper' }] },
      ],
      fn: (d, o, s) => {
        const w = d.width, hh = d.height, src = d.data, cell = Math.max(2, o.htCell * s);
        const c = PW.createCanvas(w, hh), x = PW.ctx2d(c);
        x.fillStyle = o.htPaper; x.fillRect(0, 0, w, hh); x.fillStyle = o.htInk;
        const ang = (o.htAngle * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
        const R = Math.hypot(w, hh), n = Math.ceil(R / cell) + 1;
        for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) {
          // cell centre in rotated screen space, mapped back to the image
          const cu = (u + 0.5) * cell, cv = (v + 0.5) * cell;
          const px = w / 2 + cu * ca - cv * sa, py = hh / 2 + cu * sa + cv * ca;
          if (px < -cell || py < -cell || px > w + cell || py > hh + cell) continue;
          const sx = clamp(Math.round(px), 0, w - 1), sy = clamp(Math.round(py), 0, hh - 1), i = (sy * w + sx) * 4;
          const dark = 1 - lum(src[i], src[i + 1], src[i + 2]) / 255;
          if (dark <= 0.01) continue;
          // area of the dot matches the darkness of the cell
          const r = Math.min(cell * 0.75, Math.sqrt((dark * cell * cell) / Math.PI));
          x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
        }
        const out = PW.getData(c), od = out.data;
        for (let i = 3; i < od.length; i += 4) od[i] = src[i];
        return out;
      } },
    { id: 'sketch', label: 'Sketch', tags: 'pencil drawing line art',
      defaults: { skDetail: 8, skDark: 60 },
      controls: [
        { type: 'slider', key: 'skDetail', label: 'Line width', min: 1, max: 30, unit: ' px', reset: 8 },
        { type: 'slider', key: 'skDark', label: 'Darkness', min: 0, max: 100, unit: '%', reset: 60 },
      ],
      fn: (d, o, s) => {
        const g = mapPx(d, (a, i) => { const l = lum(a[i], a[i + 1], a[i + 2]); a[i] = a[i + 1] = a[i + 2] = 255 - l; });
        const b = PW.px.blur(g, Math.max(0.5, o.skDetail * s)).data, gam = 1 + (o.skDark / 100) * 3;
        return mapPx(d, (a, i) => {
          const base = lum(a[i], a[i + 1], a[i + 2]), inv = b[i];
          let v = inv >= 255 ? 255 : Math.min(255, (base * 255) / (255 - inv));
          v = 255 * Math.pow(v / 255, gam);
          a[i] = a[i + 1] = a[i + 2] = v;
        });
      } },
    { id: 'edges', label: 'Edges', tags: 'outline line art sobel contour',
      defaults: { edgeGain: 100, edgeInvert: true },
      controls: [
        { type: 'slider', key: 'edgeGain', label: 'Strength', min: 10, max: 400, unit: '%', reset: 100 },
        { type: 'toggle', key: 'edgeInvert', label: 'Dark lines on white' },
      ],
      fn: (d, o) => {
        const m = PW.px.sobel(d), k = o.edgeGain / 100;
        return mapPx(d, (a, i) => { let v = Math.min(255, m[i >> 2] * 4 * k); if (o.edgeInvert) v = 255 - v; a[i] = a[i + 1] = a[i + 2] = v; });
      } },
    { id: 'solarize', label: 'Solarize', tags: 'sabattier darkroom',
      defaults: { solTh: 128 },
      controls: [{ type: 'slider', key: 'solTh', label: 'Threshold', min: 0, max: 255, reset: 128 }],
      fn: (d, o) => mapPx(d, (a, i) => { for (let c = 0; c < 3; c++) if (a[i + c] > o.solTh) a[i + c] = 255 - a[i + c]; }) },
    { id: 'emboss', label: 'Emboss', tags: 'relief stamp 3d',
      defaults: { embStr: 100, embAngle: 135, embColor: false },
      controls: [
        { type: 'slider', key: 'embStr', label: 'Strength', min: 10, max: 400, unit: '%', reset: 100 },
        { type: 'slider', key: 'embAngle', label: 'Light angle', min: 0, max: 360, unit: '°', reset: 135 },
        { type: 'toggle', key: 'embColor', label: 'Keep colour' },
      ],
      fn: (d, o) => {
        const w = d.width, hh = d.height, s = d.data, g = new Float32Array(w * hh);
        for (let i = 0; i < w * hh; i++) g[i] = lum(s[i * 4], s[i * 4 + 1], s[i * 4 + 2]);
        const at = (x, y) => g[clamp(y, 0, hh - 1) * w + clamp(x, 0, w - 1)];
        const t = (o.embAngle * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), k = o.embStr / 100 / 2;
        const out = PW.newImageData(w, hh), od = out.data;
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
          const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
          const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
          const v = -(gx * ca + gy * sa) * k, i = (y * w + x) * 4;
          if (o.embColor) { od[i] = s[i] + v; od[i + 1] = s[i + 1] + v; od[i + 2] = s[i + 2] + v; }
          else od[i] = od[i + 1] = od[i + 2] = 128 + v;
          od[i + 3] = s[i + 3];
        }
        return out;
      } },
    { id: 'oil', label: 'Oil paint', tags: 'painting brush artistic kuwahara',
      defaults: { oilRadius: 4, oilLevels: 20 },
      controls: [
        { type: 'slider', key: 'oilRadius', label: 'Brush radius', min: 1, max: 12, unit: ' px', reset: 4 },
        { type: 'slider', key: 'oilLevels', label: 'Intensity levels', min: 4, max: 48, reset: 20 },
      ],
      fn: (d, o, s) => oilPaint(d, Math.max(1, Math.round(o.oilRadius * s)), Math.round(o.oilLevels)) },
    { id: 'glitch', label: 'Glitch', tags: 'digital datamosh error broken',
      defaults: { glSlices: 14, glShift: 12, glSeed: 7 },
      controls: [
        { type: 'slider', key: 'glSlices', label: 'Slices', min: 1, max: 60, reset: 14 },
        { type: 'slider', key: 'glShift', label: 'Shift', min: 0, max: 50, unit: '%', reset: 12 },
        { type: 'row', items: [
          { type: 'number', key: 'glSeed', label: 'Seed', min: 0, max: 99999 },
          { type: 'button', label: 'Shuffle', icon: 'shuffle', onClick: (st, emit) => { st.glSeed = Math.floor(Math.random() * 99999); emit('glSeed'); } }] },
      ],
      fn: (d, o) => {
        const w = d.width, hh = d.height, s = d.data, out = copy(d), od = out.data, rnd = PW.rng(o.glSeed + 1);
        const maxShift = (o.glShift / 100) * w;
        for (let k = 0; k < o.glSlices; k++) {
          const y0 = Math.floor(rnd() * hh), sh = Math.max(1, Math.round((0.01 + rnd() * 0.07) * hh));
          const off = Math.round((rnd() * 2 - 1) * maxShift), mode = rnd();
          const chan = mode < 0.25 ? 0 : mode < 0.45 ? 2 : -1; // shift one channel, or the whole row
          for (let y = y0; y < Math.min(hh, y0 + sh); y++) for (let x = 0; x < w; x++) {
            const sx = (((x - off) % w) + w) % w, si = (y * w + sx) * 4, di = (y * w + x) * 4;
            if (chan < 0) { od[di] = s[si]; od[di + 1] = s[si + 1]; od[di + 2] = s[si + 2]; }
            else od[di + chan] = s[si + chan];
          }
        }
        return out;
      } },
    { id: 'rgbsplit', label: 'RGB split', tags: 'chromatic aberration channel shift',
      defaults: { rgbOff: 8, rgbAngle: 0 },
      controls: [
        { type: 'slider', key: 'rgbOff', label: 'Offset', min: 0, max: 60, unit: ' px', reset: 8 },
        { type: 'slider', key: 'rgbAngle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 0 },
      ],
      fn: (d, o, s) => {
        const w = d.width, hh = d.height, src = d.data, out = copy(d), od = out.data;
        const t = (o.rgbAngle * Math.PI) / 180, dx = Math.cos(t) * o.rgbOff * s, dy = Math.sin(t) * o.rgbOff * s, tmp = [0, 0, 0, 0];
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          sample(src, w, hh, x - dx, y - dy, tmp, 0); od[i] = tmp[0];
          sample(src, w, hh, x + dx, y + dy, tmp, 0); od[i + 2] = tmp[2];
        }
        return out;
      } },
    { id: 'pixelate', label: 'Pixelate', tags: 'mosaic blocks censor',
      defaults: { pxBlock: 12 },
      controls: [{ type: 'slider', key: 'pxBlock', label: 'Block size', min: 2, max: 120, unit: ' px', reset: 12 }],
      fn: (d, o, s) => {
        const b = Math.max(1, o.pxBlock * s), w = d.width, hh = d.height, src = d.data, out = PW.newImageData(w, hh), od = out.data;
        for (let by = 0; by < hh; by += b) for (let bx = 0; bx < w; bx += b) {
          const x0 = Math.floor(bx), y0 = Math.floor(by), x1 = Math.min(w, Math.floor(bx + b)), y1 = Math.min(hh, Math.floor(by + b));
          if (x1 <= x0 || y1 <= y0) continue;
          let r = 0, g = 0, bl = 0, a = 0, n = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4, al = src[i + 3]; r += src[i] * al; g += src[i + 1] * al; bl += src[i + 2] * al; a += al; n++; }
          const k = a ? 1 / a : 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; od[i] = r * k; od[i + 1] = g * k; od[i + 2] = bl * k; od[i + 3] = a / n; }
        }
        return out;
      } },
    { id: 'noise', label: 'Noise', tags: 'grain film static',
      defaults: { noiseAmt: 30, noiseMono: true },
      controls: [
        { type: 'slider', key: 'noiseAmt', label: 'Amount', min: 0, max: 100, unit: '%', reset: 30 },
        { type: 'toggle', key: 'noiseMono', label: 'Monochrome noise' },
      ],
      fn: (d, o) => { const k = o.noiseAmt / 100 * 160, w = d.width; return mapPx(d, (a, i) => {
        const p = i >> 2, x = p % w, y = (p / w) | 0;
        if (o.noiseMono) { const n = (hash(x, y, 1) - 0.5) * k; a[i] = c255(a[i] + n); a[i + 1] = c255(a[i + 1] + n); a[i + 2] = c255(a[i + 2] + n); }
        else { a[i] = c255(a[i] + (hash(x, y, 1) - 0.5) * k); a[i + 1] = c255(a[i + 1] + (hash(x, y, 2) - 0.5) * k); a[i + 2] = c255(a[i + 2] + (hash(x, y, 3) - 0.5) * k); }
      }); } },
    { id: 'scanlines', label: 'Scanlines', tags: 'crt tv monitor retro',
      defaults: { scanSp: 4, scanStr: 45 },
      controls: [
        { type: 'slider', key: 'scanSp', label: 'Spacing', min: 2, max: 24, unit: ' px', reset: 4 },
        { type: 'slider', key: 'scanStr', label: 'Strength', min: 0, max: 100, unit: '%', reset: 45 },
      ],
      fn: (d, o, s) => {
        const p = Math.max(1.2, o.scanSp * s), k = o.scanStr / 100, w = d.width;
        return mapPx(d, (a, i) => { const y = ((i >> 2) / w) | 0, f = 1 - k * (0.5 - 0.5 * Math.cos((2 * Math.PI * (y + 0.5)) / p)); a[i] *= f; a[i + 1] *= f; a[i + 2] *= f; });
      } },
    { id: 'vhs', label: 'VHS', tags: 'tape retro 80s video analog',
      defaults: { vhsWobble: 40, vhsBleed: 50, vhsNoise: 30 },
      controls: [
        { type: 'slider', key: 'vhsWobble', label: 'Wobble', min: 0, max: 100, unit: '%', reset: 40 },
        { type: 'slider', key: 'vhsBleed', label: 'Colour bleed', min: 0, max: 100, unit: '%', reset: 50 },
        { type: 'slider', key: 'vhsNoise', label: 'Noise', min: 0, max: 100, unit: '%', reset: 30 },
      ],
      fn: (d, o) => vhs(d, o) },
    { id: 'colorize', label: 'Colourize', tags: 'tint monochrome colorize hue',
      defaults: { colHue: 200, colSat: 60 },
      controls: [
        { type: 'slider', key: 'colHue', label: 'Hue', min: 0, max: 360, unit: '°', reset: 200 },
        { type: 'slider', key: 'colSat', label: 'Saturation', min: 0, max: 100, unit: '%', reset: 60 },
      ],
      fn: (d, o) => {
        const lut = []; for (let v = 0; v < 256; v++) lut.push(PW.hslToRgb(o.colHue, o.colSat / 100, v / 255));
        return mapPx(d, (a, i) => { const c = lut[Math.round(lum(a[i], a[i + 1], a[i + 2]))]; a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; });
      } },
    { id: 'hue', label: 'Hue shift', tags: 'rotate colour color',
      defaults: { hueDeg: 90 },
      controls: [{ type: 'slider', key: 'hueDeg', label: 'Shift', min: -180, max: 180, unit: '°', reset: 90 }],
      fn: (d, o) => {
        // Rotation around the grey axis in YIQ space keeps brightness steady.
        const t = (o.hueDeg * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t);
        return mapPx(d, (a, i) => {
          const r = a[i], g = a[i + 1], b = a[i + 2];
          const Y = 0.299 * r + 0.587 * g + 0.114 * b, I = 0.596 * r - 0.274 * g - 0.322 * b, Q = 0.211 * r - 0.523 * g + 0.312 * b;
          const I2 = I * c - Q * sn, Q2 = I * sn + Q * c;
          a[i] = c255(Y + 0.956 * I2 + 0.621 * Q2); a[i + 1] = c255(Y - 0.272 * I2 - 0.647 * Q2); a[i + 2] = c255(Y - 1.106 * I2 + 1.703 * Q2);
        });
      } },
    { id: 'gamma', label: 'Gamma', tags: 'brightness midtones curve',
      defaults: { gammaVal: 1.6 },
      controls: [{ type: 'slider', key: 'gammaVal', label: 'Gamma', min: 0.2, max: 4, step: 0.05, reset: 1.6, fmt: (v) => (+v).toFixed(2) }],
      fn: (d, o) => { const lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = Math.round(255 * Math.pow(v / 255, 1 / o.gammaVal)); return mapPx(d, (a, i) => { a[i] = lut[a[i]]; a[i + 1] = lut[a[i + 1]]; a[i + 2] = lut[a[i + 2]]; }); } },
    { id: 'dither', label: 'Dither', tags: 'floyd steinberg bayer ordered retro 1-bit',
      defaults: { dithMethod: 'fs', dithLevels: 2, dithMono: true },
      controls: [
        { type: 'seg', key: 'dithMethod', label: 'Method', options: [['fs', 'Floyd–Steinberg'], ['bayer4', 'Bayer 4×4'], ['bayer8', 'Bayer 8×8']] },
        { type: 'slider', key: 'dithLevels', label: 'Levels per channel', min: 2, max: 8, reset: 2, hint: 'Colours used: levels per channel, or levels cubed in colour.' },
        { type: 'toggle', key: 'dithMono', label: 'Black and white' },
      ],
      fn: (d, o) => dither(d, o) },
    { id: 'hatch', label: 'Cross-hatch', tags: 'pen ink drawing engraving lines',
      defaults: { hatchSp: 8, hatchDark: 80 },
      controls: [
        { type: 'slider', key: 'hatchSp', label: 'Line spacing', min: 3, max: 30, unit: ' px', reset: 8 },
        { type: 'slider', key: 'hatchDark', label: 'Darkness', min: 0, max: 100, unit: '%', reset: 80 },
      ],
      fn: (d, o, s) => crossHatch(d, Math.max(2, o.hatchSp * s), o.hatchDark / 100) },
    { id: 'neon', label: 'Neon glow', tags: 'glow edges light outline',
      defaults: { neonSize: 8, neonInt: 120 },
      controls: [
        { type: 'slider', key: 'neonSize', label: 'Glow size', min: 1, max: 40, unit: ' px', reset: 8 },
        { type: 'slider', key: 'neonInt', label: 'Intensity', min: 0, max: 300, unit: '%', reset: 120 },
      ],
      fn: (d, o, s) => neon(d, Math.max(0.6, o.neonSize * s), o.neonInt / 100) },
    { id: 'kaleido', label: 'Kaleidoscope', tags: 'mirror symmetry mandala',
      defaults: { kalSeg: 6, kalRot: 0, fxCx: 50, fxCy: 50 },
      controls: [
        { type: 'slider', key: 'kalSeg', label: 'Segments', min: 2, max: 24, reset: 6 },
        { type: 'slider', key: 'kalRot', label: 'Rotation', min: 0, max: 360, unit: '°', reset: 0 },
      ],
      fn: (d, o) => {
        const w = d.width, hh = d.height, cx = (o.fxCx / 100) * w, cy = (o.fxCy / 100) * hh;
        const seg = (2 * Math.PI) / Math.round(o.kalSeg), rot = (o.kalRot * Math.PI) / 180;
        return warp(d, (x, y) => {
          const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
          let a = Math.atan2(dy, dx) - rot; a = ((a % seg) + seg) % seg; if (a > seg / 2) a = seg - a;
          a += rot;
          return [mirror(cx + r * Math.cos(a), w), mirror(cy + r * Math.sin(a), hh)];
        });
      } },
    { id: 'swirl', label: 'Swirl', tags: 'twirl twist distort',
      defaults: { swAngle: 270, swRadius: 70, fxCx: 50, fxCy: 50 },
      controls: [
        { type: 'slider', key: 'swAngle', label: 'Angle', min: -720, max: 720, unit: '°', reset: 270 },
        { type: 'slider', key: 'swRadius', label: 'Radius', min: 5, max: 100, unit: '%', reset: 70 },
      ],
      fn: (d, o) => {
        const w = d.width, hh = d.height, cx = (o.fxCx / 100) * w, cy = (o.fxCy / 100) * hh;
        const R = (o.swRadius / 100) * Math.min(w, hh) * 0.5 * 1.4142, A = (o.swAngle * Math.PI) / 180;
        return warp(d, (x, y) => {
          const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
          if (r >= R) return [x, y];
          const f = 1 - r / R, a = A * f * f, c = Math.cos(a), sn = Math.sin(a);
          return [cx + dx * c - dy * sn, cy + dx * sn + dy * c];
        });
      } },
    { id: 'wave', label: 'Wave', tags: 'ripple water distort sine',
      defaults: { waveAmp: 12, waveLen: 80, waveDir: 'h' },
      controls: [
        { type: 'slider', key: 'waveAmp', label: 'Amplitude', min: 0, max: 100, unit: ' px', reset: 12 },
        { type: 'slider', key: 'waveLen', label: 'Wavelength', min: 8, max: 600, unit: ' px', reset: 80 },
        { type: 'seg', key: 'waveDir', label: 'Direction', options: [['h', 'Horizontal'], ['v', 'Vertical'], ['both', 'Both']] },
      ],
      fn: (d, o, s) => {
        const A = o.waveAmp * s, L = Math.max(2, o.waveLen * s), k = (2 * Math.PI) / L, w = d.width, hh = d.height;
        return warp(d, (x, y) => {
          const sx = o.waveDir !== 'v' ? x + A * Math.sin(y * k) : x;
          const sy = o.waveDir !== 'h' ? y + A * Math.sin(x * k) : y;
          return [mirror(sx, w), mirror(sy, hh)];
        });
      } },
    { id: 'bulge', label: 'Bulge / pinch', tags: 'fisheye magnify lens distort',
      defaults: { bulgeStr: 50, bulgeRad: 60, fxCx: 50, fxCy: 50 },
      controls: [
        { type: 'slider', key: 'bulgeStr', label: 'Strength', min: -100, max: 100, reset: 50, hint: 'Positive bulges out, negative pinches in.' },
        { type: 'slider', key: 'bulgeRad', label: 'Radius', min: 5, max: 100, unit: '%', reset: 60 },
      ],
      fn: (d, o) => {
        const w = d.width, hh = d.height, cx = (o.fxCx / 100) * w, cy = (o.fxCy / 100) * hh;
        const R = (o.bulgeRad / 100) * Math.min(w, hh) * 0.5 * 1.4142, st = o.bulgeStr / 100;
        const e = st >= 0 ? 1 + st * 1.5 : 1 / (1 - st * 1.5);
        return warp(d, (x, y) => {
          const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy);
          if (r >= R || r === 0) return [x, y];
          const k = Math.pow(r / R, e) * R / r;
          return [cx + dx * k, cy + dy * k];
        });
      } },
  ];
  const BY_ID = {}; EFFECTS.forEach((e) => { BY_ID[e.id] = e; });
  const CENTRED = ['kaleido', 'swirl', 'bulge'];

  /* ---- heavier effects ---- */
  function oilPaint(d, r, L) {
    const w = d.width, hh = d.height, s = d.data, n = w * hh, out = PW.newImageData(w, hh), od = out.data;
    const bin = new Uint8Array(n);
    for (let i = 0; i < n; i++) bin[i] = Math.min(L - 1, Math.floor((lum(s[i * 4], s[i * 4 + 1], s[i * 4 + 2]) / 256) * L));
    const cnt = new Int32Array(L), sr = new Float64Array(L), sg = new Float64Array(L), sb = new Float64Array(L);
    const addCol = (x, y0, y1, sign) => {
      const xx = x < 0 ? 0 : x >= w ? w - 1 : x;
      for (let y = y0; y <= y1; y++) {
        const yy = y < 0 ? 0 : y >= hh ? hh - 1 : y, p = yy * w + xx, b = bin[p], i = p * 4;
        cnt[b] += sign; sr[b] += sign * s[i]; sg[b] += sign * s[i + 1]; sb[b] += sign * s[i + 2];
      }
    };
    for (let y = 0; y < hh; y++) {
      cnt.fill(0); sr.fill(0); sg.fill(0); sb.fill(0);
      for (let x = -r; x <= r; x++) addCol(x, y - r, y + r, 1);
      for (let x = 0; x < w; x++) {
        let best = 0, bc = -1;
        for (let k = 0; k < L; k++) if (cnt[k] > bc) { bc = cnt[k]; best = k; }
        const i = (y * w + x) * 4;
        od[i] = sr[best] / bc; od[i + 1] = sg[best] / bc; od[i + 2] = sb[best] / bc; od[i + 3] = s[i + 3];
        addCol(x - r, y - r, y + r, -1); addCol(x + r + 1, y - r, y + r, 1);
      }
    }
    return out;
  }

  function vhs(d, o) {
    const w = d.width, hh = d.height, s = d.data;
    const wob = o.vhsWobble / 100, bleed = o.vhsBleed / 100, nz = o.vhsNoise / 100;
    // 1. Wobble: each row is shifted a little, plus a tracking band near the bottom.
    const shifted = PW.newImageData(w, hh), sd = shifted.data, tmp = [0, 0, 0, 0];
    const band = 0.82 + 0.1 * hash(3, 9, 1);
    for (let y = 0; y < hh; y++) {
      const v = y / hh;
      let off = wob * w * (0.004 * Math.sin(v * 37) + 0.003 * Math.sin(v * 113 + 1.7) + 0.004 * (hash(0, Math.floor(v * 240), 5) - 0.5));
      const bd = Math.abs(v - band); if (bd < 0.035) off += wob * w * 0.03 * (1 - bd / 0.035);
      for (let x = 0; x < w; x++) sample(s, w, hh, x - off, y, sd, (y * w + x) * 4);
    }
    // 2. Chroma bleed: blur and smear the colour signal sideways (YIQ).
    const n = w * hh, Y = new Float32Array(n), I = new Float32Array(n), Q = new Float32Array(n);
    for (let p = 0; p < n; p++) { const i = p * 4, r = sd[i], g = sd[i + 1], b = sd[i + 2]; Y[p] = 0.299 * r + 0.587 * g + 0.114 * b; I[p] = 0.596 * r - 0.274 * g - 0.322 * b; Q[p] = 0.211 * r - 0.523 * g + 0.312 * b; }
    const rad = Math.round(bleed * w * 0.012), shift = Math.round(bleed * w * 0.006);
    const smear = (C) => {
      if (!rad && !shift) return C;
      const o2 = new Float32Array(n);
      for (let y = 0; y < hh; y++) {
        const row = y * w; let acc = 0, cntn = 0;
        for (let x = -rad; x <= rad; x++) { acc += C[row + clamp(x, 0, w - 1)]; cntn++; }
        for (let x = 0; x < w; x++) {
          o2[row + clamp(x + shift, 0, w - 1)] = acc / cntn;
          acc += C[row + clamp(x + rad + 1, 0, w - 1)] - C[row + clamp(x - rad, 0, w - 1)];
        }
        for (let x = 0; x < Math.min(shift, w); x++) o2[row + x] = o2[row + shift] || C[row + x];
      }
      return o2;
    };
    const I2 = smear(I), Q2 = smear(Q);
    // 3. Noise, faint scanlines, a few white dropout streaks, softened contrast.
    const out = PW.newImageData(w, hh), od = out.data;
    for (let y = 0; y < hh; y++) {
      const streakRow = nz > 0 && hash(1, Math.floor((y / hh) * 300), 9) > 1 - nz * 0.04;
      for (let x = 0; x < w; x++) {
        const p = y * w + x, i = p * 4;
        let yy = Y[p] * 0.9 + 14 + (hash(x, y, 4) - 0.5) * nz * 70;
        if (streakRow && hash(Math.floor(x / (w * 0.06 + 1)), y, 2) > 0.55) yy += 120 * nz;
        yy *= 1 - 0.12 * (y & 1);
        const ii = I2[p] * 1.15, qq = Q2[p] * 1.15;
        od[i] = yy + 0.956 * ii + 0.621 * qq; od[i + 1] = yy - 0.272 * ii - 0.647 * qq; od[i + 2] = yy - 1.106 * ii + 1.703 * qq; od[i + 3] = s[i + 3];
      }
    }
    return out;
  }

  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function bayer8() { const m = new Array(64); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = BAYER4[(y & 3) * 4 + (x & 3)], q = ((y >> 2) & 1) * 2 + ((x >> 2) & 1); m[y * 8 + x] = a * 4 + [0, 2, 3, 1][q]; } return m; }
  const BAYER8 = bayer8();
  function dither(d, o) {
    const w = d.width, hh = d.height, n = Math.max(2, Math.round(o.dithLevels)), step = 255 / (n - 1);
    const out = copy(d), a = out.data;
    const q = (v) => Math.round(clamp(v, 0, 255) / step) * step;
    if (o.dithMono) for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = lum(a[i], a[i + 1], a[i + 2]);
    if (o.dithMethod === 'fs') {
      const buf = new Float32Array(w * hh * 3);
      for (let p = 0; p < w * hh; p++) { buf[p * 3] = a[p * 4]; buf[p * 3 + 1] = a[p * 4 + 1]; buf[p * 3 + 2] = a[p * 4 + 2]; }
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const p = y * w + x;
        for (let c = 0; c < 3; c++) {
          const old = buf[p * 3 + c], nv = q(old), e = old - nv; a[p * 4 + c] = nv;
          if (x + 1 < w) buf[(p + 1) * 3 + c] += e * 7 / 16;
          if (y + 1 < hh) { if (x > 0) buf[(p + w - 1) * 3 + c] += e * 3 / 16; buf[(p + w) * 3 + c] += e * 5 / 16; if (x + 1 < w) buf[(p + w + 1) * 3 + c] += e / 16; }
        }
      }
    } else {
      const big = o.dithMethod === 'bayer8', m = big ? BAYER8 : BAYER4, sz = big ? 8 : 4, mm = sz * sz;
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const t = ((m[(y % sz) * sz + (x % sz)] + 0.5) / mm - 0.5) * step, i = (y * w + x) * 4;
        a[i] = q(a[i] + t); a[i + 1] = q(a[i + 1] + t); a[i + 2] = q(a[i + 2] + t);
      }
    }
    return out;
  }

  function crossHatch(d, sp, dark) {
    const w = d.width, hh = d.height, bl = PW.px.blur(d, sp * 0.25).data, s = d.data, out = PW.newImageData(w, hh), od = out.data;
    const lw = Math.max(0.6, sp * 0.14);
    const ink = (dist) => clamp(lw - dist + 0.5, 0, 1); // antialiased line coverage
    const lineD = (v) => { const m = ((v % sp) + sp) % sp; return Math.min(m, sp - m); };
    const t = [0.82, 0.62, 0.42, 0.24].map((x) => x + (dark - 0.5) * 0.2);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, l = lum(bl[i], bl[i + 1], bl[i + 2]) / 255;
      let cov = 0;
      if (l < t[0]) cov = Math.max(cov, ink(lineD(x + y) * 0.7071));
      if (l < t[1]) cov = Math.max(cov, ink(lineD(x - y) * 0.7071));
      if (l < t[2]) cov = Math.max(cov, ink(lineD(y + sp / 2)));
      if (l < t[3]) cov = Math.max(cov, ink(lineD(x + sp / 2)));
      const v = 250 - cov * (60 + 175 * dark);
      od[i] = v; od[i + 1] = v * 0.99; od[i + 2] = v * 0.96; od[i + 3] = s[i + 3];
    }
    return out;
  }

  function neon(d, size, k) {
    const w = d.width, hh = d.height, s = d.data, mag = PW.px.sobel(d);
    const edges = PW.newImageData(w, hh), ed = edges.data;
    for (let p = 0; p < w * hh; p++) {
      const i = p * 4, r = s[i], g = s[i + 1], b = s[i + 2], mx = Math.max(r, g, b, 1);
      // Push each edge to a fully bright, saturated version of its own colour.
      const m = Math.min(1, mag[p] / 60), sat = (c) => clamp(((c - Math.min(r, g, b) * 0.7) / mx) * 255, 0, 255);
      ed[i] = sat(r) * m; ed[i + 1] = sat(g) * m; ed[i + 2] = sat(b) * m; ed[i + 3] = 255;
    }
    const glow = PW.px.blur(edges, size).data, glow2 = PW.px.blur(edges, size * 2.5).data, out = PW.newImageData(w, hh), od = out.data;
    for (let i = 0; i < od.length; i += 4) {
      for (let c = 0; c < 3; c++) { const e = ed[i + c]; od[i + c] = e + (glow[i + c] * 2.2 + glow2[i + c] * 1.6) * k + (e > 200 ? 30 : 0); }
      od[i + 3] = s[i + 3];
    }
    return out;
  }

  /** Run the selected effect, then mix with the original. */
  function apply(srcCanvas, o, s) {
    const d = PW.getData(srcCanvas);
    const fx = BY_ID[o.effect] || EFFECTS[0];
    const out = fx.fn(d, o, s || 1);
    const m = clamp(o.mix, 0, 100) / 100;
    if (m < 1) { const a = out.data, b = d.data; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 4; c++) a[i + c] = b[i + c] + (a[i + c] - b[i + c]) * m; }
    return out;
  }

  /* ---- searchable grid with live thumbnails ---- */
  let grid = null, thumbs = null, thumbFor = null, thumbJob = 0;
  async function paintThumbs(srcCanvas, opts) {
    if (!thumbs) return;
    const my = ++thumbJob, size = 84;
    const side = Math.min(srcCanvas.width, srcCanvas.height);
    const base = PW.createCanvas(size, size), bx = PW.ctx2d(base);
    bx.imageSmoothingQuality = 'high';
    bx.drawImage(srcCanvas, (srcCanvas.width - side) / 2, (srcCanvas.height - side) / 2, side, side, 0, 0, size, size);
    for (const fx of EFFECTS) {
      if (my !== thumbJob || !thumbs) return;
      const cv = thumbs[fx.id]; if (!cv) continue;
      // Each thumbnail uses that effect's own default settings, as if the photo were 420 px wide.
      const img = apply(base, Object.assign({}, opts, DEFAULTS, { effect: fx.id, mix: 100 }), size / 420);
      PW.ctx2d(cv).putImageData(img, 0, 0);
      await PW.sleep(0);
    }
  }

  const DEFAULTS = { effect: 'grayscale', mix: 100, fxCx: 50, fxCy: 50 };
  EFFECTS.forEach((e) => Object.assign(DEFAULTS, e.defaults));

  const controls = [
    { type: 'custom', key: 'effect',
      render: (state, set) => {
        thumbs = {};
        const q = h('input', { type: 'search', class: 'input', placeholder: 'Search effects', 'aria-label': 'Search effects' });
        grid = h('div', { class: 'fx-grid', role: 'radiogroup', 'aria-label': 'Effects' });
        const chips = EFFECTS.map((fx) => {
          const cv = PW.createCanvas(84, 84); thumbs[fx.id] = cv;
          const b = h('button', { type: 'button', class: 'fx-chip', role: 'radio', title: fx.label, onClick: () => set('effect', fx.id) }, cv, h('span', null, fx.label));
          b._v = fx.id; b._q = (fx.label + ' ' + fx.tags).toLowerCase(); grid.appendChild(b); return b;
        });
        const empty = h('div', { class: 'fx-empty', hidden: true }, 'No effect matches that search.');
        grid.appendChild(empty);
        q.addEventListener('input', () => {
          const words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean); let shown = 0;
          chips.forEach((b) => { const ok = words.every((wd) => b._q.includes(wd)); b.hidden = !ok; if (ok) shown++; });
          empty.hidden = shown > 0;
        });
        thumbFor = null;
        return h('div', { class: 'field' }, h('div', { class: 'field-label' }, h('span', null, 'Effect'), h('span', { class: 'field-value' }, EFFECTS.length + ' effects')),
          h('div', { class: 'fx-search' }, PW.icon('search', 15), q), grid);
      },
      sync: (el, state) => PW.$$('.fx-chip', el).forEach((b) => { const on = b._v === state.effect; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }) },
    { type: 'section', label: 'Settings', aside: '' },
  ];
  EFFECTS.forEach((fx) => {
    const when = (s) => s.effect === fx.id;
    if (!fx.controls.length) controls.push({ type: 'note', text: 'This effect has no settings.', when });
    fx.controls.forEach((c) => controls.push(Object.assign({}, c, { when })));
  });
  controls.push(
    { type: 'row', when: (s) => CENTRED.includes(s.effect), items: [
      { type: 'slider', key: 'fxCx', label: 'Centre left to right', min: 0, max: 100, unit: '%', reset: 50 },
      { type: 'slider', key: 'fxCy', label: 'Centre top to bottom', min: 0, max: 100, unit: '%', reset: 50 }] },
    { type: 'slider', key: 'mix', label: 'Mix with original', min: 0, max: 100, unit: '%', reset: 100 },
    { type: 'button', label: 'Reset this effect', icon: 'rotate-ccw', onClick: (s, emit) => { const fx = BY_ID[s.effect]; Object.assign(s, fx.defaults, { mix: 100 }); if (CENTRED.includes(fx.id)) { s.fxCx = 50; s.fxCy = 50; } emit('mix'); } },
    { type: 'note', text: 'Sizes in pixels are measured on the full-size image, so the download matches the preview.' },
  );

  PW.define('image-effects', PW.simpleTool({
    title: 'Drop a photo to try effects',
    hint: 'Twenty-eight effects, each with its own settings. Add several photos to apply one effect to all of them.',
    multiple: true,
    defaults: DEFAULTS,
    controls,
    suffix: '-effect',
    process(src, o, ctx) { return apply(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1); },
    afterRender(api, out, p) { if (p && p.src && p.src !== thumbFor) { thumbFor = p.src; paintThumbs(p.src.canvas, api.opts); } },
    caption: (src, out, o) => src.name + ' · ' + (BY_ID[o.effect] || EFFECTS[0]).label + (o.mix < 100 ? ', ' + o.mix + '% mix' : ''),
    selfTest(t) {
      const def = this;
      const s = t.small('photo.jpg', 140);
      const run = (o, src) => PW.runProcess(def, src || s, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      return (async () => {
        const res = [];
        const px = (c) => PW.getData(c).data;
        // Grayscale: r = g = b for each method.
        let grey = true;
        for (const m of ['luminosity', 'average', 'desaturate']) { const d = px(await run({ effect: 'grayscale', gsMode: m })); for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) grey = false; }
        res.push({ name: 'grayscale gives r = g = b (all three methods)', ok: grey });
        // Posterize leaves only N levels per channel.
        const pd = px(await run({ effect: 'posterize', posterLevels: 3 })); const lv = new Set(); for (let i = 0; i < pd.length; i += 4) { lv.add(pd[i]); lv.add(pd[i + 1]); lv.add(pd[i + 2]); }
        res.push({ name: 'posterize 3 leaves at most 3 levels', ok: lv.size <= 3 && lv.size >= 2, info: [...lv].join(',') });
        // Invert twice is the original.
        const inv = await run({ effect: 'invert' });
        res.push({ name: 'invert twice is the original', ok: t.diff(await run({ effect: 'invert' }, PW.makeSource(inv, 'i.png')), s.canvas) < 0.001 });
        // Threshold uses only the two colours.
        const td = px(await run({ effect: 'threshold', thDark: '#102030', thLight: '#f0e0d0' })); let two = true;
        for (let i = 0; i < td.length; i += 4) { const k = td[i] + ',' + td[i + 1] + ',' + td[i + 2]; if (k !== '16,32,48' && k !== '240,224,208') { two = false; break; } }
        res.push({ name: 'threshold uses only the two chosen colours', ok: two });
        // Gamma 1 changes nothing; mix 0 changes nothing.
        res.push({ name: 'gamma 1 and mix 0 are identity', ok: t.diff(await run({ effect: 'gamma', gammaVal: 1 }), s.canvas) < 0.002 && t.diff(await run({ effect: 'swirl', mix: 0 }), s.canvas) < 0.002 });
        // Dither 1-bit uses only black and white.
        let bw = true;
        for (const m of ['fs', 'bayer4', 'bayer8']) { const dd = px(await run({ effect: 'dither', dithMethod: m, dithLevels: 2, dithMono: true })); for (let i = 0; i < dd.length; i += 4) if (!((dd[i] === 0 || dd[i] === 255) && dd[i] === dd[i + 1] && dd[i] === dd[i + 2])) { bw = false; break; } }
        res.push({ name: 'dither (3 methods) at 2 levels is pure black and white', ok: bw });
        // Pixelate makes flat blocks.
        const pxd = px(await run({ effect: 'pixelate', pxBlock: 10 }));
        res.push({ name: 'pixelate makes flat 10 px blocks', ok: pxd[0] === pxd[9 * 4] && pxd[1] === pxd[(9 * 140 + 9) * 4 + 1] });
        // Duotone colours lie between the two picks; edges on flat white is blank paper.
        const dd2 = px(await run({ effect: 'duotone', duoDark: '#000000', duoLight: '#ff0000' })); let line = true;
        for (let i = 0; i < dd2.length; i += 4) if (dd2[i + 1] > 1 || dd2[i + 2] > 1) { line = false; break; }
        const ht = px(await run({ effect: 'halftone', htInk: '#000000', htPaper: '#ffffff' })); let inkPaper = 0;
        for (let i = 0; i < ht.length; i += 4) if (ht[i] === ht[i + 1] && ht[i] === ht[i + 2]) inkPaper++;
        res.push({ name: 'duotone stays on the colour line, halftone is ink on paper', ok: line && inkPaper === ht.length / 4 });
        // Every effect, and every setting at its min and max, runs and keeps the size.
        let all = true, changed = 0; const bad = [];
        for (const fx of EFFECTS) {
          const out = await run({ effect: fx.id });
          if (out.width !== s.width || out.height !== s.height) { all = false; bad.push(fx.id); }
          if (t.diff(out, s.canvas) > 0.005) changed++; else bad.push(fx.id + ' unchanged');
          const flat = []; (function walk(l) { l.forEach((c) => (c.items ? walk(c.items) : c.key && flat.push(c))); })(fx.controls);
          for (const c of flat) {
            const vals = c.type === 'slider' || c.type === 'number' ? [c.min, c.max] : c.type === 'toggle' ? [true, false] : c.type === 'color' ? ['#d13b6f'] : c.options.map((x) => x[0]);
            for (const v of vals) { try { const o2 = await run({ effect: fx.id, [c.key]: v }); if (!o2.width) throw new Error('empty'); } catch (e) { all = false; bad.push(fx.id + '.' + c.key + '=' + v + ': ' + e.message); } }
          }
        }
        res.push({ name: EFFECTS.length + ' effects all run with every setting at its limits', ok: all && EFFECTS.length === 28, info: bad.join('; ') });
        res.push({ name: 'every effect changes the image', ok: changed === EFFECTS.length, info: bad.join('; ') });
        return res;
      })();
    },
  }));
})(window.PW);
