/* Shared batch kit for the "Convert & optimize" batch tools
 * (image-optimizer, batch-resize, batch-convert, batch-compress, batch-rotate, batch-crop, image-transform).
 *
 * Gives each tool: a thumbnail strip (add, remove, reorder), a live preview of the selected file,
 * a per-file result list with before and after sizes and a total, progress while processing,
 * download of one file or all as a ZIP, and file name patterns (original, suffix, numbered).
 * Also carries the shared image helpers: resampling, rotation, crop maths, EXIF orientation,
 * lossless metadata stripping for JPEG and PNG, an indexed (palette) PNG writer and a target size search.
 *
 * Load with `await PW.loadScript('tools/_batch-kit.js')`, then use `PW.batchKit`. */
(function (PW) {
  'use strict';
  if (PW.batchKit) return;
  const h = PW.h;
  const K = (PW.batchKit = {});

  /* ------------------------------------------------------------------ *
   * Formats
   * ------------------------------------------------------------------ */
  K.canWebp = false; K.canAvif = false;
  K.ready = (async () => {
    try { K.canWebp = await PW.canEncode('webp'); } catch (e) { K.canWebp = false; }
    try { K.canAvif = await PW.canEncode('avif'); } catch (e) { K.canAvif = false; }
  })();
  K.LABEL = { keep: 'Keep', png: 'PNG', jpeg: 'JPG', webp: 'WebP', avif: 'AVIF', bmp: 'BMP', gif: 'GIF', auto: 'Auto' };
  K.ext = (fmt) => (fmt === 'jpeg' ? 'jpg' : fmt);
  K.lossy = (fmt) => fmt === 'jpeg' || fmt === 'webp' || fmt === 'avif';
  K.canSave = (fmt) => fmt === 'png' || fmt === 'jpeg' || fmt === 'bmp' || (fmt === 'webp' && K.canWebp) || (fmt === 'avif' && K.canAvif);
  /** Formats from a wish list that this browser can save ('keep' always stays). */
  K.formats = (list) => list.filter((f) => f === 'keep' || f === 'auto' || K.canSave(f));
  /** The file's own format, as a short name: jpeg, png, webp, avif, bmp, gif, svg or ''. */
  K.srcFormat = function (item) {
    let e = PW.EXT[item.type] || PW.extOf(item.name);
    if (e === 'jpg' || e === 'jpe') e = 'jpeg';
    return e || '';
  };
  /** Format used when the user picks "Keep": the same format when the browser can save it. */
  K.keepFormat = function (item) {
    const f = K.srcFormat(item);
    if (f === 'jpeg' || f === 'png' || f === 'bmp') return f;
    if (f === 'webp' || f === 'avif') return K.canSave(f) ? f : (K.hasAlpha(item) ? 'png' : 'jpeg');
    return 'png';
  };

  /* ------------------------------------------------------------------ *
   * Canvas helpers
   * ------------------------------------------------------------------ */
  /** Copy a region of `src` into a new dw x dh canvas. Big reductions step down by halves for a clean result. */
  K.resample = function (src, sx, sy, sw, sh, dw, dh, pixelated) {
    dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
    let cur = src, cx = sx, cy = sy, cw = sw, ch = sh;
    if (!pixelated) {
      while (cw / 2 >= dw && ch / 2 >= dh && cw > 2 && ch > 2) {
        const nw = Math.max(1, Math.round(cw / 2)), nh = Math.max(1, Math.round(ch / 2));
        const n = PW.createCanvas(nw, nh), x = PW.ctx2d(n);
        x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
        x.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
        cur = n; cx = 0; cy = 0; cw = nw; ch = nh;
      }
    }
    const out = PW.createCanvas(dw, dh), x = PW.ctx2d(out);
    x.imageSmoothingEnabled = !pixelated; x.imageSmoothingQuality = 'high';
    x.drawImage(cur, cx, cy, cw, ch, 0, 0, dw, dh);
    return out;
  };
  /** A copy of the item scaled by k (cached; k >= 1 gives the original canvas). */
  K.scaled = function (item, k) {
    if (k >= 0.999) return item.canvas;
    const b = bk(item), key = Math.round(k * 1000);
    if (b.prevKey !== key) { b.prev = K.resample(item.canvas, 0, 0, item.width, item.height, item.width * k, item.height * k); b.prevKey = key; }
    return b.prev;
  };
  function bk(item) { return item._bk || (item._bk = { adj: 0, uid: ++uidN }); }
  let uidN = 0;
  K.state = bk;

  /** Does the image have any transparent pixels? (cached, checked on a copy up to 1024 px) */
  K.hasAlpha = function (item) {
    const b = bk(item);
    if (b.alpha == null) {
      const f = PW.fit(item.width, item.height, 1024, 1024);
      const c = f.scale < 1 ? K.resample(item.canvas, 0, 0, item.width, item.height, f.width, f.height) : item.canvas;
      const d = PW.getData(c).data; let any = false;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { any = true; break; }
      b.alpha = any;
    }
    return b.alpha;
  };
  /** Rough count of distinct colours (nearest-neighbour sample up to 256 px). Graphics and screenshots have few. */
  K.colorCount = function (item) {
    const b = bk(item);
    if (b.colors == null) {
      const f = PW.fit(item.width, item.height, 256, 256);
      const c = PW.createCanvas(f.width, f.height), x = PW.ctx2d(c, true);
      x.imageSmoothingEnabled = false; x.drawImage(item.canvas, 0, 0, f.width, f.height);
      const d = x.getImageData(0, 0, f.width, f.height).data, seen = new Set();
      for (let i = 0; i < d.length; i += 4) { seen.add(((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) * 256 + (d[i + 3] >> 2)); if (seen.size > 5000) break; }
      b.colors = seen.size;
    }
    return b.colors;
  };
  K.isGraphic = (item) => K.colorCount(item) <= 1500;

  /* ------------------------------------------------------------------ *
   * Rotation and flips
   * ------------------------------------------------------------------ */
  function normDeg(d) { d = ((+d || 0) % 360 + 360) % 360; return d > 180 ? d - 360 : d; }
  K.normDeg = normDeg;
  /** Output size of a w x h image rotated by deg. mode: expand (grow to fit), keep (same size), trim (zoom in, no empty corners). */
  K.rotatedSize = function (w, hh, deg, mode) {
    const d = normDeg(deg);
    if (d % 90 === 0) return Math.abs(d) === 90 ? { w: hh, h: w, k: 1 } : { w, h: hh, k: 1 };
    const r = (d * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
    if (mode === 'keep') return { w, h: hh, k: 1 };
    if (mode === 'trim') {
      const k = Math.min(w / (w * c + hh * s), hh / (w * s + hh * c));
      return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(hh * k)), k };
    }
    return { w: Math.max(1, Math.round(w * c + hh * s)), h: Math.max(1, Math.round(w * s + hh * c)), k: 1 };
  };
  /** Rotate then mirror. o = { mode, fill: '#hex' | null (transparent), flipH, flipV } */
  K.rotate = function (src, deg, o) {
    o = o || {};
    const d = normDeg(deg), w = src.width, hh = src.height, sz = K.rotatedSize(w, hh, d, o.mode);
    if (!d && !o.flipH && !o.flipV) return src;
    const out = PW.createCanvas(sz.w, sz.h), x = PW.ctx2d(out);
    const right = d % 90 === 0;
    if (o.fill && !right) { x.fillStyle = o.fill; x.fillRect(0, 0, sz.w, sz.h); }
    x.imageSmoothingEnabled = !right; x.imageSmoothingQuality = 'high';
    x.translate(sz.w / 2, sz.h / 2);
    x.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    x.rotate((d * Math.PI) / 180);
    x.drawImage(src, -w / 2, -hh / 2);
    return out;
  };

  /* ------------------------------------------------------------------ *
   * Crop maths (used by batch-crop and image-transform; selfTest calls these)
   * ------------------------------------------------------------------ */
  K.RATIOS = [['1:1', '1:1'], ['4:3', '4:3'], ['3:4', '3:4'], ['3:2', '3:2'], ['2:3', '2:3'], ['16:9', '16:9'], ['9:16', '9:16'],
    ['4:5', '4:5'], ['5:4', '5:4'], ['21:9', '21:9'], ['original', 'Original'], ['custom', 'Custom']];
  K.ANCHORS = [['top-left', 0, 0], ['top', 0.5, 0], ['top-right', 1, 0], ['left', 0, 0.5], ['center', 0.5, 0.5], ['right', 1, 0.5],
    ['bottom-left', 0, 1], ['bottom', 0.5, 1], ['bottom-right', 1, 1]];
  K.anchorPos = (a) => { const f = K.ANCHORS.find((x) => x[0] === a) || K.ANCHORS[4]; return { fx: f[1], fy: f[2] }; };
  /** Aspect (width / height) from options: o.ratio is 'W:H', 'original' or 'custom' (o.ratioW, o.ratioH). */
  K.aspectOf = function (o, w, hh) {
    if (o.ratio === 'original') return w / hh;
    if (o.ratio === 'custom') return Math.max(0.01, +o.ratioW || 1) / Math.max(0.01, +o.ratioH || 1);
    const p = String(o.ratio || '1:1').split(':').map(Number);
    return p[0] > 0 && p[1] > 0 ? p[0] / p[1] : 1;
  };
  /** The crop rectangle in a W x H image: the largest rect of `aspect`, scaled by zoom (0..1],
   *  placed by fx, fy (0 = left/top, 0.5 = centre, 1 = right/bottom) inside the spare room. */
  K.cropRect = function (W, H, aspect, fx, fy, zoom) {
    let w = W, hh = W / aspect;
    if (hh > H) { hh = H; w = H * aspect; }
    const z = PW.clamp(zoom == null ? 1 : +zoom, 0.05, 1);
    w *= z; hh *= z;
    return { x: (W - w) * PW.clamp(fx, 0, 1), y: (H - hh) * PW.clamp(fy, 0, 1), w, h: hh };
  };
  /** Inverse of cropRect: position and zoom from a rectangle. */
  K.posFromRect = function (W, H, aspect, r) {
    const full = K.cropRect(W, H, aspect, 0.5, 0.5, 1);
    const sw = W - r.w, shh = H - r.h;
    return { fx: sw > 0.5 ? PW.clamp(r.x / sw, 0, 1) : 0.5, fy: shh > 0.5 ? PW.clamp(r.y / shh, 0, 1) : 0.5, zoom: PW.clamp(r.w / full.w, 0.05, 1) };
  };
  /** Drag the crop by (dx, dy) image pixels. Returns the new position; the box stays inside the image. */
  K.dragPos = function (W, H, aspect, pos, dx, dy) {
    const r = K.cropRect(W, H, aspect, pos.fx, pos.fy, pos.zoom);
    r.x = PW.clamp(r.x + dx, 0, W - r.w); r.y = PW.clamp(r.y + dy, 0, H - r.h);
    return K.posFromRect(W, H, aspect, r);
  };
  /** Whole-pixel version of a rect, kept inside W x H. */
  K.intRect = function (r, W, H) {
    const x = PW.clamp(Math.round(r.x), 0, W - 1), y = PW.clamp(Math.round(r.y), 0, H - 1);
    return { x, y, w: PW.clamp(Math.round(r.w), 1, W - x), h: PW.clamp(Math.round(r.h), 1, H - y) };
  };

  /** A 3 x 3 anchor picker for the panel (custom control). */
  K.anchorControl = function (key, label) {
    return { type: 'custom', render: (s, set) => {
      const grid = h('div', { class: 'bk-anchor', role: 'radiogroup', 'aria-label': label || 'Position' });
      K.ANCHORS.forEach(([v]) => {
        const b = h('button', { type: 'button', class: 'bk-anchor-btn', title: v.replace('-', ' '), 'aria-label': v.replace('-', ' ') }, h('span'));
        b._v = v; b.addEventListener('click', () => set(key, v)); grid.appendChild(b);
      });
      return h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, label || 'Position')), grid);
    }, sync: (el, s) => PW.$$('.bk-anchor-btn', el).forEach((b) => { const on = b._v === s[key]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }) };
  };

  /* ------------------------------------------------------------------ *
   * EXIF orientation
   * ------------------------------------------------------------------ */
  /** Orientation tag (1..8) of a JPEG's EXIF block, 1 when missing. */
  K.jpegOrientation = function (u) {
    if (!u || u[0] !== 0xff || u[1] !== 0xd8) return 1;
    let p = 2;
    while (p + 4 < u.length) {
      if (u[p] !== 0xff) return 1;
      const m = u[p + 1], len = (u[p + 2] << 8) | u[p + 3];
      if (m === 0xda || m === 0xd9) return 1;
      if (m === 0xe1 && u[p + 4] === 0x45 && u[p + 5] === 0x78 && u[p + 6] === 0x69 && u[p + 7] === 0x66) {
        const t = p + 10, le = u[t] === 0x49;
        const r16 = (o) => (le ? u[t + o] | (u[t + o + 1] << 8) : (u[t + o] << 8) | u[t + o + 1]);
        const r32 = (o) => (le ? (u[t + o] | (u[t + o + 1] << 8) | (u[t + o + 2] << 16)) + u[t + o + 3] * 16777216 : u[t + o] * 16777216 + ((u[t + o + 1] << 16) | (u[t + o + 2] << 8) | u[t + o + 3]));
        const ifd = r32(4), n = r16(ifd);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (t + e + 10 > u.length) break;
          if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; }
        }
        return 1;
      }
      p += 2 + len;
    }
    return 1;
  };
  /** Insert an EXIF block with only an orientation tag into JPEG bytes (used to probe the browser and in tests). */
  K.withOrientation = function (u, n) {
    const app = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
      0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, n, 0, 0, 0, 0, 0, 0]);
    const out = new Uint8Array(u.length + app.length);
    out.set(u.subarray(0, 2)); out.set(app, 2); out.set(u.subarray(2), 2 + app.length);
    return out;
  };
  let orientProbe = null;
  /** Does this browser apply EXIF orientation when it decodes? (Modern browsers do.) */
  K.browserOrients = function () {
    if (!orientProbe) orientProbe = (async () => {
      try {
        const c = PW.createCanvas(2, 1);
        const bytes = new Uint8Array(await (await PW.encode(c, 'jpeg', { quality: 0.9 })).arrayBuffer());
        const src = await PW.readImage(new File([K.withOrientation(bytes, 6)], 'probe.jpg', { type: 'image/jpeg' }));
        return src.width === 1 && src.height === 2;
      } catch (e) { return true; }
    })();
    return orientProbe;
  };
  /** Read and remember the orientation tag of an item's file. */
  K.readOrientation = async function (item) {
    const b = bk(item);
    if (b.orient == null) {
      b.orient = 1;
      try {
        if (item.file && K.srcFormat(item) === 'jpeg') {
          const u = new Uint8Array(await item.file.slice(0, 256 * 1024).arrayBuffer());
          b.orient = K.jpegOrientation(u);
        }
      } catch (e) { b.orient = 1; }
      b.decodedOriented = await K.browserOrients();
    }
    return b.orient;
  };
  /** Apply an EXIF orientation (or undo it with inverse) to a canvas. */
  K.orient = function (src, n, inverse) {
    if (!n || n === 1) return src;
    if (inverse) n = n === 6 ? 8 : n === 8 ? 6 : n;
    const w = src.width, hh = src.height, turn = n >= 5;
    const out = PW.createCanvas(turn ? hh : w, turn ? w : hh), x = PW.ctx2d(out);
    const T = { 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, hh], 4: [1, 0, 0, -1, 0, hh], 5: [0, 1, 1, 0, 0, 0],
      6: [0, 1, -1, 0, hh, 0], 7: [0, -1, -1, 0, hh, w], 8: [0, -1, 1, 0, 0, w] }[n];
    x.imageSmoothingEnabled = false;
    x.transform(...T); x.drawImage(src, 0, 0);
    return out;
  };
  /** The item's pixels with EXIF orientation applied (auto = true) or as stored in the file (auto = false). */
  K.orientedCanvas = function (item, canvas, auto) {
    const b = bk(item), n = b.orient || 1;
    if (n === 1) return canvas;
    if (auto && !b.decodedOriented) return K.orient(canvas, n, false);
    if (!auto && b.decodedOriented) return K.orient(canvas, n, true);
    return canvas;
  };

  /* ------------------------------------------------------------------ *
   * Lossless metadata removal (keeps the original pixels and compression)
   * ------------------------------------------------------------------ */
  /** JPEG without EXIF, XMP, IPTC and comments. Keeps JFIF, the colour profile (APP2) and Adobe (APP14) blocks. */
  K.stripJpeg = function (u) {
    if (u[0] !== 0xff || u[1] !== 0xd8) return null;
    const parts = [u.subarray(0, 2)];
    let p = 2;
    while (p + 4 <= u.length) {
      if (u[p] !== 0xff) return null;
      const m = u[p + 1];
      if (m === 0xda) { parts.push(u.subarray(p)); break; }
      const len = (u[p + 2] << 8) | u[p + 3], seg = u.subarray(p, p + 2 + len);
      const drop = m === 0xfe || (m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee);
      if (!drop) parts.push(seg);
      p += 2 + len;
    }
    return concat(parts);
  };
  /** PNG without text, time and EXIF chunks. */
  K.stripPng = function (u) {
    if (u[0] !== 0x89 || u[1] !== 0x50) return null;
    const parts = [u.subarray(0, 8)];
    let p = 8;
    while (p + 12 <= u.length) {
      const len = ((u[p] << 24) >>> 0) + ((u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]);
      const type = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
      const end = p + 12 + len;
      if (!/^(tEXt|zTXt|iTXt|eXIf|tIME)$/.test(type)) parts.push(u.subarray(p, end));
      p = end;
      if (type === 'IEND') break;
    }
    return concat(parts);
  };
  function concat(parts) {
    const n = parts.reduce((a, b) => a + b.length, 0), out = new Uint8Array(n); let o = 0;
    parts.forEach((b) => { out.set(b, o); o += b.length; });
    return out;
  }
  /** Copy EXIF, XMP and IPTC blocks from an original JPEG into a newly encoded one.
   *  The orientation tag is set to 1, because the new pixels are already turned upright. */
  K.copyJpegMeta = function (orig, out) {
    if (orig[0] !== 0xff || orig[1] !== 0xd8 || out[0] !== 0xff || out[1] !== 0xd8) return out;
    const keep = []; let p = 2;
    while (p + 4 <= orig.length) {
      if (orig[p] !== 0xff) break;
      const m = orig[p + 1]; if (m === 0xda || m === 0xd9) break;
      const len = (orig[p + 2] << 8) | orig[p + 3];
      if (m === 0xe1 || m === 0xed) keep.push(orig.slice(p, p + 2 + len));
      p += 2 + len;
    }
    if (!keep.length) return out;
    keep.forEach((seg) => { // reset orientation inside an EXIF block
      if (seg[4] !== 0x45 || seg[5] !== 0x78) return;
      const t = 10, le = seg[t] === 0x49;
      const r16 = (o) => (le ? seg[t + o] | (seg[t + o + 1] << 8) : (seg[t + o] << 8) | seg[t + o + 1]);
      const r32 = (o) => (le ? (seg[t + o] | (seg[t + o + 1] << 8) | (seg[t + o + 2] << 16)) + seg[t + o + 3] * 16777216 : seg[t + o] * 16777216 + ((seg[t + o + 1] << 16) | (seg[t + o + 2] << 8) | seg[t + o + 3]));
      const ifd = r32(4), n = r16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (t + e + 10 > seg.length) break;
        if (r16(e) === 0x0112) { if (le) { seg[t + e + 8] = 1; seg[t + e + 9] = 0; } else { seg[t + e + 8] = 0; seg[t + e + 9] = 1; } }
      }
    });
    // after SOI and any APP0 (JFIF) block of the new file
    let q = 2;
    if (out[2] === 0xff && out[3] === 0xe0) q = 4 + ((out[4] << 8) | out[5]);
    return concat([out.subarray(0, q)].concat(keep, [out.subarray(q)]));
  };

  /** The item's original file as a Blob, with metadata removed when strip is set.
   *  Returns null when that is not possible (no file, or a format we cannot strip). */
  K.originalBlob = async function (item, strip) {
    if (!item.file || !item.size) return null;
    const f = K.srcFormat(item);
    if (!strip) return item.file.slice(0, item.file.size, item.file.type);
    const u = new Uint8Array(await item.file.arrayBuffer());
    if (f === 'jpeg') {
      if (K.jpegOrientation(u) !== 1) return null; // removing the tag would turn the photo
      const s = K.stripJpeg(u); return s ? new Blob([s], { type: 'image/jpeg' }) : null;
    }
    if (f === 'png') { const s = K.stripPng(u); return s ? new Blob([s], { type: 'image/png' }) : null; }
    if (f === 'bmp') return item.file.slice(0, item.file.size, 'image/bmp');
    return null;
  };

  /* ------------------------------------------------------------------ *
   * Indexed (palette) PNG: much smaller files for graphics, screenshots and logos
   * ------------------------------------------------------------------ */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function chunk(type, data) {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  }
  /** zlib stream for IDAT. The bundled fflate build has only the zip writer, so this reuses
   *  the zlib wrapper exported by the ICO tool (PW.tools['image-to-ico'].kit.zlib). */
  async function zlib(fflate, raw) {
    if (!PW.tools['image-to-ico']) await PW.loadScript('tools/image-to-ico.js');
    return PW.tools['image-to-ico'].kit.zlib(fflate, raw);
  }
  /** Exact palette when the canvas has 256 colours or fewer, else null. */
  K.exactPalette = function (d) {
    const map = new Map(), pal = [], idx = new Uint8Array(d.length / 4);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const a = d[i + 3], key = a === 0 ? -1 : ((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]) * 256 + a;
      let v = map.get(key);
      if (v === undefined) {
        if (pal.length >= 256) return null;
        v = pal.length; map.set(key, v); pal.push(a === 0 ? [0, 0, 0, 0] : [d[i], d[i + 1], d[i + 2], a]);
      }
      idx[j] = v;
    }
    return { pal, idx };
  };
  /** Encode a canvas as an 8-bit palette PNG. colors <= 256. Uses an exact palette when it fits, else gifenc's quantizer. */
  K.pngIndexed = async function (canvas, colors, exactOnly) {
    const fflate = await PW.lib('fflate');
    const w = canvas.width, hh = canvas.height, d = PW.getData(canvas).data;
    let pal, idx, exact = K.exactPalette(d);
    if (exact && exact.pal.length <= (colors || 256)) { pal = exact.pal; idx = exact.idx; }
    else if (exactOnly) return null;
    else {
      const gifenc = await PW.lib('gifenc');
      let alpha = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { alpha = true; break; }
      const format = alpha ? 'rgba4444' : 'rgb565';
      const u8 = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
      pal = gifenc.quantize(u8, Math.max(2, Math.min(256, colors || 256)), { format }).map((c) => (c.length === 4 ? c : [c[0], c[1], c[2], 255]));
      idx = gifenc.applyPalette(u8, pal.map((c) => (alpha ? c : c.slice(0, 3))), format);
    }
    const n = pal.length, bits = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
    const rowLen = Math.ceil((w * bits) / 8), raw = new Uint8Array((rowLen + 1) * hh);
    for (let y = 0; y < hh; y++) {
      const o = y * (rowLen + 1) + 1, s = y * w;
      if (bits === 8) raw.set(idx.subarray(s, s + w), o);
      else { const per = 8 / bits; for (let x = 0; x < w; x++) raw[o + ((x / per) | 0)] |= idx[s + x] << (8 - bits * ((x % per) + 1)); }
    }
    const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
    v.setUint32(0, w); v.setUint32(4, hh); ihdr[8] = bits; ihdr[9] = 3;
    const plte = new Uint8Array(n * 3); pal.forEach((c, i) => plte.set([c[0], c[1], c[2]], i * 3));
    let last = -1; pal.forEach((c, i) => { if (c[3] < 255) last = i; });
    const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('PLTE', plte)];
    if (last >= 0) parts.push(chunk('tRNS', Uint8Array.from(pal.slice(0, last + 1).map((c) => c[3]))));
    parts.push(chunk('IDAT', await zlib(fflate, raw)), chunk('IEND', new Uint8Array(0)));
    return new Blob([concat(parts)], { type: 'image/png' });
  };

  /* ------------------------------------------------------------------ *
   * Encoding helpers
   * ------------------------------------------------------------------ */
  K.encode = (canvas, fmt, q, bg) => PW.encode(canvas, fmt, { quality: q, background: fmt === 'jpeg' || fmt === 'bmp' ? (bg || '#ffffff') : null });
  /** Find the best quality (and, if needed, a smaller size) that keeps the file at or under `target` bytes.
   *  Returns { blob, canvas, q, scale, reached }. */
  K.fitTarget = async function (canvas, fmt, target, maxQ, bg, onStep) {
    let scale = 1, best = null, smallest = null;
    for (let round = 0; round < 7; round++) {
      const c = scale < 1 ? K.resample(canvas, 0, 0, canvas.width, canvas.height, canvas.width * scale, canvas.height * scale) : canvas;
      const keep = (blob, q) => {
        if (!smallest || blob.size < smallest.blob.size) smallest = { blob, canvas: c, q, scale };
        if (blob.size <= target && (!best || blob.size > best.blob.size)) best = { blob, canvas: c, q, scale };
      };
      if (K.lossy(fmt)) {
        const hi = await K.encode(c, fmt, maxQ, bg); keep(hi, maxQ);
        if (hi.size <= target) break;
        const lo = await K.encode(c, fmt, 0.03, bg); keep(lo, 0.03);
        if (lo.size > target) { scale *= Math.sqrt(target / lo.size) * 0.95; if (onStep) onStep(); continue; }
        let a = 0.03, b = maxQ;
        for (let i = 0; i < 9 && b - a > 0.004; i++) {
          const m = (a + b) / 2, blob = await K.encode(c, fmt, m, bg); keep(blob, m);
          if (blob.size <= target) a = m; else b = m;
          if (best && best.blob.size > target * 0.97) break;
        }
        break;
      } else {
        const blob = fmt === 'png' && round > 0 ? await K.pngIndexed(c, 256) : await K.encode(c, fmt, 1, bg); keep(blob, 1);
        if (blob.size <= target) break;
        if (fmt === 'png' && round === 0) { const ix = await K.pngIndexed(c, 256); keep(ix, 1); if (ix.size <= target) break; }
        scale *= Math.sqrt(target / blob.size) * 0.95;
      }
    }
    const r = best || smallest;
    return Object.assign({ reached: !!best }, r);
  };

  /* ------------------------------------------------------------------ *
   * Names
   * ------------------------------------------------------------------ */
  function clean(s) { return String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, ''); }
  /** naming: original | suffix | numbered */
  K.makeName = function (o, item, i, fmt) {
    let base;
    if (o.naming === 'numbered') base = clean(o.prefix) + String((Math.round(+o.start) || 0) + i).padStart(PW.clamp(Math.round(+o.pad) || 1, 1, 8), '0');
    else if (o.naming === 'suffix') base = clean(item.base) + clean(o.suffix);
    else base = clean(item.base);
    return (base || 'image') + '.' + K.ext(fmt);
  };
  /** Unique names for a whole batch (adds -2, -3 to repeats). */
  K.uniqueNames = function (names) {
    const used = {};
    return names.map((n) => {
      const key = n.toLowerCase();
      if (!used[key]) { used[key] = 1; return n; }
      const b = PW.baseName(n), e = PW.extOf(n); let k = ++used[key], c;
      while (used[(c = b + '-' + k + '.' + e).toLowerCase()]) k++;
      used[c.toLowerCase()] = 1; return c;
    });
  };
  function today() { const d = new Date(), t = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + t(d.getMonth() + 1) + '-' + t(d.getDate()); }
  function pct(a, b) { return b ? Math.round((a / b - 1) * 100) : null; }
  function changeTag(ch) { return ch == null ? '' : h('span', { class: 'tag ' + (ch < 0 ? 'good' : ch > 0 ? 'warn' : '') }, ch === 0 ? '0%' : (ch > 0 ? '+' : '−') + Math.abs(ch) + '%'); }
  K.changeTag = changeTag;

  /* ------------------------------------------------------------------ *
   * Styles
   * ------------------------------------------------------------------ */
  PW.addStyle('batch-kit', `
    .bk-card { padding: 0; overflow: hidden; }
    .bk-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px 6px; }
    .bk-card-head h3 { margin: 0; }
    .bk-card-head .tiny { color: var(--muted); }
    .bk-scroll { overflow-x: auto; max-height: 420px; overflow-y: auto; }
    .bk-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .bk-table th { position: sticky; top: 0; background: var(--surface); text-align: left; font-weight: 600; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
    .bk-table td { padding: 7px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
    .bk-table tbody tr { cursor: pointer; }
    .bk-table tbody tr:hover { background: var(--paper-2); }
    .bk-table tbody tr.on { background: var(--paper-2); box-shadow: inset 3px 0 0 var(--ink); }
    .bk-table .num { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
    .bk-table .nm { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bk-table .nm small { display: block; color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
    .bk-table tfoot td { font-weight: 650; border-top: 1px solid var(--line-2); border-bottom: 0; position: sticky; bottom: 0; background: var(--surface); }
    .bk-table .muted { color: var(--faint); }
    .bk-dl { width: 30px; height: 30px; }
    .bk-actions { display: flex; flex-direction: column; gap: 8px; }
    .bk-anchor { display: grid; grid-template-columns: repeat(3, 34px); gap: 5px; }
    .bk-anchor-btn { width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; display: grid; place-items: center; padding: 0; transition: border-color .15s, background .15s; }
    .bk-anchor-btn span { width: 8px; height: 8px; border-radius: 50%; background: var(--line-2); transition: transform .2s var(--spring), background .15s; }
    .bk-anchor-btn:hover { border-color: var(--ink-2); }
    .bk-anchor-btn.on { background: var(--ink); border-color: var(--ink); }
    .bk-anchor-btn.on span { background: #fff; transform: scale(1.25); }
    .bk-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .bk-stats:empty { display: none; }
    .bk-stats .stat b { white-space: nowrap; }
    .bk-sel-note { font-size: 12.5px; color: var(--muted); margin: -2px 0 0; }
    .bk-sel-note:empty { display: none; }
  `);

  /* ------------------------------------------------------------------ *
   * The batch tool frame
   * ------------------------------------------------------------------ */
  K.NAMING_DEFAULTS = { naming: 'suffix', suffix: '', prefix: 'image-', start: 1, pad: 2 };
  K.OUTPUT_DEFAULTS = { format: 'keep', quality: 85, bg: '#ffffff' };

  /** The shared panel builds a note's text once. This turns notes with a text function into
   *  custom items that refresh with the panel, so hints follow the current settings. */
  K.liveNotes = function (list) {
    return list.map((it) => {
      if (it && it.items) return Object.assign({}, it, { items: K.liveNotes(it.items) });
      if (!it || it.type !== 'note' || typeof it.text !== 'function') return it;
      const fn = it.text;
      return { type: 'custom', when: it.when, render: (st) => h('p', { class: 'panel-note' + (it.tone ? ' ' + it.tone : '') }, fn(st) || ''),
        sync: (el, st) => { const v = fn(st) || ''; if (el.textContent !== v) el.textContent = v; } };
    });
  };

  /** The panel items for the output format, quality and background. */
  K.outputControls = function (fmts, opts) {
    opts = opts || {};
    const lossyOn = (s) => K.lossy(s.format) || (s.format === 'keep' && opts.keepLossy !== false);
    return [
      { type: 'section', label: opts.label || 'Output' },
      { type: 'seg', key: 'format', label: opts.formatLabel || 'Save as', options: fmts.map((f) => [f, K.LABEL[f] || f]) },
      { type: 'note', when: (s) => s.format === 'keep', text: 'Each file keeps its format. GIF, SVG and other formats the browser cannot save become PNG.' },
      { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 85, when: lossyOn, hint: (opts.qualityHint || 'Used for JPG, WebP and AVIF. Lower means smaller files.') },
      { type: 'color', key: 'bg', label: 'Fill for transparent areas', hint: 'JPG and BMP have no transparency, so see-through parts get this colour.',
        when: (s) => s.format === 'jpeg' || s.format === 'bmp' || (s.format === 'keep' && opts.keepBg !== false), swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18'] },
    ];
  };
  /** The panel items for output file names. */
  K.namingControls = function (getExample) {
    return [
      { type: 'section', label: 'File names' },
      { type: 'seg', key: 'naming', label: 'Name files', options: [['original', 'Original'], ['suffix', 'Add suffix'], ['numbered', 'Numbered']] },
      { type: 'text', key: 'suffix', label: 'Suffix', placeholder: '-edited', maxlength: 60, when: (s) => s.naming === 'suffix' },
      { type: 'row', when: (s) => s.naming === 'numbered', items: [
        { type: 'text', key: 'prefix', label: 'Name', placeholder: 'image-', maxlength: 60 },
        { type: 'number', key: 'start', label: 'Start', min: 0, step: 1 },
        { type: 'number', key: 'pad', label: 'Digits', min: 1, max: 8, step: 1 },
      ] },
      { type: 'note', text: (s) => getExample(s) },
    ];
  };

  /**
   * K.create(root, spec) builds the tool and returns its api.
   * spec = {
   *   id, title, hint, icon, defaults, suffix, zipName,
   *   controls(api) -> panel items (tool options),
   *   output: { formats, label, ... } | false,
   *   size(item, o) -> { w, h }      full output size (for preview scaling and captions)
   *   process(srcCanvas, item, o, ctx) -> canvas   ctx = { k, final }: srcCanvas is the item scaled by k; work in pixels x k
   *   encode(canvas, item, o) -> { blob, fmt, w?, h?, note? }   optional, default uses format, quality and fill
   *   previewMode: 'result' | 'encoded'   ('encoded' shows the real saved file, decoded again)
   *   compare: true                       before/after slider when the shape is unchanged
   *   preview(api, item, k, src) -> canvas | { canvas, before, caption }   optional custom preview
   *   afterShow(api, item, info)          optional, after the preview is on the stage (overlays)
   *   onLoad(api, newItems)               optional async, before the first preview
   *   runLabel(n), runIcon
   * }
   */
  K.create = function (root, spec) {
    const id = spec.id;
    const o = Object.assign({}, K.OUTPUT_DEFAULTS, K.NAMING_DEFAULTS, { suffix: spec.suffix || '' }, spec.defaults || {});
    const saved = PW.store.get('opts:' + id, {});
    const kind = (v) => (typeof v === 'number' || typeof v === 'string' ? 'ns' : typeof v);
    for (const k in saved) if (k in o && kind(saved[k]) === kind(o[k]) && (typeof o[k] !== 'number' || typeof saved[k] !== 'number' || isFinite(saved[k]))) o[k] = saved[k];
    const save = PW.debounce(() => { const s = {}; for (const k in o) if (!k.startsWith('__') && typeof o[k] !== 'object') s[k] = o[k]; PW.store.set('opts:' + id, s); }, 300);
    let sel = 0, ver = 1, panel, strip, tbody, tfoot, headNote, progress, runBtn, zipBtn, oneBtn, stats, selNote, busy = false;
    const PREVIEW = spec.previewMax || 1400;

    let uiReady = null, uiDone = null;
    const api = { o, K, spec, get sel() { return sel; }, get items() { return sh.items; }, get stage() { return sh.stage; }, get panel() { return panel; } };

    const sh = PW.shell(root, {
      multiple: true, accept: spec.accept || 'image/*', title: spec.title, hint: spec.hint, icon: spec.icon,
      async onReady(sh) {
        uiDone = new Promise((r) => { uiReady = r; });
        await K.ready;
        if (o.format && o.format !== 'keep' && o.format !== 'auto' && !K.canSave(o.format)) {
          const d = spec.defaults && spec.defaults.format;
          o.format = d && (d === 'keep' || d === 'auto' || K.canSave(d)) ? d : 'png';
        }
        if (spec.output !== false) {
          const fl = K.formats((spec.output && spec.output.formats) || ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp']);
          if (!fl.includes(o.format)) o.format = fl[0];
        }
        strip = PW.ui.fileStrip({
          reorder: true, accept: spec.accept || 'image/*',
          onAdd: (f) => sh.load(f),
          onSelect: (i) => select(i),
          onRemove: (i) => {
            sh.items.splice(i, 1);
            if (!sh.items.length) { sh.ws.reset.click(); return; }
            if (sel > i || sel >= sh.items.length) sel = Math.max(0, sel - 1);
            strip.render(sh.items, sel); table(); preview(); labels();
          },
          onReorder: (a, b) => { const [m] = sh.items.splice(a, 1); sh.items.splice(b, 0, m); sel = b; strip.render(sh.items, sel); table(); preview(); },
        });
        sh.main.insertBefore(strip, sh.stage);

        // results list
        tbody = h('tbody'); tfoot = h('tfoot');
        headNote = h('span', { class: 'tiny' }, '');
        sh.main.appendChild(h('div', { class: 'out-card bk-card' },
          h('div', { class: 'bk-card-head' }, h('h3', null, 'Files'), headNote),
          h('div', { class: 'bk-scroll' }, h('table', { class: 'bk-table' },
            h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'File'), h('th', null, 'Pixels'), h('th', null, 'Before'), h('th', null, 'After'), h('th', null, 'Change'), h('th', null, ''))),
            tbody, tfoot))));

        // settings
        const schema = (spec.controls ? spec.controls(api) : [])
          .concat(spec.output === false ? [] : K.outputControls(K.formats((spec.output && spec.output.formats) || ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp']), spec.output || {}))
          .concat(K.namingControls((s) => {
            const it = sh.items[sel]; if (!it) return '';
            const r = bk(it).result;
            return 'Selected file saves as ' + K.makeName(s, it, sel, r && r.ver === ver ? r.fmt : guessFormat(it)) + '.';
          }));
        panel = PW.ui.panel(K.liveNotes(schema), o, (key) => { if (spec.onOption) spec.onOption(api, key); changed(); });
        sh.panelBody.appendChild(panel);

        // export
        stats = h('div', { class: 'bk-stats' });
        selNote = h('p', { class: 'bk-sel-note' });
        progress = PW.ui.progress();
        runBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon(spec.runIcon || 'play', 17), h('span', null, 'Process'));
        zipBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block' }, PW.icon('folder-down', 18), h('span', null, 'Download all as ZIP'));
        oneBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-block' }, PW.icon('download', 17), h('span', null, 'Download this image'));
        runBtn.addEventListener('click', () => processAll());
        zipBtn.addEventListener('click', () => zipAll(true));
        oneBtn.addEventListener('click', () => downloadOne(sel));
        sh.footer.appendChild(h('div', { class: 'export' },
          h('div', { class: 'export-head' }, h('span', null, 'Selected file')), stats, selNote,
          h('div', { class: 'export-head' }, h('span', null, 'All files')),
          h('div', { class: 'bk-actions' }, zipBtn, runBtn, oneBtn), progress));
        if (spec.setup) spec.setup(api);
        uiReady();
      },
      async onLoad(items) {
        await uiDone;
        items.forEach(bk);
        if (spec.onLoad) await spec.onLoad(api, items);
        strip.render(sh.items, sel);
        labels(); table(); panel.refresh(); preview();
      },
      onReset() { sel = 0; },
    });

    function guessFormat(it) {
      if (spec.guessFormat) return spec.guessFormat(it, o);
      return spec.output === false ? K.keepFormat(it) : o.format === 'keep' ? K.keepFormat(it) : o.format;
    }
    function labels() {
      const n = sh.items.length, word = n === 1 ? ' image' : ' images';
      if (runBtn) runBtn.lastChild.textContent = spec.runLabel ? spec.runLabel(n) : 'Process ' + n + word;
      if (zipBtn) zipBtn.lastChild.textContent = 'Download ' + (n === 1 ? 'it' : 'all ' + n) + ' as ZIP';
    }
    function select(i) { sel = i; strip.render(sh.items, sel); table(); preview(); panel.refresh(); }
    /** Something changed: results go stale and the preview redraws. */
    function changed() { ver++; save(); table(); panel.refresh(); preview(); }
    /** Only one item changed (per-image crop and the like). */
    function itemChanged(item) { bk(item).adj++; table(); panel.refresh(); preview(); }
    api.changed = changed; api.itemChanged = itemChanged; api.select = select;

    const valid = (it) => { const r = bk(it).result; return r && r.ver === ver && r.adj === bk(it).adj ? r : null; };

    /** Full-size result for item i (cached until something changes). */
    async function resultFor(i) {
      const it = sh.items[i], b = bk(it);
      const ok = valid(it); if (ok) return ok;
      const key = ver + ':' + b.adj;
      if (b.pending && b.pendingKey === key) return b.pending;
      b.pendingKey = key;
      b.pending = (async () => {
        const c = await spec.process(it.canvas, it, o, { k: 1, final: true });
        const e = spec.encode ? await spec.encode(c, it, o) : await defaultEncode(c, it);
        const r = { blob: e.blob, fmt: e.fmt, w: e.w || c.width, h: e.h || c.height, note: e.note || '', kept: !!e.kept, ver: +key.split(':')[0], adj: +key.split(':')[1] };
        if (b.pendingKey === key) { b.result = r; b.pending = null; }
        return r;
      })();
      try { return await b.pending; } catch (e) { if (b.pendingKey === key) b.pending = null; throw e; }
    }
    async function defaultEncode(c, it) {
      const fmt = o.format === 'keep' ? K.keepFormat(it) : o.format;
      return { blob: await K.encode(c, fmt, o.quality / 100, o.bg), fmt };
    }
    api.resultFor = resultFor;
    api.encodeDefault = defaultEncode;

    function names() {
      return K.uniqueNames(sh.items.map((it, i) => { const r = valid(it); return K.makeName(o, it, i, r ? r.fmt : guessFormat(it)); }));
    }
    api.names = names;

    function table() {
      if (!tbody) return;
      PW.clear(tbody); PW.clear(tfoot);
      const nm = names();
      let before = 0, after = 0, done = 0, beforeDone = 0;
      sh.items.forEach((it, i) => {
        const r = valid(it), err = bk(it).error && bk(it).errorVer === ver ? bk(it).error : null;
        before += it.size || 0;
        if (r) { done++; after += r.blob.size; beforeDone += it.size || 0; }
        const dl = h('button', { type: 'button', class: 'icon-btn bk-dl', title: 'Download ' + nm[i], disabled: busy },
          PW.icon('download', 15));
        dl.addEventListener('click', (e) => { e.stopPropagation(); downloadOne(i); });
        const tr = h('tr', { class: i === sel ? 'on' : '' },
          h('td', { class: 'num' }, i + 1),
          h('td', { class: 'nm', title: it.name + ' → ' + nm[i] }, it.name, h('small', null, '→ ' + nm[i] + (r && r.note ? ' · ' + r.note : ''))),
          h('td', { class: 'num' }, r ? (r.w === it.width && r.h === it.height ? r.w + '×' + r.h : it.width + '×' + it.height + ' → ' + r.w + '×' + r.h) : it.width + '×' + it.height),
          h('td', { class: 'num' }, it.size ? PW.formatBytes(it.size) : h('span', { class: 'muted' }, 'n/a')),
          h('td', { class: 'num' }, r ? PW.formatBytes(r.blob.size) : err ? h('span', { class: 'tag bad', title: err }, 'Failed') : h('span', { class: 'muted' }, 'Not yet')),
          h('td', null, r ? changeTag(pct(r.blob.size, it.size)) : ''),
          h('td', null, dl));
        tr.addEventListener('click', () => { if (i !== sel) select(i); });
        tbody.appendChild(tr);
      });
      const n = sh.items.length;
      tfoot.appendChild(h('tr', null, h('td', null, ''), h('td', null, n + (n === 1 ? ' file' : ' files')), h('td', { class: 'num' }, done + ' of ' + n + ' ready'),
        h('td', { class: 'num' }, before ? PW.formatBytes(before) : 'n/a'), h('td', { class: 'num' }, done ? PW.formatBytes(after) : ''),
        h('td', null, done && beforeDone ? changeTag(pct(after, beforeDone)) : ''), h('td', null, '')));
      headNote.textContent = done === n && n ? 'All ready. Download them one by one or as a ZIP.' : 'Press ' + (spec.runVerb || 'Process') + ' to run every file. Sizes fill in as they finish.';
      if (oneBtn) oneBtn.disabled = busy;
    }

    // ---------------- preview ----------------
    let gen = 0;
    const preview = PW.debounce(async () => {
      const it = sh.items[sel]; if (!it || !sh.stage) return;
      const my = ++gen;
      try {
        const sz = spec.size ? spec.size(it, o) : { w: it.width, h: it.height };
        const k = Math.min(1, PREVIEW / Math.max(it.width, it.height), PREVIEW / Math.max(sz.w, sz.h));
        const src = K.scaled(it, k);
        let res = spec.preview ? await spec.preview(api, it, k, src) : await spec.process(src, it, o, { k, final: false });
        if (my !== gen) return;
        if (res && !res.canvas) res = { canvas: res };
        if (res.canvas === src || res.canvas === it.canvas) res.canvas = PW.cloneCanvas(res.canvas);
        const shape = Math.abs(res.canvas.width / res.canvas.height - it.width / it.height) < 0.01;
        const before = res.before !== undefined ? res.before : spec.compare !== false && shape ? K.resample(src, 0, 0, src.width, src.height, res.canvas.width, res.canvas.height) : null;
        sh.stage.show(res.canvas, before);
        sh.stage.caption(res.caption || (it.name + ' · ' + it.width + ' × ' + it.height + ' → ' + sz.w + ' × ' + sz.h));
        if (spec.afterShow) spec.afterShow(api, it, { k, src, canvas: res.canvas, size: sz });
        selStats(my);
      } catch (e) {
        console.warn(e);
        sh.stage.caption('Preview failed: ' + (e.message || e));
      }
    }, 90);
    api.preview = preview;

    /** Work out the real file for the selected image and show its size (and, for 'encoded', its pixels). */
    const selStats = PW.debounce(async (my) => {
      const i = sel, it = sh.items[i]; if (!it || !stats) return;
      PW.clear(stats).appendChild(h('div', { class: 'stat' }, h('span', null, 'Working'), h('b', { class: 'mono' }, '…')));
      try {
        const r = await resultFor(i);
        if (my !== gen || i !== sel) return;
        const ch = pct(r.blob.size, it.size);
        PW.clear(stats).append(
          h('div', { class: 'stat' }, h('span', null, 'Before'), h('b', { class: 'mono' }, it.size ? PW.formatBytes(it.size) : 'n/a')),
          h('div', { class: 'stat' }, h('span', null, 'After · ' + K.LABEL[r.fmt]), h('b', { class: 'mono' }, PW.formatBytes(r.blob.size))),
          h('div', { class: 'stat ' + (ch == null ? '' : ch <= 0 ? 'good' : 'warn') }, h('span', null, ch == null ? 'Pixels' : ch <= 0 ? 'Saved' : 'Larger by'),
            h('b', { class: 'mono' }, ch == null ? r.w + '×' + r.h : Math.abs(ch) + '%')));
        selNote.textContent = r.w + ' × ' + r.h + ' px' + (r.note ? ' · ' + r.note : '');
        table();
        if (spec.previewMode === 'encoded' && sh.stage) {
          const img = await PW.loadImageElement(r.blob);
          if (my !== gen || i !== sel) return;
          const cur = sh.stage.current(); if (!cur) return;
          const shown = PW.cloneCanvas(img, cur.width, cur.height);
          const shape = Math.abs(r.w / r.h - it.width / it.height) < 0.01;
          sh.stage.show(shown, shape ? K.resample(it.canvas, 0, 0, it.width, it.height, cur.width, cur.height) : null);
        }
      } catch (e) {
        if (my !== gen) return;
        PW.clear(stats).appendChild(h('div', { class: 'stat warn' }, h('span', null, 'Could not save'), h('b', null, 'Error')));
        selNote.textContent = e.message || String(e);
      }
    }, 350);

    // ---------------- processing ----------------
    async function processAll() {
      if (!sh.items.length || busy) return [];
      busy = true; runBtn.disabled = true; zipBtn.disabled = true; table();
      const n = sh.items.length, out = []; let lastTable = 0;
      try {
        for (let i = 0; i < n; i++) {
          const it = sh.items[i];
          progress.set(i / n, (spec.runVerb || 'Processing') + ' ' + (i + 1) + ' of ' + n + ': ' + it.name);
          await PW.nextFrame();
          try { out.push(await resultFor(i)); bk(it).error = null; }
          catch (e) { bk(it).error = e.message || String(e); bk(it).errorVer = ver; out.push(null); }
          const now = Date.now(); if (now - lastTable > 250 || i === n - 1) { lastTable = now; table(); }
        }
        const ok = out.filter(Boolean).length;
        progress.set(1, 'Done. ' + ok + ' of ' + n + ' ready.'); progress.done();
      } finally { busy = false; runBtn.disabled = false; zipBtn.disabled = false; table(); }
      return out;
    }
    async function zipAll(download) {
      if (!sh.items.length) return null;
      if (sh.items.some((it) => !valid(it))) await processAll();
      const nm = names(), files = [];
      sh.items.forEach((it, i) => { const r = valid(it); if (r) files.push({ name: nm[i], blob: r.blob }); });
      if (!files.length) { PW.toast('Nothing to download yet.', 'error'); return null; }
      progress.set(1, 'Zipping ' + files.length + ' files…');
      const zip = await PW.zip(files);
      progress.set(1, 'ZIP ready: ' + files.length + ' files, ' + PW.formatBytes(zip.size)); progress.done();
      if (download) PW.download(zip, (spec.zipName || id) + '-' + today() + '.zip');
      return zip;
    }
    async function downloadOne(i) {
      const it = sh.items[i]; if (!it) return;
      try { const r = await resultFor(i); PW.download(r.blob, names()[i]); table(); }
      catch (e) { PW.toast(e.message || String(e), 'error'); }
    }
    Object.assign(api, { load: sh.load, shell: sh, processAll, zipAll, downloadOne, table, valid });
    return api;
  };

})(window.PW);
