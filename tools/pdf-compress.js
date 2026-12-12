/* Compress PDF: three levels.
 *  - Tidy (lossless): drops objects nothing uses, old thumbnails and, if you like, the document details,
 *    and repacks the file with object streams. Nothing on the pages changes.
 *  - Shrink pictures: re-saves photos as JPEG at the quality you pick and scales down any picture larger
 *    than the size you pick. Pictures stored losslessly (like screenshots) are turned into JPEG only when that
 *    is smaller. Text and drawings stay sharp and selectable.
 *  - Flatten to images: every page becomes one JPEG at the resolution you pick. Smallest for scans, but
 *    text can no longer be selected.
 * Shows the size before and after. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /* ------------------------------------------------------------------ *
   * Lossless tidy
   * ------------------------------------------------------------------ */
  /** Delete every indirect object that the document no longer reaches. Returns how many went. */
  function prune(doc, L) {
    const ctx = doc.context, seen = new Set(), stack = [];
    const t = ctx.trailerInfo;
    [t.Root, t.Info, t.Encrypt, t.ID].forEach((o) => o && stack.push(o));
    while (stack.length) {
      let o = stack.pop();
      if (o instanceof L.PDFRef) { if (seen.has(o.tag)) continue; seen.add(o.tag); o = ctx.lookup(o); if (!o) continue; }
      if (o instanceof L.PDFDict) o.entries().forEach(([, v]) => stack.push(v));
      else if (o instanceof L.PDFArray) o.asArray().forEach((v) => stack.push(v));
      else if (o instanceof L.PDFStream) stack.push(o.dict);
    }
    let removed = 0;
    for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.tag)) { ctx.delete(ref); removed++; }
    return removed;
  }

  function stripDetails(doc, L) {
    const ctx = doc.context;
    ctx.trailerInfo.Info = undefined;
    doc.catalog.delete(L.PDFName.of('Metadata'));
    doc.catalog.delete(L.PDFName.of('PieceInfo'));
    doc.getPages().forEach((p) => { p.node.delete(L.PDFName.of('PieceInfo')); p.node.delete(L.PDFName.of('Metadata')); });
  }

  /* ------------------------------------------------------------------ *
   * Shrink pictures
   * ------------------------------------------------------------------ */
  const N = (L, s) => L.PDFName.of(s);
  /** 1 (gray) or 3 (RGB) colour components, or 0 for colour spaces we leave alone. */
  function components(L, ctx, cs) {
    cs = ctx.lookup(cs);
    if (cs === N(L, 'DeviceRGB') || cs === N(L, 'CalRGB')) return 3;
    if (cs === N(L, 'DeviceGray') || cs === N(L, 'CalGray')) return 1;
    if (cs instanceof L.PDFArray && cs.size() >= 2 && ctx.lookup(cs.get(0)) === N(L, 'ICCBased')) {
      const s = ctx.lookup(cs.get(1)), n = s && s.dict && ctx.lookup(s.dict.get(N(L, 'N')));
      const v = n && n.asNumber ? n.asNumber() : 0;
      return v === 3 || v === 1 ? v : 0;
    }
    if (cs instanceof L.PDFArray && cs.size() >= 2 && ctx.lookup(cs.get(0)) === N(L, 'CalRGB')) return 3;
    return 0;
  }
  function filters(L, ctx, f) {
    f = ctx.lookup(f);
    if (!f) return [];
    if (f instanceof L.PDFName) return [f.asString().replace(/^\//, '')];
    if (f instanceof L.PDFArray) return f.asArray().map((x) => String(ctx.lookup(x).asString ? ctx.lookup(x).asString() : x).replace(/^\//, ''));
    return ['?'];
  }
  const num = (L, ctx, v) => { v = ctx.lookup(v); return v && v.asNumber ? v.asNumber() : 0; };

  /** Undo PNG row filters (Predictor 10-15). */
  function unpredict(data, w, colors, rows) {
    const bpp = colors, stride = w * bpp, out = new Uint8Array(stride * rows);
    let prev = new Uint8Array(stride);
    for (let y = 0, p = 0; y < rows; y++) {
      const type = data[p++], row = out.subarray(y * stride, (y + 1) * stride);
      for (let x = 0; x < stride; x++) {
        const raw = data[p++] || 0, a = x >= bpp ? row[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
        let v;
        if (type === 0) v = raw; else if (type === 1) v = raw + a; else if (type === 2) v = raw + b; else if (type === 3) v = raw + ((a + b) >> 1);
        else { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        row[x] = v & 255;
      }
      prev = row;
    }
    return out;
  }

  /** ASCII85 and ASCIIHex text encodings, used by some PDF makers around pictures. */
  function a85(src) {
    const out = []; let n = 0, tup = 0;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === 126) break;                                  // '~>' ends the data
      if (ch <= 32) continue;
      if (ch === 122 && n === 0) { out.push(0, 0, 0, 0); continue; }
      if (ch < 33 || ch > 117) return null;
      tup = tup * 85 + (ch - 33); n++;
      if (n === 5) { out.push((tup >>> 24) & 255, (tup >>> 16) & 255, (tup >>> 8) & 255, tup & 255); n = 0; tup = 0; }
    }
    if (n > 1) {
      for (let k = n; k < 5; k++) tup = tup * 85 + 84;
      const b = [(tup >>> 24) & 255, (tup >>> 16) & 255, (tup >>> 8) & 255, tup & 255];
      for (let k = 0; k < n - 1; k++) out.push(b[k]);
    }
    return Uint8Array.from(out);
  }
  function ahx(src) {
    const out = []; let hi = -1;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i]; if (ch === 62) break;
      const v = ch >= 48 && ch <= 57 ? ch - 48 : ch >= 65 && ch <= 70 ? ch - 55 : ch >= 97 && ch <= 102 ? ch - 87 : -1;
      if (v < 0) continue;
      if (hi < 0) hi = v; else { out.push(hi * 16 + v); hi = -1; }
    }
    if (hi >= 0) out.push(hi * 16);
    return Uint8Array.from(out);
  }

  /** Decode one image stream to a canvas, or null when we leave it alone. */
  async function decodeImage(L, ctx, stream, fflate) {
    const d = stream.dict;
    if (ctx.lookup(d.get(N(L, 'ImageMask'))) === L.PDFBool.True) return null;
    if (d.get(N(L, 'Decode')) || d.get(N(L, 'Mask'))) return null;
    if (num(L, ctx, d.get(N(L, 'BitsPerComponent'))) !== 8) return null;
    const comps = components(L, ctx, d.get(N(L, 'ColorSpace')));
    if (!comps) return null;
    const w = num(L, ctx, d.get(N(L, 'Width'))), hh = num(L, ctx, d.get(N(L, 'Height')));
    if (w < 16 || hh < 16) return null;
    const f = filters(L, ctx, d.get(N(L, 'Filter')));
    let bytes = stream.contents || (stream.getContents && stream.getContents());
    if (!bytes) return null;
    if (f[f.length - 1] === 'FlateDecode' && f.every((x) => /^(ASCII85Decode|A85|ASCIIHexDecode|AHx|FlateDecode)$/.test(x))) f.splice(0, f.length - 1);
    else while (f.length > 1 && (f[0] === 'ASCII85Decode' || f[0] === 'A85' || f[0] === 'ASCIIHexDecode' || f[0] === 'AHx')) {
      bytes = /85/.test(f[0]) ? a85(bytes) : ahx(bytes); f.shift();
      if (!bytes) return null;
    }
    if (f.length === 1 && f[0] === 'DCTDecode') {
      const img = await PW.loadImageElement(new Blob([bytes], { type: 'image/jpeg' }));
      const c = PW.createCanvas(img.width, img.height); PW.ctx2d(c).drawImage(img, 0, 0);
      return { canvas: c, kind: 'jpeg' };
    }
    if (f.length === 1 && f[0] === 'FlateDecode') {
      if (w * hh < 40000) return null;                       // small pictures: not worth it
      let raw;
      try { raw = L.decodePDFRawStream(L.PDFRawStream.of(stream.dict, bytes)).decode(); } catch (e) { return null; }
      const parms = ctx.lookup(d.get(N(L, 'DecodeParms')));
      const pred = parms instanceof L.PDFDict ? num(L, ctx, parms.get(N(L, 'Predictor'))) : 0;
      if (pred >= 10) raw = unpredict(raw, w, comps, hh);
      else if (pred > 1) return null;
      if (raw.length < w * hh * comps) return null;
      const c = PW.createCanvas(w, hh), id = PW.newImageData(w, hh), px = id.data;
      for (let i = 0, j = 0; i < w * hh; i++, j += comps) {
        const k = i * 4;
        if (comps === 3) { px[k] = raw[j]; px[k + 1] = raw[j + 1]; px[k + 2] = raw[j + 2]; } else { px[k] = px[k + 1] = px[k + 2] = raw[j]; }
        px[k + 3] = 255;
      }
      PW.putData(id, c);
      return { canvas: c, kind: 'flate' };
    }
    return null;
  }

  /** Re-save pictures. o: { quality 1-100, maxSide px or 0, gray }. Returns { changed, saved } */
  async function shrinkImages(doc, o, onProgress) {
    const L = await PW.pdfKit.lib(), fflate = null, ctx = doc.context;
    const list = [];
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (obj instanceof L.PDFRawStream && ctx.lookup(obj.dict.get(N(L, 'Subtype'))) === N(L, 'Image')) list.push([ref, obj]);
    }
    let changed = 0, saved = 0;
    for (let k = 0; k < list.length; k++) {
      const [ref, stream] = list[k];
      if (onProgress) { onProgress(k / list.length); await PW.nextFrame(); }
      let dec;
      try { dec = await decodeImage(L, ctx, stream, fflate); } catch (e) { dec = null; (doc._why = doc._why || []).push(e && e.message); }
      if (!dec) { (doc._why = doc._why || []).push('skip ' + String(stream.dict.get(N(L, 'Filter')))); continue; }
      let c = dec.canvas;
      const side = Math.max(c.width, c.height), max = +o.maxSide || 0;
      if (max && side > max) {
        const f = max / side, w = Math.max(1, Math.round(c.width * f)), hh = Math.max(1, Math.round(c.height * f));
        let cur = c;
        while (cur.width / 2 >= w * 1.5) cur = PW.cloneCanvas(cur, Math.round(cur.width / 2), Math.round(cur.height / 2));
        c = PW.cloneCanvas(cur, w, hh);
      }
      if (o.gray) {
        const id = PW.getData(c), d = id.data;
        for (let i = 0; i < d.length; i += 4) { const v = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114); d[i] = d[i + 1] = d[i + 2] = v; }
        PW.putData(id, c);
      }
      const blob = await PW.encode(c, 'jpeg', { quality: PW.clamp(+o.quality || 70, 5, 100) / 100 });
      if (!blob) continue;
      const jpg = new Uint8Array(await blob.arrayBuffer()), before = stream.contents.length;
      if (jpg.length >= before * 0.92) { (doc._why = doc._why || []).push('bigger ' + jpg.length + '/' + before); continue; }               // not worth it: keep the original
      const dict = stream.dict.clone(ctx);
      ['Filter', 'DecodeParms', 'Length', 'Decode'].forEach((key) => dict.delete(N(L, key)));
      dict.set(N(L, 'Filter'), N(L, 'DCTDecode'));
      dict.set(N(L, 'Width'), L.PDFNumber.of(c.width));
      dict.set(N(L, 'Height'), L.PDFNumber.of(c.height));
      dict.set(N(L, 'ColorSpace'), N(L, 'DeviceRGB'));
      dict.set(N(L, 'BitsPerComponent'), L.PDFNumber.of(8));
      ctx.assign(ref, L.PDFRawStream.of(dict, jpg));
      changed++; saved += before - jpg.length;
    }
    if (onProgress) onProgress(1);
    return { changed, saved, total: list.length, why: doc._why || [] };
  }

  /* ------------------------------------------------------------------ *
   * Flatten pages to JPEG
   * ------------------------------------------------------------------ */
  async function flatten(bytes, o, onProgress) {
    const K = PW.pdfKit, L = await K.lib(), kit = await K.view();
    const v = await K.openView(bytes);
    const out = await L.PDFDocument.create();
    try {
      for (let i = 1; i <= v.numPages; i++) {
        const page = await v.getPage(i), vp = page.getViewport({ scale: 1 });
        const c = await kit.renderPage(page, { scale: PW.clamp(+o.dpi || 150, 36, 600) / 72, background: '#ffffff', annotations: true });
        if (o.gray) { const id = PW.getData(c), d = id.data; for (let k = 0; k < d.length; k += 4) { const g = Math.round(d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114); d[k] = d[k + 1] = d[k + 2] = g; } PW.putData(id, c); }
        const jpg = new Uint8Array(await (await PW.encode(c, 'jpeg', { quality: PW.clamp(+o.quality || 70, 5, 100) / 100, background: '#ffffff' })).arrayBuffer());
        const img = await out.embedJpg(jpg), p = out.addPage([vp.width, vp.height]);
        p.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
        if (onProgress) { onProgress(i / v.numPages); await PW.nextFrame(); }
      }
    } finally { v.destroy(); }
    if (!o.strip) { const src = await K.load(bytes); K.copyInfo(src, out); }
    return out;
  }

  /** Compress. o: { level: 'tidy'|'images'|'flatten', quality, maxSide, dpi, gray, strip }. Returns { blob, note } */
  async function compress(bytes, o, onProgress) {
    const K = PW.pdfKit, L = await K.lib();
    if (o.level === 'flatten') {
      const doc = await flatten(bytes, o, onProgress);
      return { blob: await K.save(doc), note: 'pages turned into pictures' };
    }
    const doc = await K.load(bytes);
    let info = null;
    if (o.level === 'images') info = await shrinkImages(doc, o, onProgress);
    if (o.strip) stripDetails(doc, L);
    doc.getPages().forEach((p) => p.node.delete(N(L, 'Thumb')));
    const removed = prune(doc, L);
    const blob = await K.save(doc, { objectStreams: true });
    const bits = [];
    if (info) bits.push(K.plural(info.changed, 'picture') + ' made smaller');
    if (removed) bits.push(K.plural(removed, 'unused part') + ' removed');
    return { blob, note: bits.join(', '), info, removed };
  }

  function spec(K) {
    return {
      id: 'pdf-compress', title: 'Drop a PDF to make it smaller', icon: 'file-down',
      hint: 'Pick how hard to squeeze. You see the size before and after.',
      grid: { select: false },
      showSaving: true,
      defaults: { level: 'images', quality: 70, maxSide: 2000, dpi: 150, gray: false, strip: true },
      controls: [
        { type: 'section', label: 'Level' },
        { type: 'chips', key: 'level', grid: true, options: [
          { label: 'Tidy (no quality loss)', value: 'tidy', icon: 'sparkles' },
          { label: 'Shrink pictures', value: 'images', icon: 'image' },
          { label: 'Flatten to images', value: 'flatten', icon: 'layers' }] },
        { type: 'note', text: (s) => (s.level === 'tidy' ? 'Removes unused parts and repacks the file. The pages look exactly the same.' :
          s.level === 'images' ? 'Saves photos again at a lower quality and scales down very large ones. Text stays sharp and selectable.' :
            'Turns every page into one picture. Best for scans. Text can no longer be selected or searched.') },
        { type: 'slider', key: 'quality', label: 'Picture quality', min: 20, max: 95, unit: '%', reset: 70, when: (s) => s.level !== 'tidy' },
        { type: 'select', key: 'maxSide', label: 'Largest picture size', when: (s) => s.level === 'images', options: [[0, 'Keep the size'], [3000, '3000 px (print)'], [2000, '2000 px (good)'], [1400, '1400 px (screen)'], [1000, '1000 px (small)']] },
        { type: 'chips', key: 'dpi', label: 'Page resolution', when: (s) => s.level === 'flatten', options: [72, 100, 150, 200, 300].map((v) => ({ label: v + ' dpi', value: v })) },
        { type: 'toggle', key: 'gray', label: 'Black and white pictures', when: (s) => s.level !== 'tidy' },
        { type: 'section', label: 'Details' },
        { type: 'toggle', key: 'strip', label: 'Remove title, author and other details', hint: 'Also removes hidden editing data some apps leave behind.' },
      ],
      gridTitle: (c) => 'Pages · ' + c.numPages,
      summary: (c) => 'Now ' + PW.formatBytes(c.src.size) + '.',
      actions: [{
        label: () => 'Compress and download', icon: 'download', primary: true,
        async run(c) {
          const r = await compress(c.src.bytes, c.o, (p) => c.progress.set(p, (c.o.level === 'flatten' ? 'Drawing pages ' : 'Shrinking pictures ') + Math.round(p * 100) + '%'));
          const pct = Math.round((1 - r.blob.size / c.src.size) * 100);
          const note = pct > 0 ? pct + '% smaller than ' + PW.formatBytes(c.src.size) : 'this PDF was already compact, the original is ' + PW.formatBytes(c.src.size);
          return { blob: r.blob, name: K.fileName(c.src.base, '-compressed'), note: note + (r.note ? '. ' + r.note[0].toUpperCase() + r.note.slice(1) : '') };
        },
      }],
    };
  }

  PW.define('pdf-compress', {
    testFiles: ['scan.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    compress, prune, unpredict, a85,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const scan = new Uint8Array(await t.files['scan.pdf'].arrayBuffer());
      const pages = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());

      // shrink pictures: the scan has three large high-quality JPEGs
      const a = await compress(scan, { level: 'images', quality: 60, maxSide: 1000, strip: true });
      const ra = await K.inspect(a.blob);
      out.push({ name: 'shrink pictures: much smaller, still three pages', ok: ra.count === 3 && a.blob.size < scan.length * 0.5 && a.info.changed === 3, info: PW.formatBytes(scan.length) + ' -> ' + PW.formatBytes(a.blob.size) + ', ' + a.note });
      const v = await K.openView(ra.bytes), c = await K.thumb(v, 1, 400); v.destroy();
      const st = t.stats(c);
      out.push({ name: 'shrunk pages still show their photo', ok: st.mean > 40 && st.mean < 230, info: 'mean ' + st.mean.toFixed(1) });
      out.push({ name: 'details removed when asked', ok: !ra.doc.getTitle(), info: String(ra.doc.getTitle()) });

      // text pages keep their text
      const b = await compress(pages, { level: 'images', quality: 70, maxSide: 2000, strip: false });
      const rb = await K.inspect(b.blob);
      out.push({ name: 'text stays text, details kept when asked, photo page smaller', ok: rb.count === 10 && /Marker P02/.test(rb.texts[1]) && rb.doc.getTitle() === 'Ten page test' && b.blob.size < pages.length, info: PW.formatBytes(pages.length) + ' -> ' + PW.formatBytes(b.blob.size) });

      // tidy: unused objects go, pages stay
      const doc = await L.PDFDocument.load(pages);
      for (let i = 0; i < 5; i++) doc.context.register(doc.context.flateStream(new Uint8Array(50000).fill(i)));
      const bloated = await doc.save({ useObjectStreams: false });
      const tidy = await compress(bloated, { level: 'tidy', strip: false });
      const rt = await K.inspect(tidy.blob);
      out.push({ name: 'tidy removes unused parts and keeps every page', ok: tidy.removed >= 5 && rt.count === 10 && tidy.blob.size < bloated.length && /Marker P10/.test(rt.texts[9]), info: tidy.removed + ' removed, ' + PW.formatBytes(bloated.length) + ' -> ' + PW.formatBytes(tidy.blob.size) });

      // lossless pictures (Flate + PNG predictor) are turned into JPEG
      const fd = await L.PDFDocument.create();
      const big = PW.sampleImage(900, 700, 0).canvas;
      const png = new Uint8Array(await (await PW.encode(big, 'png')).arrayBuffer());
      const img = await fd.embedPng(png);
      fd.addPage([600, 500]).drawImage(img, { x: 0, y: 0, width: 600, height: 500 });
      const flateBytes = await fd.save();
      const fl = await compress(flateBytes, { level: 'images', quality: 70, maxSide: 0 });
      const vf = await K.openView(await K.bytesOf(fl.blob)), cf = await K.thumb(vf, 1, 300); vf.destroy();
      const vo = await K.openView(flateBytes), co = await K.thumb(vo, 1, 300); vo.destroy();
      out.push({ name: 'lossless pictures become smaller JPEGs that look the same', ok: fl.info.changed === 1 && fl.blob.size < flateBytes.length * 0.7 && t.diff(cf, co) < 0.04, info: PW.formatBytes(flateBytes.length) + ' -> ' + PW.formatBytes(fl.blob.size) + ', diff ' + t.diff(cf, co).toFixed(3) + ' ' + fl.info.why.join(';') });
      const pr = unpredict(Uint8Array.from([2, 1, 2, 3, 2, 1, 1, 1]), 1, 3, 2);
      const a8 = new TextDecoder().decode(a85(new TextEncoder().encode('87cURD]i,"Ebo80~>')));
      out.push({ name: 'ASCII85 text decodes', ok: a8 === 'Hello World!', info: a8 });
      out.push({ name: 'PNG row filters are undone', ok: pr.join() === '1,2,3,2,3,4', info: pr.join() });

      // flatten
      const fz = await compress(pages, { level: 'flatten', dpi: 72, quality: 60, strip: true });
      const rf = await K.inspect(fz.blob);
      out.push({ name: 'flatten: same page count and page sizes, no text left', ok: rf.count === 10 && rf.texts.every((s) => !s) && Math.abs(rf.frames[9].vw - 792) < 1 && Math.abs(rf.frames[3].vw - 595.3) < 1, info: rf.frames[9].vw.toFixed(1) + ' ' + rf.frames[3].vw.toFixed(1) });

      // the real UI
      const m = await K.mountForTest(t, this, [t.files['scan.pdf']]);
      m.api.set('level', 'images'); m.api.set('quality', 50); m.api.set('maxSide', 1400);
      const dl = await m.run(0);
      const res = m.host.querySelector('.pk-result:last-child').textContent;
      out.push({ name: 'UI: download is smaller and says how much', ok: !!dl[0] && dl[0].name === 'scan-compressed.pdf' && dl[0].blob.size < scan.length / 2 && /% smaller/.test(res), info: res });
      m.done();
      return out;
    },
  });
})(window.PW);
