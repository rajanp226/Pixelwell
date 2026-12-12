/* Remove Metadata: strip EXIF, GPS, XMP, IPTC, comments and text chunks without re-encoding.
 * JPEG, PNG, WebP and GIF are rewritten segment by segment, so the pixels stay byte-for-byte the same.
 * Other formats are decoded and saved again as PNG (and the tool says so). */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ------------------------------------------------------------------ *
   * Byte helpers
   * ------------------------------------------------------------------ */
  const has = (u8, off, str) => { if (off + str.length > u8.length) return false; for (let i = 0; i < str.length; i++) if (u8[off + i] !== str.charCodeAt(i)) return false; return true; };
  const ascii = (u8, s, e) => { let t = ''; for (let i = s; i < e && i < u8.length; i++) t += String.fromCharCode(u8[i]); return t; };
  const strU8 = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  function concat(parts) {
    let n = 0; parts.forEach((p) => { n += p.length; });
    const out = new Uint8Array(n); let o = 0;
    parts.forEach((p) => { out.set(p, o); o += p.length; });
    return out;
  }
  let CRC_T = null;
  function crc32(u8) {
    if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const be32 = (u8, o) => ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0;
  const le32 = (u8, o) => (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0;
  const putBE32 = (u8, o, v) => { u8[o] = (v >>> 24) & 255; u8[o + 1] = (v >>> 16) & 255; u8[o + 2] = (v >>> 8) & 255; u8[o + 3] = v & 255; };
  const putLE32 = (u8, o, v) => { u8[o] = v & 255; u8[o + 1] = (v >>> 8) & 255; u8[o + 2] = (v >>> 16) & 255; u8[o + 3] = (v >>> 24) & 255; };

  function detect(u8) {
    if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
    if (u8[0] === 0x89 && has(u8, 1, 'PNG\r\n\x1a\n')) return 'png';
    if (has(u8, 0, 'RIFF') && has(u8, 8, 'WEBP')) return 'webp';
    if (has(u8, 0, 'GIF87a') || has(u8, 0, 'GIF89a')) return 'gif';
    return null;
  }
  const FORMAT_NAME = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', gif: 'GIF' };
  const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

  /** Orientation (1..8) from a TIFF block (with or without the "Exif\0\0" prefix), or 0. */
  function tiffOrientation(u8) {
    let o = has(u8, 0, 'Exif\0\0') ? 6 : 0;
    if (o + 8 > u8.length) return 0;
    const le = u8[o] === 0x49;
    if (!le && u8[o] !== 0x4d) return 0;
    const r16 = (i) => (le ? u8[i] | (u8[i + 1] << 8) : (u8[i] << 8) | u8[i + 1]);
    const r32 = (i) => (le ? le32(u8, i) : be32(u8, i));
    const ifd = o + r32(o + 4);
    if (ifd + 2 > u8.length) return 0;
    const n = r16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > u8.length) break;
      if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 0; }
    }
    return 0;
  }
  /** A tiny big-endian TIFF block holding only the orientation tag (26 bytes). */
  function orientationTiff(v) {
    const t = new Uint8Array(26);
    t.set([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);
    return t;
  }

  /* ------------------------------------------------------------------ *
   * JPEG
   * ------------------------------------------------------------------ */
  function jpegSegmentKind(u8, m, s) {
    // s = offset of the segment's payload (after marker and length)
    if (m === 0xe0) return has(u8, s, 'JFIF\0') ? ['keep', 'JFIF header'] : has(u8, s, 'JFXX\0') ? ['drop', 'JFIF thumbnail (APP0)'] : ['drop', 'APP0 data'];
    if (m === 0xe1) {
      if (has(u8, s, 'Exif\0')) return ['exif', 'EXIF (camera, dates, GPS, thumbnail)'];
      if (has(u8, s, 'http://ns.adobe.com/xap/1.0/\0')) return ['drop', 'XMP'];
      if (has(u8, s, 'http://ns.adobe.com/xmp/extension/\0')) return ['drop', 'Extended XMP'];
      return ['drop', 'APP1 data'];
    }
    if (m === 0xe2) {
      if (has(u8, s, 'ICC_PROFILE\0')) return ['icc', 'ICC colour profile'];
      if (has(u8, s, 'MPF\0')) return ['drop', 'Multi-picture index (MPF)'];
      if (has(u8, s, 'FPXR')) return ['drop', 'FlashPix data (APP2)'];
      return ['drop', 'APP2 data'];
    }
    if (m === 0xed) return ['drop', has(u8, s, 'Photoshop 3.0') ? 'IPTC and Photoshop data (APP13)' : 'APP13 data'];
    if (m === 0xee && has(u8, s, 'Adobe')) return ['keep', 'Adobe colour transform (needed to decode)'];
    if (m === 0xeb) return ['drop', 'Content credentials / JUMBF (APP11)'];
    if (m >= 0xe0 && m <= 0xef) return ['drop', 'APP' + (m - 0xe0) + ' data'];
    if (m === 0xfe) return ['drop', 'Comment'];
    return ['keep', null];
  }

  function stripJPEG(u8, o) {
    const out = [u8.subarray(0, 2)], removed = [], kept = [];
    let p = 2, orientation = 0, exifAt = 1, ended = false;
    while (p < u8.length - 1) {
      if (u8[p] !== 0xff) throw new Error('This JPEG looks damaged (no marker at byte ' + p + ').');
      let q = p; while (u8[q + 1] === 0xff && q + 1 < u8.length - 1) q++; // fill bytes
      const m = u8[q + 1];
      if (m === 0xd9) { out.push(u8.subarray(q, q + 2)); p = q + 2; ended = true; break; }
      if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { out.push(u8.subarray(q, q + 2)); p = q + 2; continue; }
      if (q + 4 > u8.length) break;
      const len = (u8[q + 2] << 8) | u8[q + 3];
      const end = Math.min(u8.length, q + 2 + len);
      if (m === 0xda) {
        // Start of scan: copy the header and the entropy-coded data up to the next real marker.
        let e = end;
        while (e < u8.length - 1) {
          if (u8[e] === 0xff) { const n = u8[e + 1]; if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { e += 2; continue; } if (n === 0xff) { e++; continue; } break; }
          e++;
        }
        if (e >= u8.length - 1) e = u8.length;
        out.push(u8.subarray(q, e)); p = e; continue;
      }
      const seg = u8.subarray(q, end);
      const [kind, label] = jpegSegmentKind(u8, m, q + 4);
      if (kind === 'keep') { out.push(seg); if (label) kept.push({ label, bytes: seg.length }); if (m === 0xe0) exifAt = out.length; }
      else if (kind === 'icc') { if (o.keepICC) { out.push(seg); kept.push({ label, bytes: seg.length }); } else removed.push({ label, bytes: seg.length }); }
      else if (kind === 'exif') { const v = tiffOrientation(u8.subarray(q + 4, end)); if (v) orientation = v; removed.push({ label, bytes: seg.length }); }
      else removed.push({ label, bytes: seg.length });
      p = end;
    }
    if (ended && p < u8.length) removed.push({ label: 'Hidden data after the end of the image', bytes: u8.length - p });
    if (o.keepOrientation && orientation) {
      const tiff = orientationTiff(orientation);
      const seg = new Uint8Array(4 + 6 + tiff.length);
      seg[0] = 0xff; seg[1] = 0xe1; seg[2] = (seg.length - 2) >> 8; seg[3] = (seg.length - 2) & 255;
      seg.set(strU8('Exif\0\0'), 4); seg.set(tiff, 10);
      out.splice(exifAt, 0, seg);
      kept.push({ label: 'Orientation (' + orientation + ') in a minimal EXIF block', bytes: seg.length });
    }
    return { bytes: concat(out), removed, kept };
  }

  /* ------------------------------------------------------------------ *
   * PNG
   * ------------------------------------------------------------------ */
  function pngChunk(type, data) {
    const c = new Uint8Array(12 + data.length);
    putBE32(c, 0, data.length); c.set(strU8(type), 4); c.set(data, 8);
    putBE32(c, 8 + data.length, crc32(c.subarray(4, 8 + data.length)));
    return c;
  }
  function stripPNG(u8, o) {
    const out = [u8.subarray(0, 8)], removed = [], kept = [];
    let p = 8, orientation = 0, ended = false, ihdrAt = 1;
    while (p + 12 <= u8.length) {
      const len = be32(u8, p), type = ascii(u8, p + 4, p + 8), end = Math.min(u8.length, p + 12 + len);
      const chunk = u8.subarray(p, end), data = u8.subarray(p + 8, p + 8 + len);
      const kw = () => { let i = 0; while (i < data.length && i < 80 && data[i]) i++; return ascii(data, 0, i); };
      if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
        const k = kw();
        removed.push({ label: (k === 'XML:com.adobe.xmp' ? 'XMP' : 'Text' + (k ? ': ' + k : '')) + (type === 'tEXt' ? '' : ' (' + type + ')'), bytes: chunk.length });
      } else if (type === 'eXIf') { const v = tiffOrientation(data); if (v) orientation = v; removed.push({ label: 'EXIF (eXIf)', bytes: chunk.length }); }
      else if (type === 'tIME') removed.push({ label: 'Last edit time (tIME)', bytes: chunk.length });
      else if (type === 'caBX') removed.push({ label: 'Content credentials (caBX)', bytes: chunk.length });
      else if (type === 'iCCP') { if (o.keepICC) { out.push(chunk); kept.push({ label: 'ICC colour profile (iCCP)', bytes: chunk.length }); } else removed.push({ label: 'ICC colour profile (iCCP)', bytes: chunk.length }); }
      else { out.push(chunk); if (type === 'IHDR') ihdrAt = out.length; }
      p = end;
      if (type === 'IEND') { ended = true; break; }
    }
    if (ended && p < u8.length) removed.push({ label: 'Hidden data after the end of the image', bytes: u8.length - p });
    if (o.keepOrientation && orientation) {
      const c = pngChunk('eXIf', orientationTiff(orientation));
      out.splice(ihdrAt, 0, c);
      kept.push({ label: 'Orientation (' + orientation + ') in a minimal eXIf chunk', bytes: c.length });
    }
    return { bytes: concat(out), removed, kept };
  }

  /* ------------------------------------------------------------------ *
   * WebP (RIFF)
   * ------------------------------------------------------------------ */
  function riffChunk(type, data) {
    const pad = data.length & 1, c = new Uint8Array(8 + data.length + pad);
    c.set(strU8(type), 0); putLE32(c, 4, data.length); c.set(data, 8);
    return c;
  }
  function stripWebP(u8, o) {
    const chunks = [], removed = [], kept = [];
    let p = 12, orientation = 0;
    const riffEnd = Math.min(u8.length, 8 + le32(u8, 4));
    while (p + 8 <= riffEnd) {
      const type = ascii(u8, p, p + 4), len = le32(u8, p + 4), end = Math.min(riffEnd, p + 8 + len + (len & 1));
      const chunk = u8.subarray(p, end), data = u8.subarray(p + 8, Math.min(riffEnd, p + 8 + len));
      if (type === 'EXIF') { const v = tiffOrientation(data); if (v) orientation = v; removed.push({ label: 'EXIF', bytes: chunk.length }); }
      else if (type === 'XMP ') removed.push({ label: 'XMP', bytes: chunk.length });
      else if (type === 'ICCP' && !o.keepICC) removed.push({ label: 'ICC colour profile (ICCP)', bytes: chunk.length });
      else { chunks.push({ type, data: new Uint8Array(chunk) }); if (type === 'ICCP') kept.push({ label: 'ICC colour profile (ICCP)', bytes: chunk.length }); }
      p = end;
    }
    if (riffEnd < u8.length) removed.push({ label: 'Hidden data after the end of the image', bytes: u8.length - riffEnd });
    const vp8x = chunks.find((c) => c.type === 'VP8X');
    if (o.keepOrientation && orientation && vp8x) {
      const c = riffChunk('EXIF', orientationTiff(orientation));
      chunks.push({ type: 'EXIF', data: c });
      kept.push({ label: 'Orientation (' + orientation + ') in a minimal EXIF chunk', bytes: c.length });
    }
    if (vp8x) {
      let f = vp8x.data[8];
      f &= ~(0x08 | 0x04); // EXIF and XMP flags
      if (chunks.some((c) => c.type === 'EXIF')) f |= 0x08;
      if (!chunks.some((c) => c.type === 'ICCP')) f &= ~0x20;
      vp8x.data[8] = f;
    }
    const body = concat(chunks.map((c) => c.data));
    const head = new Uint8Array(12); head.set(strU8('RIFF'), 0); putLE32(head, 4, body.length + 4); head.set(strU8('WEBP'), 8);
    return { bytes: concat([head, body]), removed, kept };
  }

  /* ------------------------------------------------------------------ *
   * GIF (keeps every frame; drops comments and unknown application blocks)
   * ------------------------------------------------------------------ */
  function skipBlocks(u8, q) { while (q < u8.length && u8[q] !== 0) q += u8[q] + 1; return q + 1; }
  function stripGIF(u8, o) {
    const removed = [], kept = [], out = [];
    let p = 13;
    if (u8[10] & 0x80) p += 3 * (1 << ((u8[10] & 7) + 1));
    out.push(u8.subarray(0, p));
    let ended = false;
    while (p < u8.length) {
      const b = u8[p];
      if (b === 0x3b) { out.push(u8.subarray(p, p + 1)); p++; ended = true; break; }
      if (b === 0x2c) {
        let q = p + 10; const pk = u8[p + 9];
        if (pk & 0x80) q += 3 * (1 << ((pk & 7) + 1));
        q = skipBlocks(u8, q + 1);
        out.push(u8.subarray(p, q)); p = q; continue;
      }
      if (b === 0x21) {
        const label = u8[p + 1], q = skipBlocks(u8, p + 2), blk = u8.subarray(p, q);
        if (label === 0xfe) removed.push({ label: 'Comment', bytes: blk.length });
        else if (label === 0xff) {
          const id = ascii(u8, p + 3, p + 3 + Math.min(11, u8[p + 2]));
          if (id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') out.push(blk);
          else if (id === 'ICCRGBG1012') { if (o.keepICC) { out.push(blk); kept.push({ label: 'ICC colour profile', bytes: blk.length }); } else removed.push({ label: 'ICC colour profile', bytes: blk.length }); }
          else removed.push({ label: id === 'XMP DataXMP' ? 'XMP' : /^C2PA/.test(id) ? 'Content credentials (C2PA)' : 'Application data (' + id.replace(/[^\x20-\x7e]/g, '') + ')', bytes: blk.length });
        } else out.push(blk); // graphic control and plain text blocks affect rendering
        p = q; continue;
      }
      throw new Error('This GIF looks damaged (unknown block at byte ' + p + ').');
    }
    if (ended && p < u8.length) removed.push({ label: 'Hidden data after the end of the image', bytes: u8.length - p });
    return { bytes: concat(out), removed, kept };
  }

  /** Strip in place. Returns { format, bytes, removed, kept } or null for formats we do not rewrite. */
  function strip(u8, o) {
    o = Object.assign({ keepICC: true, keepOrientation: true }, o || {});
    const f = detect(u8);
    if (!f) return null;
    const r = f === 'jpeg' ? stripJPEG(u8, o) : f === 'png' ? stripPNG(u8, o) : f === 'webp' ? stripWebP(u8, o) : stripGIF(u8, o);
    r.format = f;
    return r;
  }

  /* ------------------------------------------------------------------ *
   * Reading what is there (exifr), including WebP and GIF via a small JPEG wrapper
   * ------------------------------------------------------------------ */
  function jpegWrap(parts) {
    const segs = [new Uint8Array([0xff, 0xd8])];
    const add = (m, head, data) => {
      for (let o = 0, n = 1; o < data.length || o === 0; n++) {
        const room = 65533 - head.length - (m === 0xe2 ? 2 : 0), piece = data.subarray(o, o + room);
        const extra = m === 0xe2 ? new Uint8Array([n, Math.ceil(data.length / room)]) : new Uint8Array(0);
        const s = new Uint8Array(4 + head.length + extra.length + piece.length);
        s[0] = 0xff; s[1] = m; s[2] = (s.length - 2) >> 8; s[3] = (s.length - 2) & 255;
        s.set(head, 4); s.set(extra, 4 + head.length); s.set(piece, 4 + head.length + extra.length);
        segs.push(s); o += room;
        if (m !== 0xe2) break;
      }
    };
    if (parts.exif) add(0xe1, has(parts.exif, 0, 'Exif') ? new Uint8Array(0) : strU8('Exif\0\0'), parts.exif.subarray(0, 65000));
    if (parts.xmp) add(0xe1, strU8('http://ns.adobe.com/xap/1.0/\0'), parts.xmp.subarray(0, 65000));
    if (parts.icc) add(0xe2, strU8('ICC_PROFILE\0'), parts.icc);
    segs.push(new Uint8Array([0xff, 0xd9]));
    return concat(segs);
  }
  function metaContainer(u8) {
    const f = detect(u8);
    if (f === 'webp') {
      const parts = {}; let p = 12; const end = Math.min(u8.length, 8 + le32(u8, 4));
      while (p + 8 <= end) {
        const t = ascii(u8, p, p + 4), len = le32(u8, p + 4), d = u8.subarray(p + 8, Math.min(end, p + 8 + len));
        if (t === 'EXIF') parts.exif = d; else if (t === 'XMP ') parts.xmp = d; else if (t === 'ICCP') parts.icc = d;
        p += 8 + len + (len & 1);
      }
      return parts.exif || parts.xmp || parts.icc ? jpegWrap(parts) : null;
    }
    if (f === 'gif') {
      // XMP in GIF uses data sub-blocks that are really raw bytes; read them as a run.
      const i = indexOf(u8, strU8('XMP DataXMP'));
      if (i < 0) return null;
      const s = i + 11, e = indexOf(u8, strU8('<?xpacket end'), s);
      if (e < 0) return null;
      const close = u8.indexOf(0x3e, e);
      return jpegWrap({ xmp: u8.subarray(s, close + 1) });
    }
    return u8;
  }
  function indexOf(u8, pat, from) {
    outer: for (let i = from || 0; i <= u8.length - pat.length; i++) { for (let j = 0; j < pat.length; j++) if (u8[i + j] !== pat[j]) continue outer; return i; }
    return -1;
  }
  const PARSE = { tiff: true, ifd0: true, ifd1: true, exif: true, gps: true, interop: true, makerNote: false, userComment: true, xmp: true, icc: true, iptc: true, jfif: true, ihdr: true, mergeOutput: false, multiSegment: true, silentErrors: true };
  const IHDR_BASE = new Set(['ImageWidth', 'ImageHeight', 'BitDepth', 'ColorType', 'Compression', 'Filter', 'Interlace']);
  const SECTION = { ifd0: 'Image', ifd1: 'Thumbnail', exif: 'EXIF', gps: 'GPS', interop: 'Interop', iptc: 'IPTC', icc: 'ICC profile', jfif: 'JFIF', ihdr: 'PNG text', xmp: 'XMP' };
  /** -> { sections: [{ key, label, count }], highlights: [text], raw } */
  async function readMeta(u8) {
    const exifr = await PW.lib('exifr');
    const c = metaContainer(u8);
    let raw = null;
    if (c) { try { raw = await exifr.parse(c, PARSE); } catch (e) { raw = null; } }
    raw = raw || {};
    const sections = [];
    Object.keys(raw).forEach((k) => {
      const v = raw[k]; if (!v || typeof v !== 'object') return;
      let keys = Object.keys(v);
      if (k === 'ihdr') keys = keys.filter((x) => !IHDR_BASE.has(x));
      if (k === 'jfif') return; // density header, not personal
      if (!keys.length) return;
      sections.push({ key: k, label: SECTION[k] || 'XMP (' + k + ')', count: keys.length, keys });
    });
    const all = Object.assign({}, ...Object.values(raw).filter((v) => v && typeof v === 'object'));
    const hi = [];
    const gps = raw.gps;
    if (gps && typeof gps.latitude === 'number') hi.push('GPS ' + gps.latitude.toFixed(4) + ', ' + gps.longitude.toFixed(4));
    else if (gps) hi.push('GPS tags');
    const cam = [all.Make, all.Model].filter(Boolean).join(' ');
    if (cam) hi.push('Camera: ' + cam);
    if (all.DateTimeOriginal || all.CreateDate) hi.push('Date taken');
    ['BodySerialNumber', 'SerialNumber', 'LensSerialNumber', 'InternalSerialNumber'].forEach((k) => { if (all[k]) hi.push('Serial number'); });
    const who = all.Artist || all.Byline || all.OwnerName || all.CameraOwnerName || all.creator || all.Author;
    if (who) hi.push('Name: ' + (Array.isArray(who) ? who.join(', ') : who));
    const sw = all.Software || all.CreatorTool;
    if (sw) hi.push('Software: ' + sw);
    if (indexOf(u8, strU8('jumb')) >= 0 || (detect(u8) === 'png' && indexOf(u8, strU8('caBX')) >= 0)) hi.push('Content credentials (C2PA)');
    return { sections, highlights: Array.from(new Set(hi)), raw };
  }

  /* ------------------------------------------------------------------ *
   * Cleaning one file
   * ------------------------------------------------------------------ */
  async function clean(file, o) {
    const u8 = new Uint8Array(await PW.readFileAs(file, 'buffer'));
    let r = null, note = null;
    try { r = strip(u8, o); }
    catch (e) { note = e.message + ' It was saved again as PNG instead.'; r = null; }
    if (r) return Object.assign(r, { before: u8.length, after: r.bytes.length, mime: MIME[r.format], ext: PW.extOf(file.name) || (r.format === 'jpeg' ? 'jpg' : r.format), reencoded: false, input: u8 });
    // Fallback: decode and save as PNG.
    let src;
    try { src = await PW.readImage(file); }
    catch (e) { throw new Error('This file type cannot be cleaned in place, and this browser cannot open it to save it again.'); }
    const blob = await PW.encode(src.canvas, 'png');
    const bytes = new Uint8Array(await PW.readFileAs(blob, 'buffer'));
    const fmt = (PW.extOf(file.name) || (file.type || '').split('/')[1] || 'this format').toUpperCase();
    return { format: 'png', bytes, before: u8.length, after: bytes.length, mime: 'image/png', ext: 'png', reencoded: true, input: u8,
      removed: [{ label: 'Everything except the pixels (saved again as PNG)', bytes: 0 }], kept: [],
      note: note || fmt + ' files cannot be cleaned in place here, so this one was saved again as PNG. The pixels are the same; the file type changes.' };
  }

  /* ------------------------------------------------------------------ *
   * UI
   * ------------------------------------------------------------------ */
  PW.addStyle('remove-metadata', `
    .rm-list { display: grid; gap: 12px; }
    .rm-card { display: grid; grid-template-columns: 112px 1fr; gap: 14px; align-items: start; }
    .rm-thumb { width: 112px; height: 112px; border-radius: 10px; background: var(--paper-2); display: grid; place-items: center; overflow: hidden; }
    .rm-thumb canvas { max-width: 100%; max-height: 100%; object-fit: contain; }
    .rm-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
    .rm-head h3 { margin: 0; font-size: 14px; word-break: break-all; }
    .rm-head .spacer { flex: 1; }
    .rm-stats { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13px; color: var(--ink-2); margin-bottom: 8px; }
    .rm-stats b { font-family: var(--mono); font-weight: 600; color: var(--ink); }
    .rm-sub { font-size: 11.5px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 8px 0 4px; }
    .rm-tags { display: flex; flex-wrap: wrap; gap: 5px; }
    .rm-items { margin: 0; padding: 0; list-style: none; font-size: 13px; display: grid; gap: 2px; }
    .rm-items li { display: flex; justify-content: space-between; gap: 10px; }
    .rm-items li span:last-child { font-family: var(--mono); font-size: 12px; color: var(--muted); white-space: nowrap; }
    .rm-total { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px; }
    .rm-busy { font-size: 13px; color: var(--muted); }
    @media (max-width: 560px) { .rm-card { grid-template-columns: 1fr; } }
  `);

  const DEFAULTS = { keepICC: true, keepOrientation: true, suffix: true };

  PW.define('remove-metadata', {
    testFiles: ['photo.jpg', 'logo.png'],
    mountWait: 900,
    strip, clean, readMeta, detect, tiffOrientation, pngChunk, crc32,
    mount(root) {
      const opts = Object.assign({}, DEFAULTS, PW.store.get('opts:remove-metadata', {}));
      const entries = [];
      let list, totals, bar;
      const outName = (e) => PW.baseName(e.file.name) + (opts.suffix ? '-clean' : '') + '.' + e.res.ext;
      const blobOf = (e) => new Blob([e.res.bytes], { type: e.res.mime });

      async function processEntry(e) {
        e.res = null; e.after = null; paintEntry(e);
        try {
          e.res = await clean(e.file, opts);
          if (!e.found) e.found = await readMeta(e.res.input);
          e.after = await readMeta(e.res.bytes);
        } catch (err) { e.error = err.message || String(err); }
        e.thumb = null;
        if (e.res) {
          try { const img = await PW.loadImageElement(blobOf(e)); const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height; const f = PW.fit(w, hh, 224, 224); e.thumb = PW.cloneCanvas(img, f.width, f.height); }
          catch (err) { e.thumb = null; }
        }
        paintEntry(e); paintTotals();
      }

      function itemList(items, empty) {
        if (!items.length) return h('p', { class: 'tiny', style: { margin: 0, color: 'var(--muted)' } }, empty);
        return h('ul', { class: 'rm-items' }, items.map((it) => h('li', null, h('span', null, it.label), h('span', null, it.bytes ? PW.formatBytes(it.bytes) : ''))));
      }
      function paintEntry(e) {
        const card = e.el || (e.el = h('div', { class: 'out-card rm-card' }));
        PW.clear(card);
        const r = e.res;
        if (e.error) { card.append(h('div'), h('div', null, h('div', { class: 'rm-head' }, h('h3', null, e.file.name)), PW.ui.error(e.error))); return; }
        if (!r) { card.append(h('div', { class: 'rm-thumb' }, PW.icon('file-image', 28)), h('div', null, h('div', { class: 'rm-head' }, h('h3', null, e.file.name)), h('p', { class: 'rm-busy' }, 'Cleaning…'))); return; }
        const saved = r.before - r.after;
        const thumb = h('div', { class: 'rm-thumb' }, e.thumb || PW.icon('file-image', 28));
        const leftover = e.after ? e.after.sections : [];
        const verdict = !leftover.length ? h('span', { class: 'tag good' }, PW.icon('shield-check', 13), 'No metadata left')
          : h('span', { class: 'tag' }, 'Left on purpose: ' + leftover.map((s) => s.label + (s.key === 'ifd0' ? ' (' + s.keys.join(', ') + ')' : '')).join(', '));
        const dl = h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(blobOf(e), outName(e)) }, PW.icon('download', 15), 'Download');
        card.append(thumb, h('div', null,
          h('div', { class: 'rm-head' }, h('h3', null, e.file.name), h('span', { class: 'tag' }, r.reencoded ? 'PNG (re-saved)' : FORMAT_NAME[r.format]), h('span', { class: 'spacer' }), dl),
          h('div', { class: 'rm-stats' },
            h('span', null, 'Before ', h('b', null, PW.formatBytes(r.before))),
            h('span', null, 'After ', h('b', null, PW.formatBytes(r.after))),
            h('span', null, saved >= 0 ? 'Removed ' : 'Larger by ', h('b', null, PW.formatBytes(Math.abs(saved))))),
          r.note ? h('p', { class: 'panel-note warn' }, r.note) : null,
          h('div', { class: 'rm-sub' }, 'Found'),
          e.found && (e.found.highlights.length || e.found.sections.length)
            ? h('div', { class: 'rm-tags' },
              e.found.highlights.map((t) => h('span', { class: 'tag warn' }, t)),
              e.found.sections.map((s) => h('span', { class: 'tag' }, s.label + ' · ' + s.count + (s.count === 1 ? ' tag' : ' tags'))))
            : h('p', { class: 'tiny', style: { margin: 0, color: 'var(--muted)' } }, 'No readable EXIF, GPS, IPTC or XMP tags.'),
          h('div', { class: 'rm-sub' }, 'Removed'), itemList(r.removed, 'Nothing to remove. The file was already clean.'),
          r.kept.length ? [h('div', { class: 'rm-sub' }, 'Kept'), itemList(r.kept, '')] : null,
          h('div', { class: 'rm-sub' }, 'Check'), verdict));
      }
      function paintTotals() {
        if (!totals) return;
        const done = entries.filter((e) => e.res);
        const before = done.reduce((a, e) => a + e.res.before, 0), after = done.reduce((a, e) => a + e.res.after, 0);
        const removed = done.reduce((a, e) => a + e.res.removed.length, 0);
        PW.clear(totals).append(
          h('div', { class: 'stat' }, h('span', null, 'Files'), h('b', { class: 'mono' }, done.length + '/' + entries.length)),
          h('div', { class: 'stat good' }, h('span', null, 'Blocks removed'), h('b', { class: 'mono' }, String(removed))),
          h('div', { class: 'stat' }, h('span', null, 'Saved'), h('b', { class: 'mono' }, PW.formatBytes(Math.max(0, before - after)))));
      }
      async function downloadAll() {
        const ready = entries.filter((e) => e.res);
        if (!ready.length) return;
        if (ready.length === 1) { PW.download(blobOf(ready[0]), outName(ready[0])); return; }
        PW.download(await PW.zip(ready.map((e) => ({ name: outName(e), blob: blobOf(e) }))), 'pocketnimbus-clean-images.zip');
      }
      const save = () => PW.store.set('opts:remove-metadata', opts);

      const sh = PW.shell(root, {
        mode: 'file', multiple: true, stage: false, accept: 'image/*',
        title: 'Drop photos to remove their metadata',
        hint: 'JPG, PNG, WebP and GIF are cleaned without re-encoding. Other formats are saved again as PNG.',
        onReady(s) {
          list = h('div', { class: 'rm-list' });
          s.main.appendChild(list);
          const panel = PW.ui.panel([
            { type: 'toggle', key: 'keepICC', label: 'Keep colour profile', hint: 'The ICC profile keeps colours accurate. It holds no personal data.' },
            { type: 'toggle', key: 'keepOrientation', label: 'Keep orientation', hint: 'Keeps only the rotation tag so photos stay upright.' },
            { type: 'toggle', key: 'suffix', label: 'Add "-clean" to file names' },
            { type: 'note', text: 'Removed: EXIF (camera, dates, GPS, thumbnail), XMP, IPTC, comments, text chunks and hidden trailing data. The image data itself is copied unchanged.' },
          ], opts, () => { save(); entries.forEach(processEntry); });
          s.panelBody.appendChild(panel);
          s.panelBody.appendChild(h('button', { type: 'button', class: 'btn btn-soft btn-block', onClick: async () => { const f = await PW.ui.pickFiles({ multiple: true, accept: 'image/*' }); if (f.length) s.load(f); } }, PW.icon('plus', 16), 'Add more files'));
          totals = h('div', { class: 'rm-total' });
          bar = h('div', { class: 'export' }, totals,
            h('button', { type: 'button', class: 'btn btn-primary btn-block rm-all', onClick: async (ev) => { const b = ev.currentTarget; b.disabled = true; try { await downloadAll(); } catch (e) { PW.toast(e.message, 'error'); } b.disabled = false; } },
              PW.icon('folder-down', 18), h('span', null, 'Download all as ZIP')));
          s.footer.appendChild(bar);
        },
        async onLoad(items) {
          const fresh = items.map((file) => ({ file }));
          fresh.forEach((e) => { entries.push(e); paintEntry(e); list.appendChild(e.el); });
          paintTotals();
          for (const e of fresh) await processEntry(e);
        },
        onReset() { entries.length = 0; },
      });
      return { load: sh.load, entries, opts, downloadAll, reprocess: () => Promise.all(entries.map(processEntry)) };
    },

    async selfTest(t) {
      const res = [];
      const ok = (name, cond, info) => res.push({ name, ok: !!cond, info: info || '' });
      const exifr = await PW.lib('exifr');
      const bytesOf = async (f) => new Uint8Array(await PW.readFileAs(f, 'buffer'));
      const pixels = async (u8, type) => { const img = await PW.loadImageElement(new Blob([u8], { type })); const c = PW.cloneCanvas(img); return PW.getData(c).data; };
      const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

      // 1. JPEG with EXIF + GPS, default options (keep orientation)
      const jpg = await bytesOf(t.files['photo.jpg']);
      const r1 = this.strip(jpg, { keepICC: true, keepOrientation: true });
      const m1 = await exifr.parse(r1.bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, mergeOutput: false });
      ok('GPS is gone from the JPEG', !m1 || !m1.gps, JSON.stringify(m1 && m1.gps));
      ok('Make is gone from the JPEG', !m1 || !m1.ifd0 || !m1.ifd0.Make);
      ok('keeping orientation keeps only that tag', m1 && m1.ifd0 && Object.keys(m1.ifd0).join() === 'Orientation' && !m1.exif, JSON.stringify(m1));
      ok('JPEG pixels are identical after stripping', same(await pixels(jpg, 'image/jpeg'), await pixels(r1.bytes, 'image/jpeg')));
      ok('JPEG got smaller', r1.bytes.length < jpg.length, jpg.length + ' -> ' + r1.bytes.length);

      // 2. Orientation off: no EXIF at all
      const r2 = this.strip(jpg, { keepICC: true, keepOrientation: false });
      const m2 = await exifr.parse(r2.bytes, { tiff: true, exif: true, gps: true, mergeOutput: false });
      ok('without orientation no EXIF remains', !m2 || (!m2.ifd0 && !m2.exif && !m2.gps), JSON.stringify(m2));

      // 3. JPEG with XMP, IPTC, ICC and a comment added
      const seg = (m, body) => { const s = new Uint8Array(4 + body.length); s[0] = 0xff; s[1] = m; s[2] = (body.length + 2) >> 8; s[3] = (body.length + 2) & 255; s.set(body, 4); return s; };
      const S = (x) => { const u = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) u[i] = x.charCodeAt(i); return u; };
      const xmp = S('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="Secret Tool"/></rdf:RDF></x:xmpmeta>');
      const iptcData = new Uint8Array([0x1c, 2, 80, 0, 6, 0x53, 0x65, 0x63, 0x72, 0x65, 0x74]);
      const ps = new Uint8Array(14 + 4 + 4 + 4 + iptcData.length + 1); ps.set(S('Photoshop 3.0\0'), 0); ps.set(S('8BIM'), 14); ps.set([4, 4, 0, 0], 18); ps.set([0, 0, 0, iptcData.length], 22); ps.set(iptcData, 26);
      const icc = new Uint8Array(132); icc.set([0, 0, 0, 132], 0); icc.set(S('mntr'), 12); icc.set(S('RGB '), 16); icc.set(S('XYZ '), 20); icc.set(S('acsp'), 36);
      const app2 = new Uint8Array(14 + icc.length); app2.set(S('ICC_PROFILE\0'), 0); app2.set([1, 1], 12); app2.set(icc, 14);
      const rich = new Uint8Array([...jpg.subarray(0, 2), ...seg(0xe1, xmp), ...seg(0xed, ps), ...seg(0xe2, app2), ...seg(0xfe, S('a private note')), ...jpg.subarray(2), ...S('TRAILER')]);
      const r3 = this.strip(rich, { keepICC: true, keepOrientation: false });
      const txt = (u) => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return s; };
      const t3 = txt(r3.bytes);
      ok('XMP, IPTC, comment and trailer removed; ICC kept', !/Secret|xmpmeta|Photoshop|private note|TRAILER/.test(t3) && /ICC_PROFILE/.test(t3), r3.removed.map((x) => x.label).join('; '));
      const r3b = this.strip(rich, { keepICC: false, keepOrientation: false });
      ok('ICC removed when not kept', !/ICC_PROFILE/.test(txt(r3b.bytes)));

      // 4. PNG with text, time and ICC chunks
      const png = await bytesOf(t.files['logo.png']);
      const add = [this.pngChunk('tEXt', S('Author\0Sample Author')), this.pngChunk('tIME', new Uint8Array([7, 234, 6, 14, 17, 42, 10])), this.pngChunk('iCCP', S('sRGB\0\0\x78\x9c\x03\x00\x00\x00\x00\x01')), this.pngChunk('iTXt', S('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>'))];
      const richPng = new Uint8Array([...png.subarray(0, 33), ...add.flatMap((c) => Array.from(c)), ...png.subarray(33)]);
      const r4 = this.strip(richPng, { keepICC: true, keepOrientation: true });
      const t4 = txt(r4.bytes);
      ok('PNG text, time and XMP chunks removed, iCCP kept', !/tEXt|tIME|iTXt|Sample Author/.test(t4) && /iCCP/.test(t4), r4.removed.map((x) => x.label).join('; '));
      ok('PNG pixels are identical', same(await pixels(richPng, 'image/png'), await pixels(r4.bytes, 'image/png')));
      ok('iCCP dropped when not kept', !/iCCP/.test(txt(this.strip(richPng, { keepICC: false }).bytes)));

      // 5. WebP container: EXIF and XMP chunks go, VP8X flags are cleared, RIFF size is right
      const chunk = (type, data) => { const c = new Uint8Array(8 + data.length + (data.length & 1)); c.set(S(type), 0); c[4] = data.length & 255; c[5] = data.length >> 8; c.set(data, 8); return c; };
      const vp8x = new Uint8Array(10); vp8x[0] = 0x20 | 0x08 | 0x04; // ICC, EXIF, XMP
      const exifChunk = (() => { const i = txt(jpg).indexOf('Exif\0\0'); const len = (jpg[i - 2] << 8) | jpg[i - 1]; return jpg.subarray(i + 6, i - 2 + len); })();
      const body = [chunk('VP8X', vp8x), chunk('ICCP', icc), chunk('VP8L', new Uint8Array([0x2f, 0, 0, 0, 0])), chunk('EXIF', exifChunk), chunk('XMP ', S('<x:xmpmeta>secret</x:xmpmeta>'))];
      const riffBody = new Uint8Array(body.reduce((a, c) => a + c.length, 4)); riffBody.set(S('WEBP'), 0); let o5 = 4; body.forEach((c) => { riffBody.set(c, o5); o5 += c.length; });
      const webp = new Uint8Array(8 + riffBody.length); webp.set(S('RIFF'), 0); const L = riffBody.length; webp.set([L & 255, (L >> 8) & 255, (L >> 16) & 255, L >>> 24], 4); webp.set(riffBody, 8);
      const r5 = this.strip(webp, { keepICC: false, keepOrientation: false });
      const t5 = txt(r5.bytes), flags = r5.bytes[20], size5 = r5.bytes[4] | (r5.bytes[5] << 8) | (r5.bytes[6] << 16);
      ok('WebP EXIF, XMP and ICCP chunks removed and flags cleared', !/EXIF|XMP |ICCP|secret/.test(t5) && /VP8L/.test(t5) && flags === 0 && size5 === r5.bytes.length - 8, 'flags ' + flags + ', size ' + size5 + '/' + (r5.bytes.length - 8));
      const r5b = this.strip(webp, { keepICC: true, keepOrientation: true });
      ok('WebP keeps ICC and a minimal orientation EXIF when asked', (r5b.bytes[20] & 0x20) && (r5b.bytes[20] & 0x08) && !(r5b.bytes[20] & 0x04) && this.tiffOrientation(r5b.bytes.subarray(txt(r5b.bytes).indexOf('EXIF') + 8)) === 1);

      // 6. GIF: comment removed, every frame kept
      const gif = await bytesOf(t.files['animation.gif']);
      const richGif = new Uint8Array([...gif.subarray(0, gif.length - 1), 0x21, 0xfe, 5, ...S('hello'), 0, 0x3b]);
      const r6 = this.strip(richGif, {});
      const gifuct = await PW.lib('gifuct');
      const frames = (u) => gifuct.decompressFrames(gifuct.parseGIF(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)), false).length;
      ok('GIF comment removed and all frames kept', !/hello/.test(txt(r6.bytes)) && frames(r6.bytes) === frames(gif) && frames(gif) > 1, frames(gif) + ' frames, removed: ' + r6.removed.map((x) => x.label).join('; '));

      // 7. The UI: load both sample files and download a ZIP
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['logo.png']]);
      await t.sleep(50);
      const n0 = t.downloads.length;
      await api.downloadAll();
      const zipDl = t.downloads[n0];
      const fflate = await PW.lib('fflate');
      const files = zipDl ? fflate.unzipSync(new Uint8Array(await zipDl.blob.arrayBuffer())) : {};
      const names = Object.keys(files).sort().join(',');
      ok('ZIP holds both cleaned files', names === 'logo-clean.png,photo-clean.jpg', names);
      const z = files['photo-clean.jpg'];
      const mz = z ? await exifr.parse(z, { tiff: true, gps: true, mergeOutput: false }) : 'missing';
      ok('ZIP copy of the photo has no GPS or Make', z && (!mz || (!mz.gps && !(mz.ifd0 && mz.ifd0.Make))));
      ok('cards show what was found', /Pixelwell Test Cam/.test(host.textContent) && /No metadata left|Left on purpose/.test(host.textContent));
      host.remove();
      return res;
    },
  });
})(window.PW);
