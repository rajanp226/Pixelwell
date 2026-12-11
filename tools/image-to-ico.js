/* Image to ICO: pick sizes, fit, padding and background, and save one multi-size .ico file.
 * Also carries the icon kit (resampling, ICO / DIB writer, alpha-free PNG writer) used by
 * favicon-generator and app-icon-generator via PW.tools['image-to-ico'].kit. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const kit = {};

  /* ------------------------------------------------------------------ *
   * Resampling
   * ------------------------------------------------------------------ */
  /** Exact area-average downscale (premultiplied) of a source rect to dw x dh. */
  function boxDown(src, sx, sy, sw, sh, dw, dh) {
    const W = src.width, sd = PW.getData(src).data;
    const out = PW.newImageData(dw, dh), o = out.data;
    const fx = sw / dw, fy = sh / dh;
    for (let y = 0; y < dh; y++) {
      const y0 = sy + y * fy, y1 = y0 + fy;
      for (let x = 0; x < dw; x++) {
        const x0 = sx + x * fx, x1 = x0 + fx;
        let r = 0, g = 0, b = 0, a = 0, wsum = 0;
        for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
          if (yy < 0 || yy >= src.height) continue;
          const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
          for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
            if (xx < 0 || xx >= W) continue;
            const wgt = wy * (Math.min(xx + 1, x1) - Math.max(xx, x0)), i = (yy * W + xx) * 4, al = sd[i + 3] * wgt;
            r += sd[i] * al; g += sd[i + 1] * al; b += sd[i + 2] * al; a += al; wsum += wgt;
          }
        }
        const i = (y * dw + x) * 4;
        if (a > 0) { o[i] = r / a; o[i + 1] = g / a; o[i + 2] = b / a; }
        o[i + 3] = wsum ? a / wsum : 0;
      }
    }
    return PW.putData(out);
  }
  /** Smooth downscale by repeated halving, then one final high-quality step. */
  function stepDown(src, sx, sy, sw, sh, dw, dh) {
    let cur = src, cx = sx, cy = sy, cw = sw, ch = sh;
    while (cw > dw * 2.2 && ch > dh * 2.2) {
      const nw = Math.max(dw, Math.round(cw / 2)), nh = Math.max(dh, Math.round(ch / 2));
      const c = PW.createCanvas(nw, nh), x = PW.ctx2d(c); x.imageSmoothingQuality = 'high';
      x.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
      cur = c; cx = 0; cy = 0; cw = nw; ch = nh;
    }
    const c = PW.createCanvas(dw, dh), x = PW.ctx2d(c); x.imageSmoothingQuality = 'high';
    x.drawImage(cur, cx, cy, cw, ch, 0, 0, dw, dh);
    return c;
  }
  function sharpen(c, amount) {
    const d = PW.getData(c), s = PW.px.sharpen(d, amount, 0.6, 2);
    for (let i = 3; i < s.data.length; i += 4) s.data[i] = d.data[i];
    return PW.putData(s);
  }
  /**
   * Render a square icon. o = { fit: 'contain'|'cover', padding: 0..0.45 (fraction), bg: null|'#hex',
   *   crisp: bool, shape: 'square'|'rounded'|'circle'|'squircle', radius: fraction, box: fraction of size for the art (overrides padding) }
   */
  kit.render = function (src, size, o) {
    o = o || {};
    const W = src.width, H = src.height;
    const inner = Math.max(1, size * (o.box != null ? o.box : 1 - 2 * (o.padding || 0)));
    let sx = 0, sy = 0, sw = W, sh = H, dw, dh;
    if (o.fit === 'cover') {
      const side = Math.min(W, H); sx = (W - side) / 2; sy = (H - side) / 2; sw = sh = side; dw = dh = inner;
    } else { const s = Math.min(inner / W, inner / H); dw = W * s; dh = H * s; }
    const crisp = o.crisp && size <= 64;
    let rw = Math.max(1, Math.round(dw)), rh = Math.max(1, Math.round(dh));
    let art;
    if (rw >= sw && rh >= sh) { art = PW.createCanvas(rw, rh); const x = PW.ctx2d(art); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, sw, sh, 0, 0, rw, rh); }
    else if (crisp) art = sharpen(boxDown(src, sx, sy, sw, sh, rw, rh), size <= 24 ? 0.55 : 0.35);
    else art = stepDown(src, sx, sy, sw, sh, rw, rh);
    const c = PW.createCanvas(size, size), x = PW.ctx2d(c);
    x.save();
    kit.shapePath(x, size, o.shape, o.radius);
    x.clip();
    if (o.bg) { x.fillStyle = o.bg; x.fillRect(0, 0, size, size); }
    const ox = crisp ? Math.round((size - rw) / 2) : (size - rw) / 2, oy = crisp ? Math.round((size - rh) / 2) : (size - rh) / 2;
    x.drawImage(art, ox, oy);
    x.restore();
    return c;
  };
  /** Path for an icon shape filling size x size. */
  kit.shapePath = function (x, size, shape, radius) {
    x.beginPath();
    if (shape === 'circle') { x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); return; }
    if (shape === 'rounded') { PW.roundRect(x, 0, 0, size, size, size * (radius == null ? 0.2 : radius)); return; }
    if (shape === 'squircle') { kit.squircle(x, 0, 0, size, size); return; }
    x.rect(0, 0, size, size);
  };
  /** Superellipse (n = 5) like iOS app icons. */
  kit.squircle = function (x, X, Y, W, H) {
    const n = 5, steps = 96; x.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const px = X + W / 2 + (W / 2) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), py = Y + H / 2 + (H / 2) * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.closePath();
  };

  /* ------------------------------------------------------------------ *
   * Encoders
   * ------------------------------------------------------------------ */
  kit.pngBytes = async (canvas) => new Uint8Array(await (await PW.encode(canvas, 'png')).arrayBuffer());
  /** 32-bit DIB for an ICO entry: BITMAPINFOHEADER, bottom-up BGRA, then a 1-bit AND mask. */
  kit.dibBytes = function (canvas) {
    const w = canvas.width, hh = canvas.height, d = PW.getData(canvas).data;
    const maskRow = Math.ceil(w / 32) * 4, size = 40 + w * hh * 4 + maskRow * hh;
    const buf = new Uint8Array(size), v = new DataView(buf.buffer);
    v.setUint32(0, 40, true); v.setInt32(4, w, true); v.setInt32(8, hh * 2, true); v.setUint16(12, 1, true); v.setUint16(14, 32, true);
    v.setUint32(16, 0, true); v.setUint32(20, w * hh * 4 + maskRow * hh, true);
    let p = 40;
    for (let y = hh - 1; y >= 0; y--) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; buf[p++] = d[i + 2]; buf[p++] = d[i + 1]; buf[p++] = d[i]; buf[p++] = d[i + 3]; }
    for (let y = hh - 1; y >= 0; y--) {
      for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] === 0) buf[p + (x >> 3)] |= 0x80 >> (x & 7);
      p += maskRow;
    }
    return buf;
  };
  /** entries: [{ w, h, data: Uint8Array, bpp? }] -> Uint8Array .ico */
  kit.ico = function (entries) {
    const head = 6 + 16 * entries.length;
    const total = head + entries.reduce((a, e) => a + e.data.length, 0);
    const buf = new Uint8Array(total), v = new DataView(buf.buffer);
    v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, entries.length, true);
    let off = head;
    entries.forEach((e, i) => {
      const p = 6 + i * 16;
      buf[p] = e.w >= 256 ? 0 : e.w; buf[p + 1] = e.h >= 256 ? 0 : e.h; buf[p + 2] = 0; buf[p + 3] = 0;
      v.setUint16(p + 4, 1, true); v.setUint16(p + 6, 32, true); v.setUint32(p + 8, e.data.length, true); v.setUint32(p + 12, off, true);
      buf.set(e.data, off); off += e.data.length;
    });
    return buf;
  };
  /** Read an .ico back (for tests and the size table). */
  kit.parseIco = function (bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const n = v.getUint16(4, true), out = { reserved: v.getUint16(0, true), type: v.getUint16(2, true), count: n, entries: [] };
    for (let i = 0; i < n; i++) {
      const p = 6 + i * 16, size = v.getUint32(p + 8, true), off = v.getUint32(p + 12, true);
      const data = bytes.subarray(off, off + size);
      out.entries.push({ w: bytes[p] || 256, h: bytes[p + 1] || 256, bpp: v.getUint16(p + 6, true), size, offset: off, png: data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47, data });
    }
    return out;
  };

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(buf, start, end) { let c = 0xffffffff; for (let i = start; i < end; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /** zlib stream (RFC 1950) from fflate's zip writer: lift the raw deflate data out of a one-file zip. */
  function zlib(fflate, raw) {
    const z = fflate.zipSync({ d: [raw, { level: 9 }] });
    const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
    if (v.getUint32(0, true) !== 0x04034b50) throw new Error('Unexpected zip output');
    const method = v.getUint16(8, true), nameLen = v.getUint16(26, true), extraLen = v.getUint16(28, true);
    // compressed size from the central directory (always filled in)
    let cd = z.length - 22; while (cd > 0 && v.getUint32(cd, true) !== 0x06054b50) cd--;
    const cdOff = v.getUint32(cd + 16, true), csize = v.getUint32(cdOff + 20, true);
    const start = 30 + nameLen + extraLen, body = z.subarray(start, start + csize);
    let a = 1, b = 0; for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
    let deflated = body;
    if (method === 0) { // stored: wrap as a stored deflate block sequence
      const parts = []; for (let i = 0; i < raw.length || i === 0; i += 65535) {
        const chunk = raw.subarray(i, Math.min(raw.length, i + 65535)), last = i + 65535 >= raw.length;
        const hd = new Uint8Array(5); hd[0] = last ? 1 : 0; hd[1] = chunk.length & 255; hd[2] = chunk.length >> 8; hd[3] = ~chunk.length & 255; hd[4] = (~chunk.length >> 8) & 255;
        parts.push(hd, chunk); if (last) break;
      }
      deflated = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let p = 0; parts.forEach((x) => { deflated.set(x, p); p += x.length; });
    }
    const out = new Uint8Array(deflated.length + 6); out[0] = 0x78; out[1] = 0xda; out.set(deflated, 2);
    const e = out.length - 4; out[e] = (b >>> 8) & 255; out[e + 1] = b & 255; out[e + 2] = (a >>> 8) & 255; out[e + 3] = a & 255;
    return out;
  }
  kit.zlib = (fflate, raw) => zlib(fflate, raw);

  /**
   * PNG with no alpha channel (colour type 2, 8-bit RGB). Transparent pixels are composited over bg.
   * App stores reject icons that carry an alpha channel, even a fully opaque one.
   */
  kit.pngRGB = async function (canvas, bg) {
    const fflate = await PW.lib('fflate');
    const w = canvas.width, hh = canvas.height, d = PW.getData(canvas).data, b = PW.hexToRgb(bg || '#ffffff');
    const stride = w * 3, raw = new Uint8Array((stride + 1) * hh), rgb = new Uint8Array(stride * hh);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
      const a = d[i + 3] / 255;
      rgb[j] = Math.round(d[i] * a + b.r * (1 - a)); rgb[j + 1] = Math.round(d[i + 1] * a + b.g * (1 - a)); rgb[j + 2] = Math.round(d[i + 2] * a + b.b * (1 - a));
    }
    const cand = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)];
    for (let y = 0; y < hh; y++) {
      const row = y * stride, prev = y ? row - stride : -1;
      let best = 0, bestSum = Infinity;
      for (let f = 0; f < 5; f++) {
        const out = cand[f]; let sum = 0;
        for (let x = 0; x < stride; x++) {
          const cur = rgb[row + x], left = x >= 3 ? rgb[row + x - 3] : 0, up = prev >= 0 ? rgb[prev + x] : 0, ul = prev >= 0 && x >= 3 ? rgb[prev + x - 3] : 0;
          let pred = 0;
          if (f === 1) pred = left; else if (f === 2) pred = up; else if (f === 3) pred = (left + up) >> 1;
          else if (f === 4) { const p = left + up - ul, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul); pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : ul; }
          const v = (cur - pred) & 255; out[x] = v; sum += v < 128 ? v : 256 - v;
        }
        if (sum < bestSum) { bestSum = sum; best = f; }
      }
      raw[y * (stride + 1)] = best; raw.set(cand[best], y * (stride + 1) + 1);
    }
    const idat = zlib(fflate, raw);
    const chunks = [];
    const chunk = (type, data) => {
      const c = new Uint8Array(12 + data.length), v = new DataView(c.buffer);
      v.setUint32(0, data.length); for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
      c.set(data, 8); v.setUint32(8 + data.length, crc32(c, 4, 8 + data.length)); chunks.push(c);
    };
    const ihdr = new Uint8Array(13), iv = new DataView(ihdr.buffer);
    iv.setUint32(0, w); iv.setUint32(4, hh); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    chunk('IHDR', ihdr); chunk('IDAT', idat); chunk('IEND', new Uint8Array(0));
    const sig = [137, 80, 78, 71, 13, 10, 26, 10], total = 8 + chunks.reduce((a, c) => a + c.length, 0), out = new Uint8Array(total);
    out.set(sig, 0); let p = 8; chunks.forEach((c) => { out.set(c, p); p += c.length; });
    return out;
  };
  /** PNG header info: { w, h, colorType } */
  kit.pngInfo = (b) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return { w: v.getUint32(16), h: v.getUint32(20), colorType: b[25], sig: b[0] === 0x89 && b[1] === 0x50 }; };

  /* ------------------------------------------------------------------ *
   * Shared small UI bits for the icon tools
   * ------------------------------------------------------------------ */
  /** A drop target + paste on an element, calling cb(files). */
  kit.dropOn = function (el, cb) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('icokit-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('icokit-over'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('icokit-over'); const f = Array.from(e.dataTransfer.files || []).filter(PW.isImageFile); if (f.length) cb(f); });
    PW.ui.onPaste(el, cb);
  };
  /** Checkbox chips bound to a Set-like array on state[key]. */
  kit.checks = function (state, key, items, onChange) {
    const wrap = h('div', { class: 'chips icokit-checks' });
    const btns = items.map(([v, label]) => {
      const b = h('button', { type: 'button', class: 'chip', role: 'checkbox' }, PW.icon('check', 14), h('span', null, label));
      b.addEventListener('click', () => {
        const list = state[key], i = list.indexOf(v);
        if (i >= 0) list.splice(i, 1); else list.push(v);
        sync(); onChange(key);
      });
      b._v = v; wrap.appendChild(b); return b;
    });
    const sync = () => btns.forEach((b) => { const on = state[key].includes(b._v); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    sync(); wrap._sync = sync;
    return wrap;
  };
  PW.addStyle('icokit', `
    .icokit-checks .chip .pw-icon { opacity: 0; width: 0; transition: width .15s var(--ease), opacity .15s; overflow: hidden; }
    .icokit-checks .chip.on .pw-icon { opacity: 1; width: 14px; }
    .icokit-over { outline: 2px dashed var(--persimmon); outline-offset: -6px; }
    .icokit-tile { display: grid; place-items: center; background-color: #fff; background-image: linear-gradient(45deg, #ece8e1 25%, transparent 25%), linear-gradient(-45deg, #ece8e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ece8e1 75%), linear-gradient(-45deg, transparent 75%, #ece8e1 75%); background-size: 12px 12px; background-position: 0 0, 0 6px, 6px -6px, -6px 0; border-radius: 10px; padding: 10px; min-height: 84px; width: 100%; box-sizing: border-box; }
    .icokit-tile canvas { image-rendering: pixelated; image-rendering: crisp-edges; max-width: 100%; }
    .ico-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .ico-head h3 { margin: 0; }
    .ico-stats { display: flex; gap: 6px; flex-wrap: wrap; }
  `);

  /* ------------------------------------------------------------------ *
   * The tool
   * ------------------------------------------------------------------ */
  const SIZES = [16, 24, 32, 48, 64, 128, 256];
  const DEFAULTS = { sizes: [16, 24, 32, 48, 64, 128, 256], fit: 'contain', padding: 0, bgMode: 'transparent', bg: '#ffffff', crisp: true, entry: 'png', name: '' };

  /** Build the .ico for a source. Returns { bytes, images: [{ size, canvas, bytes }] }. */
  async function build(src, o) {
    const sizes = SIZES.filter((s) => o.sizes.includes(s));
    const images = [];
    for (const size of sizes) {
      const canvas = kit.render(src.canvas, size, { fit: o.fit, padding: o.padding / 100, bg: o.bgMode === 'color' ? o.bg : null, crisp: o.crisp });
      const data = o.entry === 'bmp' && size < 256 ? kit.dibBytes(canvas) : await kit.pngBytes(canvas);
      images.push({ size, canvas, data });
    }
    return { bytes: kit.ico(images.map((im) => ({ w: im.size, h: im.size, data: im.data }))), images };
  }

  PW.define('image-to-ico', {
    kit,
    build,
    DEFAULTS,
    mount(root) {
      const saved = PW.store.get('opts:image-to-ico', {});
      const state = Object.assign({}, DEFAULTS, saved, { sizes: Array.isArray(saved.sizes) ? saved.sizes.slice() : DEFAULTS.sizes.slice() });
      const ex = { format: 'ico' };
      let src = null, result = null, panel, bar, grid, head, token = 0;
      const save = PW.debounce(() => PW.store.set('opts:image-to-ico', state), 400);
      const refresh = PW.debounce(async () => {
        if (!src) return;
        const my = ++token;
        if (!state.sizes.length) { PW.clear(grid).appendChild(PW.ui.error('Pick at least one size.')); result = null; head.querySelector('.ico-stats').textContent = ''; return; }
        const r = await build(src, state);
        if (my !== token) return;
        result = r; paint(); bar.estimate();
      }, 120);
      function paint() {
        PW.clear(grid);
        result.images.forEach((im) => {
          const zoom = im.size <= 32 ? 3 : im.size <= 64 ? 2 : 1;
          const view = PW.cloneCanvas(im.canvas); view.style.width = Math.min(im.size * zoom, 160) + 'px'; view.style.height = Math.min(im.size * zoom, 160) + 'px';
          grid.appendChild(h('figure', null, h('div', { class: 'icokit-tile' }, view),
            h('figcaption', null, im.size + ' × ' + im.size + (zoom > 1 ? ' (' + zoom + '×)' : '')),
            h('span', { class: 'tag' }, (state.entry === 'bmp' && im.size < 256 ? 'BMP' : 'PNG') + ' · ' + PW.formatBytes(im.data.length))));
        });
        const stats = head.querySelector('.ico-stats');
        PW.clear(stats).append(h('span', { class: 'tag' }, result.images.length + (result.images.length === 1 ? ' size' : ' sizes')), h('span', { class: 'tag good' }, PW.formatBytes(result.bytes.length)));
      }
      const sh = PW.shell(root, {
        title: 'Drop an image to make an .ico', hint: 'PNG with transparency works best. Square images fit without padding.', stage: false,
        onReady(sh) {
          head = h('div', { class: 'ico-head' }, h('h3', null, 'Sizes inside the file'), h('div', { class: 'ico-stats' }));
          grid = h('div', { class: 'grid-out' });
          const card = h('div', { class: 'out-card' }, head, grid);
          sh.main.appendChild(card);
          kit.dropOn(card, (files) => sh.load(files));
          panel = PW.ui.panel([
            { type: 'custom', render: () => h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Sizes')), kit.checks(state, 'sizes', SIZES.map((s) => [s, String(s)]), onChange)) },
            { type: 'row', items: [
              { type: 'button', label: 'Windows set', icon: 'monitor', onClick: (s, emit) => { s.sizes.splice(0, s.sizes.length, ...SIZES); emit('sizes'); rebuildChecks(); } },
              { type: 'button', label: 'Favicon set', icon: 'globe', onClick: (s, emit) => { s.sizes.splice(0, s.sizes.length, 16, 32, 48); emit('sizes'); rebuildChecks(); } },
            ] },
            { type: 'seg', key: 'fit', label: 'Fit', options: [['contain', 'Fit inside'], ['cover', 'Fill and crop']] },
            { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 30, unit: '%', reset: 0 },
            { type: 'seg', key: 'bgMode', label: 'Background', options: [['transparent', 'Transparent'], ['color', 'Colour']] },
            { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f4f1ea', '#2563eb', '#16a34a', '#e11d48'] },
            { type: 'toggle', key: 'crisp', label: 'Crisp small sizes', hint: 'Exact pixel averaging plus light sharpening for 64 px and below.' },
            { type: 'seg', key: 'entry', label: 'Image format inside', options: [['png', 'PNG (smaller)'], ['bmp', 'BMP for old Windows']] },
            { type: 'note', text: (s) => s.entry === 'bmp' ? 'Sizes below 256 are stored as 32-bit bitmaps, which very old Windows versions need. 256 stays PNG.' : 'Every size is stored as PNG. Windows Vista and later, and all browsers, read these.' },
            { type: 'text', key: 'name', label: 'File name', placeholder: 'favicon' },
          ], state, onChange);
          sh.panelBody.appendChild(panel);
          function rebuildChecks() { const el = panel.querySelector('.icokit-checks'); if (el && el._sync) el._sync(); }
          bar = PW.ui.exportBar({
            state: ex, formats: ['ico'], label: 'Download .ico', copy: false,
            getCanvas: async () => { if (!src || !state.sizes.length) { PW.toast('Pick at least one size.', 'error'); return null; } const r = result || (await build(src, state)); return new Blob([r.bytes], { type: 'image/x-icon' }); },
            fullName: () => (state.name.trim() || (src ? src.base : 'icon')).replace(/\.ico$/i, '') + '.ico',
          });
          sh.footer.appendChild(bar);
        },
        async onLoad(items) { src = items[0]; refresh(); },
      });
      function onChange() { save(); refresh(); }
      return { load: sh.load, build: () => (src ? build(src, state) : null), state };
    },
    selfTest(t) {
      return (async () => {
        const src = t.sources['logo.png'];
        const all = await build(src, Object.assign({}, DEFAULTS));
        const p = kit.parseIco(all.bytes);
        const bmp = await build(src, Object.assign({}, DEFAULTS, { entry: 'bmp', sizes: [16, 32, 256] }));
        const pb = kit.parseIco(bmp.bytes);
        const dib = pb.entries[0].data, dv = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
        const filled = await build(t.sources['photo.jpg'], Object.assign({}, DEFAULTS, { sizes: [32], padding: 20, bgMode: 'color', bg: '#00ff00' }));
        const corner = Array.from(PW.ctx2d(filled.images[0].canvas).getImageData(0, 0, 1, 1).data);
        const clear = await build(t.sources['photo.jpg'], Object.assign({}, DEFAULTS, { sizes: [48], padding: 20 }));
        const tile = kit.ico([{ w: 16, h: 16, data: new Uint8Array(4) }]);
        // Mount the UI and download through the export bar.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); await api.load(null, t.small('logo.png', 200)); await t.sleep(500);
        const before = t.downloads.length;
        host.querySelector('.btn-download').click(); await t.sleep(600);
        const dl = t.downloads.slice(before).pop();
        const dlb = dl ? await t.blobBytes(dl.blob) : new Uint8Array(6);
        host.remove();
        return [
          { name: 'ICO header is 00 00 01 00', ok: all.bytes[0] === 0 && all.bytes[1] === 0 && all.bytes[2] === 1 && all.bytes[3] === 0 },
          { name: 'seven entries with the right width bytes', ok: p.count === 7 && p.entries.map((e) => all.bytes[6 + p.entries.indexOf(e) * 16]).join() === '16,24,32,48,64,128,0', info: p.entries.map((e) => e.w).join(',') },
          { name: 'PNG entries are real PNGs of the right size', ok: p.entries.every((e) => e.png && kit.pngInfo(e.data).w === e.w) },
          { name: 'BMP mode: DIB header 40, height doubled, 256 stays PNG', ok: !pb.entries[0].png && dv.getUint32(0, true) === 40 && dv.getInt32(8, true) === 32 && dib.length === 40 + 16 * 16 * 4 + 4 * 16 && pb.entries[2].png },
          { name: 'background colour fills the padding', ok: corner[0] === 0 && corner[1] === 255 && corner[3] === 255, info: corner.join(',') },
          { name: 'transparent padding stays clear', ok: PW.ctx2d(clear.images[0].canvas).getImageData(0, 0, 1, 1).data[3] === 0 },
          { name: 'download from the export bar is an .ico', ok: !!dl && /\.ico$/.test(dl.name) && dlb[2] === 1 && kit.parseIco(dlb).count === 7, info: dl ? dl.name : 'no download' },
          { name: 'writer handles a raw entry', ok: tile.length === 6 + 16 + 4 },
        ];
      })();
    },
  });
})(window.PW);
