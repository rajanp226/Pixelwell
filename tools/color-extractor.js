/* Colour Picker: an eyedropper for one image.
 * A loupe follows the pointer and shows the pixel grid and the colour under it. Click (or tap and lift, or use the
 * arrow keys and Enter) to add a colour to a list, optionally averaged over 3x3, 5x5 or 7x7 pixels. Each colour shows
 * HEX, RGB, HSL and CMYK with one-click copy, an editable label, contrast against white and black (WCAG tags) and a
 * marker on the image. A "main colours" section finds 2 to 16 colours with k-means or median cut. The list exports as
 * CSS or SCSS variables, JSON, Tailwind (config or v4 @theme) or plain text, and as a swatch PNG. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const ID = 'color-extractor';
  const DEFAULTS = { sample: 1, loupe: 11, skipDup: true, markers: true, upper: false, count: 6, method: 'kmeans', format: 'css', notation: 'hex', prefix: 'color' };

  /* ------------------------------------------------------------------ *
   * Picking and averaging
   * ------------------------------------------------------------------ */
  /** Average colour of a size x size square centred on pixel (x, y). Pixels outside the image are skipped and
   * each pixel is weighted by its alpha, so soft edges do not pull the colour towards black.
   * Returns { r, g, b, a, x, y, n } or null when every sampled pixel is fully transparent. */
  function pickAt(canvas, x, y, size) {
    size = Math.max(1, Math.round(size || 1)); if (size % 2 === 0) size++;
    x = Math.floor(PW.clamp(x, 0, canvas.width - 1)); y = Math.floor(PW.clamp(y, 0, canvas.height - 1));
    const half = (size - 1) / 2;
    const x0 = Math.max(0, x - half), y0 = Math.max(0, y - half), x1 = Math.min(canvas.width - 1, x + half), y1 = Math.min(canvas.height - 1, y + half);
    const w = x1 - x0 + 1, hh = y1 - y0 + 1;
    const d = PW.ctx2d(canvas, true).getImageData(x0, y0, w, hh).data;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { const al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; n++; }
    if (!a) return null;
    return { r: Math.round(r / a), g: Math.round(g / a), b: Math.round(b / a), a: Math.round(a / n), x, y, n };
  }

  /* ------------------------------------------------------------------ *
   * Conversions
   * ------------------------------------------------------------------ */
  const hex = (c, upper) => { const s = PW.rgbToHex(c.r, c.g, c.b); return upper ? s.toUpperCase() : s; };
  function hsl(c) {
    const x = PW.rgbToHsl(c.r, c.g, c.b);
    let H = Math.round(x.h); if (H === 360) H = 0;
    return { h: H, s: Math.round(x.s * 100), l: Math.round(x.l * 100) };
  }
  function cmyk(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255, k = 1 - Math.max(r, g, b);
    if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
    const f = (v) => Math.round(((1 - v - k) / (1 - k)) * 100);
    return { c: f(r), m: f(g), y: f(b), k: Math.round(k * 100) };
  }
  const rgbText = (c) => 'rgb(' + c.r + ', ' + c.g + ', ' + c.b + ')';
  const hslText = (c) => { const x = hsl(c); return 'hsl(' + x.h + ', ' + x.s + '%, ' + x.l + '%)'; };
  const cmykText = (c) => { const x = cmyk(c); return 'cmyk(' + x.c + '%, ' + x.m + '%, ' + x.y + '%, ' + x.k + '%)'; };
  function valueText(c, notation, upper) {
    if (notation === 'rgb') return rgbText(c);
    if (notation === 'hsl') return hslText(c);
    if (notation === 'cmyk') return cmykText(c);
    return hex(c, upper);
  }

  /** WCAG 2 relative luminance and contrast ratio. */
  function luminance(c) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrast(a, b) { const A = luminance(a), B = luminance(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); }
  /** Which WCAG levels a ratio meets (never rounded up). */
  function wcag(ratio) { return { aaLarge: ratio >= 3, aa: ratio >= 4.5, aaaLarge: ratio >= 4.5, aaa: ratio >= 7 }; }
  const WHITE = { r: 255, g: 255, b: 255 }, BLACK = { r: 0, g: 0, b: 0 };

  /** Parse "#abc", "#aabbcc", "aabbcc", "rgb(1, 2, 3)" or "1, 2, 3". */
  function parseColor(s) {
    s = String(s || '').trim();
    let m = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (m) { const c = PW.hexToRgb(m[1]); return { r: c.r, g: c.g, b: c.b }; }
    m = s.match(/^(?:rgba?\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)?$/i);
    if (m && [m[1], m[2], m[3]].every((v) => +v <= 255)) return { r: +m[1], g: +m[2], b: +m[3] };
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Main colours (on a downscaled copy)
   * ------------------------------------------------------------------ */
  function samplePixels(canvas, max) {
    max = max || 160;
    const f = PW.fit(canvas.width, canvas.height, max, max);
    const c = f.width === canvas.width && f.height === canvas.height ? canvas : PW.cloneCanvas(canvas, f.width, f.height);
    const d = PW.getData(c).data, out = new Uint8Array((d.length / 4) * 3); let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { out[n++] = d[i]; out[n++] = d[i + 1]; out[n++] = d[i + 2]; }
    return out.subarray(0, n);
  }
  function distinct(px, cap) {
    const s = new Set();
    for (let i = 0; i < px.length; i += 3) { s.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]); if (s.size > cap) break; }
    return s.size;
  }
  /** Median cut in RGB: split the box with the widest spread (weighted by size) at the median of that channel. */
  function medianCut(px, k) {
    const n = px.length / 3; if (!n) return [];
    let boxes = [Uint32Array.from({ length: n }, (_, i) => i)];
    const spread = (b) => {
      const lo = [255, 255, 255], hi = [0, 0, 0];
      for (let j = 0; j < b.length; j++) { const p = b[j] * 3; for (let c = 0; c < 3; c++) { const v = px[p + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } }
      return [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    };
    while (boxes.length < k) {
      let best = -1, score = 0, axis = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        const r = spread(b), a = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2, s = r[a] * Math.sqrt(b.length);
        if (r[a] > 0 && s > score) { score = s; best = i; axis = a; }
      });
      if (best < 0) break;
      const b = Array.from(boxes[best]).sort((p, q) => px[p * 3 + axis] - px[q * 3 + axis]);
      let mid = b.length >> 1; const mv = px[b[mid] * 3 + axis];
      let lo = mid; while (lo > 0 && px[b[lo - 1] * 3 + axis] === mv) lo--;
      let hi = mid; while (hi < b.length && px[b[hi] * 3 + axis] === mv) hi++;
      mid = lo > 0 ? lo : hi < b.length ? hi : mid;
      boxes.splice(best, 1, Uint32Array.from(b.slice(0, mid)), Uint32Array.from(b.slice(mid)));
    }
    return boxes.filter((b) => b.length).map((b) => {
      let r = 0, g = 0, bl = 0;
      for (let j = 0; j < b.length; j++) { const p = b[j] * 3; r += px[p]; g += px[p + 1]; bl += px[p + 2]; }
      return { r: Math.round(r / b.length), g: Math.round(g / b.length), b: Math.round(bl / b.length), share: b.length / n };
    });
  }
  /** k-means in RGB with k-means++ seeding from a fixed seed, so the same image always gives the same colours. */
  function kmeans(px, k, seed) {
    const n = px.length / 3; if (!n) return [];
    k = Math.min(k, distinct(px, k));
    const rnd = PW.rng(seed || 1), C = new Float64Array(k * 3), d2 = new Float64Array(n).fill(Infinity);
    const first = Math.floor(rnd() * n); C[0] = px[first * 3]; C[1] = px[first * 3 + 1]; C[2] = px[first * 3 + 2];
    for (let c = 1; c < k; c++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const dr = px[i * 3] - C[(c - 1) * 3], dg = px[i * 3 + 1] - C[(c - 1) * 3 + 1], db = px[i * 3 + 2] - C[(c - 1) * 3 + 2];
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; if (d < d2[i]) d2[i] = d; sum += d2[i];
      }
      let r = rnd() * sum, pick = n - 1;
      for (let i = 0; i < n; i++) { r -= d2[i]; if (r <= 0) { pick = i; break; } }
      C[c * 3] = px[pick * 3]; C[c * 3 + 1] = px[pick * 3 + 1]; C[c * 3 + 2] = px[pick * 3 + 2];
    }
    const asg = new Int32Array(n).fill(-1), S = new Float64Array(k * 3), N = new Uint32Array(k);
    for (let it = 0; it < 24; it++) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        let best = 0, bd = Infinity;
        for (let c = 0; c < k; c++) {
          const dr = px[i * 3] - C[c * 3], dg = px[i * 3 + 1] - C[c * 3 + 1], db = px[i * 3 + 2] - C[c * 3 + 2];
          const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; if (d < bd) { bd = d; best = c; }
        }
        if (asg[i] !== best) { asg[i] = best; moved++; }
      }
      S.fill(0); N.fill(0);
      for (let i = 0; i < n; i++) { const c = asg[i]; S[c * 3] += px[i * 3]; S[c * 3 + 1] += px[i * 3 + 1]; S[c * 3 + 2] += px[i * 3 + 2]; N[c]++; }
      for (let c = 0; c < k; c++) if (N[c]) { C[c * 3] = S[c * 3] / N[c]; C[c * 3 + 1] = S[c * 3 + 1] / N[c]; C[c * 3 + 2] = S[c * 3 + 2] / N[c]; }
      if (!moved) break;
    }
    const out = [];
    for (let c = 0; c < k; c++) if (N[c]) out.push({ r: Math.round(C[c * 3]), g: Math.round(C[c * 3 + 1]), b: Math.round(C[c * 3 + 2]), share: N[c] / n });
    return out;
  }
  /** Main colours of a canvas, biggest share first. */
  function extract(canvas, o) {
    o = o || {};
    const px = samplePixels(canvas, o.max || 160), k = PW.clamp(Math.round(o.count || 6), 2, 16);
    const list = o.method === 'median' ? medianCut(px, k) : kmeans(px, k, o.seed || 1);
    return list.sort((a, b) => b.share - a.share);
  }

  /* ------------------------------------------------------------------ *
   * Exports
   * ------------------------------------------------------------------ */
  const FORMATS = [['css', 'CSS variables'], ['scss', 'SCSS variables'], ['json', 'JSON'], ['tailwind', 'Tailwind config'], ['tailwind4', 'Tailwind v4 @theme'], ['text', 'Plain text']];
  const EXT = { css: 'css', scss: 'scss', json: 'json', tailwind: 'js', tailwind4: 'css', text: 'txt' };
  const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  /** Variable names: the label as a slug, or prefix-N. Names that start with a digit get the prefix, and repeats get -2, -3. */
  function varNames(list, prefix) {
    const pre = slug(prefix) || 'color', seen = new Map();
    return list.map((c, i) => {
      let n = slug(c.label) || pre + '-' + (i + 1);
      if (/^[0-9]/.test(n)) n = pre + '-' + n;
      const count = seen.get(n) || 0; seen.set(n, count + 1);
      return count ? n + '-' + (count + 1) : n;
    });
  }
  function exportText(list, fmt, o) {
    o = Object.assign({ notation: 'hex', prefix: 'color', upper: false }, o || {});
    const names = varNames(list, o.prefix);
    const cssNote = o.notation === 'cmyk' || o.notation === 'all' ? 'hex' : o.notation;
    const v = (c) => valueText(c, cssNote, o.upper);
    if (!list.length) return fmt === 'json' ? '{\n  "colors": []\n}' : '';
    if (fmt === 'css') return ':root {\n' + list.map((c, i) => '  --' + names[i] + ': ' + v(c) + ';').join('\n') + '\n}';
    if (fmt === 'scss') return list.map((c, i) => '$' + names[i] + ': ' + v(c) + ';').join('\n');
    if (fmt === 'tailwind') return '// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n' + list.map((c, i) => "        '" + names[i] + "': '" + v(c) + "',").join('\n') + '\n      },\n    },\n  },\n};';
    if (fmt === 'tailwind4') return '@theme {\n' + list.map((c, i) => '  --' + (/^color-/.test(names[i]) ? names[i] : 'color-' + names[i]) + ': ' + v(c) + ';').join('\n') + '\n}';
    if (fmt === 'json') {
      return JSON.stringify({ colors: list.map((c, i) => {
        const H = hsl(c), K = cmyk(c);
        return { name: names[i], label: c.label || '', hex: hex(c, o.upper), rgb: [c.r, c.g, c.b], hsl: [H.h, H.s, H.l], cmyk: [K.c, K.m, K.y, K.k],
          alpha: c.a != null ? +(c.a / 255).toFixed(3) : 1, contrast: { white: +contrast(c, WHITE).toFixed(2), black: +contrast(c, BLACK).toFixed(2) },
          from: c.from || 'image', x: c.x != null ? c.x : null, y: c.y != null ? c.y : null };
      }) }, null, 2);
    }
    // plain text
    if (o.notation === 'all') return list.map((c, i) => names[i] + '\t' + hex(c, o.upper) + '\t' + rgbText(c) + '\t' + hslText(c) + '\t' + cmykText(c)).join('\n');
    return list.map((c, i) => names[i] + ': ' + valueText(c, o.notation, o.upper)).join('\n');
  }
  /** A PNG strip with one swatch per colour, its name and HEX. */
  function swatchStrip(list, o) {
    o = o || {};
    const names = varNames(list, o.prefix), sw = 180, top = 150, foot = 64;
    const c = PW.createCanvas(Math.max(1, list.length) * sw, top + foot), x = PW.ctx2d(c);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
    list.forEach((col, i) => {
      x.fillStyle = hex(col); x.fillRect(i * sw, 0, sw, top);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#1f1c18'; x.font = '600 17px "JetBrains Mono", ui-monospace, monospace';
      x.fillText(hex(col, true), i * sw + sw / 2, top + 22);
      x.fillStyle = '#6b645b'; x.font = '500 14px "Instrument Sans", system-ui, sans-serif';
      let label = col.label || names[i];
      while (label.length > 3 && x.measureText(label).width > sw - 16) label = label.slice(0, -2) + '…';
      x.fillText(label, i * sw + sw / 2, top + 46);
    });
    return c;
  }

  /* ------------------------------------------------------------------ *
   * Styles
   * ------------------------------------------------------------------ */
  PW.addStyle(ID, `
    .ce-stage .stage-inner { cursor: crosshair; }
    .ce-stage .stage-view:focus-visible { outline: 2px solid var(--sky); outline-offset: -2px; }
    .ce-loupe { position: fixed; z-index: 900; pointer-events: none; border-radius: 16px; background: var(--surface); box-shadow: var(--sh-3); border: 1px solid var(--line); padding: 6px; display: none; }
    .ce-loupe.on { display: block; }
    .ce-loupe canvas { display: block; border-radius: 11px; image-rendering: pixelated; }
    .ce-loupe-read { display: flex; align-items: center; gap: 8px; padding: 6px 4px 2px; font-family: var(--mono); font-size: 12px; color: var(--ink-2); white-space: nowrap; }
    .ce-loupe-read i { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); flex: none; }
    .ce-loupe-read b { color: var(--ink); font-size: 13px; }
    .ce-mark { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 999px; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.45), 0 2px 6px rgba(0,0,0,.3); pointer-events: none !important;
      display: grid; place-items: center; font: 700 9px/1 var(--font); color: #fff; text-shadow: 0 0 2px rgba(0,0,0,.8); }
    .ce-cursor { position: absolute; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 999px; border: 2px dashed var(--persimmon); pointer-events: none !important; display: none; }
    .ce-cursor.on { display: block; }
    .ce-list { display: grid; gap: 10px; }
    .ce-empty { color: var(--muted); font-size: 14px; padding: 18px; text-align: center; border: 1px dashed var(--line-2); border-radius: 14px; }
    .ce-card { display: grid; grid-template-columns: 92px 1fr; gap: 14px; padding: 10px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
    .ce-card.flash { animation: ce-flash .9s var(--ease); }
    @keyframes ce-flash { 0% { box-shadow: 0 0 0 3px var(--persimmon); } 100% { box-shadow: 0 0 0 0 transparent; } }
    .ce-sw { border-radius: 10px; min-height: 92px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.1); border: 0; cursor: copy; position: relative; display: grid; place-items: end start; padding: 6px; }
    .ce-sw .tag { font-size: 10.5px; }
    .ce-body { display: grid; gap: 6px; min-width: 0; }
    .ce-top { display: flex; gap: 6px; align-items: center; }
    .ce-top .input { flex: 1; min-width: 0; padding: 5px 9px; font-size: 13.5px; }
    .ce-vals { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 2px 10px; }
    .ce-val { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; cursor: copy; border-radius: 7px; padding: 3px 6px; margin: 0 -6px; font-family: var(--mono); font-size: 12.5px; color: var(--ink); min-width: 0; }
    .ce-val:hover, .ce-val:focus-visible { background: var(--paper-2); }
    .ce-val small { font-family: var(--font); font-size: 10.5px; font-weight: 600; letter-spacing: .04em; color: var(--muted); width: 36px; flex: none; }
    .ce-val span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ce-val svg { margin-left: auto; color: var(--faint); flex: none; }
    .ce-con { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12.5px; color: var(--ink-2); align-items: center; }
    .ce-con-item { display: flex; align-items: center; gap: 6px; }
    .ce-aa { font: 700 15px/1 var(--font); width: 30px; height: 24px; display: grid; place-items: center; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--line); }
    .ce-pass { font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; background: var(--pine-soft); color: var(--pine-ink); }
    .ce-fail { font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; background: var(--paper-2); color: var(--faint); text-decoration: line-through; }
    .ce-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    .ce-head h3 { margin: 0; margin-right: auto; }
    .ce-main { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; margin-top: 10px; }
    .ce-chip { border: 0; border-radius: 12px; min-height: 76px; cursor: pointer; position: relative; display: grid; align-content: end; justify-items: start; padding: 7px; gap: 2px; font-family: var(--mono); font-size: 11.5px;
      box-shadow: inset 0 0 0 1px rgba(0,0,0,.1); transition: transform .15s var(--ease); }
    .ce-chip:hover { transform: translateY(-2px); }
    .ce-chip .ce-plus { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; border-radius: 999px; display: grid; place-items: center; background: rgba(255,255,255,.85); color: #1f1c18; }
    .ce-chip.in .ce-plus { background: #1f1c18; color: #fff; }
    .ce-bar { display: flex; height: 14px; border-radius: 7px; overflow: hidden; }
    .ce-bar span { display: block; }
    .ce-exp { display: grid; gap: 10px; }
    .ce-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .ce-add { display: flex; gap: 6px; }
    .ce-add .input { flex: 1; min-width: 0; }
    @media (max-width: 560px) { .ce-card { grid-template-columns: 64px 1fr; } .ce-sw { min-height: 64px; } }
  `);

  /* ------------------------------------------------------------------ *
   * The tool
   * ------------------------------------------------------------------ */
  const def = {
    pickAt, hex, hsl, cmyk, rgbText, hslText, cmykText, valueText, luminance, contrast, wcag, parseColor,
    samplePixels, medianCut, kmeans, extract, varNames, exportText, swatchStrip,

    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:' + ID, {}));
      const save = PW.debounce(() => PW.store.set('opts:' + ID, state), 400);
      const ex = { format: 'png' };
      let src = null, disp = null, k = 1, srcId = 0, colors = [], main = [], nextId = 1;
      let listEl, mainEl, mainBar, code, bar, loupe, loupeCanvas, loupeRead, cursorEl, markLayer, sidePanel, mainPanel, fmtPanel, countEl;
      let hover = null, kb = null, baseCaption = '';

      const sh = PW.shell(root, {
        title: 'Drop an image to pick colours from it', icon: 'pipette',
        hint: 'Photos, screenshots, logos or artwork. You can also paste from the clipboard.',
        onReady(sh) { build(sh); },
        async onLoad(items) { setSource(items[0]); },
        onReset() { hideLoupe(); src = null; },
      });

      /* ---------------- building the page ---------------- */
      function build(sh) {
        const stage = sh.stage;
        stage.classList.add('ce-stage');
        stage.view.tabIndex = 0;
        stage.view.setAttribute('aria-label', 'Image. Point to read a colour and click to add it. Arrow keys move a cursor and Enter adds the colour under it.');
        markLayer = h('div', { style: { position: 'absolute', inset: '0', pointerEvents: 'none' } });
        cursorEl = h('div', { class: 'ce-cursor' });
        stage.overlay.append(markLayer, cursorEl);

        loupeCanvas = PW.createCanvas(156, 156);
        loupeRead = h('div', { class: 'ce-loupe-read' });
        loupe = h('div', { class: 'ce-loupe', 'aria-hidden': 'true' }, loupeCanvas, loupeRead);
        document.body.appendChild(loupe);

        // picked colours
        countEl = h('span', { class: 'tag' }, '0');
        listEl = h('div', { class: 'ce-list' });
        const listCard = h('div', { class: 'out-card' },
          h('div', { class: 'ce-head' }, h('h3', null, 'Picked colours'), countEl,
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Copy every HEX value', onClick: () => { if (colors.length) PW.copyText(colors.map((c) => hex(c, state.upper)).join('\n')); } }, PW.icon('copy', 15), 'Copy all'),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: clearAll }, PW.icon('trash-2', 15), 'Clear all')),
          listEl);

        // main colours
        mainBar = h('div', { class: 'ce-bar' });
        mainEl = h('div', { class: 'ce-main' });
        mainPanel = PW.ui.panel([
          { type: 'row', items: [
            { type: 'slider', key: 'count', label: 'How many', min: 2, max: 16, reset: 6 },
            { type: 'seg', key: 'method', label: 'Method', options: [['kmeans', 'K-means'], ['median', 'Median cut']] },
          ] },
        ], state, () => { save(); recompute(); });
        const mainCard = h('div', { class: 'out-card' },
          h('div', { class: 'ce-head' }, h('h3', null, 'Main colours'),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { let n = 0; main.forEach((c) => { if (add(c, { from: 'main', quiet: true })) n++; }); PW.toast(n ? 'Added ' + n + ' colour' + (n === 1 ? '' : 's') : 'They are all in the list already'); } }, PW.icon('list-plus', 15), 'Add all')),
          mainBar, mainPanel, mainEl,
          h('p', { class: 'panel-note', style: { margin: '8px 0 0' } }, 'Found on a small copy of the image. Click a swatch to add it to your list.'));

        // export
        code = h('textarea', { class: 'code', rows: 9, readonly: true, spellcheck: false, 'aria-label': 'Export text' });
        fmtPanel = PW.ui.panel([
          { type: 'row', items: [
            { type: 'select', key: 'format', label: 'Format', options: FORMATS },
            { type: 'select', key: 'notation', label: 'Values as', options: (s) => s.format === 'json' ? [['hex', 'All values']] : s.format === 'text' ? [['hex', 'HEX'], ['rgb', 'RGB'], ['hsl', 'HSL'], ['cmyk', 'CMYK'], ['all', 'All four']] : [['hex', 'HEX'], ['rgb', 'RGB'], ['hsl', 'HSL']] },
          ] },
          { type: 'text', key: 'prefix', label: 'Name prefix', placeholder: 'color', hint: 'Colours without a label are named prefix-1, prefix-2 and so on.' },
        ], state, (key) => {
          if (key === 'format' && state.format !== 'text' && (state.notation === 'cmyk' || state.notation === 'all')) state.notation = 'hex';
          if (key === 'format' && state.format === 'json') state.notation = 'hex';
          save(); fmtPanel.refresh(); refreshExport();
        });
        const expCard = h('div', { class: 'out-card ce-exp' }, h('h3', null, 'Export the list'), fmtPanel, code, h('div', { class: 'ce-row' },
          h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => { if (code.value) PW.copyText(code.value); else PW.toast('Add a colour first.', 'error'); } }, PW.icon('copy', 15), 'Copy'),
          h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: downloadText }, PW.icon('download', 15), 'Download file')));

        sh.main.append(listCard, mainCard, expCard);

        // side panel
        const addInput = h('input', { class: 'input', placeholder: '#3a7bd5 or 58, 123, 213', 'aria-label': 'Colour to add', spellcheck: false });
        const addTyped = () => { const c = parseColor(addInput.value); if (!c) { PW.toast('Type a HEX value like #3a7bd5 or three numbers like 58, 123, 213.', 'error'); return; } add(c, { from: 'typed' }); addInput.value = ''; };
        addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });
        const hasDropper = typeof window !== 'undefined' && 'EyeDropper' in window;
        sidePanel = PW.ui.panel([
          { type: 'section', label: 'Eyedropper' },
          { type: 'seg', key: 'sample', label: 'Sample size', options: [[1, '1×1'], [3, '3×3'], [5, '5×5'], [7, '7×7']], hint: 'Bigger samples average the pixels around the point. Good for photos and noise.' },
          { type: 'seg', key: 'loupe', label: 'Loupe', options: [[7, 'Small'], [11, 'Medium'], [17, 'Large']] },
          { type: 'toggle', key: 'skipDup', label: 'Skip colours already in the list' },
          { type: 'toggle', key: 'markers', label: 'Show where colours were picked' },
          { type: 'toggle', key: 'upper', label: 'Uppercase HEX' },
          { type: 'note', text: 'Click the image to add a colour. On a touch screen, drag to aim and lift to add. Arrow keys move one pixel (Shift for ten) and Enter adds.' },
          hasDropper ? { type: 'button', label: 'Pick from anywhere on screen', icon: 'crosshair', onClick: pickScreen } : null,
          { type: 'section', label: 'Add a colour by value' },
          { type: 'custom', render: () => h('div', { class: 'ce-add' }, addInput, h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: addTyped }, PW.icon('plus', 15), 'Add')) },
        ].filter(Boolean), state, (key) => {
          save();
          if (key === 'upper') { renderList(); renderMain(); }
          if (key === 'markers') renderMarks();
          if ((key === 'sample' || key === 'loupe') && kb) showKb();
        });
        sh.panelBody.appendChild(sidePanel);
        bar = PW.ui.exportBar({ state: ex, formats: ['png'], label: 'Download swatch PNG', getCanvas: async () => (colors.length ? swatchStrip(colors, state) : null), filename: () => (src ? slug(src.base) || 'image' : 'colours') + '-swatches' });
        sh.footer.appendChild(h('p', { class: 'panel-note', style: { marginBottom: '10px' } }, 'A strip with one swatch per picked colour, with its label and HEX.'));
        sh.footer.appendChild(bar);

        bindPointer(stage); bindKeys(stage);
        renderList(); refreshExport();
      }

      function setSource(s) {
        src = s; srcId++;
        const f = PW.fit(s.width, s.height, 2400, 2400);
        disp = f.width === s.width && f.height === s.height ? s.canvas : PW.cloneCanvas(s.canvas, f.width, f.height);
        k = s.width / disp.width;
        sh.stage.show(disp);
        baseCaption = s.name + ' · ' + s.width + ' × ' + s.height;
        sh.stage.caption(baseCaption);
        kb = null; cursorEl.classList.remove('on'); hideLoupe();
        main = extract(s.canvas, state); renderMain(); renderMarks();
      }
      const recompute = PW.debounce(() => { if (!src) return; main = extract(src.canvas, state); renderMain(); }, 80);

      /* ---------------- the list ---------------- */
      function add(c, o) {
        o = o || {};
        const col = { id: nextId++, r: c.r, g: c.g, b: c.b, a: c.a != null ? c.a : 255, label: '', from: o.from || 'image', x: c.x, y: c.y, srcId: o.from === 'image' ? srcId : null, size: o.size || 1 };
        if (state.skipDup) {
          const same = colors.find((q) => q.r === col.r && q.g === col.g && q.b === col.b);
          if (same) { if (!o.quiet) { flash(same.id); PW.toast(hex(same, state.upper) + ' is already in the list'); } return null; }
        }
        colors.push(col);
        renderList(); renderMain(); renderMarks(); refreshExport(); flash(col.id);
        return col;
      }
      function remove(id) { colors = colors.filter((c) => c.id !== id); renderList(); renderMain(); renderMarks(); refreshExport(); }
      function clearAll() { if (!colors.length) return; colors = []; renderList(); renderMain(); renderMarks(); refreshExport(); PW.toast('List cleared'); }
      function flash(id) {
        const el = listEl && listEl.querySelector('[data-id="' + id + '"]'); if (!el) return;
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
      }
      function valBtn(label, text) {
        return h('button', { type: 'button', class: 'ce-val', title: 'Copy ' + text, onClick: () => PW.copyText(text) }, h('small', null, label), h('span', null, text), PW.icon('copy', 13));
      }
      function conItem(c, bg, name) {
        const r = contrast(c, bg), w = wcag(r);
        const tag = (ok, t) => h('span', { class: ok ? 'ce-pass' : 'ce-fail', title: ok ? 'Passes ' + t : 'Fails ' + t }, t);
        return h('div', { class: 'ce-con-item', title: 'Text in this colour on ' + name },
          h('span', { class: 'ce-aa', style: { background: hex(bg), color: hex(c) } }, 'Aa'),
          h('span', null, 'On ' + name + ' ' + (Math.floor(r * 100) / 100).toFixed(2) + ':1'),
          tag(w.aa, 'AA'), tag(w.aaa, 'AAA'), tag(w.aaLarge, 'AA Large'));
      }
      function renderList() {
        if (!listEl) return;
        PW.clear(listEl);
        countEl.textContent = String(colors.length);
        const dlBtn = bar && bar.querySelector('.btn-download'); if (dlBtn) dlBtn.disabled = !colors.length;
        if (!colors.length) { listEl.appendChild(h('div', { class: 'ce-empty' }, src ? 'Click the image to add your first colour.' : 'Your colours will show here.')); return; }
        const names = varNames(colors, state.prefix);
        colors.forEach((c, i) => {
          const H = hex(c, state.upper), light = luminance(c) > 0.4;
          const input = h('input', { class: 'input', value: c.label, placeholder: names[i], maxlength: 40, 'aria-label': 'Label for ' + H, spellcheck: false });
          input.addEventListener('input', () => { c.label = input.value; refreshExport(); });
          input.addEventListener('change', () => renderList());
          const where = c.from === 'main' ? 'Main colour' : c.from === 'typed' ? 'Typed' : c.from === 'screen' ? 'Screen' : 'x ' + c.x + ' y ' + c.y + (c.size > 1 ? ' · ' + c.size + '×' + c.size : '');
          listEl.appendChild(h('div', { class: 'ce-card', 'data-id': String(c.id) },
            h('button', { type: 'button', class: 'ce-sw', style: { background: H }, title: 'Copy ' + H, onClick: () => PW.copyText(H) },
              h('span', { class: 'tag', style: { background: light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.22)', color: light ? '#1f1c18' : '#fff' } }, String(i + 1))),
            h('div', { class: 'ce-body' },
              h('div', { class: 'ce-top' }, input,
                h('span', { class: 'tiny', style: { color: 'var(--muted)', whiteSpace: 'nowrap' } }, where + (c.a < 255 ? ' · alpha ' + Math.round((c.a / 255) * 100) + '%' : '')),
                h('button', { type: 'button', class: 'icon-btn', title: 'Remove', 'aria-label': 'Remove ' + H, onClick: () => remove(c.id) }, PW.icon('x', 16))),
              h('div', { class: 'ce-vals' }, valBtn('HEX', H), valBtn('RGB', rgbText(c)), valBtn('HSL', hslText(c)), valBtn('CMYK', cmykText(c))),
              h('div', { class: 'ce-con' }, conItem(c, WHITE, 'white'), conItem(c, BLACK, 'black')))));
        });
        if (bar) bar.estimate();
      }
      function renderMain() {
        if (!mainEl) return;
        PW.clear(mainEl); PW.clear(mainBar);
        main.forEach((c) => {
          const H = hex(c, state.upper), light = luminance(c) > 0.4, inList = colors.some((q) => q.r === c.r && q.g === c.g && q.b === c.b);
          mainBar.appendChild(h('span', { style: { background: H, flex: String(c.share) }, title: H + ' ' + (c.share * 100).toFixed(1) + '%' }));
          mainEl.appendChild(h('button', { type: 'button', class: 'ce-chip' + (inList ? ' in' : ''), style: { background: H, color: light ? '#1f1c18' : '#fff' }, title: inList ? H + ' is in your list' : 'Add ' + H + ' to the list',
            onClick: () => add(c, { from: 'main' }) },
          h('span', { class: 'ce-plus' }, PW.icon(inList ? 'check' : 'plus', 13)), h('b', null, H), h('span', null, (c.share * 100).toFixed(1) + '%')));
        });
      }
      function renderMarks() {
        if (!markLayer) return;
        PW.clear(markLayer);
        if (!state.markers || !src) return;
        colors.forEach((c, i) => {
          if (c.srcId !== srcId || c.x == null) return;
          markLayer.appendChild(h('div', { class: 'ce-mark', style: { left: ((c.x + 0.5) / src.width) * 100 + '%', top: ((c.y + 0.5) / src.height) * 100 + '%', background: hex(c) }, title: hex(c, state.upper) }, String(i + 1)));
        });
      }
      function refreshExport() {
        if (!code) return;
        code.value = exportText(colors, state.format, state);
        // keep placeholders in step with the names the export uses
        if (listEl) { const names = varNames(colors, state.prefix); listEl.querySelectorAll('.ce-top .input').forEach((el, i) => { el.placeholder = names[i] || ''; }); }
        if (bar) bar.estimate();
      }
      function downloadText() {
        if (!colors.length) { PW.toast('Add a colour first.', 'error'); return; }
        const base = (src ? slug(src.base) : '') || 'colours';
        const name = state.format === 'tailwind' ? 'tailwind.config.js' : base + '-colours.' + EXT[state.format];
        PW.download(new Blob([code.value], { type: state.format === 'json' ? 'application/json' : 'text/plain' }), name);
      }
      async function pickScreen() {
        try { const r = await new window.EyeDropper().open(); const c = parseColor(r.sRGBHex); if (c) add(c, { from: 'screen' }); }
        catch (e) { /* closed with Escape */ }
      }

      /* ---------------- picking on the image ---------------- */
      function imagePoint(e) {
        const p = sh.stage.toImage(e);
        return { x: Math.floor(PW.clamp(p.x * k, 0, src.width - 1)), y: Math.floor(PW.clamp(p.y * k, 0, src.height - 1)), inside: p.x >= 0 && p.y >= 0 && p.x < disp.width && p.y < disp.height };
      }
      function pick(x, y) {
        if (!src) return null;
        const c = pickAt(src.canvas, x, y, state.sample);
        if (!c) { PW.toast('That spot is fully transparent.', 'error'); return null; }
        return add(c, { from: 'image', size: state.sample });
      }
      function drawLoupe(x, y) {
        const N = state.loupe, half = (N - 1) / 2, cell = Math.max(8, Math.floor(156 / N)), size = cell * N;
        if (loupeCanvas.width !== size) { loupeCanvas.width = size; loupeCanvas.height = size; }
        const lx = PW.ctx2d(loupeCanvas);
        lx.setTransform(1, 0, 0, 1, 0, 0);
        PW.checker(lx, size, size, cell / 2);
        const region = PW.ctx2d(src.canvas, true).getImageData(x - half, y - half, N, N);
        const tmp = PW.createCanvas(N, N); PW.ctx2d(tmp).putImageData(region, 0, 0);
        lx.imageSmoothingEnabled = false; lx.drawImage(tmp, 0, 0, size, size);
        lx.beginPath();
        for (let i = 1; i < N; i++) { lx.moveTo(i * cell + 0.5, 0); lx.lineTo(i * cell + 0.5, size); lx.moveTo(0, i * cell + 0.5); lx.lineTo(size, i * cell + 0.5); }
        lx.strokeStyle = 'rgba(0,0,0,.16)'; lx.lineWidth = 1; lx.stroke();
        const s = state.sample, sh0 = (half - (s - 1) / 2) * cell;
        if (s > 1) { lx.strokeStyle = 'rgba(255,255,255,.95)'; lx.lineWidth = 2; lx.strokeRect(sh0 + 1, sh0 + 1, s * cell - 2, s * cell - 2); lx.strokeStyle = 'rgba(0,0,0,.6)'; lx.lineWidth = 1; lx.strokeRect(sh0 - 0.5, sh0 - 0.5, s * cell + 1, s * cell + 1); }
        lx.strokeStyle = '#000'; lx.lineWidth = 3; lx.strokeRect(half * cell + 0.5, half * cell + 0.5, cell - 1, cell - 1);
        lx.strokeStyle = '#fff'; lx.lineWidth = 1.5; lx.strokeRect(half * cell + 1.5, half * cell + 1.5, cell - 3, cell - 3);
        const c = pickAt(src.canvas, x, y, s);
        PW.clear(loupeRead);
        if (c) loupeRead.append(h('i', { style: { background: hex(c) } }), h('b', null, hex(c, state.upper)), h('span', null, 'x ' + x + ' y ' + y));
        else loupeRead.append(h('span', null, 'Transparent · x ' + x + ' y ' + y));
        sh.stage.caption('x ' + x + ', y ' + y + (c ? ' · ' + hex(c, state.upper) + ' · ' + rgbText(c) + (s > 1 ? ' · ' + s + '×' + s + ' average' : '') : ' · transparent'));
        return c;
      }
      function placeLoupe(cx, cy, touch) {
        loupe.classList.add('on');
        const w = loupe.offsetWidth || 170, hh = loupe.offsetHeight || 200, vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
        let left = cx + 22, top = touch ? cy - hh - 48 : cy + 22;
        if (left + w > vw - 8) left = cx - w - 22;
        if (top + hh > vh - 8) top = cy - hh - 22;
        if (top < 8) top = touch ? cy + 48 : 8;
        loupe.style.left = Math.max(8, left) + 'px'; loupe.style.top = top + 'px';
      }
      function hideLoupe() { if (loupe) loupe.classList.remove('on'); if (src && sh.stage) sh.stage.caption(baseCaption); hover = null; }
      function screenOf(x, y) {
        const r = sh.stage.inner.getBoundingClientRect();
        return { x: r.left + ((x + 0.5) / src.width) * r.width, y: r.top + ((y + 0.5) / src.height) * r.height };
      }
      function showKb() {
        if (!kb || !src) return;
        cursorEl.classList.add('on');
        cursorEl.style.left = ((kb.x + 0.5) / src.width) * 100 + '%'; cursorEl.style.top = ((kb.y + 0.5) / src.height) * 100 + '%';
        drawLoupe(kb.x, kb.y); const p = screenOf(kb.x, kb.y); placeLoupe(p.x, p.y, false);
      }
      function bindPointer(stage) {
        const inner = stage.inner;
        inner.style.touchAction = 'none';
        let down = null;
        const move = PW.rafThrottle((e) => {
          if (!src || !disp) return;
          const p = imagePoint(e);
          if (!p.inside && !down) { hideLoupe(); return; }
          hover = p; kb = null; cursorEl.classList.remove('on');
          drawLoupe(p.x, p.y); placeLoupe(e.clientX, e.clientY, e.pointerType === 'touch' || e.pointerType === 'pen');
        });
        inner.addEventListener('pointerdown', (e) => {
          if (!src || (e.pointerType === 'mouse' && e.button !== 0)) return;
          down = { id: e.pointerId }; try { inner.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          stage.view.focus({ preventScroll: true });
          move(e);
        });
        inner.addEventListener('pointermove', move);
        inner.addEventListener('pointerup', (e) => {
          if (!down || down.id !== e.pointerId) return;
          down = null;
          const p = imagePoint(e);
          if (p.inside) { kb = { x: p.x, y: p.y }; pick(p.x, p.y); }
          if (e.pointerType !== 'mouse') hideLoupe();
        });
        inner.addEventListener('pointercancel', () => { down = null; hideLoupe(); });
        inner.addEventListener('pointerleave', () => { if (!down) hideLoupe(); });
        stage.view.addEventListener('scroll', () => { if (!down) hideLoupe(); }, { passive: true });
        const onScroll = () => { if (loupe && loupe.classList.contains('on') && !kb) hideLoupe(); };
        window.addEventListener('scroll', onScroll, { passive: true });
        // the loupe lives on <body> so nothing clips it; take it away when the tool page is left
        const onLeave = () => setTimeout(() => { if (!document.body.contains(root)) { loupe.remove(); window.removeEventListener('scroll', onScroll); window.removeEventListener('hashchange', onLeave); } }, 0);
        window.addEventListener('hashchange', onLeave);
      }
      function bindKeys(stage) {
        stage.view.addEventListener('keydown', (e) => {
          if (!src) return;
          const stepPx = e.shiftKey ? 10 : 1;
          const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
          if (dirs[e.key]) {
            e.preventDefault();
            if (!kb) kb = hover ? { x: hover.x, y: hover.y } : { x: Math.floor(src.width / 2), y: Math.floor(src.height / 2) };
            else { kb.x = PW.clamp(kb.x + dirs[e.key][0] * stepPx, 0, src.width - 1); kb.y = PW.clamp(kb.y + dirs[e.key][1] * stepPx, 0, src.height - 1); }
            showKb();
          } else if ((e.key === 'Enter' || e.key === ' ') && kb) { e.preventDefault(); pick(kb.x, kb.y); }
          else if (e.key === 'Escape') { kb = null; cursorEl.classList.remove('on'); hideLoupe(); }
        });
        stage.view.addEventListener('blur', () => { if (kb) { cursorEl.classList.remove('on'); hideLoupe(); } });
      }

      return {
        load: sh.load, state,
        get colors() { return colors; }, get main() { return main; }, get source() { return src; },
        pick, add, remove, clearAll,
        addMain: (i) => main[i] && add(main[i], { from: 'main' }),
        setLabel: (i, label) => { if (colors[i]) { colors[i].label = label; renderList(); refreshExport(); } },
        set: (key, value) => { state[key] = value; if (sidePanel) sidePanel.refresh(); if (fmtPanel) fmtPanel.refresh(); if (mainPanel) mainPanel.refresh(); if (key === 'count' || key === 'method') { main = extract(src.canvas, state); renderMain(); } renderList(); refreshExport(); },
        exportText: () => code.value,
        swatch: () => swatchStrip(colors, state),
        loupe: (x, y) => drawLoupe(x, y),
        loupeCanvas: () => loupeCanvas,
        downloadText,
      };
    },

    async selfTest(t) {
      const PW = t.PW, out = [];
      const mk = (w, hh, fill) => { const c = PW.createCanvas(w, hh), x = PW.ctx2d(c); x.fillStyle = fill; x.fillRect(0, 0, w, hh); return c; };
      const put = (c, x, y, r, g, b, a) => { const d = PW.ctx2d(c).createImageData(1, 1); d.data.set([r, g, b, a == null ? 255 : a]); PW.ctx2d(c).putImageData(d, x, y); };

      // 1. exact pixel
      const c1 = mk(10, 10, '#123456'); put(c1, 4, 6, 255, 128, 0);
      const p1 = pickAt(c1, 4, 6, 1), p1b = pickAt(c1, 4.7, 6.2, 1), p1c = pickAt(c1, 5, 6, 1);
      out.push({ name: 'a 1x1 pick on a built canvas gives the exact hex', ok: hex(p1) === '#ff8000' && hex(p1b) === '#ff8000' && hex(p1c) === '#123456', info: hex(p1) + ' ' + hex(p1c) });

      // 2. averaging
      const c2 = mk(9, 9, '#000000'); put(c2, 4, 4, 255, 255, 255); put(c2, 0, 0, 255, 255, 255);
      const a3 = pickAt(c2, 4, 4, 3), a5 = pickAt(c2, 4, 4, 5), edge = pickAt(c2, 0, 0, 3);
      const c2b = mk(3, 3, '#000000'); [[0, 0, 10, 20, 30], [1, 0, 20, 40, 60], [2, 0, 30, 60, 90], [0, 1, 40, 80, 120], [1, 1, 50, 100, 150], [2, 1, 60, 120, 180], [0, 2, 70, 140, 210], [1, 2, 80, 160, 240], [2, 2, 90, 180, 255]].forEach((q) => put(c2b, q[0], q[1], q[2], q[3], q[4]));
      const a3b = pickAt(c2b, 1, 1, 3);
      out.push({ name: '3x3 and 5x5 averages are right, edges use only real pixels', ok: hex(a3) === '#1c1c1c' && a3.n === 9 && hex(a5) === '#0a0a0a' && hex(edge) === '#404040' && edge.n === 4 && a3b.r === 50 && a3b.g === 100 && a3b.b === 148,
        info: [hex(a3), hex(a5), hex(edge), a3b.r + ',' + a3b.g + ',' + a3b.b].join(' ') });

      // transparency: weighted by alpha, and a fully transparent spot gives nothing
      const c3 = PW.createCanvas(3, 1); put(c3, 0, 0, 255, 0, 0, 255); put(c3, 1, 0, 0, 0, 255, 0);
      const tr = pickAt(c3, 1, 0, 1), soft = pickAt(c3, 1, 0, 3);
      out.push({ name: 'transparent pixels are skipped by the average', ok: tr === null && hex(soft) === '#ff0000', info: String(tr) + ' ' + (soft && hex(soft)) });

      // 3. conversions
      const red = { r: 255, g: 0, b: 0 }, steel = { r: 0x33, g: 0x66, b: 0x99 }, blk = { r: 0, g: 0, b: 0 };
      const conv = [hslText(red), hslText(steel), cmykText(red), cmykText(steel), cmykText(blk), rgbText(steel), hex(steel, true), hslText({ r: 255, g: 255, b: 255 })];
      out.push({ name: 'HSL and CMYK of known colours', ok: conv.join('|') === 'hsl(0, 100%, 50%)|hsl(210, 50%, 40%)|cmyk(0%, 100%, 100%, 0%)|cmyk(67%, 33%, 0%, 40%)|cmyk(0%, 0%, 0%, 100%)|rgb(51, 102, 153)|#336699|hsl(0, 0%, 100%)', info: conv.join(' | ') });

      // 4. extraction
      const c4 = mk(100, 50, '#ff0000'); PW.ctx2d(c4).fillStyle = '#0000ff'; PW.ctx2d(c4).fillRect(70, 0, 30, 50);
      const km = extract(c4, { count: 2, method: 'kmeans' }), mc = extract(c4, { count: 2, method: 'median' }), km8 = extract(c4, { count: 8, method: 'kmeans' });
      const photo = t.small('photo.jpg', 300), pa = extract(photo.canvas, { count: 16 }), pb = extract(photo.canvas, { count: 16 }), pm = extract(photo.canvas, { count: 5, method: 'median' });
      out.push({ name: 'a two-colour image gives both colours with both methods', ok: km.map((c) => hex(c)).join() === '#ff0000,#0000ff' && mc.map((c) => hex(c)).join() === '#ff0000,#0000ff' && Math.abs(km[0].share - 0.7) < 0.02 && km8.length === 2,
        info: km.map((c) => hex(c) + ' ' + c.share.toFixed(2)).join(', ') + ' / ' + mc.map((c) => hex(c)).join(', ') + ' / asked 8, got ' + km8.length });
      out.push({ name: 'photo gives 16 repeatable k-means colours and 5 median cut colours', ok: pa.length === 16 && pa.map((c) => hex(c)).join() === pb.map((c) => hex(c)).join() && pm.length === 5 && Math.abs(pa.reduce((s, c) => s + c.share, 0) - 1) < 1e-9 });

      // 5. contrast
      const bw = contrast(blk, { r: 255, g: 255, b: 255 }), grey = contrast({ r: 0x77, g: 0x77, b: 0x77 }, { r: 255, g: 255, b: 255 }), w = wcag(grey);
      out.push({ name: 'contrast: black on white is 21, #777 on white fails AA but passes AA Large', ok: Math.abs(bw - 21) < 1e-9 && grey > 4.47 && grey < 4.49 && !w.aa && w.aaLarge && wcag(bw).aaa, info: bw.toFixed(3) + ', ' + grey.toFixed(3) });

      // 6. the mounted tool: pick, label, export
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = def.mount(host);
      const c6 = mk(40, 20, '#ff0000'); PW.ctx2d(c6).fillStyle = '#0000ff'; PW.ctx2d(c6).fillRect(20, 0, 20, 20); put(c6, 5, 5, 0x12, 0xab, 0x34);
      await api.load(null, PW.makeSource(c6, 'test'));
      api.set('sample', 1); api.set('skipDup', true); api.set('prefix', 'color'); api.set('format', 'css'); api.set('notation', 'hex'); api.set('upper', false);
      api.clearAll();
      api.pick(5, 5); api.pick(30, 10); const dup = api.pick(31, 11);
      api.setLabel(0, 'Brand Green');
      const css = api.exportText();
      out.push({ name: 'CSS export holds the picked colours as variables', ok: /--brand-green: #12ab34;/.test(css) && /--color-2: #0000ff;/.test(css) && css.startsWith(':root {') && dup === null && api.colors.length === 2, info: css.replace(/\n/g, ' ') });

      api.set('sample', 3); api.pick(5, 5);
      const avg = api.colors[2];
      api.set('format', 'scss'); const scss = api.exportText();
      api.set('format', 'tailwind'); const tw = api.exportText();
      api.set('format', 'text'); api.set('notation', 'hsl'); const txt = api.exportText();
      api.set('format', 'json'); const json = JSON.parse(api.exportText());
      out.push({ name: 'SCSS, Tailwind, text and JSON exports', ok: scss.includes('$brand-green: #12ab34;') && tw.includes("'color-2': '#0000ff',") && tw.includes('module.exports') && txt.includes('color-2: hsl(240, 100%, 50%)') &&
        json.colors.length === 3 && json.colors[0].hex === '#12ab34' && json.colors[0].cmyk.join() === '89,0,70,33' && json.colors[1].contrast.white === 8.59 && hex(avg) === PW.rgbToHex(Math.round((8 * 255 + 0x12) / 9), Math.round(0xab / 9), Math.round(0x34 / 9)),
        info: 'avg ' + hex(avg) + ', blue on white ' + json.colors[1].contrast.white });

      const mainOk = api.main.length >= 2 && api.main.some((c) => hex(c) === '#ff0000') && api.main.some((c) => hex(c) === '#0000ff');
      api.clearAll(); api.addMain(0);
      const strip = api.swatch(), sd = PW.ctx2d(strip).getImageData(90, 60, 1, 1).data;
      api.set('sample', 1); const L = api.loupe(5, 5), lc = api.loupeCanvas();
      api.downloadText();
      const dl = t.downloads[t.downloads.length - 1];
      out.push({ name: 'main colours, add from main, swatch PNG, loupe and download', ok: mainOk && api.colors.length === 1 && api.colors[0].from === 'main' && strip.width === 180 && strip.height === 214 && hex({ r: sd[0], g: sd[1], b: sd[2] }) === hex(api.colors[0]) &&
        L && hex(L) === '#12ab34' && lc.width === lc.height && lc.width >= 77 && dl && /\.json$/.test(dl.name) && JSON.parse(new TextDecoder().decode(await t.blobBytes(dl.blob))).colors.length === 1,
        info: api.main.map((c) => hex(c)).join(',') + ' loupe ' + lc.width + ' dl ' + (dl && dl.name) });

      out.push({ name: 'typed colours parse', ok: hex(parseColor('#3a7bd5')) === '#3a7bd5' && hex(parseColor('fa0')) === '#ffaa00' && hex(parseColor('rgb(1, 2, 3)')) === '#010203' && parseColor('nope') === null && parseColor('300, 1, 1') === null });
      host.remove();
      return out;
    },
  };

  PW.define(ID, def);
})(window.PW);
