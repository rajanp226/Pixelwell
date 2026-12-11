/* Shared engine for the single-format converters: JPG to PNG, PNG to JPG, JPG to WebP, PNG to WebP,
 * WebP to JPG, WebP to PNG, AVIF to JPG, AVIF to PNG, BMP to PNG, GIF to PNG and SVG to PNG.
 * Each tools/<id>.js loads this file with PW.loadScript and calls PW.formatConvert.mount(root, cfg).
 *
 * cfg = { id, from, to, title, hint, intro, notes: [], defaults: {}, frames: bool (GIF frame picking),
 *         svg: bool (SVG sizing), testFiles }
 *
 * Every tool gets: a batch with a thumbnail strip, sniffed source formats (other image types still convert),
 * quality for lossy targets, a fill colour for transparency, optional resize, original names with the new
 * extension, before and after sizes per file and in total, a before/after slider and a ZIP of everything. */
(function (PW) {
  'use strict';
  if (PW.formatConvert) return;
  const h = PW.h;

  const LABEL = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', bmp: 'BMP', gif: 'GIF', svg: 'SVG', ico: 'ICO', tiff: 'TIFF', heic: 'HEIC', unknown: 'Unknown' };
  const OUT_EXT = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif' };
  const LOSSY = { jpeg: 1, webp: 1, avif: 1 };
  const ALPHA_SOURCE = { png: 1, webp: 1, avif: 1, gif: 1 };
  const MAX_SIDE = 16384, MAX_AREA = 120e6;
  const SWATCHES = ['#ffffff', '#000000', '#f6f2eb', '#e9e5de', '#1f1c18', '#2f7a5b'];

  const BASE_DEFAULTS = { quality: 85, bg: '#ffffff', fill: false, resize: 'keep', maxW: 1920, maxH: 1920, percent: 50, gifMode: 'one' };
  const SVG_DEFAULTS = { sizeMode: 'scale', scale: 2, customScale: 1.5, outW: 1024, outH: 1024, lock: true, svgBg: 'transparent', svgColor: '#ffffff', padding: 0 };

  function defaultsFor(cfg) { return Object.assign({}, BASE_DEFAULTS, cfg.svg ? SVG_DEFAULTS : {}, cfg.defaults || {}); }
  const label = (f) => LABEL[f] || String(f || '').toUpperCase();

  /* ------------------------------------------------------------------ *
   * Reading files
   * ------------------------------------------------------------------ */

  function ascii(b, o, n) { let s = ''; for (let i = o; i < Math.min(b.length, o + n); i++) s += String.fromCharCode(b[i]); return s; }

  /** Work out the real format from the first bytes, so a renamed file is still recognised. */
  function sniff(b, name, type) {
    if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
    if (ascii(b, 0, 4) === 'GIF8') return 'gif';
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
    if (ascii(b, 0, 2) === 'BM') return 'bmp';
    if (ascii(b, 4, 4) === 'ftyp') {
      const size = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0 || 32);
      const brands = ascii(b, 8, 4) + ascii(b, 16, Math.max(0, size - 16));
      if (/avi[fs]/.test(brands)) return 'avif';
      if (/hei[cxms]|hev[cx]|mif1|msf1/.test(brands)) return 'heic';
    }
    if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ico';
    if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return 'tiff';
    if (/<svg[\s>]/i.test(ascii(b, 0, 4096))) return 'svg';
    const ext = PW.extOf(name || '');
    const byExt = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'avif', bmp: 'bmp', gif: 'gif', svg: 'svg', ico: 'ico', tif: 'tiff', tiff: 'tiff', heic: 'heic', heif: 'heic' }[ext];
    if (byExt) return byExt;
    const m = /image\/([a-z+.-]+)/.exec(type || '');
    return m ? ({ 'svg+xml': 'svg', jpg: 'jpeg', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico' }[m[1]] || m[1]) : 'unknown';
  }

  function openError(name, fmt) {
    if (fmt === 'avif') return name + ': this browser could not open the AVIF file. AVIF opens in current Chrome, Edge and Firefox, and in Safari 16 or newer.';
    if (fmt === 'heic') return name + ' is a HEIC photo, which most browsers cannot open. Save it as JPG on your device first.';
    if (fmt === 'tiff') return name + ' is a TIFF file, which only Safari can open. Try Safari, or save it as PNG first.';
    if (fmt === 'svg') return name + ': this SVG could not be drawn. Check that the code is complete and valid.';
    return name + ' could not be opened as an image.';
  }

  /** True when the image has any see-through pixels (checked on a small copy for speed). */
  function hasAlpha(canvas) {
    const f = PW.fit(canvas.width, canvas.height, 160, 160);
    const c = f.width === canvas.width && f.height === canvas.height ? canvas : PW.cloneCanvas(canvas, f.width, f.height);
    const d = PW.getData(c).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }

  let gifKitP = null;
  /** The GIF decoder from the GIF Frame Extractor (it composites frames with their disposal rules). */
  function gifKit() {
    if (!gifKitP) gifKitP = (PW.tools['gif-frames'] ? Promise.resolve() : PW.loadScript('tools/gif-frames.js')).then(() => PW.tools['gif-frames']);
    return gifKitP;
  }

  /** File -> entry { file, name, base, size, fmt, mismatch, canvas, width, height, frames?, frame, svg?, alpha } */
  async function decodeFile(file, cfg) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const fmt = sniff(buf, file.name, file.type);
    const name = file.name || 'image.' + (OUT_EXT[fmt] || fmt);
    const e = { file, name, base: PW.baseName(name), size: file.size || buf.length, fmt, frame: 0, mismatch: fmt !== cfg.from };
    try {
      if (fmt === 'svg') {
        e.svg = parseSvg(await PW.readFileAs(file, 'text'));
        e.width = e.svg.w; e.height = e.svg.h;
        // Tools that convert SVG keep a small copy for thumbnails; raster tools use the SVG at its own size.
        const f = cfg.svg ? PW.fit(e.width, e.height, 320, 320, true) : PW.fit(e.width, e.height, 4096, 4096);
        e.canvas = await drawSvg(e.svg, { x: 0, y: 0, w: f.width, h: f.height }, f.width, f.height, null);
        if (!cfg.svg) { e.width = e.canvas.width; e.height = e.canvas.height; }
      } else if (fmt === 'gif' && cfg.frames) {
        let g = null;
        try { const kit = await gifKit(); g = await kit.decodeGif(buf); } catch (err) { g = null; }
        if (g && g.frames.length) {
          e.frames = g.frames; e.loop = g.loop; e.canvas = g.frames[0].canvas; e.width = g.width; e.height = g.height;
        }
      }
      if (!e.canvas) {
        const src = await PW.readImage(file);
        e.canvas = src.canvas; e.width = src.width; e.height = src.height;
      }
    } catch (err) {
      throw new Error(fmt === 'svg' && err && /svg/i.test(err.message) ? name + ': ' + err.message : openError(name, fmt));
    }
    if (fmt === 'jpeg') e.alpha = false;
    else if (e.frames) e.alpha = e.frames.slice(0, 12).some((f) => hasAlpha(f.canvas));
    else e.alpha = hasAlpha(e.canvas);
    return e;
  }

  /* ------------------------------------------------------------------ *
   * SVG
   * ------------------------------------------------------------------ */

  const UNIT = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, em: 16, rem: 16, ex: 8 };
  function svgLength(v) {
    if (v == null) return 0;
    const m = String(v).trim().match(/^([0-9]*\.?[0-9]+(?:e[-+]?[0-9]+)?)\s*(px|pt|pc|mm|cm|in|em|rem|ex|%)?$/i);
    if (!m) return 0;
    const u = (m[2] || 'px').toLowerCase();
    if (u === '%') return 0; // relative sizes have no meaning on their own
    return parseFloat(m[1]) * UNIT[u];
  }

  /** Make pasted or hand-written SVG safe to parse as XML: namespaces added when missing. */
  function normalizeSvgText(text) {
    let t = String(text || '').replace(/^﻿/, '').trim();
    const at = t.search(/<svg[\s>]/i);
    if (at < 0) throw new Error('No <svg> element was found.');
    if (/^</.test(t) && !/^<(\?xml|!--|!DOCTYPE|svg)/i.test(t)) t = t.slice(at); // drop an HTML wrapper
    const open = (t.match(/<svg\b[^>]*>/i) || [''])[0];
    if (!/\sxmlns\s*=/.test(open)) t = t.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (/xlink:/.test(t) && !/xmlns:xlink\s*=/.test(t)) t = t.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
    return t;
  }

  /** Parse SVG text and find its own size: width and height, else the viewBox, else 300 × 150 like browsers do. */
  function parseSvg(text) {
    const t = normalizeSvgText(text);
    let doc;
    try { doc = new DOMParser().parseFromString(t, 'image/svg+xml'); } catch (e) { doc = null; }
    const root = doc && doc.documentElement;
    if (!root || String(root.localName || root.nodeName).toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) {
      throw new Error('This SVG code could not be read. Check that it is complete and valid.');
    }
    let vb = null;
    const vbs = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vbs.length === 4 && vbs.every(isFinite) && vbs[2] > 0 && vbs[3] > 0) vb = { x: vbs[0], y: vbs[1], w: vbs[2], h: vbs[3] };
    const aw = svgLength(root.getAttribute('width')), ah = svgLength(root.getAttribute('height'));
    let w = aw, hh = ah, from = 'size';
    if (!aw && !ah) { if (vb) { w = vb.w; hh = vb.h; from = 'viewBox'; } else { w = 300; hh = 150; from = 'default'; } }
    else if (!aw) { w = vb ? (ah * vb.w) / vb.h : 300; from = vb ? 'mixed' : 'default'; }
    else if (!ah) { hh = vb ? (aw * vb.h) / vb.w : 150; from = vb ? 'mixed' : 'default'; }
    w = Math.max(1, Math.round(w)); hh = Math.max(1, Math.round(hh));
    return { text: t, root, vb, w, h: hh, from, title: ((root.getElementsByTagName('title')[0] || {}).textContent || '').trim() };
  }

  /** The SVG markup with width and height set to the box, so it is drawn as crisp vectors at that size. */
  function svgMarkup(svg, w, hh) {
    const root = svg.root.cloneNode(true);
    root.setAttribute('width', String(w));
    root.setAttribute('height', String(hh));
    if (!svg.vb) root.setAttribute('viewBox', '0 0 ' + svg.w + ' ' + svg.h);
    return new XMLSerializer().serializeToString(root);
  }

  async function drawSvg(svg, box, outW, outH, bg) {
    const img = await PW.loadImageElement(new Blob([svgMarkup(svg, box.w, box.h)], { type: 'image/svg+xml' }));
    const c = PW.createCanvas(outW, outH), x = PW.ctx2d(c);
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, outW, outH); }
    x.drawImage(img, box.x, box.y, box.w, box.h);
    return c;
  }

  const scaleOf = (o) => (o.scale === 'custom' ? PW.clamp(+o.customScale || 1, 0.05, 64) : +o.scale || 1);

  /** Output plan for the SVG tool: canvas size and the box the artwork is drawn into. */
  function svgPlan(e, o) {
    const iw = e.width, ih = e.height, pad = Math.max(0, Math.round(+o.padding || 0));
    let w, hh, box;
    if (o.sizeMode === 'size') {
      w = Math.max(1, Math.round(+o.outW || iw));
      hh = o.lock ? Math.max(1, Math.round((w * ih) / iw)) : Math.max(1, Math.round(+o.outH || ih));
      box = { x: pad, y: pad, w: Math.max(1, w - 2 * pad), h: Math.max(1, hh - 2 * pad) };
    } else {
      const s = scaleOf(o), aw = Math.max(1, Math.round(iw * s)), ah = Math.max(1, Math.round(ih * s));
      w = aw + 2 * pad; hh = ah + 2 * pad; box = { x: pad, y: pad, w: aw, h: ah };
    }
    const k = Math.min(1, MAX_SIDE / w, MAX_SIDE / hh, Math.sqrt(MAX_AREA / (w * hh)));
    if (k < 1) {
      w = Math.max(1, Math.floor(w * k)); hh = Math.max(1, Math.floor(hh * k));
      box = { x: Math.round(box.x * k), y: Math.round(box.y * k), w: Math.max(1, Math.floor(box.w * k)), h: Math.max(1, Math.floor(box.h * k)) };
    }
    return { w, h: hh, box, capped: k < 1 };
  }

  /* ------------------------------------------------------------------ *
   * Converting
   * ------------------------------------------------------------------ */

  function targetSize(w, hh, o) {
    let s = 1;
    if (o.resize === 'fit') s = Math.min(1, (+o.maxW > 0 ? +o.maxW : Infinity) / w, (+o.maxH > 0 ? +o.maxH : Infinity) / hh);
    else if (o.resize === 'percent') s = PW.clamp(+o.percent || 100, 1, 400) / 100;
    let tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(hh * s));
    const k = Math.min(1, MAX_SIDE / tw, MAX_SIDE / th, Math.sqrt(MAX_AREA / (tw * th)));
    if (k < 1) { tw = Math.max(1, Math.floor(tw * k)); th = Math.max(1, Math.floor(th * k)); }
    return { width: tw, height: th };
  }

  /** Resize with repeated halving first, so big reductions stay smooth. */
  function scaleCanvas(src, w, hh) {
    if (src.width === w && src.height === hh) return src;
    let cur = src, cw = src.width, ch = src.height;
    while (cw / 2 >= w && ch / 2 >= hh) { cw = Math.round(cw / 2); ch = Math.round(ch / 2); cur = PW.cloneCanvas(cur, cw, ch); }
    return cw === w && ch === hh ? cur : PW.cloneCanvas(cur, w, hh);
  }

  const frameCanvas = (e, fi) => (e.frames ? e.frames[PW.clamp(fi == null ? e.frame : fi, 0, e.frames.length - 1)].canvas : e.canvas);

  /** The canvas just before encoding: frame picked, resized or rendered at size, transparency filled if asked. */
  async function prepare(e, o, cfg, fi) {
    if (cfg.svg) {
      const p = svgPlan(e, o), bg = o.svgBg === 'solid' ? o.svgColor || '#ffffff' : null;
      if (e.svg) return drawSvg(e.svg, p.box, p.w, p.h, bg);
      // a raster file dropped into the SVG tool: same sizing, drawn to fit the box
      const c = PW.createCanvas(p.w, p.h), x = PW.ctx2d(c), src = frameCanvas(e, fi);
      if (bg) { x.fillStyle = bg; x.fillRect(0, 0, p.w, p.h); }
      const f = PW.fit(src.width, src.height, p.box.w, p.box.h, true);
      x.imageSmoothingQuality = 'high';
      x.drawImage(src, p.box.x + (p.box.w - f.width) / 2, p.box.y + (p.box.h - f.height) / 2, f.width, f.height);
      return c;
    }
    const src = frameCanvas(e, fi);
    const t = targetSize(src.width, src.height, o);
    let c = scaleCanvas(src, t.width, t.height);
    const fill = cfg.to === 'jpeg' ? o.bg || '#ffffff' : o.fill ? o.bg || '#ffffff' : null;
    if (fill) c = PW.flatten(c, fill);
    else if (c === src) c = PW.cloneCanvas(src);
    return c;
  }

  function noEncodeMsg(to) {
    return 'This browser cannot save ' + label(to) + ' files. Please try a current version of Chrome, Edge or Firefox.';
  }

  async function encodeOut(c, cfg, o) {
    try { return await PW.encode(c, cfg.to, { quality: PW.clamp(+o.quality || 85, 1, 100) / 100 }); }
    catch (err) { throw new Error(/cannot save/i.test(err.message || '') ? noEncodeMsg(cfg.to) : err.message || String(err)); }
  }

  /** Convert one entry with a snapshot of the options. Returns { blob, name, width, height, canvas, files?, zip? }. */
  async function convert(e, o, cfg) {
    const ext = OUT_EXT[cfg.to];
    if (cfg.frames && e.frames && e.frames.length > 1 && o.gifMode === 'all') {
      const files = [], digits = String(e.frames.length).length;
      let shown = null;
      for (let i = 0; i < e.frames.length; i++) {
        const c = await prepare(e, o, cfg, i);
        if (i === e.frame) shown = c;
        files.push({ name: e.base + '-frame-' + String(i + 1).padStart(digits, '0') + '.' + ext, blob: await encodeOut(c, cfg, o) });
        if (i % 6 === 5) await PW.nextFrame(); // keep the page responsive on long GIFs
      }
      const blob = await PW.zip(files);
      return { blob, name: e.base + '-frames.zip', width: shown.width, height: shown.height, canvas: shown, files, zip: true };
    }
    const c = await prepare(e, o, cfg);
    const blob = await encodeOut(c, cfg, o);
    return { blob, name: e.base + '.' + ext, width: c.width, height: c.height, canvas: c };
  }

  function change(before, after) {
    if (!before) return { text: 'n/a', tone: '' };
    const p = Math.round((1 - after / before) * 100);
    if (p > 0) return { text: '−' + p + '%', tone: 'good', saved: true };
    if (p === 0) return { text: '0%', tone: '' };
    return { text: '+' + Math.abs(p) + '%', tone: 'warn' };
  }

  /* ------------------------------------------------------------------ *
   * Samples in the source format, so the sizes shown are real
   * ------------------------------------------------------------------ */

  function cutCorners(src) {
    const w = src.width, hh = src.height, c = PW.createCanvas(w, hh), x = PW.ctx2d(c);
    PW.roundRect(x, w * 0.05, hh * 0.07, w * 0.9, hh * 0.86, Math.min(w, hh) * 0.14);
    x.clip(); x.drawImage(src, 0, 0);
    return c;
  }

  async function animatedSample(src) {
    const gifenc = await PW.lib('gifenc');
    const w = 480, hh = 320, base = PW.cloneCanvas(src, w, hh), enc = gifenc.GIFEncoder(), n = 10;
    for (let i = 0; i < n; i++) {
      const c = PW.cloneCanvas(base), x = PW.ctx2d(c);
      const t = i / n, bx = 40 + t * (w - 80), by = hh * 0.62 - Math.sin(t * Math.PI) * hh * 0.42;
      x.fillStyle = '#e0552e'; x.beginPath(); x.arc(bx, by, 22, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = '600 18px sans-serif'; x.fillText('Frame ' + (i + 1), 16, 30);
      const raw = PW.getData(c).data, d = new Uint8Array(raw.buffer, raw.byteOffset, raw.length);
      const pal = gifenc.quantize(d, 256);
      enc.writeFrame(gifenc.applyPalette(d, pal), w, hh, { palette: pal, delay: 120, repeat: 0 });
    }
    enc.finish();
    return new Blob([enc.bytes()], { type: 'image/gif' });
  }

  function sampleSvg(seed) {
    const hues = [[160, 28], [210, 15], [20, 330], [45, 190]];
    let n = 0; for (const ch of String(seed)) n += ch.charCodeAt(0);
    const [a, b] = hues[n % hues.length];
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + a + ',48%,38%)"/><stop offset="1" stop-color="hsl(' + a + ',45%,64%)"/></linearGradient></defs>' +
      '<rect x="4" y="4" width="152" height="92" rx="18" fill="url(#g)"/>' +
      '<circle cx="52" cy="50" r="24" fill="#f6efe3"/>' +
      '<path d="M96 74 L118 30 L140 74 Z" fill="hsl(' + b + ',72%,55%)"/>' +
      '<path d="M20 86 Q80 64 140 86" fill="none" stroke="#f6efe3" stroke-width="3" stroke-linecap="round" opacity=".7"/></svg>';
  }

  /** A small AVIF picture (800 × 500), for the sample button where the browser cannot make AVIF itself. */
  const AVIF_SAMPLE = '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';

  async function sampleFile(sample, cfg) {
    const look = sample.base || 'sample';
    if (cfg.from === 'svg') return new File([sampleSvg(look)], look + '.svg', { type: 'image/svg+xml' });
    let c = sample.canvas;
    if (c.width > 1200) c = PW.cloneCanvas(c, 1200, Math.round((1200 * c.height) / c.width));
    if (ALPHA_SOURCE[cfg.from]) c = cutCorners(c);
    if (cfg.from === 'gif') return new File([await animatedSample(c)], look + '.gif', { type: 'image/gif' });
    if (cfg.from === 'bmp') return new File([PW.encodeBMP(c)], look + '.bmp', { type: 'image/bmp' });
    if (cfg.from === 'avif' && !(await PW.canEncode('avif'))) {
      const bin = atob(AVIF_SAMPLE), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new File([u], look + '.avif', { type: 'image/avif' });
    }
    let fmt = cfg.from;
    if (!(await PW.canEncode(fmt))) fmt = 'png';
    const blob = await PW.encode(c, fmt, { quality: fmt === 'jpeg' ? 0.9 : 0.8 });
    return new File([blob], look + '.' + (fmt === 'jpeg' ? 'jpg' : fmt), { type: PW.MIME[fmt] });
  }

  /* ------------------------------------------------------------------ *
   * Styles
   * ------------------------------------------------------------------ */

  PW.addStyle('format-convert', `
    .fc-results { padding: 0; overflow: hidden; }
    .fc-results h3 { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 16px 0; margin: 0 0 8px; }
    .fc-results h3 small { font-weight: 500; color: var(--muted); font-size: 12.5px; }
    .fc-wrap { overflow-x: auto; }
    .fc-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .fc-table th { text-align: left; font-weight: 600; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
    .fc-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
    .fc-table tr:last-child td { border-bottom: 0; }
    .fc-table tbody tr { cursor: pointer; transition: background .15s; }
    .fc-table tbody tr:hover { background: var(--paper-2); }
    .fc-table tbody tr.on { background: var(--sky-soft); }
    .fc-table .num { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
    .fc-table .nm { max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fc-table .nm small { display: block; color: var(--muted); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
    .fc-table .fmt { white-space: nowrap; }
    .fc-table td:last-child { width: 1%; text-align: right; }
    .fc-table .err { color: var(--persimmon-ink); }
    .fc-sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .fc-sum .stat b { white-space: nowrap; }
    .fc-film { padding: 12px 14px; }
    .fc-film-head { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; color: var(--muted); margin-bottom: 10px; }
    .fc-film-head b { color: var(--ink); font-weight: 600; }
    .fc-film-row { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 6px; }
    .fc-film-row button { flex: none; position: relative; padding: 3px; border-radius: 9px; border: 0; background: var(--surface); cursor: pointer; box-shadow: 0 0 0 1px var(--line); transition: box-shadow .15s, opacity .15s; }
    .fc-film-row button:hover { box-shadow: 0 0 0 1px var(--line-2), var(--sh-1); }
    .fc-film-row button.on { box-shadow: 0 0 0 2px var(--persimmon); }
    .fc-film-row canvas { display: block; height: 58px; width: auto; border-radius: 6px; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 10px 10px; }
    .fc-film-row span { position: absolute; right: 6px; bottom: 6px; font: 600 10.5px/1.5 var(--mono); padding: 0 5px; border-radius: 5px; background: rgba(255,255,255,.92); color: var(--ink); }
    .fc-frame-btns { display: flex; gap: 4px; margin-top: 6px; }
    .fc-frame-btns .icon-btn { flex: 1; }
    .fc-paste textarea { font-family: var(--mono); font-size: 12px; min-height: 96px; resize: vertical; width: 100%; }
    .fc-paste .btn { margin-top: 8px; }
    .fc-dz-paste { margin-top: 20px; width: min(520px, 100%); text-align: left; cursor: default; }
    .fc-dz-paste summary { cursor: pointer; font-size: 13.5px; color: var(--ink-2); text-align: center; list-style: none; }
    .fc-dz-paste summary::-webkit-details-marker { display: none; }
    .fc-dz-paste summary span { text-decoration: underline; text-underline-offset: 3px; }
    .fc-dz-paste[open] summary { margin-bottom: 10px; }
  `);

  /* ------------------------------------------------------------------ *
   * The page
   * ------------------------------------------------------------------ */

  function mount(root, cfg) {
    const storeKey = 'opts:' + cfg.id;
    const DEF = defaultsFor(cfg);
    const o = Object.assign({}, DEF, PW.store.get(storeKey, {}));
    const save = PW.debounce(() => PW.store.set(storeKey, o), 300);
    const entries = [], results = new Map();
    const fromL = label(cfg.from), toL = label(cfg.to), ext = OUT_EXT[cfg.to];
    let sel = 0, token = 0, pasteN = 0, canSave = true;
    let panel, strip, film, tbody, countEl, sumEl, dlBtn, zipBtn, copyBtn, progress, errBox, encBox;

    const canSaveP = PW.canEncode(cfg.to).then((v) => { canSave = v; paintEncode(); return v; });

    const sh = PW.shell(root, {
      multiple: true, mode: 'file', icon: cfg.icon || (cfg.svg ? 'code-xml' : 'file-image'),
      accept: cfg.accept || 'image/*,.' + (cfg.from === 'jpeg' ? 'jpg,.jpeg' : cfg.from) + (cfg.svg ? ',.svg,image/svg+xml' : ''),
      title: cfg.title, hint: cfg.hint,
      onReady: build, onLoad: added,
      onReset() { entries.length = 0; results.clear(); sel = 0; token++; },
    });
    const shellLoad = sh.load;
    sh.load = async (files, sample) => {
      const list = files ? Array.from(files) : [];
      if (sample) { try { list.push(await sampleFile(sample, cfg)); } catch (err) { PW.toast(err.message || String(err), 'error'); } }
      if (list.length) await shellLoad(list, null);
    };
    if (cfg.svg) sh.dz.appendChild(pasteBox(true));

    // Paste images anywhere, and SVG code too on the SVG page.
    const onPaste = (ev) => {
      if (!document.body.contains(root)) { document.removeEventListener('paste', onPaste); return; }
      const tg = ev.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
      const cd = ev.clipboardData; if (!cd) return;
      const files = Array.from(cd.files || []).filter(PW.isImageFile);
      if (files.length) { if (sh.ws) { ev.preventDefault(); sh.load(files); } return; }
      const txt = cfg.svg && cd.getData ? cd.getData('text/plain') : '';
      if (txt && /<svg[\s>]/i.test(txt)) { ev.preventDefault(); addSvgText(txt); }
    };
    document.addEventListener('paste', onPaste);

    /* ---------- building the workspace ---------- */

    function liveNote(fn, tone) {
      return { type: 'custom', render: () => h('p', { class: 'panel-note' + (tone ? ' ' + tone : '') }), sync: (el, s) => { const t = fn(s); el.textContent = t || ''; el.hidden = !t; } };
    }
    const selected = () => entries[sel];
    const anyAlpha = () => entries.some((e) => e.alpha);
    const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

    function pasteBox(inDropzone) {
      const ta = h('textarea', { class: 'input', rows: 5, spellcheck: false, placeholder: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">…</svg>' });
      const add = h('button', { type: 'button', class: 'btn btn-soft btn-sm' + (inDropzone ? '' : ' btn-block') }, PW.icon('clipboard-paste', 15), 'Convert this code');
      add.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (!ta.value.trim()) { PW.toast('Paste some SVG code first.', 'error'); return; }
        if (await addSvgText(ta.value)) ta.value = '';
      });
      const body = h('div', { class: 'fc-paste' }, ta, add);
      if (!inDropzone) return body;
      const det = h('details', { class: 'fc-dz-paste' }, h('summary', null, 'or ', h('span', null, 'paste SVG code')), body);
      det.addEventListener('click', (ev) => ev.stopPropagation());
      return det;
    }

    async function addSvgText(text) {
      try { parseSvg(text); } catch (err) { PW.toast(err.message, 'error'); return false; }
      let nm = 'pasted-svg-' + (++pasteN) + '.svg';
      while (entries.some((e) => e.name === nm)) nm = 'pasted-svg-' + (++pasteN) + '.svg';
      await sh.load([new File([text], nm, { type: 'image/svg+xml' })]);
      return true;
    }

    function frameControl() {
      const range = h('input', { type: 'range', min: 1, max: 1, step: 1, value: 1, 'aria-label': 'Frame' });
      const out = h('output', { class: 'field-value' });
      const btn = (icon, title, fn) => { const b = h('button', { type: 'button', class: 'icon-btn', title }, PW.icon(icon, 16)); b.addEventListener('click', fn); return b; };
      const cur = () => (selected() ? selected().frame : 0);
      range.addEventListener('input', () => setFrame(+range.value - 1));
      const el = h('div', { class: 'field fc-frame' },
        h('label', { class: 'field-label' }, h('span', null, 'Frame'), out),
        range,
        h('div', { class: 'fc-frame-btns' },
          btn('skip-back', 'First frame', () => setFrame(0)),
          btn('chevron-left', 'Previous frame', () => setFrame(cur() - 1)),
          btn('chevron-right', 'Next frame', () => setFrame(cur() + 1)),
          btn('skip-forward', 'Last frame', () => setFrame(Infinity))));
      el._paint = () => {
        const e = selected(), n = e && e.frames ? e.frames.length : 1;
        range.max = Math.max(1, n); range.value = cur() + 1;
        range.style.setProperty('--p', n > 1 ? (cur() / (n - 1)) * 100 + '%' : '0%');
        out.textContent = cur() + 1 + ' / ' + n;
      };
      return el;
    }

    function schema() {
      const list = [{ type: 'custom', render: () => (encBox = h('div')) }];
      if (cfg.intro) list.push({ type: 'note', text: cfg.intro });

      if (cfg.svg) {
        list.push(
          { type: 'section', label: 'Output size' },
          { type: 'seg', key: 'sizeMode', options: [['scale', 'By scale'], ['size', 'Exact size']] },
          { type: 'chips', key: 'scale', label: 'Scale', when: (s) => s.sizeMode === 'scale', options: [1, 2, 3, 4].map((v) => ({ label: v + '×', value: v })).concat([{ label: 'Custom', value: 'custom' }]) },
          { type: 'number', key: 'customScale', label: 'Custom scale', min: 0.05, max: 64, step: 0.05, unit: '×', when: (s) => s.sizeMode === 'scale' && s.scale === 'custom' },
          { type: 'row', when: (s) => s.sizeMode === 'size', items: [
            { type: 'number', key: 'outW', label: 'Width', min: 1, max: MAX_SIDE, unit: 'px' },
            { type: 'number', key: 'outH', label: 'Height', min: 1, max: MAX_SIDE, unit: 'px' }] },
          { type: 'toggle', key: 'lock', label: 'Keep proportions', hint: 'Height follows the width, using each file\'s own shape.', when: (s) => s.sizeMode === 'size' },
          liveNote(() => {
            const e = selected(); if (!e) return '';
            const p = svgPlan(e, o);
            const src = !e.svg ? 'its pixels' : e.svg.from === 'size' ? 'its width and height' : e.svg.from === 'viewBox' ? 'its viewBox' : e.svg.from === 'mixed' ? 'its size and viewBox' : 'the browser default, as it sets no size';
            return 'Own size ' + e.width + ' × ' + e.height + ' (from ' + src + '). Output ' + p.w + ' × ' + p.h + ' px.' + (p.capped ? ' Capped to a size browsers can draw.' : '');
          }),
          { type: 'section', label: 'Background' },
          { type: 'seg', key: 'svgBg', options: [['transparent', 'Transparent'], ['solid', 'Solid colour']] },
          { type: 'color', key: 'svgColor', label: 'Colour', swatches: SWATCHES, when: (s) => s.svgBg === 'solid' },
          { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 256, unit: ' px', reset: 0, hint: 'Space added on every side. With an exact size, it sits inside that size.' },
          { type: 'section', label: 'Paste SVG code' },
          { type: 'custom', render: () => pasteBox(false) });
      }

      if (cfg.frames) {
        list.push(
          { type: 'section', label: 'Frames' },
          { type: 'seg', key: 'gifMode', options: [['one', 'One frame'], ['all', 'Every frame']] },
          { type: 'custom', render: frameControl, sync: (el) => { el._paint(); const e = selected(); el.hidden = !(o.gifMode === 'one' && e && e.frames && e.frames.length > 1); } },
          liveNote(() => {
            const e = selected(); if (!e) return '';
            if (!e.frames || e.frames.length < 2) return e.fmt === 'gif' ? 'This GIF has a single frame, so that frame is saved.' : 'This file is not animated, so it is saved as one image.';
            const d = e.frames[e.frame].delay;
            if (o.gifMode === 'all') return 'Each animated GIF becomes a ZIP of ' + ext.toUpperCase() + ' files, one per frame. This one has ' + e.frames.length + ' frames.';
            return 'Frame ' + (e.frame + 1) + ' of ' + e.frames.length + (d ? ', shown for ' + d + ' ms' : '') + '. Frames are drawn whole, as the animation shows them.';
          }),
          { type: 'button', label: 'Use this frame number for every GIF', icon: 'images', style: 'btn-ghost',
            when: (s) => s.gifMode === 'one' && entries.filter((e) => e.frames && e.frames.length > 1).length > 1,
            onClick: () => { const f = selected() ? selected().frame : 0; entries.forEach((e) => { if (e.frames) e.frame = Math.min(f, e.frames.length - 1); }); paintFilm(); runSoon(); PW.toast('Frame ' + (f + 1) + ' picked in every GIF that has it.'); } });
      }

      if (LOSSY[cfg.to]) {
        list.push(
          { type: 'section', label: 'Quality' },
          { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: DEF.quality, hint: 'Lower quality makes smaller files. Around 80 to 90 looks the same as the original for most photos.' },
          { type: 'chips', key: 'quality', options: [{ label: 'Smallest', value: 60 }, { label: 'Balanced', value: 80 }, { label: 'High', value: 90 }, { label: 'Best', value: 100 }] });
      }

      if (cfg.to === 'jpeg' && !cfg.svg) {
        list.push(
          { type: 'section', label: 'Background' },
          { type: 'color', key: 'bg', label: 'Fill colour for see-through areas', swatches: SWATCHES },
          liveNote(() => {
            const n = entries.filter((e) => e.alpha).length;
            return n ? plural(n, 'file has', 'files have') + ' see-through areas. JPG cannot store transparency, so they are filled with this colour.' : 'JPG has no transparency. Any see-through areas are filled with this colour.';
          }));
      } else if (!cfg.svg) {
        list.push(
          { type: 'section', label: 'Transparency', when: (s) => anyAlpha() || s.fill },
          liveNote(() => (anyAlpha() && !o.fill ? 'See-through areas are kept in the ' + toL + ' file.' : ''), 'good'),
          { type: 'toggle', key: 'fill', label: 'Fill see-through areas', hint: 'Put a solid colour behind transparent parts.', when: (s) => anyAlpha() || s.fill },
          { type: 'color', key: 'bg', label: 'Fill colour', swatches: SWATCHES, when: (s) => s.fill });
      }

      if (!cfg.svg) {
        list.push(
          { type: 'section', label: 'Size' },
          { type: 'seg', key: 'resize', options: [['keep', 'Keep size'], ['fit', 'Fit within'], ['percent', 'Percent']] },
          { type: 'row', when: (s) => s.resize === 'fit', items: [
            { type: 'number', key: 'maxW', label: 'Max width', min: 1, max: MAX_SIDE, unit: 'px' },
            { type: 'number', key: 'maxH', label: 'Max height', min: 1, max: MAX_SIDE, unit: 'px' }] },
          { type: 'slider', key: 'percent', label: 'Scale', min: 5, max: 200, step: 5, unit: '%', reset: 50, when: (s) => s.resize === 'percent' },
          liveNote(() => {
            const e = selected(); if (!e) return '';
            const t = targetSize(e.width, e.height, o);
            if (o.resize === 'keep') return 'Pixel size stays ' + e.width + ' × ' + e.height + '.';
            return e.width + ' × ' + e.height + ' becomes ' + t.width + ' × ' + t.height + '.' + (o.resize === 'fit' ? ' Smaller images are never enlarged.' : '');
          }));
      }

      (cfg.notes || []).forEach((n) => list.push({ type: 'note', text: n }));
      list.push(liveNote(() => {
        const odd = entries.filter((e) => e.mismatch);
        if (!odd.length) return '';
        const kinds = Array.from(new Set(odd.map((e) => label(e.fmt)))).join(', ');
        return plural(odd.length, 'file is', 'files are') + ' ' + kinds + ', not ' + fromL + '. ' + (odd.length === 1 ? 'It' : 'They') + ' will still be converted to ' + toL + '.';
      }));
      if (!cfg.svg) list.push({ type: 'note', text: 'Converting re-encodes the pixels, so EXIF data such as camera details and GPS location is left out.' });
      return list;
    }

    function build(shl) {
      strip = PW.ui.fileStrip({
        accept: cfg.svg ? '.svg,image/svg+xml,image/*' : 'image/*',
        onAdd: (f) => sh.load(f),
        onSelect: (i) => select(i),
        onRemove: (i) => {
          const e = entries[i]; entries.splice(i, 1); results.delete(e);
          if (!entries.length) { sh.ws.reset.click(); return; }
          sel = Math.min(sel, entries.length - 1); select(sel); summary();
        },
      });
      shl.main.insertBefore(strip, shl.stage);
      if (cfg.frames) { film = h('div', { class: 'out-card fc-film', hidden: true }); shl.main.appendChild(film); }
      tbody = h('tbody'); countEl = h('small');
      shl.main.appendChild(h('div', { class: 'out-card fc-results' }, h('h3', null, 'Files', countEl),
        h('div', { class: 'fc-wrap' }, h('table', { class: 'fc-table' },
          h('thead', null, h('tr', null, h('th', null, 'File'), h('th', null, 'Type'), h('th', null, 'Before'), h('th', null, 'After'), h('th', null, 'Change'), h('th', null, ''))),
          tbody))));
      // drop more files onto the work area
      shl.main.addEventListener('dragover', (ev) => { ev.preventDefault(); });
      shl.main.addEventListener('drop', (ev) => { ev.preventDefault(); const f = Array.from((ev.dataTransfer && ev.dataTransfer.files) || []); if (f.length) sh.load(f); });

      panel = PW.ui.panel(schema(), o, onOption);
      errBox = h('div');
      shl.panelBody.append(panel, errBox);
      paintEncode();

      progress = PW.ui.progress();
      sumEl = h('div', { class: 'fc-sum' });
      dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Download ' + toL));
      copyBtn = h('button', { type: 'button', class: 'icon-btn icon-btn-lg', title: 'Copy image' }, PW.icon('copy', 18));
      zipBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('folder-down', 17), 'Download all as ZIP');
      dlBtn.addEventListener('click', () => downloadOne(sel));
      zipBtn.addEventListener('click', () => downloadZip());
      copyBtn.addEventListener('click', async () => { const e = selected(); if (!e) return; const r = await ensure(e); if (r.error || r.zip) { PW.toast(r.error || 'Pick One frame to copy a single image.', 'error'); return; } PW.copyImage(r.canvas); });
      shl.footer.appendChild(h('div', { class: 'export' },
        h('div', { class: 'export-head' }, h('span', null, 'Export'), h('span', { class: 'est mono' }, fromL + ' → ' + toL)),
        sumEl, h('div', { class: 'export-actions' }, dlBtn, copyBtn), zipBtn, progress));
    }

    function paintEncode() {
      if (!encBox) return;
      PW.clear(encBox);
      if (!canSave) encBox.appendChild(PW.ui.error(noEncodeMsg(cfg.to) + (cfg.to === 'webp' ? ' Safari can open WebP images but cannot save them yet.' : '')));
      if (dlBtn) { dlBtn.disabled = !canSave; zipBtn.disabled = !canSave; copyBtn.disabled = !canSave; }
    }

    function onOption(key) {
      const e = selected();
      if (cfg.svg && e) {
        if (key === 'sizeMode' && o.sizeMode === 'size') { const p = svgPlan(e, Object.assign({}, o, { sizeMode: 'scale', padding: 0 })); o.outW = p.w; o.outH = p.h; }
        if ((key === 'outW' || key === 'lock' || key === 'sizeMode') && o.lock) o.outH = Math.max(1, Math.round((o.outW * e.height) / e.width));
        if (key === 'outH' && o.lock) o.outW = Math.max(1, Math.round((o.outH * e.width) / e.height));
        panel.refresh();
      }
      if (cfg.frames) paintFilm();
      save(); runSoon();
    }

    function select(i) {
      sel = PW.clamp(i, 0, Math.max(0, entries.length - 1));
      const e = selected();
      if (cfg.svg && e && o.sizeMode === 'size' && o.lock) o.outH = Math.max(1, Math.round((o.outW * e.height) / e.width));
      strip.render(entries, sel); panel.refresh(); paintFilm(); paintRows(); showSelected();
      if (cfg.svg && o.sizeMode === 'size' && o.lock) runSoon();
    }

    function setFrame(i) {
      const e = selected(); if (!e || !e.frames) return;
      e.frame = PW.clamp(Math.round(i), 0, e.frames.length - 1);
      panel.refresh(); paintFilm(); runSoon();
    }

    function paintFilm() {
      if (!film) return;
      const e = selected();
      if (!e || !e.frames || e.frames.length < 2) { film.hidden = true; return; }
      film.hidden = false;
      if (!e.thumbs) e.thumbs = e.frames.map((f) => { const t = PW.fit(f.canvas.width, f.canvas.height, 120, 58, true); return PW.cloneCanvas(f.canvas, t.width, t.height); });
      const total = e.frames.reduce((s, f) => s + (f.delay || 0), 0);
      const loop = e.loop == null ? 'plays once' : e.loop === 0 ? 'loops forever' : 'plays ' + (e.loop + 1) + ' times';
      const row = h('div', { class: 'fc-film-row' });
      e.frames.forEach((f, i) => {
        const b = h('button', { type: 'button', class: i === e.frame ? 'on' : '', title: 'Frame ' + (i + 1) + (f.delay ? ', ' + f.delay + ' ms' : '') }, e.thumbs[i], h('span', null, i + 1));
        b.addEventListener('click', () => { if (o.gifMode !== 'one') { o.gifMode = 'one'; save(); } setFrame(i); });
        row.appendChild(b);
      });
      PW.clear(film).append(
        h('div', { class: 'fc-film-head' }, h('span', null, h('b', null, e.frames.length + ' frames'), total ? ' · ' + (total / 1000).toFixed(2) + ' s · ' + loop : ' · ' + loop),
          h('span', null, o.gifMode === 'all' ? 'Every frame is saved' : 'Click a frame to pick it')),
        row);
      const on = row.children[e.frame];
      if (on && on.scrollIntoView && film.isConnected) { try { on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* old browsers */ } }
    }

    /* ---------- converting ---------- */

    const keyOf = (e) => JSON.stringify(o) + '#' + e.frame;
    function ensure(e) {
      const k = keyOf(e), r = results.get(e);
      if (r && r.key === k) return r.promise;
      const rec = { key: k };
      const snap = Object.assign({}, o);
      const ent = Object.assign({}, e); // frame is read from this copy, so a later pick does not leak in
      rec.promise = convert(ent, snap, cfg).then((v) => (rec.value = v), (err) => (rec.value = { error: (err && err.message) || String(err) }));
      results.set(e, rec);
      return rec.promise;
    }
    const ready = (e) => { const r = results.get(e); return r && r.key === keyOf(e) && r.value ? r.value : null; };

    async function runNow() {
      if (!entries.length || !sh.ws) return;
      await canSaveP;
      const my = ++token, n = entries.length;
      if (sh.stage) sh.stage.busy(true);
      const first = selected();
      const order = [first].concat(entries.filter((e) => e !== first));
      let done = 0;
      try {
        for (const e of order) {
          if (my !== token) return;
          if (n > 1) progress.set(done / n, 'Converting ' + (done + 1) + ' of ' + n);
          await ensure(e);
          done++;
          if (e === selected()) await showSelected();
          paintRows(); summary();
          await PW.nextFrame();
        }
        if (my !== token) return;
        if (n > 1) { progress.set(1, plural(n, 'file', 'files') + ' converted'); progress.done(); }
      } finally {
        if (my === token && sh.stage) sh.stage.busy(false);
      }
    }
    const runSoon = PW.debounce(() => { runNow().catch((err) => PW.toast(err.message || String(err), 'error')); }, 200);

    async function showSelected() {
      const e = selected(); if (!e || !sh.stage) return;
      const r = ready(e);
      PW.clear(errBox);
      if (!r) return;
      if (r.error) {
        errBox.appendChild(PW.ui.error(r.error));
        sh.stage.show(PW.cloneCanvas(frameCanvas(e)), null);
        sh.stage.caption(e.name + ' · ' + e.width + ' × ' + e.height);
        return;
      }
      let after = null;
      if (LOSSY[cfg.to] && !r.zip) { try { after = PW.cloneCanvas(await PW.loadImageElement(r.blob), r.width, r.height); } catch (err) { after = null; } }
      if (!after) after = PW.cloneCanvas(r.canvas);
      if (selected() !== e) return;
      const before = cfg.svg ? null : PW.cloneCanvas(frameCanvas(e), r.width, r.height);
      sh.stage.show(after, before);
      sh.stage.caption(e.name + ' → ' + r.name + ' · ' + r.width + ' × ' + r.height + (r.zip ? ' · ' + r.files.length + ' frames' : '') + ' · ' + PW.formatBytes(r.blob.size));
    }

    function paintRows() {
      if (!tbody) return;
      PW.clear(tbody);
      entries.forEach((e, i) => {
        const r = ready(e);
        const ch = r && !r.error ? change(e.size, r.blob.size) : null;
        const dl = h('button', { type: 'button', class: 'icon-btn', title: 'Download this file', disabled: !r || !!r.error }, PW.icon('download', 16));
        dl.addEventListener('click', (ev) => { ev.stopPropagation(); downloadOne(i); });
        const typeTag = e.mismatch
          ? h('span', { class: 'tag warn', title: 'Not a ' + fromL + ' file, but it will still be converted.' }, label(e.fmt))
          : h('span', { class: 'tag' }, label(e.fmt));
        const tr = h('tr', { class: i === sel ? 'on' : '' },
          h('td', { class: 'nm', title: e.name }, e.name, h('small', null, r && !r.error ? '→ ' + r.name + ' · ' + r.width + ' × ' + r.height + (r.zip ? ' · ' + r.files.length + ' frames' : '') : e.width + ' × ' + e.height + (e.alpha ? ' · transparent' : ''))),
          h('td', { class: 'fmt' }, typeTag),
          h('td', { class: 'num' }, PW.formatBytes(e.size)),
          h('td', { class: 'num' + (r && r.error ? ' err' : '') }, !r ? '…' : r.error ? 'Failed' : PW.formatBytes(r.blob.size)),
          h('td', null, ch ? h('span', { class: 'tag ' + ch.tone }, ch.text) : ''),
          h('td', null, dl));
        tr.addEventListener('click', () => select(i));
        tbody.appendChild(tr);
      });
    }

    function summary() {
      if (!sumEl) return;
      let before = 0, after = 0, n = 0;
      entries.forEach((e) => { const r = ready(e); if (r && r.blob) { before += e.size; after += r.blob.size; n++; } });
      const diff = before - after;
      countEl.textContent = n + ' of ' + entries.length + ' ready';
      PW.clear(sumEl).append(
        h('div', { class: 'stat' }, h('span', null, 'Before'), h('b', { class: 'mono' }, n ? PW.formatBytes(before) : '…')),
        h('div', { class: 'stat' }, h('span', null, 'After'), h('b', { class: 'mono' }, n ? PW.formatBytes(after) : '…')),
        h('div', { class: 'stat ' + (!n ? '' : diff >= 0 ? 'good' : 'warn') }, h('span', null, diff >= 0 ? 'Saved' : 'Larger by'),
          h('b', { class: 'mono' }, n ? PW.formatBytes(Math.abs(diff)) + (before ? ' · ' + Math.round(Math.abs(diff / before) * 100) + '%' : '') : '…')));
      zipBtn.hidden = entries.length < 2;
      const r = selected() && ready(selected());
      dlBtn.lastChild.textContent = r && r.zip ? 'Download frames (ZIP)' : entries.length > 1 ? 'Download selected' : 'Download ' + toL;
      copyBtn.hidden = !!(r && r.zip);
    }

    async function added(files) {
      const fresh = [];
      for (const f of files) {
        try { const e = await decodeFile(f, cfg); entries.push(e); fresh.push(e); }
        catch (err) { PW.toast((err && err.message) || String(err), 'error'); }
      }
      sh.items = entries.slice();
      if (!entries.length) { if (sh.ws) sh.ws.reset.click(); return; }
      if (!fresh.length) return;
      const odd = fresh.filter((e) => e.mismatch);
      if (odd.length === 1) PW.toast(odd[0].name + ' is ' + (/^[AEIOU]/.test(label(odd[0].fmt)) ? 'an ' : 'a ') + label(odd[0].fmt) + ' file, not ' + fromL + '. It will still be converted.');
      else if (odd.length > 1) PW.toast(odd.length + ' files are not ' + fromL + '. They will still be converted.');
      select(entries.indexOf(fresh[0]));
      summary();
      await runNow();
    }

    async function downloadOne(i) {
      const e = entries[i]; if (!e) return;
      const r = await ensure(e);
      if (r.error) { PW.toast(r.error, 'error'); return; }
      PW.download(r.blob, r.name);
    }

    async function downloadZip() {
      if (!entries.length) return;
      zipBtn.disabled = true;
      try {
        const files = [], n = entries.length;
        let gifAll = false;
        for (let i = 0; i < n; i++) {
          progress.set(i / n, 'Preparing ' + (i + 1) + ' of ' + n);
          const e = entries[i], r = await ensure(e);
          if (r.error) { PW.toast(e.name + ': ' + r.error, 'error'); continue; }
          if (r.zip) { gifAll = true; r.files.forEach((f) => files.push({ name: e.base + '/' + f.name, blob: f.blob })); }
          else files.push({ name: r.name, blob: r.blob });
        }
        if (files.length) {
          progress.set(1, 'Zipping…');
          PW.download(await PW.zip(files), gifAll ? 'gif-frames-' + ext + '.zip' : 'converted-' + ext + '.zip');
        }
        progress.set(1, 'Done'); progress.done();
      } catch (err) { PW.toast(err.message || String(err), 'error'); }
      zipBtn.disabled = !canSave;
    }

    async function idle() { for (const e of entries.slice()) await ensure(e); await canSaveP; }

    return {
      load: sh.load, opts: o, entries, results, shell: sh, ensure, idle, select, setFrame, addSvgText,
      downloadZip, downloadOne, runNow, get panel() { return panel; }, get encBox() { return encBox; }, get dlBtn() { return dlBtn; },
      canSave: () => canSaveP,
    };
  }

  /* ------------------------------------------------------------------ *
   * Shared self-test (each tool runs it with its own cfg)
   * ------------------------------------------------------------------ */

  async function selfTest(t, cfg) {
    const PW2 = t.PW, out = [];
    const add = (name, ok, info) => out.push({ name, ok: !!ok, info: info == null ? '' : String(info) });
    const opts = (x) => Object.assign({}, defaultsFor(cfg), x || {});
    const decoded = async (blob) => PW2.cloneCanvas(await PW2.loadImageElement(blob));
    const bytes = (blob) => t.blobBytes(blob);
    const isPNG = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const isJPG = (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const sampleOf = { jpeg: 'photo.jpg', png: 'logo.png', webp: 'sample.webp', avif: 'sample.avif', bmp: 'sample.bmp', gif: 'animation.gif', svg: 'vector.svg' };
    const ext = OUT_EXT[cfg.to];

    // WebP cannot be encoded in the test runner, so capture what the encoder is asked for.
    let calls = [], restore = null;
    if (cfg.to === 'webp') {
      const real = PW2._toBlob;
      PW2._toBlob = (c, mime, q) => {
        if (mime !== 'image/webp') return real(c, mime, q);
        calls.push({ mime, q, w: c.width, h: c.height });
        const head = [82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80];
        return Promise.resolve(new t.window.Blob([new Uint8Array(head)], { type: 'image/webp' }));
      };
      restore = () => { PW2._toBlob = real; };
    }
    try {
      const e = await decodeFile(t.files[sampleOf[cfg.from]], cfg);
      add('recognises the ' + label(cfg.from) + ' sample from its bytes', e.fmt === cfg.from && !e.mismatch, e.fmt + ' ' + e.width + 'x' + e.height);

      if (cfg.svg) {
        await svgChecks(t, cfg, e, add, decoded, bytes, isPNG);
      } else {
        const r = await convert(e, opts(), cfg);
        const b = await bytes(r.blob);
        if (cfg.to === 'webp') {
          const call = calls[calls.length - 1] || {};
          add('asks the browser for WebP at the chosen quality', call.mime === 'image/webp' && Math.abs(call.q - defaultsFor(cfg).quality / 100) < 1e-9 && ascii(b, 8, 4) === 'WEBP', call.mime + ' q=' + call.q);
          add('keeps the pixel size and the file name', call.w === e.width && call.h === e.height && r.name === e.base + '.webp', r.name + ' ' + call.w + 'x' + call.h);
          const q40 = await convert(e, opts({ quality: 40 }), cfg);
          add('quality slider reaches the encoder', !!q40 && Math.abs(calls[calls.length - 1].q - 0.4) < 1e-9);
        } else {
          const img = await decoded(r.blob);
          add('output is a real ' + label(cfg.to) + ' file', cfg.to === 'png' ? isPNG(b) : isJPG(b), Array.from(b.slice(0, 4)).map((x) => x.toString(16)).join(' '));
          add('decoded output keeps the size and the name gets .' + ext, img.width === e.width && img.height === e.height && r.name === e.base + '.' + ext, r.name + ' ' + img.width + 'x' + img.height);
          if (cfg.to === 'png') add('PNG output is lossless (pixels match)', t.diff(img, frameCanvas(e)) === 0, t.diff(img, frameCanvas(e)).toFixed(5));
          if (cfg.to === 'jpeg') {
            const lo = await convert(e, opts({ quality: 40 }), cfg), hi = await convert(e, opts({ quality: 95 }), cfg);
            add('lower quality gives a smaller JPG', lo.blob.size < hi.blob.size, PW2.formatBytes(hi.blob.size) + ' -> ' + PW2.formatBytes(lo.blob.size));
          }
        }

        // transparency: kept for PNG and WebP, filled for JPG
        const logo = await decodeFile(t.files['logo.png'], cfg);
        const ld = PW2.getData(logo.canvas).data; let ti = -1;
        for (let i = 3; i < ld.length; i += 4) if (ld[i] === 0) { ti = (i - 3) / 4; break; }
        if (cfg.to === 'jpeg') {
          const red = await convert(logo, opts({ bg: '#ff0000' }), cfg);
          const px = PW2.getData(await decoded(red.blob)).data.slice(ti * 4, ti * 4 + 4);
          add('fill colour replaces transparency in the JPG', ti >= 0 && px[0] > 215 && px[1] < 45 && px[2] < 45 && px[3] === 255, Array.from(px).join(','));
        } else {
          const keep = cfg.to === 'png' ? await decoded((await convert(logo, opts(), cfg)).blob) : await prepare(logo, opts(), cfg);
          const filled = await prepare(logo, opts({ fill: true, bg: '#0000ff' }), cfg);
          const fp = PW2.getData(filled).data.slice(ti * 4, ti * 4 + 4);
          add('transparency is kept, and the optional fill works', logo.alpha && t.stats(keep).transparent > 0.01 && Math.abs(t.stats(keep).transparent - t.stats(logo.canvas).transparent) < 0.002 && fp[2] === 255 && fp[3] === 255,
            t.stats(keep).transparent.toFixed(3) + ' fill ' + Array.from(fp).join(','));
        }

        // resize options
        const fit = await prepare(e, opts({ resize: 'fit', maxW: 200, maxH: 120 }), cfg);
        const half = await prepare(e, opts({ resize: 'percent', percent: 50 }), cfg);
        const f = PW2.fit(e.width, e.height, 200, 120);
        add('resize: fit within and percent', fit.width === f.width && fit.height === f.height && half.width === Math.round(e.width / 2) && half.height === Math.round(e.height / 2),
          fit.width + 'x' + fit.height + ', ' + half.width + 'x' + half.height);

        // other image types are still accepted
        const otherName = cfg.from === 'jpeg' ? 'logo.png' : 'photo.jpg';
        const other = await decodeFile(t.files[otherName], cfg);
        const oc = await convert(other, opts(), cfg);
        add('a ' + label(other.fmt) + ' file is flagged but still converts', other.mismatch && oc.blob && oc.blob.size > 0 && oc.name === PW2.baseName(otherName) + '.' + ext, oc.name);

        if (cfg.frames) await gifChecks(t, cfg, e, add, decoded, bytes, isPNG, opts);
      }

      // the page itself: load two files, then ZIP everything
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      try {
        const api = mount(host, cfg);
        await api.load((cfg.testFiles || []).map((n) => t.files[n]).filter(Boolean));
        if (cfg.svg) await api.addSvgText('<svg viewBox="0 0 50 30"><rect width="50" height="30" fill="#e0552e"/></svg>');
        await api.idle();
        await api.runNow();
        const rows = host.querySelectorAll('.fc-table tbody tr').length;
        if (cfg.to === 'webp') {
          const ok = await api.canSave();
          const msg = api.encBox ? api.encBox.textContent : '';
          add('says plainly when the browser cannot save WebP', ok || (/cannot save WebP/.test(msg) && api.dlBtn.disabled), msg.slice(0, 60));
          add('lists every loaded file', rows === api.entries.length && rows === (cfg.testFiles || []).length, rows + ' rows');
        } else {
          const before = t.downloads.length;
          await api.downloadZip();
          const dl = t.downloads[before];
          const fflate = await PW2.lib('fflate');
          const zipped = dl ? fflate.unzipSync(await bytes(dl.blob)) : {};
          const names = Object.keys(zipped).sort();
          const want = api.entries.map((x) => x.base + '.' + ext).sort();
          const allOk = names.every((n) => (ext === 'png' ? isPNG(zipped[n]) : isJPG(zipped[n])));
          add('ZIP holds every file with its new extension', names.join(',') === want.join(',') && allOk && rows === api.entries.length, names.join(','));
        }
      } finally { host.remove(); }
    } catch (err) {
      add('self-test ran', false, (err && err.stack) || String(err));
    } finally { if (restore) restore(); }
    return out;
  }

  async function gifChecks(t, cfg, e, add, decoded, bytes, isPNG, opts) {
    add('GIF frames are decoded', e.frames && e.frames.length === 8, e.frames ? e.frames.length + ' frames' : 'none');
    const a = Object.assign({}, e, { frame: 0 }), b = Object.assign({}, e, { frame: 4 });
    const ra = await decoded((await convert(a, opts(), cfg)).blob), rb = await decoded((await convert(b, opts(), cfg)).blob);
    const d = t.diff(ra, rb);
    add('picking another frame changes the PNG', d > 0.005 && t.diff(rb, e.frames[4].canvas) === 0, 'diff ' + d.toFixed(4));
    const all = await convert(Object.assign({}, e, { frame: 2 }), opts({ gifMode: 'all' }), cfg);
    const fflate = await t.PW.lib('fflate');
    const z = fflate.unzipSync(await bytes(all.blob));
    const names = Object.keys(z).sort();
    const f5 = z['animation-frame-5.png'];
    const f5c = f5 ? await decoded(new t.window.Blob([f5], { type: 'image/png' })) : null;
    add('every frame as a ZIP of PNGs', all.zip && all.name === 'animation-frames.zip' && names.length === 8 && names[0] === 'animation-frame-1.png' && names.every((n) => isPNG(z[n])) && f5c && t.diff(f5c, e.frames[4].canvas) === 0,
      names.length + ' files, ' + names[0]);
  }

  async function svgChecks(t, cfg, e, add, decoded, bytes, isPNG) {
    const o = (x) => Object.assign({}, defaultsFor(cfg), x || {});
    add('reads the size from width and height', e.width === 240 && e.height === 160 && e.svg.from === 'size', e.width + 'x' + e.height);
    const vbOnly = parseSvg('<svg viewBox="0 0 120 80"><circle cx="60" cy="40" r="30"/></svg>');
    const wOnly = parseSvg('<svg width="300" viewBox="0 0 120 80"><circle cx="60" cy="40" r="30"/></svg>');
    add('uses the viewBox when width and height are missing', vbOnly.w === 120 && vbOnly.h === 80 && vbOnly.from === 'viewBox' && wOnly.w === 300 && wOnly.h === 200, vbOnly.w + 'x' + vbOnly.h + ', ' + wOnly.w + 'x' + wOnly.h);

    const r2 = await convert(e, o({ sizeMode: 'scale', scale: 2 }), cfg);
    const c2 = await decoded(r2.blob), b2 = await bytes(r2.blob);
    const r15 = await convert(e, o({ sizeMode: 'scale', scale: 'custom', customScale: 1.5 }), cfg);
    const c15 = await decoded(r15.blob);
    add('scale 2× and custom 1.5× give the right pixel size', isPNG(b2) && c2.width === 480 && c2.height === 320 && c15.width === 360 && c15.height === 240 && r2.name === 'vector.png', c2.width + 'x' + c2.height + ', ' + c15.width + 'x' + c15.height);

    const lock = await decoded((await convert(e, o({ sizeMode: 'size', outW: 600, outH: 999, lock: true }), cfg)).blob);
    const free = await decoded((await convert(e, o({ sizeMode: 'size', outW: 500, outH: 500, lock: false }), cfg)).blob);
    add('exact size with proportions locked and unlocked', lock.width === 600 && lock.height === 400 && free.width === 500 && free.height === 500, lock.width + 'x' + lock.height + ', ' + free.width + 'x' + free.height);

    const clear = PW.getData(c2).data, mid = ((160 * 480) + 160) * 4;
    const solid = await decoded((await convert(e, o({ sizeMode: 'scale', scale: 1, svgBg: 'solid', svgColor: '#ff0000', padding: 10 }), cfg)).blob);
    const sd = PW.getData(solid).data;
    add('transparent corners stay clear; solid colour and padding fill them', clear[3] === 0 && clear[mid + 3] === 255 && solid.width === 260 && solid.height === 180 && sd[0] === 255 && sd[1] === 0 && sd[3] === 255,
      'corner a=' + clear[3] + ', solid ' + solid.width + 'x' + solid.height);

    const vbE = { svg: vbOnly, width: 120, height: 80, frame: 0, base: 'icon' };
    const vbR = await decoded((await convert(vbE, o({ sizeMode: 'scale', scale: 3 }), cfg)).blob);
    add('an SVG with only a viewBox renders at 3× its viewBox', vbR.width === 360 && vbR.height === 240 && t.stats(vbR).transparent > 0.2 && t.stats(vbR).transparent < 0.9, vbR.width + 'x' + vbR.height);
  }

  PW.formatConvert = { mount, selfTest, convert, prepare, decodeFile, sniff, parseSvg, svgPlan, targetSize, defaultsFor, LABEL };
})(window.PW);
