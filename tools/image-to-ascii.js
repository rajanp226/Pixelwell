/* ASCII Art: turn an image into text. Ramps, blocks, braille and binary, with optional dithering.
 * Outputs plain text, coloured HTML and a rendered image. */
(function (PW) {
  'use strict';
  const h = PW.h;

  // Every ramp runs from the densest character to the lightest.
  const RAMPS = {
    standard: '@%#*+=-:. ',
    detailed: '$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ',
    blocks: '█▓▒░ ',
    binary: '01',
  };
  const SETS = [['standard', 'Standard'], ['detailed', 'Detailed (70)'], ['blocks', 'Blocks ░▒▓█'], ['braille', 'Braille ⣿'], ['binary', 'Binary 0 1'], ['custom', 'Custom']];
  const DEFAULTS = {
    set: 'standard', custom: '@#Oo:. ', width: 100, aspect: 0.5, invert: false, brightness: 0, contrast: 0, dither: 'none', threshold: 50,
    fontSize: 10, colorMode: 'mono', textColor: '#1f1c18', bg: '#ffffff', transparent: false, view: 'plain',
  };
  const BRAILLE_BITS = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]]; // [row][col]

  function rampOf(o) {
    if (o.set === 'custom') { const r = Array.from(String(o.custom || '')); return r.length >= 2 ? r : Array.from(RAMPS.standard); }
    return Array.from(RAMPS[o.set] || RAMPS.standard);
  }
  function gridSize(w, hh, o) {
    const cols = Math.max(4, Math.round(o.width));
    const rows = Math.max(1, Math.round((hh * cols * o.aspect) / w));
    return { cols, rows };
  }

  /** Area-average the image into a gw x gh grid. Returns { lum: Float32Array (0..255, alpha over white), rgb: Float32Array }. */
  function sampleGrid(canvas, gw, gh) {
    // Pre-shrink very large images so the loop stays quick; still several pixels per cell.
    let src = canvas;
    const lim = Math.max(gw, gh) * 4;
    if (canvas.width > lim * 1.5 || canvas.height > lim * 1.5) { const f = PW.fit(canvas.width, canvas.height, Math.max(gw * 4, 8), Math.max(gh * 4, 8)); src = PW.cloneCanvas(canvas, f.width, f.height); }
    const W = src.width, H = src.height, d = PW.getData(src).data;
    const n = gw * gh, sr = new Float64Array(n), sg = new Float64Array(n), sb = new Float64Array(n), sa = new Float64Array(n), cnt = new Float64Array(n);
    const cx = new Int32Array(W); for (let x = 0; x < W; x++) cx[x] = Math.min(gw - 1, Math.floor((x * gw) / W));
    for (let y = 0; y < H; y++) {
      const row = Math.min(gh - 1, Math.floor((y * gh) / H)) * gw;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, a = d[i + 3] / 255, k = row + cx[x];
        sr[k] += d[i] * a; sg[k] += d[i + 1] * a; sb[k] += d[i + 2] * a; sa[k] += a; cnt[k]++;
      }
    }
    const lum = new Float32Array(n), rgb = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const c = cnt[k] || 1, a = sa[k] / c;
      const r = sa[k] ? sr[k] / sa[k] : 255, g = sa[k] ? sg[k] / sa[k] : 255, b = sa[k] ? sb[k] / sa[k] : 255;
      rgb[k * 3] = r; rgb[k * 3 + 1] = g; rgb[k * 3 + 2] = b;
      lum[k] = PW.luma(r, g, b) * a + 255 * (1 - a);
    }
    return { lum, rgb };
  }
  function adjust(lum, o) {
    const c = PW.clamp(o.contrast, -100, 100) * 2.55, f = (259 * (c + 255)) / (255 * (259 - c)), b = PW.clamp(o.brightness, -100, 100) * 2.55;
    for (let i = 0; i < lum.length; i++) {
      let v = (lum[i] - 128) * f + 128 + b;
      v = PW.clamp(v, 0, 255);
      lum[i] = o.invert ? 255 - v : v;
    }
  }
  /** Quantize to `levels` steps (0 = darkest), with optional Floyd-Steinberg dithering. */
  function quantize(lum, w, hh, levels, dither, threshold) {
    const out = new Uint16Array(lum.length), buf = dither ? Float32Array.from(lum) : lum;
    const step = 255 / (levels - 1);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, v = PW.clamp(buf[i], 0, 255);
      const thr = levels === 2 && threshold != null;
      let q;
      if (thr) q = v >= threshold ? 1 : 0;
      else if (dither) q = Math.round(v / step);
      else q = Math.min(levels - 1, Math.floor((v / 255) * levels));
      out[i] = q;
      if (dither) {
        const target = q * step;
        const err = v - target;
        if (x + 1 < w) buf[i + 1] += (err * 7) / 16;
        if (y + 1 < hh) {
          if (x > 0) buf[i + w - 1] += (err * 3) / 16;
          buf[i + w] += (err * 5) / 16;
          if (x + 1 < w) buf[i + w + 1] += err / 16;
        }
      }
    }
    return out;
  }

  /** Convert a canvas to text. -> { cols, rows, lines, cells: [[char]], colors: Uint8ClampedArray (cols*rows*3) } */
  function convert(canvas, o) {
    o = Object.assign({}, DEFAULTS, o);
    const { cols, rows } = gridSize(canvas.width, canvas.height, o);
    const dither = o.dither === 'fs';
    const lines = [], cells = [], colors = new Uint8ClampedArray(cols * rows * 3);
    if (o.set === 'braille') {
      const gw = cols * 2, gh = rows * 4, s = sampleGrid(canvas, gw, gh);
      adjust(s.lum, o);
      const on = quantize(s.lum, gw, gh, 2, dither, (o.threshold / 100) * 255);
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          let bits = 0, R = 0, G = 0, B = 0;
          for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
            const k = (r * 4 + dy) * gw + c * 2 + dx;
            if (on[k] === 0) bits |= BRAILLE_BITS[dy][dx];
            R += s.rgb[k * 3]; G += s.rgb[k * 3 + 1]; B += s.rgb[k * 3 + 2];
          }
          const ci = (r * cols + c) * 3; colors[ci] = R / 8; colors[ci + 1] = G / 8; colors[ci + 2] = B / 8;
          row.push(String.fromCharCode(0x2800 + bits));
        }
        cells.push(row); lines.push(row.join(''));
      }
    } else {
      const ramp = rampOf(o), s = sampleGrid(canvas, cols, rows);
      adjust(s.lum, o);
      const isBinary = o.set === 'binary';
      const q = quantize(s.lum, cols, rows, ramp.length, dither, isBinary ? (o.threshold / 100) * 255 : null);
      for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
          const k = r * cols + c;
          row.push(ramp[q[k]]);
          colors[k * 3] = s.rgb[k * 3]; colors[k * 3 + 1] = s.rgb[k * 3 + 1]; colors[k * 3 + 2] = s.rgb[k * 3 + 2];
        }
        cells.push(row); lines.push(row.join(''));
      }
    }
    return { cols, rows, lines, cells, colors, set: o.set };
  }
  const toText = (a) => a.lines.join('\n') + '\n';
  const esc = (ch) => (ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : ch);
  const hex = (c, i) => PW.rgbToHex(c[i], c[i + 1], c[i + 2]);
  /** Spans for the coloured view; runs of the same colour share one span. */
  function colouredSpans(a) {
    const parts = [];
    for (let r = 0; r < a.rows; r++) {
      let cur = null, run = '';
      for (let c = 0; c < a.cols; c++) {
        const col = hex(a.colors, (r * a.cols + c) * 3), ch = a.cells[r][c];
        if (col !== cur && run) { parts.push('<span style="color:' + cur + '">' + run + '</span>'); run = ''; }
        cur = col; run += esc(ch);
      }
      if (run) parts.push('<span style="color:' + cur + '">' + run + '</span>');
      parts.push('\n');
    }
    return parts.join('');
  }
  function toHTML(a, o, title) {
    o = Object.assign({}, DEFAULTS, o);
    const lh = (0.6 / o.aspect).toFixed(3);
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + Array.from(String(title || 'ASCII art'), esc).join('') + '</title>\n<style>\n' +
      'body { margin: 0; padding: 16px; background: ' + (o.transparent ? 'transparent' : o.bg) + '; }\n' +
      'pre { margin: 0; font: ' + o.fontSize + 'px/' + lh + ' "JetBrains Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace; letter-spacing: 0; white-space: pre; }\n' +
      '</style>\n</head>\n<body>\n<pre>' + colouredSpans(a) + '</pre>\n</body>\n</html>\n';
  }

  /** Draw the text as an image. Blocks and braille are drawn as shapes so they line up in any font. */
  async function renderPNG(a, o) {
    o = Object.assign({}, DEFAULTS, o);
    const fs = PW.clamp(Math.round(o.fontSize), 4, 64), font = fs + 'px "JetBrains Mono", "DejaVu Sans Mono", Menlo, Consolas, monospace';
    await PW.fontsReady(fs + 'px "JetBrains Mono"');
    const m = PW.ctx2d(PW.createCanvas(4, 4)); m.font = font;
    const cw = Math.max(1, m.measureText('M').width || fs * 0.6), lh = cw / o.aspect, pad = Math.round(fs * 0.8);
    const c = PW.createCanvas(Math.ceil(a.cols * cw + pad * 2), Math.ceil(a.rows * lh + pad * 2)), x = PW.ctx2d(c);
    if (!o.transparent) { x.fillStyle = o.bg; x.fillRect(0, 0, c.width, c.height); }
    x.font = font; x.textBaseline = 'middle'; x.textAlign = 'left';
    const mono = o.colorMode !== 'original';
    if (mono) x.fillStyle = o.textColor;
    const SHADE = { '█': 1, '▓': 0.75, '▒': 0.5, '░': 0.25 };
    const dotR = Math.max(0.6, Math.min(cw / 2, lh / 4) * 0.36);
    // Fast path: one colour and plain ASCII, so each line can be drawn in one call (monospace keeps the grid).
    if (mono && /^[\x20-\x7e]*$/.test(a.lines.join(''))) {
      const fit = Math.abs(x.measureText(a.lines[0] || ' ').width - (a.lines[0] || ' ').length * cw) < 1;
      if (fit) { a.lines.forEach((l, r) => x.fillText(l, pad, pad + r * lh + lh / 2)); return c; }
    }
    for (let r = 0; r < a.rows; r++) {
      const y0 = pad + r * lh;
      for (let col = 0; col < a.cols; col++) {
        const ch = a.cells[r][col];
        if (ch === ' ' || ch === '⠀') continue;
        const x0 = pad + col * cw;
        if (!mono) x.fillStyle = hex(a.colors, (r * a.cols + col) * 3);
        const code = ch.charCodeAt(0);
        if (SHADE[ch]) {
          x.globalAlpha = SHADE[ch];
          x.fillRect(Math.floor(x0), Math.floor(y0), Math.ceil(cw + 0.5), Math.ceil(lh + 0.5));
          x.globalAlpha = 1;
        } else if (code >= 0x2800 && code <= 0x28ff) {
          const bits = code - 0x2800;
          x.beginPath();
          for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
            if (!(bits & BRAILLE_BITS[dy][dx])) continue;
            const px = x0 + (dx + 0.5) * (cw / 2), py = y0 + (dy + 0.5) * (lh / 4);
            x.moveTo(px + dotR, py); x.arc(px, py, dotR, 0, Math.PI * 2);
          }
          x.fill();
        } else x.fillText(ch, x0, y0 + lh / 2);
      }
    }
    return c;
  }

  PW.addStyle('image-to-ascii', `
    .ascii-card { margin-top: 14px; }
    .ascii-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    .ascii-head h3 { margin: 0; }
    .ascii-head .spacer { flex: 1; }
    .ascii-head .seg { width: auto; }
    .ascii-box { margin: 0; max-height: 460px; overflow: auto; padding: 12px; border-radius: 10px; border: 1px solid var(--line);
      font-family: "JetBrains Mono", var(--mono), monospace; white-space: pre; letter-spacing: 0; color: var(--ink); background: var(--surface-2); }
    .ascii-dims { font-size: 12px; color: var(--muted); }
    .ascii-text { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 8px; }
  `);

  PW.define('image-to-ascii', {
    convert, toHTML, renderPNG, toText, defaults: DEFAULTS,
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:image-to-ascii', {}));
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:image-to-ascii', {}));
      let src = null, art = null, canvas = null, panel, bar, box, dims, viewSeg, zoom = 9;
      const save = PW.debounce(() => { PW.store.set('opts:image-to-ascii', o); PW.store.set('export:image-to-ascii', { format: ex.format, quality: ex.quality }); }, 300);
      const base = () => (src ? src.base : 'ascii') + '-ascii';

      function paintText() {
        if (!art) return;
        box.style.fontSize = zoom + 'px';
        box.style.lineHeight = ((zoom * 0.6) / o.aspect).toFixed(2) + 'px';
        if (o.view === 'color') { box.innerHTML = colouredSpans(art); box.style.background = o.transparent ? '' : o.bg; }
        else { box.textContent = toText(art); box.style.background = ''; }
        dims.textContent = art.cols + ' × ' + art.rows + ' characters';
      }
      let token = 0;
      const update = PW.rafThrottle(async () => {
        if (!src) return;
        const my = ++token;
        try {
          art = convert(src.canvas, o);
          paintText();
          const c = await renderPNG(art, o);
          if (my !== token) return;
          canvas = c;
          sh.stage.show(c);
          sh.stage.caption(src.name + ' · ' + art.cols + ' × ' + art.rows + ' characters · image ' + c.width + ' × ' + c.height);
          bar.estimate();
        } catch (e) { PW.toast(e.message || String(e), 'error'); }
      });
      const api = {
        get art() { return art; }, get canvas() { return canvas; }, opts: o,
        set(k, v) { o[k] = v; if (panel) panel.refresh(); update(); },
        copyText: () => art && PW.copyText(toText(art)),
        downloadText: () => art && PW.download(new Blob([toText(art)], { type: 'text/plain;charset=utf-8' }), base() + '.txt'),
        downloadHTML: () => art && PW.download(new Blob([toHTML(art, o, src ? src.name : '')], { type: 'text/html;charset=utf-8' }), base() + '.html'),
      };

      const controls = [
        { type: 'select', key: 'set', label: 'Characters', options: SETS },
        { type: 'text', key: 'custom', label: 'Your characters', placeholder: 'darkest first, e.g. @#Oo:. ', when: (s) => s.set === 'custom', hint: 'List them from the darkest to the lightest. A space at the end makes light areas blank.' },
        { type: 'slider', key: 'threshold', label: 'Dot threshold', min: 1, max: 99, unit: '%', reset: 50, when: (s) => s.set === 'braille' || s.set === 'binary' },
        { type: 'slider', key: 'width', label: 'Width', min: 20, max: 400, step: 1, fmt: (v) => v + ' chars', reset: 100 },
        { type: 'slider', key: 'aspect', label: 'Character shape', min: 0.3, max: 1, step: 0.05, reset: 0.5, fmt: (v) => 'width ÷ height ' + v.toFixed(2), hint: 'Letters are taller than they are wide. 0.5 suits most monospace fonts.' },
        { type: 'section', label: 'Tone' },
        { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
        { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
        { type: 'toggle', key: 'invert', label: 'Invert', hint: 'Turn on for light text on a dark background.' },
        { type: 'seg', key: 'dither', label: 'Dithering', options: [['none', 'None'], ['fs', 'Floyd-Steinberg']] },
        { type: 'section', label: 'Image output' },
        { type: 'slider', key: 'fontSize', label: 'Font size', min: 4, max: 32, unit: ' px', reset: 10 },
        { type: 'seg', key: 'colorMode', label: 'Text colour', options: [['mono', 'One colour'], ['original', 'Original colours']] },
        { type: 'color', key: 'textColor', label: 'Colour', when: (s) => s.colorMode === 'mono', swatches: ['#1f1c18', '#ffffff', '#33ff66', '#ffb000', '#3a7bd5'] },
        { type: 'color', key: 'bg', label: 'Background', when: (s) => !s.transparent, swatches: ['#ffffff', '#f6f1e7', '#000000', '#0c0c0c', '#1d2b45'] },
        { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'For PNG and WebP. JPG fills it with white.' },
      ];
      const PRESETS = [
        { label: 'Ink on paper', values: { invert: false, colorMode: 'mono', textColor: '#1f1c18', bg: '#ffffff', transparent: false } },
        { label: 'Green terminal', values: { invert: true, colorMode: 'mono', textColor: '#33ff66', bg: '#0c0c0c', transparent: false } },
        { label: 'Colour on black', values: { invert: true, colorMode: 'original', bg: '#000000', transparent: false } },
        { label: 'Colour on white', values: { invert: false, colorMode: 'original', bg: '#ffffff', transparent: false } },
      ];

      const sh = PW.shell(root, {
        title: 'Drop an image to turn into text art',
        hint: 'Photos with clear shapes and good contrast work best.',
        onReady(s) {
          box = h('pre', { class: 'ascii-box', 'aria-label': 'Text art' });
          dims = h('span', { class: 'ascii-dims mono' });
          viewSeg = PW.ui.panel([{ type: 'seg', key: 'view', options: [['plain', 'Plain'], ['color', 'Coloured']] }], o, () => { save(); paintText(); });
          const zoomBtn = (d, icon, title) => h('button', { type: 'button', class: 'icon-btn', title, onClick: () => { zoom = PW.clamp(zoom + d, 4, 20); paintText(); } }, PW.icon(icon, 16));
          s.main.appendChild(h('div', { class: 'out-card ascii-card' },
            h('div', { class: 'ascii-head' }, h('h3', null, 'Text'), dims, h('span', { class: 'spacer' }), viewSeg,
              zoomBtn(-1, 'zoom-out', 'Smaller text'), zoomBtn(1, 'zoom-in', 'Larger text'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: api.copyText }, PW.icon('copy', 15), 'Copy')),
            box));
          s.panelBody.appendChild(PW.ui.panel([{ type: 'chips', key: '__preset', label: 'Looks', options: PRESETS.map((p) => ({ label: p.label, value: p.label })),
            apply: (op, st) => { Object.assign(o, PRESETS.find((p) => p.label === op.value).values); st.__preset = op.value; panel.refresh(); viewSeg.refresh(); save(); update(); } }], o, () => {}));
          panel = PW.ui.panel(controls, o, (k) => { if (k !== '__preset') o.__preset = null; save(); update(); });
          s.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({
            state: ex, formats: ['png', 'jpeg', 'webp'], quality: true,
            getCanvas: async () => { if (!art) return null; return canvas || renderPNG(art, o); },
            filename: base,
            onChange: save,
            extra: h('div', null,
              h('div', { class: 'panel-section' }, h('span', null, 'Text files')),
              h('div', { class: 'ascii-text' },
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: api.copyText }, PW.icon('copy', 15), 'Copy'),
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: api.downloadText }, PW.icon('file-text', 15), '.txt'),
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: api.downloadHTML }, PW.icon('file-code', 15), '.html'))),
          });
          s.footer.appendChild(bar);
        },
        async onLoad(items) { src = items[0]; update(); },
        onReset() { src = null; art = null; canvas = null; },
      });
      api.load = sh.load;
      return api;
    },

    async selfTest(t) {
      const res = [];
      const ok = (name, cond, info) => res.push({ name, ok: !!cond, info: info || '' });
      const solid = (col, w, hh) => { const c = PW.createCanvas(w || 100, hh || 50), x = PW.ctx2d(c); x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; };
      const s = t.small('photo.jpg', 400);
      const a = this.convert(s.canvas, { width: 80 });
      const rowsWant = Math.round((s.height * 80 * 0.5) / s.width);
      ok('grid follows width and aspect correction', a.cols === 80 && a.rows === rowsWant && a.lines.every((l) => Array.from(l).length === 80), a.cols + 'x' + a.rows);
      const blk = this.convert(solid('#000'), { width: 20 }), wht = this.convert(solid('#fff'), { width: 20 });
      ok('black maps to the densest and white to blank', /^@+$/.test(blk.lines[0]) && /^ +$/.test(wht.lines[0]));
      ok('invert swaps them', /^ +$/.test(this.convert(solid('#000'), { width: 20, invert: true }).lines[0]));
      const det = this.convert(s.canvas, { width: 60, set: 'detailed' });
      ok('detailed ramp has 70 characters', Array.from('$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ').length === 70 && det.lines.join('').length === 60 * det.rows);
      const br = this.convert(s.canvas, { width: 50, set: 'braille' });
      const brChars = Array.from(br.lines.join(''));
      ok('braille uses 2x4 dot cells', brChars.every((ch) => ch.charCodeAt(0) >= 0x2800 && ch.charCodeAt(0) <= 0x28ff) && this.convert(solid('#000'), { width: 10, set: 'braille' }).lines[0] === '⣿'.repeat(10) && new Set(brChars).size > 10);
      ok('blocks and binary use only their characters', Array.from(this.convert(s.canvas, { width: 40, set: 'blocks' }).lines.join('')).every((ch) => '█▓▒░ '.includes(ch))
        && /^[01]+$/.test(this.convert(s.canvas, { width: 40, set: 'binary', dither: 'fs' }).lines.join('')));
      ok('custom characters are used', /^[xo.]+$/.test(this.convert(s.canvas, { width: 30, set: 'custom', custom: 'xo.' }).lines.join('')));
      const spaces = (o) => (this.convert(s.canvas, Object.assign({ width: 40 }, o)).lines.join('').match(/ /g) || []).length;
      const bright = spaces({ brightness: 60 }), norm = spaces({}), dark = spaces({ brightness: -60 });
      ok('brightness lightens and darkens the result', bright > norm && norm >= dark && spaces({ contrast: 80 }) !== norm, dark + ' < ' + norm + ' < ' + bright);
      const red = this.convert(solid('#d01010'), { width: 8 });
      const html = this.toHTML(red, {}, 'a<b');
      ok('HTML colours each character', /^<!DOCTYPE html>/.test(html) && /<span style="color:#d01010">[^<]{8}<\/span>/.test(html) && /<title>a&lt;b<\/title>/.test(html), html.slice(0, 120).replace(/\n/g, ' ') + ' ... ' + html.slice(html.indexOf('<pre>'), html.indexOf('<pre>') + 90));
      const png = await this.renderPNG(red, { colorMode: 'original', fontSize: 12, bg: '#ffffff' });
      const st = t.stats(png);
      const d = PW.getData(png).data; let redPx = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 80) redPx++;
      ok('PNG uses original colours and grows with font size', redPx > 50 && png.width > 8 * 6 && (await this.renderPNG(red, { fontSize: 24 })).width > png.width * 1.6, st.w + 'x' + st.h + ', red px ' + redPx);
      const blocks = await this.renderPNG(this.convert(solid('#000'), { width: 10, set: 'blocks' }), { fontSize: 10, textColor: '#000000', bg: '#ffffff' });
      ok('full blocks render as solid cells', t.stats(blocks).mean < 120, t.stats(blocks).mean.toFixed(1));

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load(null, t.small('photo.jpg', 300));
      await t.sleep(150);
      const n0 = t.downloads.length;
      api.downloadText(); api.downloadHTML();
      const txt = t.downloads[n0] ? await t.downloads[n0].blob.text() : '';
      ok('UI shows text and the image, and downloads .txt and .html', host.querySelector('.ascii-box').textContent.length > 100 && host.querySelector('canvas') && txt.split('\n').length > 10
        && t.downloads[n0].name.endsWith('-ascii.txt') && t.downloads[n0 + 1].name.endsWith('-ascii.html'));
      host.remove();
      return res;
    },
  });
})(window.PW);
