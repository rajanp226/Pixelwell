/*!
 * Pixelwell core: DOM helpers, image I/O, pixel helpers and tool registry.
 * Everything runs in the browser. Nothing is ever uploaded.
 */
(function (global) {
  'use strict';

  const PW = (global.PW = global.PW || {});
  PW.version = '1.0.0';
  PW.tools = PW.tools || {};          // implementations, keyed by id (filled by tools/*.js)
  PW.ICONS = PW.ICONS || {};          // filled by assets/js/icons.js

  /* ------------------------------------------------------------------ *
   * DOM
   * ------------------------------------------------------------------ */

  /**
   * h('div', {class:'x', onClick: fn, style:{...}, dataset:{...}}, child, 'text', [more])
   */
  PW.h = function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class' || k === 'className') el.className = v;
        else if (k === 'style' && typeof v === 'object') { for (const sk in v) { if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]); else el.style[sk] = v[sk]; } }
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k in el && typeof v !== 'string') el[k] = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    appendKids(el, children);
    return el;
  };
  function appendKids(el, kids) {
    for (const c of kids) {
      if (c == null || c === false) continue;
      if (Array.isArray(c)) appendKids(el, c);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    }
  }

  PW.icon = function icon(name, size, cls) {
    const body = PW.ICONS[name] || PW.ICONS['image'] || '';
    const s = size || 20;
    const wrap = document.createElement('span');
    wrap.className = 'pw-icon' + (cls ? ' ' + cls : '');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
    return wrap;
  };

  PW.$ = (sel, root) => (root || document).querySelector(sel);
  PW.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  PW.clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  PW.debounce = function (fn, ms) {
    let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
  };
  /** Coalesce calls into one per animation frame (falls back to a timer). */
  PW.rafThrottle = function (fn) {
    let queued = false, args;
    const raf = global.requestAnimationFrame || ((f) => setTimeout(f, 16));
    return function (...a) { args = a; if (queued) return; queued = true; raf(() => { queued = false; fn.apply(this, args); }); };
  };
  PW.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  PW.nextFrame = () => new Promise((r) => (global.requestAnimationFrame || setTimeout)(r));
  PW.reducedMotion = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ------------------------------------------------------------------ *
   * Script loading (vendored libraries are loaded on demand)
   * ------------------------------------------------------------------ */

  const scriptCache = {};
  PW.base = (function () {
    try {
      const s = document.currentScript && document.currentScript.src;
      if (s) return s.replace(/assets\/js\/core\.js.*$/, '');
    } catch (e) { /* ignore */ }
    return '';
  })();

  PW.loadScript = function (src) {
    if (!scriptCache[src]) {
      scriptCache[src] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = PW.base + src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => { delete scriptCache[src]; reject(new Error('Could not load ' + src)); };
        document.head.appendChild(s);
      });
    }
    return scriptCache[src];
  };

  const LIBS = {
    fflate: ['vendor/fflate/fflate.min.js', () => global.fflate],
    gifenc: ['vendor/gifenc/gifenc.min.js', () => global.gifenc],
    gifuct: ['vendor/gifuct/gifuct.min.js', () => global.gifuct],
    exifr: ['vendor/exifr/exifr.min.js', () => global.exifr],
    pdflib: ['vendor/pdf-lib/pdf-lib.min.js', () => global.PDFLib],
    // pdf.js runs its worker code on the main thread (works over file:// and offline).
    pdfjs: [['vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js'], () => global.pdfjsLib && global.pdfjsWorker && global.pdfjsLib],
  };
  /** await PW.lib('fflate') -> the library's global object */
  PW.lib = async function (name) {
    const entry = LIBS[name];
    if (!entry) throw new Error('Unknown library ' + name);
    if (!entry[1]()) {
      for (const src of [].concat(entry[0])) await PW.loadScript(src);
    }
    return entry[1]();
  };

  /* ------------------------------------------------------------------ *
   * Canvas + encoding (overridable so tests can run in Node)
   * ------------------------------------------------------------------ */

  /** Always use PW.createCanvas instead of document.createElement('canvas'). */
  PW.createCanvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w || 1));
    c.height = Math.max(1, Math.round(h || 1));
    return c;
  };
  PW.ctx2d = function (canvas, readFrequently) {
    return canvas.getContext('2d', readFrequently ? { willReadFrequently: true } : undefined);
  };
  /** Copy any drawable into a new canvas (optionally resized). */
  PW.cloneCanvas = function (src, w, h) {
    const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
    const c = PW.createCanvas(w || sw, h || sh);
    const x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  };
  PW.getData = (canvas) => PW.ctx2d(canvas, true).getImageData(0, 0, canvas.width, canvas.height);
  PW.putData = function (imageData, canvas) {
    const c = canvas || PW.createCanvas(imageData.width, imageData.height);
    if (c.width !== imageData.width) c.width = imageData.width;
    if (c.height !== imageData.height) c.height = imageData.height;
    PW.ctx2d(c).putImageData(imageData, 0, 0);
    return c;
  };
  PW.newImageData = function (w, h) {
    if (typeof ImageData !== 'undefined') { try { return new ImageData(w, h); } catch (e) { /* fall through */ } }
    return PW.ctx2d(PW.createCanvas(w, h)).createImageData(w, h);
  };

  PW.MIME = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml', pdf: 'application/pdf', zip: 'application/zip' };
  PW.EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/zip': 'zip' };
  PW.FORMAT_LABEL = { png: 'PNG', jpeg: 'JPG', webp: 'WebP', avif: 'AVIF', bmp: 'BMP', gif: 'GIF', ico: 'ICO' };

  /**
   * Encode a canvas. format: 'png' | 'jpeg' | 'webp' | 'avif' | 'bmp' (or a mime type).
   * opts.quality 0..1, opts.background fills transparency for formats without alpha.
   */
  PW.encode = async function (canvas, format, opts) {
    opts = opts || {};
    let mime = format && format.indexOf('/') > 0 ? format : (PW.MIME[format] || 'image/png');
    let src = canvas;
    if (mime === 'image/jpeg' || mime === 'image/bmp' || opts.background) {
      src = PW.flatten(canvas, opts.background || '#ffffff');
    }
    if (mime === 'image/bmp') return PW.encodeBMP(src);
    const q = opts.quality == null ? 0.92 : opts.quality;
    const blob = await PW._toBlob(src, mime, q);
    if (!blob) throw new Error('This browser cannot save ' + (PW.EXT[mime] || mime).toUpperCase() + ' images.');
    if (blob.type && blob.type !== mime && mime !== 'image/png') {
      throw new Error('This browser cannot save ' + (PW.EXT[mime] || mime).toUpperCase() + ' images.');
    }
    return blob;
  };
  PW._toBlob = function (canvas, mime, q) {
    if (canvas.convertToBlob) return canvas.convertToBlob({ type: mime, quality: q });
    return new Promise((res) => canvas.toBlob(res, mime, q));
  };
  /** Draw a canvas over a solid colour (used for JPEG, BMP). */
  PW.flatten = function (canvas, color) {
    const c = PW.createCanvas(canvas.width, canvas.height);
    const x = PW.ctx2d(c);
    x.fillStyle = color || '#ffffff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(canvas, 0, 0);
    return c;
  };
  /** 24-bit BMP encoder. */
  PW.encodeBMP = function (canvas) {
    const w = canvas.width, h = canvas.height, d = PW.getData(canvas).data;
    const rowSize = Math.ceil((w * 3) / 4) * 4, size = 54 + rowSize * h;
    const buf = new ArrayBuffer(size), v = new DataView(buf), u = new Uint8Array(buf);
    u[0] = 0x42; u[1] = 0x4d; v.setUint32(2, size, true); v.setUint32(10, 54, true);
    v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true);
    v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, rowSize * h, true);
    v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
    for (let y = 0; y < h; y++) {
      const row = 54 + (h - 1 - y) * rowSize;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, o = row + x * 3;
        u[o] = d[i + 2]; u[o + 1] = d[i + 1]; u[o + 2] = d[i];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  };

  const supportCache = {};
  /** Can this browser encode the given format? (cached) */
  PW.canEncode = async function (format) {
    const mime = PW.MIME[format] || format;
    if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/bmp') return true;
    if (mime in supportCache) return supportCache[mime];
    try {
      const c = PW.createCanvas(2, 2);
      const b = await PW._toBlob(c, mime, 0.8);
      supportCache[mime] = !!(b && b.type === mime);
    } catch (e) { supportCache[mime] = false; }
    return supportCache[mime];
  };
  /** Formats the browser can save, from a wish list. */
  PW.availableFormats = async function (list) {
    const out = [];
    for (const f of list || ['png', 'jpeg', 'webp', 'avif']) if (await PW.canEncode(f)) out.push(f);
    return out;
  };

  /* ------------------------------------------------------------------ *
   * Reading images
   * ------------------------------------------------------------------ */

  /**
   * Read a File/Blob into a "source" object:
   * { canvas, width, height, name, base, size, type, file }
   * EXIF orientation is applied by the browser.
   */
  PW.readImage = async function (file, opts) {
    opts = opts || {};
    let drawable;
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
    if (!isSvg && global.createImageBitmap) {
      try { drawable = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch (e) { drawable = null; }
    }
    if (!drawable) drawable = await PW.loadImageElement(file);
    let w = drawable.naturalWidth || drawable.width, h = drawable.naturalHeight || drawable.height;
    if (isSvg && (!w || !h)) { w = 1024; h = 1024; }
    const max = opts.maxPixels || 50e6;
    if (w * h > max) { const s = Math.sqrt(max / (w * h)); w = Math.round(w * s); h = Math.round(h * s); }
    const canvas = PW.createCanvas(w, h);
    PW.ctx2d(canvas).drawImage(drawable, 0, 0, w, h);
    if (drawable.close) drawable.close();
    return PW.makeSource(canvas, file.name || 'image', file);
  };
  PW.loadImageElement = function (blobOrUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
      img.onload = () => { resolve(img); if (typeof blobOrUrl !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); };
      img.onerror = () => reject(new Error('This file could not be opened as an image.'));
      img.decoding = 'async';
      img.src = url;
    });
  };
  /** Wrap a canvas as a source object (also used by tests). */
  PW.makeSource = function (canvas, name, file) {
    name = name || 'image.png';
    return {
      canvas, width: canvas.width, height: canvas.height,
      name, base: PW.baseName(name),
      size: file ? file.size : 0, type: file ? file.type : 'image/png', file: file || null,
    };
  };
  PW.readFileAs = function (file, how) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(r.error);
      if (how === 'text') r.readAsText(file);
      else if (how === 'dataurl') r.readAsDataURL(file);
      else r.readAsArrayBuffer(file);
    });
  };
  PW.isImageFile = (f) => !!f && (/^image\//.test(f.type) || /\.(png|jpe?g|webp|avif|gif|bmp|svg|ico|heic|tiff?)$/i.test(f.name || ''));

  /* ------------------------------------------------------------------ *
   * Files out
   * ------------------------------------------------------------------ */

  PW.baseName = (name) => String(name || 'image').replace(/\.[a-z0-9]+$/i, '');
  PW.extOf = (name) => (String(name).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  PW.fileName = (base, format) => base + '.' + (format === 'jpeg' ? 'jpg' : format);
  PW.formatBytes = function (n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB']; let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  };
  PW.download = function (blob, name) {
    const url = typeof blob === 'string' ? blob : URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name || 'download'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    if (typeof blob !== 'string') setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  /** files: [{name, blob | data(Uint8Array|string)}] -> zip Blob. Names are de-duplicated. */
  PW.zip = async function (files) {
    const fflate = await PW.lib('fflate');
    const out = {}, used = {};
    for (const f of files) {
      let name = f.name;
      if (used[name]) { const b = PW.baseName(name), e = PW.extOf(name); name = b + '-' + (++used[f.name]) + (e ? '.' + e : ''); }
      else used[name] = 1;
      let data = f.data;
      if (f.blob) data = new Uint8Array(await f.blob.arrayBuffer());
      else if (typeof data === 'string') data = fflate.strToU8(data);
      out[name] = [data, { level: /\.(png|jpe?g|webp|avif|gif|zip|pdf)$/i.test(name) ? 0 : 6 }];
    }
    return new Blob([fflate.zipSync(out)], { type: 'application/zip' });
  };
  PW.copyText = async function (text) {
    try { await navigator.clipboard.writeText(text); PW.toast('Copied to clipboard'); return true; }
    catch (e) {
      const t = PW.h('textarea', { style: { position: 'fixed', opacity: '0' } }); t.value = text;
      document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      t.remove(); PW.toast(ok ? 'Copied to clipboard' : 'Copy failed. Select the text and copy it yourself.', ok ? 'ok' : 'error');
      return ok;
    }
  };
  PW.copyImage = async function (canvas) {
    try {
      const blob = await PW.encode(canvas, 'png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      PW.toast('Image copied to clipboard');
    } catch (e) { PW.toast('This browser blocked copying images. Use Download instead.', 'error'); }
  };
  PW.blobToDataURL = (blob) => PW.readFileAs(blob, 'dataurl');

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */

  PW.toast = function (msg, kind) {
    let host = document.getElementById('pw-toasts');
    if (!host) { host = PW.h('div', { id: 'pw-toasts', class: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(host); }
    const t = PW.h('div', { class: 'toast ' + (kind || 'ok') },
      PW.icon(kind === 'error' ? 'circle-alert' : 'circle-check', 18), PW.h('span', null, msg));
    host.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, kind === 'error' ? 5200 : 2600);
  };

  /* ------------------------------------------------------------------ *
   * Colour helpers
   * ------------------------------------------------------------------ */

  PW.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  PW.hexToRgb = function (hex) {
    let h = String(hex || '#000').replace('#', '').trim();
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  };
  PW.rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(PW.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  PW.rgbToHsl = function (r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
    }
    return { h: h * 360, s, l };
  };
  PW.hslToRgb = function (h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return { r: f(h + 1 / 3) * 255, g: f(h) * 255, b: f(h - 1 / 3) * 255 };
  };
  PW.luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  /* ------------------------------------------------------------------ *
   * Pixel operations (all pure: take ImageData, return new ImageData)
   * ------------------------------------------------------------------ */

  const px = (PW.px = {});
  px.copy = function (d) { const o = PW.newImageData(d.width, d.height); o.data.set(d.data); return o; };
  /** Apply fn(r,g,b,a,i) -> [r,g,b] or [r,g,b,a] to every pixel. */
  px.map = function (d, fn) {
    const o = px.copy(d), a = o.data;
    for (let i = 0; i < a.length; i += 4) {
      const r = fn(a[i], a[i + 1], a[i + 2], a[i + 3], i);
      a[i] = r[0]; a[i + 1] = r[1]; a[i + 2] = r[2]; if (r.length > 3) a[i + 3] = r[3];
    }
    return o;
  };
  /** Fast gaussian approximation: three box-blur passes. radius in px. Alpha-aware. */
  px.blur = function (d, radius) {
    radius = Math.max(0, radius || 0);
    if (radius < 0.5) return px.copy(d);
    const w = d.width, h = d.height, n = w * h;
    const ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    const s = d.data;
    for (let i = 0; i < n; i++) {
      const a = s[i * 4 + 3] / 255;
      ch[0][i] = s[i * 4] * a; ch[1][i] = s[i * 4 + 1] * a; ch[2][i] = s[i * 4 + 2] * a; ch[3][i] = s[i * 4 + 3];
    }
    const boxes = boxesForGauss(radius, 3), tmp = new Float32Array(n);
    for (const c of ch) for (const b of boxes) { boxH(c, tmp, w, h, (b - 1) / 2); boxV(tmp, c, w, h, (b - 1) / 2); }
    const o = PW.newImageData(w, h), od = o.data;
    for (let i = 0; i < n; i++) {
      const a = ch[3][i], k = a > 0 ? 255 / a : 0;
      od[i * 4] = ch[0][i] * k; od[i * 4 + 1] = ch[1][i] * k; od[i * 4 + 2] = ch[2][i] * k; od[i * 4 + 3] = a;
    }
    return o;
  };
  function boxesForGauss(sigma, n) {
    const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const wu = wl + 2, m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    const sizes = []; for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
    return sizes;
  }
  function boxH(src, dst, w, h, r) {
    r = Math.max(0, Math.round(r)); const iarr = 1 / (r + r + 1);
    for (let y = 0; y < h; y++) {
      const row = y * w; let acc = 0;
      for (let x = -r - 1; x < r; x++) acc += src[row + PW.clamp(x, 0, w - 1)];
      for (let x = 0; x < w; x++) {
        acc += src[row + Math.min(x + r, w - 1)] - src[row + Math.max(x - r - 1, 0)];
        dst[row + x] = acc * iarr;
      }
    }
  }
  function boxV(src, dst, w, h, r) {
    r = Math.max(0, Math.round(r)); const iarr = 1 / (r + r + 1);
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r - 1; y < r; y++) acc += src[PW.clamp(y, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        acc += src[Math.min(y + r, h - 1) * w + x] - src[Math.max(y - r - 1, 0) * w + x];
        dst[y * w + x] = acc * iarr;
      }
    }
  }
  /** 3x3 / NxN convolution on RGB (alpha kept). kernel is a flat array, side = sqrt(len). */
  px.convolve = function (d, kernel, opts) {
    opts = opts || {};
    const side = Math.round(Math.sqrt(kernel.length)), half = side >> 1;
    const w = d.width, h = d.height, s = d.data, o = PW.newImageData(w, h), od = o.data;
    const div = opts.divisor || 1, bias = opts.bias || 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let ky = 0; ky < side; ky++) {
        const yy = PW.clamp(y + ky - half, 0, h - 1);
        for (let kx = 0; kx < side; kx++) {
          const xx = PW.clamp(x + kx - half, 0, w - 1), k = kernel[ky * side + kx], i = (yy * w + xx) * 4;
          r += s[i] * k; g += s[i + 1] * k; b += s[i + 2] * k;
        }
      }
      const i = (y * w + x) * 4;
      od[i] = r / div + bias; od[i + 1] = g / div + bias; od[i + 2] = b / div + bias; od[i + 3] = s[i + 3];
    }
    return o;
  };
  px.grayscale = (d) => px.map(d, (r, g, b) => { const l = PW.luma(r, g, b); return [l, l, l]; });
  /** Unsharp mask. amount 0..5, radius px, threshold 0..255 */
  px.sharpen = function (d, amount, radius, threshold) {
    const bl = px.blur(d, radius || 1), o = px.copy(d), a = o.data, b = bl.data, t = threshold || 0;
    for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) {
      const diff = a[i + c] - b[i + c];
      if (Math.abs(diff) >= t) a[i + c] = PW.clamp(a[i + c] + diff * amount, 0, 255);
    }
    return o;
  };
  /** Sobel gradient magnitude (0..255 per pixel) as Float32Array, plus direction. */
  px.sobel = function (d) {
    const w = d.width, h = d.height, s = d.data, g = new Float32Array(w * h), mag = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = PW.luma(s[i * 4], s[i * 4 + 1], s[i * 4 + 2]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (xx, yy) => g[PW.clamp(yy, 0, h - 1) * w + PW.clamp(xx, 0, w - 1)];
      const gx = -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) + at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
      const gy = -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) + at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
      mag[y * w + x] = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);
    }
    return mag;
  };
  /** Histogram of luminance (256 bins). */
  px.histogram = function (d) {
    const hst = new Uint32Array(256), a = d.data;
    for (let i = 0; i < a.length; i += 4) hst[Math.round(PW.luma(a[i], a[i + 1], a[i + 2]))]++;
    return hst;
  };
  /** Deterministic pseudo-random generator (mulberry32). */
  PW.rng = function (seed) {
    let t = (seed >>> 0) || 1;
    return function () { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  };

  /* ------------------------------------------------------------------ *
   * Geometry helpers
   * ------------------------------------------------------------------ */

  /** Fit (w,h) inside (maxW,maxH) without enlarging unless allowUp. */
  PW.fit = function (w, h, maxW, maxH, allowUp) {
    let s = Math.min(maxW / w, maxH / h);
    if (!allowUp) s = Math.min(1, s);
    return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)), scale: s };
  };
  /** Path for a rounded rectangle (r may be number or [tl,tr,br,bl]). */
  PW.roundRect = function (ctx, x, y, w, h, r) {
    const rr = Array.isArray(r) ? r : [r, r, r, r];
    const m = Math.min(w, h) / 2;
    const [tl, tr, br, bl] = rr.map((v) => Math.max(0, Math.min(v || 0, m)));
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y); ctx.arcTo(x + w, y, x + w, y + tr, tr);
    ctx.lineTo(x + w, y + h - br); ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
    ctx.lineTo(x + bl, y + h); ctx.arcTo(x, y + h, x, y + h - bl, bl);
    ctx.lineTo(x, y + tl); ctx.arcTo(x, y, x + tl, y, tl);
    ctx.closePath();
  };
  /** Draw text wrapped to maxWidth; returns lines. */
  PW.wrapText = function (ctx, text, maxWidth) {
    const out = [];
    String(text).split('\n').forEach((para) => {
      const words = para.split(/\s+/); let line = '';
      words.forEach((w) => {
        const test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = w; } else line = test;
      });
      out.push(line);
    });
    return out;
  };
  PW.checker = function (ctx, w, h, size) {
    size = size || 10;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e9e5de';
    for (let y = 0; y < h; y += size) for (let x = (y / size) % 2 ? size : 0; x < w; x += size * 2) ctx.fillRect(x, y, size, size);
  };

  /* ------------------------------------------------------------------ *
   * Tool registry
   * ------------------------------------------------------------------ */

  /** Called by each tools/<id>.js file. def: { mount(root, api) } or a PW.simpleTool spec. */
  PW.define = function (id, def) { PW.tools[id] = def; def.id = id; if (PW._onDefine) PW._onDefine(id); return def; };

  /** Settings remembered per tool between visits (localStorage). */

  /** Inject a tool's own CSS once. PW.addStyle('my-tool', '.x{...}') */
  PW.addStyle = function (id, css) {
    if (document.getElementById('pw-style-' + id)) return;
    const st = document.createElement('style'); st.id = 'pw-style-' + id; st.textContent = css;
    document.head.appendChild(st);
  };
  /** Measure a CSS font string for canvas text, waiting for web fonts to be ready. */
  PW.fontsReady = async function (font) {
    try {
      if (!document.fonts) return;
      if (font) await document.fonts.load(font, 'Aa');
      await document.fonts.ready;
    } catch (e) { /* ignore: system font fallback */ }
  };
  /** Common font stacks available offline (bundled) plus safe system fonts. */
  PW.FONTS = [
    ['Instrument Sans', 'Instrument Sans'], ['Fraunces', 'Fraunces (serif)'], ['Anton', 'Anton (impact)'], ['Caveat', 'Caveat (handwritten)'],
    ['JetBrains Mono', 'JetBrains Mono'], ['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Times New Roman', 'Times New Roman'],
    ['Courier New', 'Courier New'], ['Impact', 'Impact'], ['Trebuchet MS', 'Trebuchet MS'], ['Verdana', 'Verdana'],
  ];

  PW.store = {
    get(key, fallback) { try { const v = localStorage.getItem('pw:' + key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, v) { try { localStorage.setItem('pw:' + key, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
})(typeof window !== 'undefined' ? window : globalThis);
