/* Metadata Viewer: read EXIF, GPS, IPTC, XMP, ICC, PNG text and the embedded thumbnail.
 * A plain summary first, then every tag grouped by section with search, plus JSON and CSV export. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ------------------------------------------------------------------ *
   * Byte helpers (kept local so this file stands alone)
   * ------------------------------------------------------------------ */
  const has = (u8, off, str) => { if (off + str.length > u8.length) return false; for (let i = 0; i < str.length; i++) if (u8[off + i] !== str.charCodeAt(i)) return false; return true; };
  const ascii = (u8, s, e) => { let t = ''; for (let i = s; i < e && i < u8.length; i++) t += String.fromCharCode(u8[i]); return t; };
  const strU8 = (s) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const be32 = (u8, o) => ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0;
  const le32 = (u8, o) => (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0;
  function concat(parts) { let n = 0; parts.forEach((p) => { n += p.length; }); const o = new Uint8Array(n); let k = 0; parts.forEach((p) => { o.set(p, k); k += p.length; }); return o; }
  function indexOf(u8, pat, from) {
    outer: for (let i = from || 0; i <= u8.length - pat.length; i++) { for (let j = 0; j < pat.length; j++) if (u8[i + j] !== pat[j]) continue outer; return i; }
    return -1;
  }
  const utf8 = (u8) => { try { return new TextDecoder('utf-8').decode(u8); } catch (e) { return ascii(u8, 0, u8.length); } };

  function detect(u8) {
    if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'jpeg';
    if (u8[0] === 0x89 && has(u8, 1, 'PNG')) return 'png';
    if (has(u8, 0, 'RIFF') && has(u8, 8, 'WEBP')) return 'webp';
    if (has(u8, 0, 'GIF8')) return 'gif';
    if (has(u8, 0, 'II*\0') || has(u8, 0, 'MM\0*')) return 'tiff';
    if (has(u8, 4, 'ftyp')) { const b = ascii(u8, 8, 12); return /avi[fs]/.test(b) ? 'avif' : 'heic'; }
    if (has(u8, 0, 'BM')) return 'bmp';
    return null;
  }
  const FORMAT_NAME = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', gif: 'GIF', tiff: 'TIFF', avif: 'AVIF', heic: 'HEIC', bmp: 'BMP' };

  /** WebP and GIF are not read by exifr directly: wrap their EXIF / XMP / ICC in a tiny JPEG it can read. */
  function jpegWrap(parts) {
    const segs = [new Uint8Array([0xff, 0xd8])];
    const add = (m, head, data) => {
      const room = 65533 - head.length - (m === 0xe2 ? 2 : 0), count = Math.max(1, Math.ceil(data.length / room));
      for (let n = 0; n < count; n++) {
        const piece = data.subarray(n * room, (n + 1) * room);
        const extra = m === 0xe2 ? new Uint8Array([n + 1, count]) : new Uint8Array(0);
        const s = new Uint8Array(4 + head.length + extra.length + piece.length);
        s[0] = 0xff; s[1] = m; s[2] = (s.length - 2) >> 8; s[3] = (s.length - 2) & 255;
        s.set(head, 4); s.set(extra, 4 + head.length); s.set(piece, 4 + head.length + extra.length);
        segs.push(s);
        if (m !== 0xe2) break;
      }
    };
    if (parts.exif) add(0xe1, has(parts.exif, 0, 'Exif') ? new Uint8Array(0) : strU8('Exif\0\0'), parts.exif.subarray(0, 65000));
    if (parts.xmp) add(0xe1, strU8('http://ns.adobe.com/xap/1.0/\0'), parts.xmp.subarray(0, 65000));
    if (parts.icc) add(0xe2, strU8('ICC_PROFILE\0'), parts.icc);
    segs.push(new Uint8Array([0xff, 0xd9]));
    return concat(segs);
  }
  function exifrInput(u8, fmt) {
    if (fmt === 'webp') {
      const parts = {}; let p = 12; const end = Math.min(u8.length, 8 + le32(u8, 4));
      while (p + 8 <= end) {
        const t = ascii(u8, p, p + 4), len = le32(u8, p + 4), d = u8.subarray(p + 8, Math.min(end, p + 8 + len));
        if (t === 'EXIF') parts.exif = d; else if (t === 'XMP ') parts.xmp = d; else if (t === 'ICCP') parts.icc = d;
        p += 8 + len + (len & 1);
      }
      return parts.exif || parts.xmp || parts.icc ? jpegWrap(parts) : null;
    }
    if (fmt === 'gif') {
      const i = indexOf(u8, strU8('XMP DataXMP'));
      if (i < 0) return null;
      const e = indexOf(u8, strU8('<?xpacket end'), i);
      if (e < 0) return null;
      return jpegWrap({ xmp: u8.subarray(i + 11, u8.indexOf(0x3e, e) + 1) });
    }
    if (fmt === 'bmp') return null;
    return u8;
  }

  /** PNG text chunks (tEXt, zTXt, iTXt) and tIME, read directly. */
  async function pngText(u8) {
    const out = {}; let p = 8, fflate = null;
    const inflate = async (d) => { try { fflate = fflate || await PW.lib('fflate'); return fflate.unzlibSync(d); } catch (e) { return null; } };
    while (p + 12 <= u8.length) {
      const len = be32(u8, p), type = ascii(u8, p + 4, p + 8), d = u8.subarray(p + 8, p + 8 + len);
      if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
        let z = d.indexOf(0); if (z < 0) z = d.length;
        const key = ascii(d, 0, z);
        let val = '';
        if (type === 'tEXt') val = ascii(d, z + 1, d.length);
        else if (type === 'zTXt') { const r = await inflate(d.subarray(z + 2)); val = r ? ascii(r, 0, r.length) : '(compressed)'; }
        else {
          const comp = d[z + 1]; let q = z + 3;
          const lang = d.indexOf(0, q); q = lang < 0 ? d.length : lang + 1;
          const tk = d.indexOf(0, q); q = tk < 0 ? d.length : tk + 1;
          const body = d.subarray(q);
          if (comp) { const r = await inflate(body); val = r ? utf8(r) : '(compressed)'; } else val = utf8(body);
        }
        if (key !== 'XML:com.adobe.xmp') out[key in out ? key + ' (' + type + ')' : key] = val;
      } else if (type === 'tIME' && len >= 7) {
        const y = (d[0] << 8) | d[1], pad = (n) => String(n).padStart(2, '0');
        out['Last modified (tIME)'] = y + '-' + pad(d[2]) + '-' + pad(d[3]) + ' ' + pad(d[4]) + ':' + pad(d[5]) + ':' + pad(d[6]) + ' UTC';
      }
      if (type === 'IEND') break;
      p += 12 + len;
    }
    return out;
  }
  function gifComments(u8) {
    const out = {}; let p = 13, n = 0;
    if (u8[10] & 0x80) p += 3 * (1 << ((u8[10] & 7) + 1));
    const skip = (q) => { while (q < u8.length && u8[q] !== 0) q += u8[q] + 1; return q + 1; };
    while (p < u8.length && u8[p] !== 0x3b) {
      if (u8[p] === 0x2c) { let q = p + 10; const pk = u8[p + 9]; if (pk & 0x80) q += 3 * (1 << ((pk & 7) + 1)); p = skip(q + 1); continue; }
      if (u8[p] !== 0x21) break;
      const label = u8[p + 1], end = skip(p + 2);
      if (label === 0xfe) { let s = '', q = p + 2; while (q < u8.length && u8[q]) { s += ascii(u8, q + 1, q + 1 + u8[q]); q += u8[q] + 1; } out['Comment' + (n++ ? ' ' + n : '')] = s; }
      else if (label === 0xff) { const id = ascii(u8, p + 3, p + 14); if (!/^(NETSCAPE2\.0|ANIMEXTS1\.0|XMP DataXMP)$/.test(id)) out['Application block ' + id.replace(/[^\x20-\x7e]/g, '')] = (end - p) + ' bytes'; }
      p = end;
    }
    return out;
  }
  /** Content credentials (C2PA): presence, size and the claim generator if it can be found. */
  function contentCredentials(u8, fmt) {
    const at = indexOf(u8, strU8('jumb'));
    const png = fmt === 'png' ? indexOf(u8, strU8('caBX')) : -1;
    if (at < 0 && png < 0) return null;
    const out = { Present: 'Yes, a C2PA manifest is embedded' };
    const from = Math.max(0, Math.min(at < 0 ? png : at, png < 0 ? at : png) - 64);
    const region = u8.subarray(from, from + 400000);
    // Read a CBOR text string that follows a key (tiny subset: short and 1-byte lengths).
    const cborText = (q) => { const b = region[q]; let len = -1; if (b >= 0x60 && b < 0x78) { len = b - 0x60; q += 1; } else if (b === 0x78) { len = region[q + 1]; q += 2; } return len > 0 ? utf8(region.subarray(q, q + len)) : null; };
    const nameAfter = (key) => {
      const k = indexOf(region, strU8(key)); if (k < 0) return null;
      const n = indexOf(region, strU8('name'), k + key.length);
      return n >= 0 && n - k < key.length + 24 ? cborText(n + 4) : cborText(k + key.length);
    };
    const gen = nameAfter('claim_generator_info') || nameAfter('claim_generator');
    if (gen) out['Claim generator'] = gen;
    const agent = nameAfter('softwareAgent');
    if (agent) out['Software agent'] = agent;
    const text = ascii(region, 0, region.length);
    const acts = Array.from(new Set((text.match(/c2pa\.(created|opened|edited|placed|cropped|resized|filtered|color_adjustments|drawing|converted|published|transcoded|repackaged|removed|orientation|unknown)/g) || [])));
    if (acts.length) out.Actions = acts.join(', ');
    const src = text.match(/digitalsourcetype\/([A-Za-z]+)/);
    if (src) out['Digital source type'] = src[1];
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Formatting
   * ------------------------------------------------------------------ */
  const pad2 = (n) => String(n).padStart(2, '0');
  function fmtDate(d) {
    if (!(d instanceof Date) || isNaN(d)) return String(d);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }
  function fmtNum(n) {
    if (!isFinite(n)) return String(n);
    if (Number.isInteger(n)) return String(n);
    return String(+n.toPrecision(8));
  }
  function fmtValue(v) {
    if (v == null) return '';
    if (v instanceof Date) return fmtDate(v);
    if (typeof v === 'number') return fmtNum(v);
    if (typeof v === 'string') return v.replace(/\0+$/g, '').replace(/\0/g, ' ');
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (v instanceof Uint8Array || v instanceof ArrayBuffer || (v && v.buffer instanceof ArrayBuffer && typeof v.length === 'number' && !Array.isArray(v))) {
      const u = v instanceof ArrayBuffer ? new Uint8Array(v) : v;
      if (u.length <= 16) return Array.from(u, (b) => b.toString(16).padStart(2, '0')).join(' ');
      return '(' + u.length + ' bytes of binary data)';
    }
    if (Array.isArray(v)) return v.map(fmtValue).join(', ');
    if (typeof v === 'object') { try { return JSON.stringify(v, (k, x) => (x instanceof Date ? fmtDate(x) : x)); } catch (e) { return String(v); } }
    return String(v);
  }
  function jsonable(v) {
    if (v instanceof Date) return fmtDate(v);
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) return fmtValue(v);
    if (Array.isArray(v)) return v.map(jsonable);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = jsonable(v[k]); return o; }
    return v;
  }
  function shutter(t) {
    if (!(t > 0)) return null;
    if (t >= 1) return fmtNum(Math.round(t * 10) / 10) + ' s';
    const n = 1 / t;
    if (Math.abs(n - Math.round(n)) < 0.05 || n >= 4) return '1/' + Math.round(n) + ' s';
    return fmtNum(Math.round(t * 100) / 100) + ' s';
  }
  function dms(v, pos, neg) {
    const a = Math.abs(v); let d = Math.floor(a), m = Math.floor((a - d) * 60), s = (a - d - m / 60) * 3600;
    s = Math.round(s * 100) / 100;
    if (s >= 60) { s -= 60; m++; } if (m >= 60) { m -= 60; d++; }
    return d + '° ' + m + '′ ' + fmtNum(s) + '″ ' + (v >= 0 ? pos : neg);
  }
  const SECTION_LABEL = { ifd0: 'Image (IFD0)', exif: 'EXIF', gps: 'GPS', ifd1: 'Thumbnail (IFD1)', interop: 'Interoperability', iptc: 'IPTC', icc: 'ICC colour profile', jfif: 'JFIF', ihdr: 'PNG header', pngtext: 'PNG text', gif: 'GIF', c2pa: 'Content credentials', xmp: 'XMP' };
  const SECTION_ORDER = ['ifd0', 'exif', 'gps', 'iptc', 'xmp', 'pngtext', 'gif', 'c2pa', 'icc', 'ifd1', 'interop', 'jfif', 'ihdr'];
  const IHDR_BASE = new Set(['ImageWidth', 'ImageHeight', 'BitDepth', 'ColorType', 'Compression', 'Filter', 'Interlace']);
  const PARSE = { tiff: true, ifd0: true, ifd1: true, exif: true, gps: true, interop: true, makerNote: false, userComment: true, xmp: true, icc: true, iptc: true, jfif: true, ihdr: true, mergeOutput: false, multiSegment: true, silentErrors: true, translateKeys: true, translateValues: true, reviveValues: true };

  /* ------------------------------------------------------------------ *
   * Analysis
   * ------------------------------------------------------------------ */
  async function analyze(file) {
    const u8 = new Uint8Array(await PW.readFileAs(file, 'buffer'));
    const fmt = detect(u8);
    const exifr = await PW.lib('exifr');
    const input = exifrInput(u8, fmt);
    let raw = {}, thumb = null;
    if (input) {
      try { raw = (await exifr.parse(input, PARSE)) || {}; } catch (e) { raw = {}; }
      try { thumb = await exifr.thumbnail(input); } catch (e) { thumb = null; }
    }
    const sections = {};
    for (const k of Object.keys(raw)) {
      const v = raw[k]; if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const o = {};
      for (const tag of Object.keys(v)) {
        if (k === 'ihdr' && !IHDR_BASE.has(tag)) continue; // text keys come from our own PNG reader
        if (k === 'ifd1' && (tag === 'ThumbnailOffset' || tag === 'ThumbnailLength')) { o[tag] = v[tag]; continue; }
        o[tag] = v[tag];
      }
      if (Object.keys(o).length) sections[k] = o;
    }
    if (fmt === 'png') { const t = await pngText(u8); if (Object.keys(t).length) sections.pngtext = t; }
    if (fmt === 'gif') { const g = gifComments(u8); if (Object.keys(g).length) sections.gif = g; }
    const cc = contentCredentials(u8, fmt); if (cc) sections.c2pa = cc;
    let image = null;
    try { image = await PW.readImage(file); } catch (e) { image = null; }
    return { file, u8, fmt, sections, thumb: thumb && thumb.length ? new Uint8Array(thumb) : null, image };
  }

  /** All tags in display order: [{ key, label, tags: [[tag, value]] }] */
  function groups(sections) {
    const keys = Object.keys(sections).sort((a, b) => {
      const ia = SECTION_ORDER.indexOf(a), ib = SECTION_ORDER.indexOf(b);
      return (ia < 0 ? SECTION_ORDER.indexOf('xmp') + 0.5 : ia) - (ib < 0 ? SECTION_ORDER.indexOf('xmp') + 0.5 : ib);
    });
    return keys.map((k) => ({ key: k, label: SECTION_LABEL[k] || 'XMP (' + k + ')', tags: Object.keys(sections[k]).map((t) => [t, sections[k][t]]) }));
  }
  function merged(sections) {
    const all = {};
    ['xmp', 'iptc', 'ifd0', 'exif', 'gps', 'pngtext'].concat(Object.keys(sections)).forEach((k) => {
      const s = sections[k]; if (!s) return;
      for (const t in s) if (!(t in all) || k === 'ifd0' || k === 'exif' || k === 'gps') all[t] = s[t];
    });
    return all;
  }

  /** The summary: [{ group, items: [[label, value, extra?]] }] */
  function summarize(info) {
    const s = info.sections, a = merged(s), out = [];
    const add = (group, label, value, extra) => {
      if (value == null || value === '' || (typeof value === 'number' && !isFinite(value))) return;
      let g = out.find((x) => x.group === group); if (!g) out.push(g = { group, items: [] });
      g.items.push([label, value, extra]);
    };
    // Camera
    const make = a.Make ? String(a.Make).trim() : '', model = a.Model ? String(a.Model).trim() : '';
    add('Camera', 'Make', make || null);
    add('Camera', 'Model', model || null);
    let lens = a.LensModel || a.Lens || null;
    if (!lens && Array.isArray(a.LensInfo) && a.LensInfo.length >= 4) {
      const [f1, f2, n1, n2] = a.LensInfo;
      lens = (f1 === f2 ? fmtNum(f1) : fmtNum(f1) + '-' + fmtNum(f2)) + ' mm' + (n1 ? ' f/' + (n1 === n2 || !n2 ? fmtNum(n1) : fmtNum(n1) + '-' + fmtNum(n2)) : '');
    }
    if (lens && a.LensMake && String(lens).indexOf(a.LensMake) !== 0) lens = a.LensMake + ' ' + lens;
    add('Camera', 'Lens', lens);
    // Exposure
    add('Exposure', 'ISO', a.ISO != null ? fmtValue(a.ISO) : a.ISOSpeedRatings != null ? fmtValue(a.ISOSpeedRatings) : a.PhotographicSensitivity);
    add('Exposure', 'Shutter speed', a.ExposureTime ? shutter(a.ExposureTime) : a.ShutterSpeedValue != null ? shutter(Math.pow(2, -a.ShutterSpeedValue)) : null);
    const fnum = a.FNumber || (a.ApertureValue != null ? Math.pow(2, a.ApertureValue / 2) : null);
    add('Exposure', 'Aperture', fnum ? 'f/' + fmtNum(Math.round(fnum * 10) / 10) : null);
    if (a.FocalLength) add('Exposure', 'Focal length', fmtNum(Math.round(a.FocalLength * 10) / 10) + ' mm' + (a.FocalLengthIn35mmFormat ? ' (' + a.FocalLengthIn35mmFormat + ' mm in 35 mm terms)' : ''));
    add('Exposure', 'Flash', a.Flash != null ? fmtValue(a.Flash) : null);
    if (typeof a.ExposureCompensation === 'number') add('Exposure', 'Exposure bias', (a.ExposureCompensation > 0 ? '+' : '') + fmtNum(Math.round(a.ExposureCompensation * 100) / 100) + ' EV');
    add('Exposure', 'Program', a.ExposureProgram != null ? fmtValue(a.ExposureProgram) : null);
    add('Exposure', 'Metering', a.MeteringMode != null ? fmtValue(a.MeteringMode) : null);
    add('Exposure', 'White balance', a.WhiteBalance != null ? fmtValue(a.WhiteBalance) : null);
    // Date
    const taken = a.DateTimeOriginal || a.CreateDate || a.DateTimeDigitized || a.DateCreated;
    if (taken) add('Date', 'Taken', fmtValue(taken) + (a.OffsetTimeOriginal ? ' (UTC' + a.OffsetTimeOriginal + ')' : ''));
    if (a.ModifyDate && fmtValue(a.ModifyDate) !== fmtValue(taken)) add('Date', 'Modified', fmtValue(a.ModifyDate));
    if (!taken && s.pngtext && s.pngtext['Last modified (tIME)']) add('Date', 'Modified', s.pngtext['Last modified (tIME)']);
    // Image
    const W = info.image ? info.image.width : (a.ExifImageWidth || a.ImageWidth), H = info.image ? info.image.height : (a.ExifImageHeight || a.ImageHeight);
    if (W && H) add('Image', 'Dimensions', W + ' × ' + H + ' px', fmtNum(Math.round(W * H / 1e5) / 10) + ' MP');
    add('Image', 'Format', FORMAT_NAME[info.fmt] || (info.file.type || 'Unknown'));
    if (a.Orientation != null) add('Image', 'Orientation', fmtValue(a.Orientation));
    if (s.icc && (s.icc.ProfileDescription || s.icc.ColorSpaceData)) add('Image', 'Colour profile', s.icc.ProfileDescription || s.icc.ColorSpaceData);
    else if (a.ColorSpace != null) add('Image', 'Colour space', fmtValue(a.ColorSpace));
    // Location
    const gps = s.gps || {};
    let lat = gps.latitude, lon = gps.longitude;
    if (typeof lat !== 'number' && typeof a.GPSLatitude === 'string') { lat = parseFloat(a.GPSLatitude); lon = parseFloat(a.GPSLongitude); }
    if (typeof lat === 'number' && typeof lon === 'number' && isFinite(lat) && isFinite(lon)) {
      add('Location', 'Decimal', lat.toFixed(6) + ', ' + lon.toFixed(6));
      add('Location', 'Degrees', dms(lat, 'N', 'S') + ', ' + dms(lon, 'E', 'W'));
      if (typeof gps.GPSAltitude === 'number') {
        const below = gps.GPSAltitudeRef === 1 || /below/i.test(String(gps.GPSAltitudeRef));
        add('Location', 'Altitude', fmtNum(Math.round(gps.GPSAltitude * 10) / 10) + ' m ' + (below ? 'below' : 'above') + ' sea level');
      }
      const la = lat.toFixed(6), lo = lon.toFixed(6);
      add('Location', 'Map', 'https://www.openstreetmap.org/?mlat=' + la + '&mlon=' + lo + '#map=16/' + la + '/' + lo, 'link');
    }
    // Author and software
    const who = a.Artist || a.Byline || a.creator || a.Author || a.OwnerName || a.CameraOwnerName;
    add('Author', 'Name', who ? fmtValue(who) : null);
    const copy = a.Copyright || a.CopyrightNotice || a.rights;
    add('Author', 'Copyright', copy ? fmtValue(copy) : null);
    add('Author', 'Software', a.Software || a.CreatorTool ? fmtValue(a.Software || a.CreatorTool) : null);
    return { groups: out, lat, lon };
  }

  /** Sensitive fields: [{ kind, fields: [names] }] */
  function privacy(info) {
    const found = {};
    const push = (kind, name) => { (found[kind] = found[kind] || []).includes(name) || found[kind].push(name); };
    for (const g of groups(info.sections)) {
      for (const [tag] of g.tags) {
        if (g.key === 'gps') { if (tag !== 'latitude' && tag !== 'longitude') push('GPS location', tag); }
        else if (/serial/i.test(tag)) push('Serial numbers', tag);
        else if (/^(Artist|OwnerName|CameraOwnerName|Byline|BylineTitle|creator|Author|Copyright|CopyrightNotice|rights|Credit|Contact|Writer|Editor)$/i.test(tag)) push('Owner or artist name', tag);
        else if (/^(Software|CreatorTool|ProcessingSoftware|HostComputer|Producer|History.*Agent)$/i.test(tag)) push('Software', tag);
        else if (/^(UserComment|ImageDescription|Caption|Comment|Keywords|description|title|subject|Headline)/i.test(tag)) push('Descriptions and comments', tag);
        else if (/^(DateTimeOriginal|CreateDate|DateTimeDigitized)$/.test(tag)) push('Date and time taken', tag);
      }
    }
    if (info.thumb) push('Embedded thumbnail', 'It can show the photo before cropping or edits');
    if (info.sections.c2pa) push('Content credentials', 'Edit history and the app that made it');
    return Object.keys(found).map((kind) => ({ kind, fields: found[kind] }));
  }

  function csvCell(v) { const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  /* ------------------------------------------------------------------ *
   * UI
   * ------------------------------------------------------------------ */
  PW.addStyle('image-metadata', `
    .md-col { display: grid; gap: 14px; margin-top: 14px; }
    .md-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
    .md-group { background: var(--paper-2); border-radius: 12px; padding: 10px 12px; }
    .md-group h4 { margin: 0 0 6px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); display: flex; align-items: center; gap: 6px; }
    .md-item { display: grid; grid-template-columns: 96px 1fr; gap: 8px; font-size: 13px; padding: 3px 0; }
    .md-item span:first-child { color: var(--muted); }
    .md-item b { font-weight: 550; word-break: break-word; }
    .md-item small { color: var(--muted); font-weight: 400; margin-left: 4px; }
    .md-item a { color: var(--sky-ink, var(--ink)); word-break: break-all; font-weight: 500; }
    .md-empty { margin: 0; color: var(--muted); font-size: 13px; }
    .md-tools { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; flex-wrap: wrap; }
    .md-tools .input { flex: 1; min-width: 160px; }
    .md-count { font-size: 12px; color: var(--muted); }
    .md-scroll { max-height: 560px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; }
    .md-table th.md-sec { background: var(--paper-2); color: var(--ink); font-weight: 650; position: sticky; top: 0; width: auto; }
    .md-table td.md-tag { font-family: var(--font); color: var(--ink-2); width: 38%; }
    .md-privacy ul { margin: 6px 0 0; padding-left: 18px; font-size: 13px; }
    .md-privacy li { margin: 3px 0; }
    .md-privacy li small { color: inherit; opacity: .8; }
    .md-thumb { display: grid; gap: 8px; justify-items: start; }
    .md-thumb canvas { max-width: 100%; border-radius: 8px; border: 1px solid var(--line); }
    .md-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .md-actions .wide { grid-column: 1 / -1; }
  `);

  PW.define('image-metadata', {
    testFiles: ['photo.jpg'],
    mountWait: 800,
    helpers: { shutter, dms, detect },
    mount(root) {
      let info = null, summaryEl, tableHost, searchInp, countEl, fileEl, privEl, thumbEl, actions;
      const view = { query: '' };

      function render() {
        if (!info) return;
        // Summary
        const sum = summarize(info);
        PW.clear(summaryEl).append(h('h3', null, 'Summary'),
          sum.groups.length ? h('div', { class: 'md-groups' }, sum.groups.map((g) => h('div', { class: 'md-group' },
            h('h4', null, g.group),
            g.items.map(([label, value, extra]) => h('div', { class: 'md-item' }, h('span', null, label),
              extra === 'link' ? h('a', { href: value, target: '_blank', rel: 'noopener noreferrer', class: 'md-map' }, value)
                : h('b', null, String(value), extra ? h('small', null, extra) : null))))))
            : h('p', { class: 'md-empty' }, 'No camera, date or location details were found in this file.'));
        // File info
        const f = info.file;
        PW.clear(fileEl).append(h('table', { class: 'kv' },
          [['Name', f.name], ['Type', (f.type || 'unknown') + (info.fmt ? ' (' + FORMAT_NAME[info.fmt] + ')' : '')], ['Size', PW.formatBytes(f.size) + ' (' + f.size.toLocaleString('en-US') + ' bytes)'],
            ['Last modified', f.lastModified ? fmtDate(new Date(f.lastModified)) : 'unknown'],
            ['Dimensions', info.image ? info.image.width + ' × ' + info.image.height + ' px' : 'could not decode']]
            .map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v)))));
        // Privacy
        const pv = privacy(info);
        PW.clear(privEl);
        if (pv.length) {
          privEl.className = 'panel-note warn md-privacy';
          privEl.append(h('b', null, 'Sensitive details found'),
            h('ul', null, pv.map((p) => h('li', null, p.kind + ': ', h('small', null, p.fields.join(', '))))),
            h('a', { href: '#/t/remove-metadata', class: 'btn btn-soft btn-sm', style: { marginTop: '8px' } }, PW.icon('shield-off', 15), 'Remove metadata'));
        } else {
          privEl.className = 'panel-note good md-privacy';
          privEl.append(h('b', null, 'Nothing sensitive found'), h('div', null, 'No GPS, serial numbers, names or software tags in this file.'));
        }
        // Thumbnail
        PW.clear(thumbEl); thumbEl.hidden = !info.thumb;
        if (info.thumb) {
          const blob = new Blob([info.thumb], { type: 'image/jpeg' });
          const holder = h('div');
          PW.loadImageElement(blob).then((img) => { const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height; const ft = PW.fit(w, hh, 240, 240); holder.appendChild(PW.cloneCanvas(img, ft.width, ft.height)); holder.appendChild(h('div', { class: 'tiny mono' }, w + ' × ' + hh + ' · ' + PW.formatBytes(info.thumb.length))); }).catch(() => holder.appendChild(h('p', { class: 'md-empty' }, 'The thumbnail could not be shown.')));
          thumbEl.append(h('div', { class: 'panel-section' }, h('span', null, 'Embedded thumbnail')), holder,
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(blob, PW.baseName(info.file.name) + '-thumbnail.jpg') }, PW.icon('download', 15), 'Save thumbnail'));
        }
        renderTable();
      }

      function renderTable() {
        const q = view.query.trim().toLowerCase();
        const gs = groups(info.sections);
        let total = 0, shown = 0;
        const body = h('tbody');
        gs.forEach((g) => {
          const rows = [];
          g.tags.forEach(([tag, val]) => {
            total++;
            const v = fmtValue(val);
            if (q && !(tag.toLowerCase().includes(q) || v.toLowerCase().includes(q) || g.label.toLowerCase().includes(q))) return;
            shown++;
            rows.push(h('tr', { class: 'md-row' }, h('td', { class: 'md-tag' }, tag), h('td', null, v)));
          });
          if (rows.length) { body.appendChild(h('tr', null, h('th', { class: 'md-sec', colspan: '2' }, g.label + ' · ' + rows.length))); rows.forEach((r) => body.appendChild(r)); }
        });
        PW.clear(tableHost).appendChild(total ? h('table', { class: 'kv md-table' }, body) : h('p', { class: 'md-empty', style: { padding: '12px' } }, 'This file has no metadata tags.'));
        if (total && !shown) tableHost.appendChild(h('p', { class: 'md-empty', style: { padding: '12px' } }, 'No tags match "' + view.query + '".'));
        countEl.textContent = q ? shown + ' of ' + total + ' tags' : total + ' tags';
        return { total, shown };
      }

      function exportObject() {
        const sum = summarize(info);
        const sec = {};
        groups(info.sections).forEach((g) => { sec[g.label] = jsonable(Object.fromEntries(g.tags)); });
        const summary = {};
        sum.groups.forEach((g) => { summary[g.group] = Object.fromEntries(g.items.map(([k, v]) => [k, v])); });
        return {
          file: { name: info.file.name, type: info.file.type, size: info.file.size, lastModified: info.file.lastModified ? new Date(info.file.lastModified).toISOString() : null },
          image: info.image ? { width: info.image.width, height: info.image.height } : null,
          summary, sensitive: privacy(info), metadata: sec,
        };
      }
      function toCSV() {
        const lines = [['Section', 'Tag', 'Value'].join(',')];
        groups(info.sections).forEach((g) => g.tags.forEach(([t, v]) => lines.push([g.label, t, fmtValue(v)].map(csvCell).join(','))));
        return lines.join('\r\n') + '\r\n';
      }
      function toText() {
        const out = [info.file.name, ''];
        summarize(info).groups.forEach((g) => { out.push(g.group); g.items.forEach(([k, v, x]) => out.push('  ' + k + ': ' + v + (x && x !== 'link' ? ' (' + x + ')' : ''))); });
        groups(info.sections).forEach((g) => { out.push('', '[' + g.label + ']'); g.tags.forEach(([t, v]) => out.push(t + ': ' + fmtValue(v))); });
        return out.join('\n');
      }
      const api = {
        exportJSON: () => PW.download(new Blob([JSON.stringify(exportObject(), null, 2)], { type: 'application/json' }), PW.baseName(info.file.name) + '-metadata.json'),
        exportCSV: () => PW.download(new Blob(['﻿' + toCSV()], { type: 'text/csv' }), PW.baseName(info.file.name) + '-metadata.csv'),
        copyAll: () => PW.copyText(toText()),
        search: (q) => { view.query = q || ''; if (searchInp) searchInp.value = view.query; return renderTable(); },
        get info() { return info; }, toCSV, toText, exportObject,
      };

      const sh = PW.shell(root, {
        mode: 'file', accept: 'image/*,.heic,.heif,.tif,.tiff',
        title: 'Drop a photo to read its metadata',
        hint: 'See camera, exposure, GPS, IPTC, XMP and more. The file stays on this device.',
        onReady(s) {
          summaryEl = h('div', { class: 'out-card md-summary' });
          searchInp = h('input', { type: 'search', class: 'input', placeholder: 'Search tags and values', 'aria-label': 'Search tags' });
          searchInp.addEventListener('input', () => { view.query = searchInp.value; renderTable(); });
          countEl = h('span', { class: 'md-count mono' });
          tableHost = h('div', { class: 'md-scroll' });
          s.main.appendChild(h('div', { class: 'md-col' }, summaryEl,
            h('div', { class: 'out-card' }, h('h3', null, 'All tags'), h('div', { class: 'md-tools' }, PW.icon('search', 16), searchInp, countEl), tableHost)));
          fileEl = h('div');
          privEl = h('div', { class: 'panel-note md-privacy' });
          thumbEl = h('div', { class: 'md-thumb', hidden: true });
          s.panelBody.append(h('div', { class: 'panel-section' }, h('span', null, 'File')), fileEl,
            h('div', { class: 'panel-section' }, h('span', null, 'Privacy')), privEl, thumbEl);
          actions = h('div', { class: 'export' },
            h('div', { class: 'export-head' }, h('span', null, 'Export')),
            h('div', { class: 'md-actions' },
              h('button', { type: 'button', class: 'btn btn-primary md-json', onClick: () => info && api.exportJSON() }, PW.icon('file-json', 16), 'JSON'),
              h('button', { type: 'button', class: 'btn btn-soft md-csv', onClick: () => info && api.exportCSV() }, PW.icon('file-spreadsheet', 16), 'CSV'),
              h('button', { type: 'button', class: 'btn btn-soft wide', onClick: () => info && api.copyAll() }, PW.icon('copy', 16), 'Copy all as text')));
          s.footer.appendChild(actions);
        },
        async onLoad(items, s) {
          s.stage.caption('Reading ' + items[0].name + '…');
          try { info = await analyze(items[0]); }
          catch (e) { PW.clear(summaryEl).appendChild(PW.ui.error(e.message || String(e))); return; }
          if (info.image) { s.stage.show(info.image.canvas); s.stage.caption(info.file.name + ' · ' + info.image.width + ' × ' + info.image.height); }
          else s.stage.caption(info.file.name + ' · this browser cannot show a preview of this format');
          view.query = ''; searchInp.value = '';
          render();
        },
        onReset() { info = null; },
      });
      api.load = sh.load;
      return api;
    },

    async selfTest(t) {
      const res = [];
      const ok = (name, cond, info) => res.push({ name, ok: !!cond, info: info || '' });
      ok('shutter speeds read as fractions', this.helpers.shutter(0.004) === '1/250 s' && this.helpers.shutter(2) === '2 s' && this.helpers.shutter(0.3) === '0.3 s', this.helpers.shutter(0.3));
      ok('degrees, minutes and seconds', this.helpers.dms(43.653333333, 'N', 'S') === '43° 39′ 12″ N' && this.helpers.dms(-79.391666667, 'E', 'W') === '79° 23′ 30″ W', this.helpers.dms(43.653333333, 'N', 'S'));

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg']]);
      await t.sleep(50);
      const text = host.textContent;
      ok('summary shows camera, lens and exposure', /Pixelwell Test Cam/.test(text) && /PW-1/.test(text) && /PW 35mm f\/1\.8/.test(text) && /1\/250 s/.test(text) && /f\/2\.8/.test(text) && /ISO200/.test(text.replace(/\s/g, '')) && /35 mm/.test(text), host.querySelector('.md-table').textContent.slice(-300));
      ok('date taken and dimensions', /2026-06-14 17:42:10/.test(text) && /1600 × 1067 px/.test(text));
      ok('GPS in decimal and DMS', /43\.653333, -79\.391667/.test(text) && /43° 39′ 12″ N, 79° 23′ 30″ W/.test(text));
      const a = host.querySelector('a.md-map');
      ok('OpenStreetMap link', a && a.href.indexOf('https://www.openstreetmap.org/?mlat=43.653333&mlon=-79.391667') === 0 && a.textContent === a.getAttribute('href'), a && a.href);
      ok('file info lists name, type and size', /photo\.jpg/.test(text) && /image\/jpeg/.test(text) && /bytes\)/.test(text));
      const priv = host.querySelector('.md-privacy').textContent;
      ok('privacy note lists GPS, artist and software', /GPS location/.test(priv) && /Artist/.test(priv) && /Software/.test(priv), priv);
      const rows = host.querySelectorAll('.md-row').length;
      const s1 = api.search('gps');
      const shownRows = Array.from(host.querySelectorAll('.md-row'));
      ok('search narrows the table', s1.shown > 0 && s1.shown < s1.total && shownRows.length === s1.shown && rows === s1.total, s1.shown + '/' + s1.total);
      api.search('');
      const n0 = t.downloads.length;
      api.exportJSON(); api.exportCSV();
      const json = JSON.parse(await t.downloads[n0].blob.text());
      ok('JSON export holds every section', json.metadata['Image (IFD0)'].Make === 'Pixelwell Test Cam' && json.metadata.GPS && Math.abs(json.metadata.GPS.latitude - 43.6533) < 0.001 && t.downloads[n0].name === 'photo-metadata.json');
      const csv = (await t.downloads[n0 + 1].blob.text()).replace(/^﻿/, '');
      const lines = csv.trim().split(/\r\n/);
      ok('CSV export has a header and one row per tag', lines[0] === 'Section,Tag,Value' && lines.includes('Image (IFD0),Artist,Sample Author') && lines.length === s1.total + 1, lines.length + ' lines');
      ok('copy text includes all sections', /\[GPS\]/.test(api.toText()) && /\[EXIF\]/.test(api.toText()));
      host.remove();
      return res;
    },
  });
})(window.PW);
