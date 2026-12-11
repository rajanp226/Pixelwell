/* Image Converter: convert one or many images to PNG, JPG, WebP, AVIF, BMP, GIF or ICO.
 * Optional resize, quality for lossy formats, a fill colour for formats without transparency,
 * a results list with sizes and savings, per-file downloads and a ZIP of everything. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const ALL_FORMATS = [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP'], ['avif', 'AVIF'], ['bmp', 'BMP'], ['gif', 'GIF'], ['ico', 'ICO']];
  const LOSSY = { jpeg: 1, webp: 1, avif: 1 };
  const NO_ALPHA = { jpeg: 1, bmp: 1 };
  const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp', avif: 'avif', bmp: 'bmp', gif: 'gif', ico: 'ico' };
  const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', gif: 'image/gif', ico: 'image/x-icon' };
  const DEFAULTS = { format: 'jpeg', quality: 85, bg: '#ffffff', flatten: false, resize: 'keep', long: 1920, percent: 50 };

  /* ---------- pixels ---------- */

  /** Resize with repeated halving first, so big reductions stay smooth. */
  function scaleCanvas(src, w, hh) {
    w = Math.max(1, Math.round(w)); hh = Math.max(1, Math.round(hh));
    if (src.width === w && src.height === hh) return src;
    let cur = src, cw = src.width, ch = src.height;
    while (cw / 2 >= w && ch / 2 >= hh) { cw = Math.round(cw / 2); ch = Math.round(ch / 2); cur = PW.cloneCanvas(cur, cw, ch); }
    return cw === w && ch === hh ? cur : PW.cloneCanvas(cur, w, hh);
  }

  function targetSize(w, hh, o) {
    let s = 1;
    if (o.resize === 'long' && o.long > 0) s = Math.min(1, o.long / Math.max(w, hh));
    else if (o.resize === 'percent' && o.percent > 0) s = o.percent / 100;
    let tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(hh * s));
    if (o.format === 'ico' && (tw > 256 || th > 256)) { const f = PW.fit(tw, th, 256, 256); tw = f.width; th = f.height; }
    return { width: tw, height: th };
  }

  /* ---------- encoders the browser does not have ---------- */

  /** Single-frame GIF. Transparent pixels get their own palette slot. */
  async function encodeGIF(canvas) {
    const gifenc = await PW.lib('gifenc');
    const w = canvas.width, hh = canvas.height, raw = PW.getData(canvas).data;
    const d = new Uint8Array(raw.buffer, raw.byteOffset, raw.length); // plain bytes, whatever realm the canvas came from
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
    const enc = gifenc.GIFEncoder();
    if (!clear) {
      const pal = gifenc.quantize(d, 256);
      enc.writeFrame(gifenc.applyPalette(d, pal), w, hh, { palette: pal });
    } else {
      const opaque = new Uint8Array(Math.max(4, (d.length / 4 - clear) * 4));
      for (let i = 0, j = 0; i < d.length; i += 4) if (d[i + 3] >= 128) { opaque[j++] = d[i]; opaque[j++] = d[i + 1]; opaque[j++] = d[i + 2]; opaque[j++] = 255; }
      const pal = clear * 4 === d.length ? [[0, 0, 0]] : gifenc.quantize(opaque, 255);
      const idx = gifenc.applyPalette(d, pal);
      const t = pal.length; pal.push([0, 0, 0]);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i + 3] < 128) idx[p] = t;
      enc.writeFrame(idx, w, hh, { palette: pal, transparent: true, transparentIndex: t });
    }
    enc.finish();
    return new Blob([enc.bytes()], { type: 'image/gif' });
  }

  /** ICO holding one PNG image (Windows Vista and later, every browser). */
  async function encodeICO(canvas) {
    const png = new Uint8Array(await (await PW.encode(canvas, 'png')).arrayBuffer());
    const buf = new ArrayBuffer(22 + png.length), v = new DataView(buf), u = new Uint8Array(buf);
    v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, 1, true);
    u[6] = canvas.width >= 256 ? 0 : canvas.width; u[7] = canvas.height >= 256 ? 0 : canvas.height;
    u[8] = 0; u[9] = 0; v.setUint16(10, 1, true); v.setUint16(12, 32, true);
    v.setUint32(14, png.length, true); v.setUint32(18, 22, true);
    u.set(png, 22);
    return new Blob([buf], { type: 'image/x-icon' });
  }

  /** Convert one source. Returns { blob, name, width, height, canvas }. */
  async function convertOne(src, o) {
    const t = targetSize(src.width, src.height, o);
    let c = scaleCanvas(src.canvas, t.width, t.height);
    const fill = NO_ALPHA[o.format] || o.flatten;
    if (fill) c = PW.flatten(c, o.bg || '#ffffff');
    let blob;
    if (o.format === 'gif') blob = await encodeGIF(c);
    else if (o.format === 'ico') blob = await encodeICO(c);
    else blob = await PW.encode(c, o.format, { quality: o.quality / 100, background: fill ? o.bg : null });
    return { blob, name: PW.fileName(src.base, EXT[o.format]).replace(/\.jpeg$/, '.jpg'), width: c.width, height: c.height, canvas: c };
  }

  function saving(before, after) {
    if (!before) return { text: 'n/a', tone: '' };
    const p = Math.round((1 - after / before) * 100);
    return p >= 0 ? { text: '−' + p + '%', tone: p > 0 ? 'good' : '' } : { text: '+' + Math.abs(p) + '%', tone: 'warn' };
  }

  PW.addStyle('image-convert', `
    .cv-results { padding: 0; overflow: hidden; }
    .cv-results h3 { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 16px 0; }
    .cv-results h3 small { font-weight: 500; color: var(--muted); font-size: 12.5px; }
    .cv-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .cv-table th { text-align: left; font-weight: 600; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--line); }
    .cv-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
    .cv-table tr:last-child td { border-bottom: 0; }
    .cv-table tbody tr { cursor: pointer; transition: background .15s; }
    .cv-table tbody tr:hover { background: var(--paper-2); }
    .cv-table tbody tr.on { background: var(--sky-soft); }
    .cv-table .num { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
    .cv-table .nm { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cv-table .nm small { display: block; color: var(--muted); font-size: 11.5px; }
    .cv-table td:last-child { width: 1%; text-align: right; }
    .cv-table .err { color: var(--persimmon-ink); }
    .cv-wrap { overflow-x: auto; }
    .cv-sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .cv-actions { display: flex; flex-direction: column; gap: 8px; }
  `);

  PW.define('image-convert', {
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:image-convert', {}));
      const results = new Map();
      let sel = 0, token = 0, formats = null, panel, strip, tbody, sumEl, countEl, progress, dlBtn, zipBtn, errBox;
      const save = PW.debounce(() => PW.store.set('opts:image-convert', o), 300);
      const formatsReady = (async () => {
        const out = [];
        for (const [f, l] of ALL_FORMATS) if (!['webp', 'avif'].includes(f) || (await PW.canEncode(f))) out.push([f, l]);
        formats = out;
        if (!out.find((f) => f[0] === o.format)) o.format = 'png';
        return out;
      })();

      const sh = PW.shell(root, {
        multiple: true, accept: 'image/*', title: 'Drop images to convert', icon: 'repeat-2',
        hint: 'JPG, PNG, WebP, AVIF, GIF, BMP, SVG and more. Convert one file or a whole batch.',
        async onReady(sh) {
          strip = PW.ui.fileStrip({
            accept: 'image/*',
            onAdd: (f) => sh.load(f),
            onSelect: (i) => { sel = i; strip.render(sh.items, sel); showSelected(); paintRows(); },
            onRemove: (i) => {
              results.delete(sh.items[i]); sh.items.splice(i, 1);
              if (!sh.items.length) { sh.ws.reset.click(); return; }
              sel = Math.min(sel, sh.items.length - 1); strip.render(sh.items, sel); paintRows(); showSelected(); summary();
            },
          });
          sh.main.insertBefore(strip, sh.stage);
          tbody = h('tbody');
          countEl = h('small');
          sh.main.appendChild(h('div', { class: 'out-card cv-results' }, h('h3', null, 'Results', countEl),
            h('div', { class: 'cv-wrap' }, h('table', { class: 'cv-table' },
              h('thead', null, h('tr', null, h('th', null, 'File'), h('th', null, 'Original'), h('th', null, 'New'), h('th', null, 'Change'), h('th', null, ''))),
              tbody))));

          await formatsReady;
          panel = PW.ui.panel([
            { type: 'chips', key: 'format', label: 'Convert to', options: formats.map(([v, l]) => ({ label: l, value: v })) },
            { type: 'note', when: () => !formats.find((f) => f[0] === 'avif'), text: 'AVIF saving is not available in this browser. Chrome and Firefox can make AVIF files.' },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 85, when: (s) => !!LOSSY[s.format] },
            { type: 'toggle', key: 'flatten', label: 'Fill transparent areas', hint: 'Put a solid colour behind see-through parts.', when: (s) => !NO_ALPHA[s.format] },
            { type: 'color', key: 'bg', label: 'Background colour', when: (s) => NO_ALPHA[s.format] || s.flatten, swatches: ['#ffffff', '#000000', '#f6f2eb', '#e9e5de', '#1f1c18'] },
            { type: 'note', when: (s) => !!NO_ALPHA[s.format], text: (s) => (s.format === 'jpeg' ? 'JPG' : 'BMP') + ' has no transparency, so see-through parts are filled with this colour.' },
            { type: 'note', when: (s) => s.format === 'gif', text: 'GIF keeps up to 256 colours and simple on/off transparency. Animated GIFs are saved as their first frame.' },
            { type: 'note', when: (s) => s.format === 'ico', text: 'Icons are at most 256 × 256 pixels, so bigger images are scaled down to fit.' },
            { type: 'section', label: 'Size' },
            { type: 'seg', key: 'resize', label: 'Resize', options: [['keep', 'Keep'], ['long', 'Max edge'], ['percent', 'Percent']] },
            { type: 'number', key: 'long', label: 'Longest side at most', min: 1, unit: 'px', when: (s) => s.resize === 'long' },
            { type: 'slider', key: 'percent', label: 'Scale', min: 1, max: 200, unit: '%', reset: 50, when: (s) => s.resize === 'percent' },
            { type: 'note', text: 'Converting re-encodes the image, which also drops EXIF data such as camera details and GPS location.' },
          ], o, () => { save(); runAll(); });
          errBox = h('div');
          sh.panelBody.append(panel, errBox);

          progress = PW.ui.progress();
          sumEl = h('div', { class: 'cv-sum' });
          dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block' }, PW.icon('download', 18), h('span', null, 'Download'));
          zipBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('folder-down', 17), 'Download all as ZIP');
          dlBtn.addEventListener('click', () => downloadOne(sel));
          zipBtn.addEventListener('click', downloadZip);
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), sumEl,
            h('div', { class: 'cv-actions' }, dlBtn, zipBtn), progress));
        },
        async onLoad(items, sh) {
          await formatsReady;
          if (sh.items.length === items.length) sel = 0;
          strip.render(sh.items, sel);
          await runAll(true);
        },
        onReset() { results.clear(); sel = 0; },
      });

      async function ensure(i) {
        const src = sh.items[i];
        let r = results.get(src);
        if (r && r.key === JSON.stringify(o)) return r;
        try { r = Object.assign(await convertOne(src, o), { key: JSON.stringify(o) }); }
        catch (e) { r = { error: e.message || String(e), key: JSON.stringify(o) }; }
        results.set(src, r);
        return r;
      }

      const runAll = PW.debounce(async () => {
        if (!sh.items.length) return;
        const my = ++token;
        const n = sh.items.length;
        sh.stage && sh.stage.busy(true);
        // the selected file first, so the preview updates quickly
        const order = [sel].concat(sh.items.map((_, i) => i).filter((i) => i !== sel));
        let done = 0;
        for (const i of order) {
          if (my !== token) return;
          if (n > 1) progress.set(done / n, 'Converting ' + (done + 1) + ' of ' + n);
          await ensure(i);
          done++;
          if (i === sel) showSelected();
          paintRows(); summary();
          await PW.nextFrame();
        }
        if (my !== token) return;
        if (n > 1) { progress.set(1, 'All ' + n + ' files converted'); progress.done(); }
        sh.stage && sh.stage.busy(false);
      }, 250);

      async function showSelected() {
        const src = sh.items[sel], r = src && results.get(src);
        if (!r || !sh.stage) return;
        PW.clear(errBox);
        if (r.error) { errBox.appendChild(PW.ui.error(r.error)); return; }
        let shown = r.canvas;
        // show what the file really looks like for formats that lose detail
        if (LOSSY[o.format] || o.format === 'gif') {
          try { shown = PW.cloneCanvas(await PW.loadImageElement(r.blob), r.width, r.height); } catch (e) { shown = r.canvas; }
        } else shown = PW.cloneCanvas(r.canvas);
        if (sh.items[sel] !== src) return;
        sh.stage.show(shown, PW.cloneCanvas(src.canvas, r.width, r.height));
        sh.stage.caption(src.name + ' → ' + r.name + ' · ' + r.width + ' × ' + r.height + ' · ' + PW.formatBytes(r.blob.size));
      }

      function paintRows() {
        if (!tbody) return;
        PW.clear(tbody);
        sh.items.forEach((src, i) => {
          const r = results.get(src), ready = r && r.key === JSON.stringify(o);
          const sv = ready && !r.error ? saving(src.size, r.blob.size) : null;
          const dl = h('button', { type: 'button', class: 'icon-btn', title: 'Download this file', disabled: !ready || !!r.error }, PW.icon('download', 16));
          dl.addEventListener('click', (e) => { e.stopPropagation(); downloadOne(i); });
          const tr = h('tr', { class: i === sel ? 'on' : '' },
            h('td', { class: 'nm', title: src.name }, src.name, h('small', null, ready && !r.error ? '→ ' + r.name + ' · ' + r.width + ' × ' + r.height : src.width + ' × ' + src.height)),
            h('td', { class: 'num' }, src.size ? PW.formatBytes(src.size) : 'n/a'),
            h('td', { class: 'num' + (ready && r.error ? ' err' : '') }, !ready ? '…' : r.error ? 'Failed' : PW.formatBytes(r.blob.size)),
            h('td', null, sv ? h('span', { class: 'tag ' + sv.tone }, sv.text) : ''),
            h('td', null, dl));
          tr.addEventListener('click', () => { sel = i; strip.render(sh.items, sel); paintRows(); showSelected(); });
          tbody.appendChild(tr);
        });
      }

      function summary() {
        if (!sumEl) return;
        let before = 0, after = 0, n = 0;
        sh.items.forEach((src) => { const r = results.get(src); if (r && r.blob && r.key === JSON.stringify(o)) { before += src.size || 0; after += r.blob.size; n++; } });
        const sv = saving(before, after);
        countEl.textContent = n + ' of ' + sh.items.length + ' ready';
        PW.clear(sumEl).append(
          h('div', { class: 'stat' }, h('span', null, 'Before'), h('b', { class: 'mono' }, before ? PW.formatBytes(before) : 'n/a')),
          h('div', { class: 'stat' }, h('span', null, 'After'), h('b', { class: 'mono' }, PW.formatBytes(after))),
          h('div', { class: 'stat ' + (sv.tone === 'warn' ? 'warn' : 'good') }, h('span', null, 'Change'), h('b', { class: 'mono' }, sv.text)));
        zipBtn.hidden = sh.items.length < 2;
        dlBtn.lastChild.textContent = sh.items.length > 1 ? 'Download selected' : 'Download';
      }

      async function downloadOne(i) {
        const r = await ensure(i);
        if (r.error) { PW.toast(r.error, 'error'); return; }
        PW.download(r.blob, r.name);
      }
      async function downloadZip() {
        zipBtn.disabled = true;
        try {
          const files = [];
          for (let i = 0; i < sh.items.length; i++) {
            progress.set(i / sh.items.length, 'Preparing ' + (i + 1) + ' of ' + sh.items.length);
            const r = await ensure(i);
            if (r.error) { PW.toast(sh.items[i].name + ': ' + r.error, 'error'); continue; }
            files.push({ name: r.name, blob: r.blob });
          }
          progress.set(1, 'Zipping…');
          PW.download(await PW.zip(files), 'converted-' + EXT[o.format] + '.zip');
          progress.set(1, 'Done'); progress.done();
        } catch (e) { PW.toast(e.message, 'error'); }
        zipBtn.disabled = false;
      }

      return { load: sh.load, opts: o, shell: sh, ensure, downloadZip, downloadOne, results, runAll };
    },

    convertOne, encodeGIF, encodeICO, targetSize,

    async selfTest(t) {
      const PW = t.PW, s = t.small('logo.png', 300), photo = t.small('photo.jpg', 400);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const jpg = await convertOne(photo, o({ format: 'jpeg', quality: 80 }));
      const jb = await t.blobBytes(jpg.blob);
      const ico = await convertOne(PW.makeSource(PW.cloneCanvas(photo.canvas, 400, 300), 'big.png'), o({ format: 'ico' }));
      const ib = await t.blobBytes(ico.blob);
      const gif = await convertOne(s, o({ format: 'gif' }));
      const gifuct = await PW.lib('gifuct');
      const parsed = gifuct.parseGIF((await gif.blob.arrayBuffer()));
      const fr = gifuct.decompressFrames(parsed, true);
      const bmp = await convertOne(s, o({ format: 'bmp', bg: '#ff0000' }));
      const bb = await t.blobBytes(bmp.blob);
      const half = await convertOne(photo, o({ format: 'png', resize: 'percent', percent: 50 }));
      const capped = await convertOne(photo, o({ format: 'png', resize: 'long', long: 100 }));
      // a transparent pixel in the logo becomes the fill colour in BMP (bottom-up rows, BGR)
      const ld = PW.getData(s.canvas).data; let ti = -1;
      for (let i = 0; i < ld.length; i += 4) if (ld[i + 3] === 0) { ti = i / 4; break; }
      const tx = ti % s.width, ty = Math.floor(ti / s.width), row = Math.ceil(s.width * 3 / 4) * 4;
      const off = 54 + (s.height - 1 - ty) * row + tx * 3;
      // UI: mount, load two files, download a ZIP
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['logo.png']]);
      api.opts.format = 'png';
      await t.sleep(50);
      const before = t.downloads.length;
      await api.downloadZip();
      const zipDl = t.downloads[before];
      const fflate = await PW.lib('fflate');
      const names = zipDl ? Object.keys(fflate.unzipSync(await t.blobBytes(zipDl.blob))).sort() : [];
      host.remove();
      return [
        { name: 'JPG output is a JPEG file', ok: jb[0] === 0xff && jb[1] === 0xd8 && jpg.name.endsWith('.jpg'), info: jpg.name },
        { name: 'ICO header and size are right', ok: ib[0] === 0 && ib[1] === 0 && ib[2] === 1 && ib[3] === 0 && ib[6] === 0 && ib[7] === 192 && ib[22] === 0x89, info: ico.width + 'x' + ico.height },
        { name: 'GIF decodes with transparency kept', ok: fr.length === 1 && fr[0].dims.width === s.width && fr[0].transparentIndex != null && fr[0].patch[ti * 4 + 3] === 0 },
        { name: 'BMP fills transparency with the colour', ok: bb[0] === 0x42 && bb[off + 2] === 255 && bb[off] === 0 && bb[off + 1] === 0 },
        { name: 'resize by percent and by longest side', ok: half.width === 200 && capped.width === 100 && capped.height === Math.round(100 * photo.height / photo.width), info: half.width + ', ' + capped.width + 'x' + capped.height },
        { name: 'ZIP holds every converted file', ok: names.join(',') === 'logo.png,photo.png', info: names.join(',') },
      ];
    },
  });
})(window.PW);
