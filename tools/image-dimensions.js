/* Image Dimensions: width, height, megapixels, aspect ratio, orientation, file size, type and DPI
 * for any number of images at once. Sortable table, summary, copy as CSV / text / JSON, download CSV or JSON.
 * Sizes come from the decoded image (so EXIF rotation is respected); the file header is read too, for the real
 * type, the DPI (EXIF, JFIF, PNG pHYs or BMP) and files the browser cannot draw. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ------------------------------------------------------------------ *
   * Header reading
   * ------------------------------------------------------------------ */
  const u16be = (b, i) => (b[i] << 8) | b[i + 1];
  const u16le = (b, i) => b[i] | (b[i + 1] << 8);
  const u32be = (b, i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  const ascii = (b, i, n) => String.fromCharCode.apply(null, Array.from(b.subarray(i, i + n)));

  /** Real file type from its first bytes. */
  function sniff(b, name, mime) {
    if (b[0] === 0xff && b[1] === 0xd8) return 'JPEG';
    if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'PNG';
    if (ascii(b, 0, 4) === 'GIF8') return 'GIF';
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'WebP';
    if (ascii(b, 0, 2) === 'BM') return 'BMP';
    if (ascii(b, 4, 4) === 'ftyp') { const brand = ascii(b, 8, 4); if (/avi[fs]/.test(brand)) return 'AVIF'; if (/hei[cx]|mif1|heim|heis/.test(brand)) return 'HEIC'; }
    if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ICO';
    if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 42)) return 'TIFF';
    const head = ascii(b, 0, Math.min(b.length, 512)).toLowerCase();
    if (head.includes('<svg') || /svg/.test(mime || '') || /\.svg$/i.test(name || '')) return 'SVG';
    const ext = PW.extOf(name || '').toUpperCase();
    return ext ? (ext === 'JPG' ? 'JPEG' : ext) : (mime || 'Unknown');
  }

  /** Width and height stored in the header (before any EXIF rotation), and density info. */
  function readHeader(b, type) {
    const out = { w: 0, h: 0, dpi: null };
    try {
      if (type === 'PNG') {
        out.w = u32be(b, 16); out.h = u32be(b, 20);
        for (let p = 8; p + 12 <= b.length;) {
          const len = u32be(b, p), t = ascii(b, p + 4, 4);
          if (t === 'pHYs' && b[p + 16] === 1) { out.dpi = { x: u32be(b, p + 8) * 0.0254, y: u32be(b, p + 12) * 0.0254, from: 'PNG pHYs' }; break; }
          if (t === 'IDAT' || t === 'IEND') break;
          p += 12 + len;
        }
      } else if (type === 'JPEG') {
        for (let p = 2; p + 9 < b.length;) {
          if (b[p] !== 0xff) { p++; continue; }
          const m = b[p + 1];
          if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
          const len = u16be(b, p + 2);
          if (m === 0xe0 && ascii(b, p + 4, 5) === 'JFIF\0' && !out.dpi) {
            const unit = b[p + 11], x = u16be(b, p + 12), y = u16be(b, p + 14);
            if (unit === 1) out.dpi = { x, y, from: 'JFIF' };
            else if (unit === 2) out.dpi = { x: x * 2.54, y: y * 2.54, from: 'JFIF' };
          }
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { out.h = u16be(b, p + 5); out.w = u16be(b, p + 7); break; }
          if (m === 0xda) break;
          p += 2 + len;
        }
      } else if (type === 'GIF') { out.w = u16le(b, 6); out.h = u16le(b, 8); }
      else if (type === 'BMP') {
        out.w = Math.abs(u32le(b, 18) | 0); out.h = Math.abs(u32le(b, 22) | 0);
        const ppm = u32le(b, 38); if (ppm > 0) out.dpi = { x: ppm * 0.0254, y: u32le(b, 42) * 0.0254, from: 'BMP header' };
      } else if (type === 'WebP') {
        const chunk = ascii(b, 12, 4);
        if (chunk === 'VP8X') { out.w = 1 + (b[24] | (b[25] << 8) | (b[26] << 16)); out.h = 1 + (b[27] | (b[28] << 8) | (b[29] << 16)); }
        else if (chunk === 'VP8L') { const v = u32le(b, 21); out.w = (v & 0x3fff) + 1; out.h = ((v >> 14) & 0x3fff) + 1; }
        else if (chunk === 'VP8 ') { out.w = u16le(b, 26) & 0x3fff; out.h = u16le(b, 28) & 0x3fff; }
      } else if (type === 'AVIF' || type === 'HEIC') {
        for (let p = 0; p + 20 < Math.min(b.length, 4096); p++) {
          if (b[p] === 0x69 && ascii(b, p, 4) === 'ispe') { out.w = u32be(b, p + 8); out.h = u32be(b, p + 12); break; }
        }
      } else if (type === 'SVG') {
        const txt = new TextDecoder().decode(b.subarray(0, Math.min(b.length, 4096)));
        const tag = (txt.match(/<svg[^>]*>/i) || [''])[0];
        const num = (k) => { const m = tag.match(new RegExp('\\s' + k + '\\s*=\\s*["\']\\s*([\\d.]+)(px)?\\s*["\']', 'i')); return m ? +m[1] : 0; };
        out.w = num('width'); out.h = num('height');
        const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
        if ((!out.w || !out.h) && vb) { const vw = +vb[1], vh = +vb[2]; if (out.w && !out.h) out.h = out.w * vh / vw; else if (out.h && !out.w) out.w = out.h * vw / vh; else { out.w = vw; out.h = vh; } }
        out.w = Math.round(out.w); out.h = Math.round(out.h);
      }
    } catch (e) { /* partial header */ }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Maths
   * ------------------------------------------------------------------ */
  function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }
  const COMMON = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [5, 3], [16, 9], [1.85, 1], [2, 1], [21, 9], [2.39, 1], [3, 1], [4, 1]];
  /** { text: '3:2' or '≈ 3:2' or '20:13', exact: bool, decimal } */
  function aspect(w, hh) {
    if (!w || !hh) return { text: 'n/a', exact: false, decimal: 0 };
    const g = gcd(w, hh), a = w / g, b = hh / g, dec = w / hh;
    const fmt = (x) => String(+x.toFixed(2));
    if (a <= 64 && b <= 64) return { text: a + ':' + b, exact: true, decimal: dec };
    let best = null, bd = Infinity;
    COMMON.forEach(([x, y]) => [[x, y], [y, x]].forEach(([p, q]) => { const d = Math.abs(p / q - dec) / dec; if (d < bd) { bd = d; best = [p, q]; } }));
    if (bd < 0.012) return { text: '≈ ' + fmt(best[0]) + ':' + fmt(best[1]), exact: false, decimal: dec };
    return { text: a + ':' + b, exact: true, decimal: dec };
  }
  function orientation(w, hh) { return w === hh ? 'Square' : w > hh ? 'Landscape' : 'Portrait'; }
  const fmtDpi = (d) => (d ? (Math.abs(d.x - d.y) < 0.5 ? String(Math.round(d.x)) : Math.round(d.x) + ' × ' + Math.round(d.y)) : '');

  /** Analyse one File: everything the table shows. */
  async function analyse(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniff(bytes, file.name, file.type);
    const head = readHeader(bytes, type);
    const r = { name: file.name || 'image', size: file.size != null ? file.size : bytes.length, type, mime: file.type || '', width: 0, height: 0, dpi: head.dpi, rotated: false, thumb: null, error: null };
    // EXIF resolution and rotation
    if (/JPEG|TIFF|HEIC|AVIF|PNG|WebP/.test(type)) {
      try {
        const exifr = await PW.lib('exifr');
        const ex = await exifr.parse(bytes, { translateValues: false, pick: ['XResolution', 'YResolution', 'ResolutionUnit', 'Orientation'] });
        if (ex) {
          if (ex.Orientation >= 5 && ex.Orientation <= 8) r.rotated = true;
          if (ex.XResolution && (!r.dpi || r.dpi.from !== 'JFIF' || ex.ResolutionUnit !== 1)) {
            const unit = ex.ResolutionUnit === 3 ? 2.54 : ex.ResolutionUnit === 1 ? 0 : 1;
            if (unit) r.dpi = { x: ex.XResolution * unit, y: (ex.YResolution || ex.XResolution) * unit, from: 'EXIF' };
          }
        }
      } catch (e) { /* no EXIF */ }
    }
    // Decode for the displayed size and a thumbnail
    let drawable = null;
    try {
      if (type !== 'SVG' && typeof createImageBitmap === 'function') drawable = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) { drawable = null; }
    if (!drawable) { try { drawable = await PW.loadImageElement(file); } catch (e) { drawable = null; } }
    if (drawable) {
      r.width = drawable.naturalWidth || drawable.width || head.w; r.height = drawable.naturalHeight || drawable.height || head.h;
      if (type === 'SVG' && head.w && head.h) { r.width = head.w; r.height = head.h; }
      if (r.width && r.height) {
        const f = PW.fit(r.width, r.height, 96, 96, true);
        try { r.thumb = PW.cloneCanvas(drawable, f.width, f.height); } catch (e) { r.thumb = null; }
      }
      if (drawable.close) drawable.close();
    } else if (head.w && head.h) {
      r.width = r.rotated ? head.h : head.w; r.height = r.rotated ? head.w : head.h;
      r.error = 'This browser cannot show ' + type + ' images. Sizes come from the file header.';
    } else { r.error = 'Not an image this browser can read.'; }
    r.pixels = r.width * r.height;
    r.mp = r.pixels / 1e6;
    r.ratio = aspect(r.width, r.height);
    r.orientation = r.width && r.height ? orientation(r.width, r.height) : '';
    r.dpiText = fmtDpi(r.dpi);
    return r;
  }

  /* ------------------------------------------------------------------ *
   * Exports
   * ------------------------------------------------------------------ */
  const COLS = [
    ['name', 'Name'], ['width', 'Width'], ['height', 'Height'], ['mp', 'Megapixels'], ['ratio', 'Aspect ratio'],
    ['orientation', 'Orientation'], ['size', 'File size'], ['type', 'Type'], ['dpi', 'DPI'],
  ];
  function csv(rows, sep) {
    sep = sep || ',';
    const q = (v) => { const s = String(v == null ? '' : v); return new RegExp('["\\n\\r' + (sep === '\t' ? '\\t' : sep) + ']').test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['name', 'width', 'height', 'megapixels', 'aspect_ratio', 'aspect_decimal', 'orientation', 'file_size_bytes', 'file_size', 'type', 'dpi'];
    const lines = [head.join(sep)].concat(rows.map((r) => [r.name, r.width, r.height, r.mp.toFixed(2), r.ratio.text.replace('≈ ', '~'), r.ratio.decimal.toFixed(4), r.orientation, r.size, PW.formatBytes(r.size), r.type, r.dpiText].map(q).join(sep)));
    return lines.join('\r\n') + '\r\n';
  }
  function textTable(rows) {
    const data = [COLS.map((c) => c[1])].concat(rows.map((r) => [r.name, String(r.width), String(r.height), r.mp.toFixed(2), r.ratio.text + ' (' + r.ratio.decimal.toFixed(3) + ')', r.orientation, PW.formatBytes(r.size), r.type, r.dpiText || '-']));
    const wid = data[0].map((_, i) => Math.max(...data.map((row) => row[i].length)));
    const right = new Set([1, 2, 3, 6]);
    return data.map((row, k) => row.map((c, i) => (right.has(i) && k ? c.padStart(wid[i]) : c.padEnd(wid[i]))).join('  ').trimEnd()).join('\n') + '\n';
  }
  function json(rows) {
    return JSON.stringify(rows.map((r) => ({ name: r.name, width: r.width, height: r.height, megapixels: +r.mp.toFixed(3), aspectRatio: r.ratio.text, aspectDecimal: +r.ratio.decimal.toFixed(4), orientation: r.orientation, fileSize: r.size, type: r.type, dpi: r.dpi ? { x: +r.dpi.x.toFixed(2), y: +r.dpi.y.toFixed(2), from: r.dpi.from } : null })), null, 2);
  }
  function sortRows(rows, key, dir) {
    const m = dir === 'desc' ? -1 : 1;
    const val = (r) => key === 'mp' ? r.pixels : key === 'ratio' ? r.ratio.decimal : key === 'dpi' ? (r.dpi ? r.dpi.x : -1) : key === 'order' ? r.order : r[key];
    return rows.slice().sort((a, b) => {
      const x = val(a), y = val(b);
      if (typeof x === 'string' || typeof y === 'string') return m * String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
      return m * ((x || 0) - (y || 0)) || a.order - b.order;
    });
  }

  const DEFAULTS = { sort: 'order', dir: 'asc', thumbs: true, sep: ',' };

  PW.addStyle('image-dimensions', `
    .dim-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
    .dim-bar h3 { margin: 0 auto 0 0; }
    .dim-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: 12px; }
    .dim-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .dim-table th, .dim-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; vertical-align: middle; }
    .dim-table tbody tr:last-child td { border-bottom: 0; }
    .dim-table thead th { background: var(--paper-2); color: var(--ink-2); font-weight: 600; font-size: 12.5px; position: sticky; top: 0; }
    .dim-table thead th button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
    .dim-table thead th button:hover { color: var(--ink); }
    .dim-table thead th.on { color: var(--ink); }
    .dim-table td.num { font-family: var(--mono); font-size: 12.5px; text-align: right; }
    .dim-table th.num { text-align: right; }
    .dim-table td.name { max-width: 240px; overflow: hidden; text-overflow: ellipsis; font-weight: 550; }
    .dim-table td.mono { font-family: var(--mono); font-size: 12.5px; }
    .dim-table td.thumb { width: 56px; padding: 6px 8px; }
    .dim-table td.thumb canvas { display: block; max-width: 48px; max-height: 48px; border-radius: 5px; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 8px 8px; }
    .dim-table .dim-err { color: var(--ochre-ink); font-size: 12px; white-space: normal; }
    .dim-table .dim-dec { color: var(--muted); font-size: 11.5px; margin-left: 4px; }
    .dim-table tr:hover td { background: var(--surface-2); }
    .dim-table td.dim-copy { cursor: copy; }
    .dim-table.no-thumbs .thumb { display: none; }
    .dim-x { opacity: .5; }
    .dim-table tr:hover .dim-x { opacity: 1; }
    .dim-sum { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
    .dim-sum div { background: var(--paper-2); border-radius: 10px; padding: 8px 10px; display: grid; gap: 2px; }
    .dim-sum span { font-size: 12px; color: var(--muted); }
    .dim-sum b { font-family: var(--mono); font-size: 13px; font-weight: 600; }
    .dim-main.over { outline: 2px dashed var(--ink); outline-offset: 4px; border-radius: var(--r-lg); }
  `);

  PW.define('image-dimensions', {
    testFiles: ['photo.jpg', 'portrait.jpg', 'logo.png'],
    mountWait: 800,
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:image-dimensions', {}));
      const save = PW.debounce(() => PW.store.set('opts:image-dimensions', o), 300);
      let rows = [], order = 0, tableEl, tbody, theadRow, sumEl, countTag, panel, progress;

      const sh = PW.shell(root, {
        mode: 'file', multiple: true, accept: 'image/*,.svg,.avif,.heic,.heif,.tif,.tiff,.ico', stage: false, wide: true,
        title: 'Drop any number of images', icon: 'ruler',
        hint: 'Get width, height, megapixels, aspect ratio, DPI and file size for each one. Sort the list and copy it as CSV.',
        onReady(sh) {
          sh.main.classList.add('dim-main');
          countTag = h('span', { class: 'tag' });
          const add = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('plus', 15), 'Add images');
          add.addEventListener('click', async () => { const f = await PW.ui.pickFiles({ multiple: true, accept: 'image/*,.svg,.avif,.heic,.heif,.tif,.tiff,.ico' }); if (f.length) sh.load(f); });
          const clearBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, PW.icon('trash-2', 15), 'Clear');
          clearBtn.addEventListener('click', () => { rows = []; sh.ws.reset.click(); });
          theadRow = h('tr');
          tbody = h('tbody');
          tableEl = h('table', { class: 'dim-table' + (o.thumbs ? '' : ' no-thumbs') }, h('thead', null, theadRow), tbody);
          progress = PW.ui.progress();
          sh.main.appendChild(h('div', { class: 'out-card' },
            h('div', { class: 'dim-bar' }, h('h3', null, 'Images ', countTag), add, clearBtn),
            progress, h('div', { class: 'dim-scroll' }, tableEl)));
          sumEl = h('div', { class: 'dim-sum' });
          sh.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'Summary'), sumEl));
          // drop more files anywhere on the list
          let depth = 0;
          sh.main.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; sh.main.classList.add('over'); });
          sh.main.addEventListener('dragover', (e) => e.preventDefault());
          sh.main.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; sh.main.classList.remove('over'); } });
          sh.main.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; sh.main.classList.remove('over'); const f = Array.from(e.dataTransfer.files || []); if (f.length) sh.load(f); });

          panel = PW.ui.panel([
            { type: 'section', label: 'List' },
            { type: 'select', key: 'sort', label: 'Sort by', options: [['order', 'Order added']].concat(COLS.map(([k, l]) => [k, l])) },
            { type: 'seg', key: 'dir', options: [['asc', 'Ascending', 'arrow-up'], ['desc', 'Descending', 'arrow-down']] },
            { type: 'toggle', key: 'thumbs', label: 'Show thumbnails' },
            { type: 'section', label: 'Copy or save' },
            { type: 'select', key: 'sep', label: 'CSV separator', options: [[',', 'Comma'], [';', 'Semicolon (Excel in many countries)'], ['\t', 'Tab']] },
            { type: 'row', items: [
              { type: 'button', label: 'Copy CSV', icon: 'clipboard-copy', onClick: () => copy('csv') },
              { type: 'button', label: 'Copy text', icon: 'file-text', onClick: () => copy('text') },
            ] },
            { type: 'button', label: 'Copy JSON', icon: 'braces', onClick: () => copy('json') },
            { type: 'button', label: 'Download CSV', icon: 'file-spreadsheet', style: 'btn-primary', onClick: () => save2('csv') },
            { type: 'button', label: 'Download JSON', icon: 'file-json', onClick: () => save2('json') },
            { type: 'note', text: 'DPI is shown when the file stores it (EXIF, JFIF, PNG or BMP). It does not change the pixel size.' },
          ], o, (k) => { save(); if (k === 'thumbs') tableEl.classList.toggle('no-thumbs', !o.thumbs); paintTable(); });
          sh.panelBody.appendChild(panel);
        },
        async onLoad(items) {
          for (let i = 0; i < items.length; i++) {
            if (items.length > 3) progress.set(i / items.length, 'Reading ' + (i + 1) + ' of ' + items.length);
            try { const r = await analyse(items[i]); r.order = order++; r.id = 'r' + r.order; rows.push(r); }
            catch (e) { PW.toast((items[i].name || 'File') + ': ' + (e.message || 'could not be read'), 'error'); }
            if (i % 6 === 5) { paintTable(); await PW.nextFrame(); }
          }
          if (items.length > 3) { progress.set(1, 'Done'); progress.done(); }
          paintTable();
        },
        onReset() { rows = []; },
      });

      function sorted() { return sortRows(rows, o.sort, o.dir); }

      function paintHead() {
        PW.clear(theadRow);
        theadRow.appendChild(h('th', { class: 'thumb' }, ''));
        COLS.forEach(([k, label]) => {
          const on = o.sort === k;
          const btn = h('button', { type: 'button', title: 'Sort by ' + label.toLowerCase() }, label, on ? PW.icon(o.dir === 'asc' ? 'arrow-up' : 'arrow-down', 13) : null);
          btn.addEventListener('click', () => { if (o.sort === k) o.dir = o.dir === 'asc' ? 'desc' : 'asc'; else { o.sort = k; o.dir = /name|type|orientation/.test(k) ? 'asc' : 'desc'; } panel.refresh(); save(); paintTable(); });
          theadRow.appendChild(h('th', { class: (on ? 'on ' : '') + (/width|height|mp|size|dpi/.test(k) ? 'num' : ''), 'aria-sort': on ? (o.dir === 'asc' ? 'ascending' : 'descending') : 'none' }, btn));
        });
        theadRow.appendChild(h('th', null, ''));
      }
      function paintTable() {
        if (!tbody) return;
        paintHead();
        PW.clear(tbody);
        sorted().forEach((r) => {
          const x = h('button', { type: 'button', class: 'icon-btn dim-x', title: 'Remove from the list' }, PW.icon('x', 15));
          x.addEventListener('click', () => { rows = rows.filter((y) => y !== r); if (!rows.length) sh.ws.reset.click(); else paintTable(); });
          const dimCell = (v) => { const td = h('td', { class: 'num dim-copy', title: 'Click to copy ' + r.width + ' × ' + r.height }, String(v)); td.addEventListener('click', () => PW.copyText(r.width + 'x' + r.height)); return td; };
          tbody.appendChild(h('tr', null,
            h('td', { class: 'thumb' }, r.thumb ? r.thumb : ''),
            h('td', { class: 'name', title: r.name }, r.name, r.error ? h('div', { class: 'dim-err' }, r.error) : null, r.rotated ? h('div', { class: 'dim-err' }, 'Turned upright from EXIF rotation') : null),
            dimCell(r.width), dimCell(r.height),
            h('td', { class: 'num' }, r.mp.toFixed(2)),
            h('td', { class: 'mono' }, r.ratio.text, h('span', { class: 'dim-dec' }, r.ratio.decimal ? r.ratio.decimal.toFixed(3) : '')),
            h('td', null, r.orientation),
            h('td', { class: 'num', title: r.size.toLocaleString() + ' bytes' }, PW.formatBytes(r.size)),
            h('td', null, r.type),
            h('td', { class: 'num', title: r.dpi ? 'From ' + r.dpi.from : 'Not stored in the file' }, r.dpiText || '-'),
            h('td', null, x)));
        });
        countTag.textContent = rows.length + (rows.length === 1 ? ' image' : ' images');
        paintSummary();
      }
      function paintSummary() {
        PW.clear(sumEl);
        const ok = rows.filter((r) => r.pixels);
        if (!ok.length) return;
        const total = rows.reduce((a, r) => a + r.size, 0);
        const big = ok.reduce((a, r) => (r.pixels > a.pixels ? r : a)), small = ok.reduce((a, r) => (r.pixels < a.pixels ? r : a));
        const uniq = new Set(ok.map((r) => r.width + 'x' + r.height)).size;
        const ori = ['Landscape', 'Portrait', 'Square'].map((k) => [k, ok.filter((r) => r.orientation === k).length]).filter((x) => x[1]).map((x) => x[1] + ' ' + x[0].toLowerCase()).join(', ');
        const cell = (label, v) => h('div', null, h('span', null, label), h('b', { title: v }, v));
        sumEl.append(cell('Images', String(rows.length)), cell('Total size', PW.formatBytes(total)),
          cell('Largest', big.width + ' × ' + big.height), cell('Smallest', small.width + ' × ' + small.height),
          cell('Average', (ok.reduce((a, r) => a + r.mp, 0) / ok.length).toFixed(2) + ' MP'),
          cell('Sizes', uniq === 1 ? 'All the same' : uniq + ' different'), cell('Orientation', ori));
      }

      function text(kind) { const list = sorted(); return kind === 'csv' ? csv(list, o.sep) : kind === 'json' ? json(list) : textTable(list); }
      function copy(kind) { if (!rows.length) return; PW.copyText(text(kind)); }
      function save2(kind) {
        if (!rows.length) return;
        const name = 'image-dimensions-' + rows.length + (kind === 'csv' ? '.csv' : '.json');
        const type = kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json';
        PW.download(new Blob([kind === 'csv' ? '\ufeff' + text(kind) : text(kind)], { type }), name);
      }

      return { load: sh.load, opts: o, get rows() { return sorted(); }, text, download: save2, set(k, v) { o[k] = v; if (panel) panel.refresh(); paintTable(); } };
    },

    analyse, aspect, sniff, readHeader, csv, textTable, sortRows,

    async selfTest(t) {
      const PW = t.PW, out = [];
      const a = await analyse(t.files['photo.jpg']), p = await analyse(t.files['portrait.jpg']), l = await analyse(t.files['logo.png']);
      out.push({ name: 'reads size, type and orientation', ok: a.width === 1600 && a.height === 1067 && a.type === 'JPEG' && a.orientation === 'Landscape' && p.width === 900 && p.height === 1350 && p.orientation === 'Portrait' && l.type === 'PNG' && l.orientation === 'Square', info: a.width + 'x' + a.height + ' ' + a.type + ', ' + p.width + 'x' + p.height + ' ' + p.orientation + ', ' + l.type });
      const r1 = aspect(1920, 1080), r2 = aspect(1600, 1067), r3 = aspect(1000, 650), r4 = aspect(900, 1350);
      out.push({ name: 'aspect ratios reduce or round to common ones', ok: r1.text === '16:9' && r2.text === '≈ 3:2' && r3.text === '20:13' && r4.text === '2:3' && Math.abs(r2.decimal - 1.4995) < 0.001, info: [r1.text, r2.text, r3.text, r4.text].join(' ') });
      out.push({ name: 'megapixels and file size', ok: Math.abs(a.mp - 1.7072) < 0.001 && a.size === t.files['photo.jpg'].size, info: a.mp.toFixed(4) + ' MP, ' + a.size + ' bytes' });
      // DPI from a JFIF header (300 dpi) and from a PNG pHYs chunk (11811 px per metre = 300 dpi)
      const jb = new Uint8Array(await (await PW.encode(t.small('photo.jpg', 120).canvas, 'jpeg')).arrayBuffer());
      let ji = -1; for (let i = 2; i < 40; i++) if (jb[i] === 0x4a && jb[i + 1] === 0x46 && jb[i + 2] === 0x49 && jb[i + 3] === 0x46) { ji = i; break; }
      if (ji > 0) { jb[ji + 7] = 1; jb[ji + 8] = 1; jb[ji + 9] = 44; jb[ji + 10] = 1; jb[ji + 11] = 44; }
      const jd = await analyse(new t.window.File([jb], 'dense.jpg', { type: 'image/jpeg' }));
      const pb = new Uint8Array(await (await PW.encode(t.small('logo.png', 64).canvas, 'png')).arrayBuffer());
      const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
      const chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
      dv.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4); dv.setUint32(8, 11811); dv.setUint32(12, 11811); chunk[16] = 1;
      let crc = 0xffffffff; for (let i = 4; i < 17; i++) crc = crcT[(crc ^ chunk[i]) & 255] ^ (crc >>> 8); dv.setUint32(17, (crc ^ 0xffffffff) >>> 0);
      const withPhys = new Uint8Array(pb.length + 21); withPhys.set(pb.subarray(0, 33)); withPhys.set(chunk, 33); withPhys.set(pb.subarray(33), 54);
      const pd = await analyse(new t.window.File([withPhys], 'dense.png', { type: 'image/png' }));
      out.push({ name: 'DPI from JFIF and PNG headers', ok: ji > 0 && jd.dpiText === '300' && pd.dpiText === '300' && pd.width === 64, info: 'jpeg ' + jd.dpiText + ' (' + (jd.dpi && jd.dpi.from) + '), png ' + pd.dpiText });
      // other formats, from their headers and decoded
      const want = { 'sample.webp': ['WebP', 900, 600], 'sample.avif': ['AVIF', 800, 500], 'sample.bmp': ['BMP', 640, 400], 'animation.gif': ['GIF', 0, 0], 'vector.svg': ['SVG', 0, 0] };
      const got = [];
      let fmtOk = true;
      for (const n of Object.keys(want)) {
        const b = new Uint8Array(await t.files[n].arrayBuffer()), ty = sniff(b, n, t.files[n].type), hd = readHeader(b, ty), r = await analyse(t.files[n]);
        got.push(n + ':' + ty + ' ' + hd.w + 'x' + hd.h + ' / ' + r.width + 'x' + r.height);
        if (ty !== want[n][0] || !hd.w || !hd.h || (want[n][1] && (hd.w !== want[n][1] || hd.h !== want[n][2]))) fmtOk = false;
      }
      out.push({ name: 'WebP, AVIF, BMP, GIF and SVG headers', ok: fmtOk, info: got.join('; ') + ' | photo dpi ' + (a.dpiText || '-') });
      // the UI: sort by width, largest first, then download the CSV
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['portrait.jpg'], t.files['logo.png']]);
      api.set('sort', 'width'); api.set('dir', 'desc'); api.set('sep', ',');
      const n0 = t.downloads.length;
      api.download('csv');
      const dl = t.downloads[n0];
      const lines = dl ? (await dl.blob.text()).replace(/^\ufeff/, '').trim().split(/\r\n/) : [];
      const tableRows = host.querySelectorAll('.dim-table tbody tr').length;
      out.push({ name: 'sorted CSV download', ok: !!dl && /\.csv$/.test(dl.name) && lines.length === 4 && lines[0].startsWith('name,width,height,megapixels') && lines[1].startsWith('photo.jpg,1600,1067') && lines[2].startsWith('portrait.jpg,900,1350') && lines[3].startsWith('logo.png,512,512') && tableRows === 3, info: lines.slice(1).map((s) => s.split(',').slice(0, 3).join(' ')).join(' | ') });
      const txt = api.text('text');
      out.push({ name: 'text table lines up', ok: txt.split('\n')[0].startsWith('Name') && txt.includes('1600') && txt.split('\n').filter(Boolean).length === 4 });
      host.remove();
      return out;
    },
  });
})(window.PW);
