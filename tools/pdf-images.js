/* Extract Images from PDF: list every picture embedded in a PDF, with its size and page.
 * pdf.js decodes every image (any filter and colour space, soft masks applied as transparency).
 * pdf-lib walks each page's XObjects so photos stored as JPEG can be saved byte for byte; a JPEG is only
 * used when it matches what pdf.js decoded and has no transparency. Repeated images can be merged,
 * tiny ones skipped, and the rest saved as PNG, JPG or WebP, one at a time or as a ZIP. */
(function (PW) {
  'use strict';
  const h = PW.h;

  async function getKit() {
    if (!PW.tools['pdf-to-images']) await PW.loadScript('tools/pdf-to-images.js');
    return PW.tools['pdf-to-images'].kit;
  }

  /* ------------------------------------------------------------------ *
   * Raw image streams with pdf-lib (for original JPEG bytes and details)
   * ------------------------------------------------------------------ */
  async function rawImageIndex(bytes) {
    let L, pd;
    try {
      L = await PW.lib('pdflib');
      pd = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    } catch (e) { return null; }
    const N = (s) => L.PDFName.of(s);
    const nameOf = (v) => (v instanceof L.PDFName ? String(v).replace(/^\//, '') : '');
    const filtersOf = (v) => (v instanceof L.PDFArray ? v.asArray().map((x) => nameOf(pd.context.lookup(x) || x)) : v ? [nameOf(v)] : []);
    const num = (d, k) => { const v = d.lookup(N(k)); return v instanceof L.PDFNumber ? v.asNumber() : 0; };
    function colourSpace(v) {
      v = pd.context.lookup(v) || v;
      if (v instanceof L.PDFName) return nameOf(v);
      if (v instanceof L.PDFArray) {
        const first = nameOf(pd.context.lookup(v.get(0)) || v.get(0));
        if (first === 'ICCBased') { const s = pd.context.lookup(v.get(1)); const n = s && s.dict ? num(s.dict, 'N') : 0; return 'ICC profile' + (n ? ', ' + ({ 1: 'grey', 3: 'RGB', 4: 'CMYK' }[n] || n + ' channels') : ''); }
        if (first === 'Indexed') return 'Indexed (' + (colourSpace(v.get(1)) || 'palette') + ')';
        return first;
      }
      return '';
    }
    function walk(res, list, seen, depth) {
      res = res && (pd.context.lookup(res) || res);
      if (!res || !(res instanceof L.PDFDict) || depth > 8) return;
      const xo = res.lookup(N('XObject'));
      if (!(xo instanceof L.PDFDict)) return;
      for (const [, val] of xo.entries()) {
        const ref = val instanceof L.PDFRef ? val : null;
        const key = ref ? ref.toString() : null;
        const obj = ref ? pd.context.lookup(ref) : val;
        if (!obj || !obj.dict) continue;
        const sub = obj.dict.get(N('Subtype'));
        if (sub === N('Image')) {
          const d = obj.dict;
          const imageMask = d.get(N('ImageMask'));
          list.push({
            ref: key, width: num(d, 'Width'), height: num(d, 'Height'), bpc: num(d, 'BitsPerComponent'),
            filters: filtersOf(d.lookup(N('Filter'))), cs: colourSpace(d.get(N('ColorSpace'))),
            smask: !!d.get(N('SMask')), mask: !!d.get(N('Mask')), decode: !!d.get(N('Decode')),
            imageMask: !!(imageMask && String(imageMask) === 'true'),
            bytes: obj.contents instanceof Uint8Array ? obj.contents : null,
          });
        } else if (sub === N('Form')) {
          if (key && seen.has(key)) continue;
          if (key) seen.add(key);
          walk(obj.dict.get(N('Resources')), list, seen, depth + 1);
        }
      }
    }
    try {
      return pd.getPages().map((pg) => { const list = []; walk(pg.node.Resources(), list, new Set(), 0); return list; });
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ *
   * Decoded images with pdf.js
   * ------------------------------------------------------------------ */
  function getObj(page, id) {
    const store = String(id).startsWith('g_') ? page.commonObjs : page.objs;
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => { done = true; resolve(null); }, 20000);
      try { store.get(id, (d) => { if (!done) { done = true; clearTimeout(timer); resolve(d); } }); }
      catch (e) { clearTimeout(timer); resolve(null); }
    });
  }
  /** pdf.js image object -> { canvas, hasAlpha } */
  function toCanvas(img) {
    const w = img.width, hh = img.height;
    if (!w || !hh) return null;
    const c = PW.createCanvas(w, hh);
    if (img.bitmap) {
      PW.ctx2d(c).drawImage(img.bitmap, 0, 0);
      const d = PW.getData(c).data; let alpha = false;
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { alpha = true; break; }
      return { canvas: c, hasAlpha: alpha };
    }
    const src = img.data; if (!src) return null;
    const out = PW.newImageData(w, hh), d = out.data;
    let alpha = false;
    if (img.kind === 3) {
      d.set(src.subarray(0, d.length));
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { alpha = true; break; }
    } else if (img.kind === 2) {
      for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { d[i] = src[j]; d[i + 1] = src[j + 1]; d[i + 2] = src[j + 2]; d[i + 3] = 255; }
    } else if (img.kind === 1) {
      const rowBytes = (w + 7) >> 3;
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const bit = (src[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1, v = bit ? 255 : 0, i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
    } else return null;
    PW.putData(out, c);
    return { canvas: c, hasAlpha: alpha };
  }
  function hashCanvas(c) {
    const d = PW.getData(c).data;
    let a = 0x811c9dc5, b = 0;
    for (let i = 0; i < d.length; i++) { a ^= d[i]; a = Math.imul(a, 16777619); b = (b + d[i] * (i % 251 + 1)) >>> 0; }
    return (a >>> 0).toString(16) + b.toString(16);
  }
  function tiny(drawable, n) {
    const c = PW.createCanvas(n, n), x = PW.ctx2d(c);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, n, n);
    x.drawImage(drawable, 0, 0, n, n);
    return PW.getData(c).data;
  }
  const isJpegBytes = (b) => !!b && b.length > 4 && b[0] === 0xff && b[1] === 0xd8;

  /**
   * Find every image in a PDF.
   * o: { askPassword, onProgress(done, total), signal: () => bool (true stops) }
   * Returns { pages, occurrences: [{ key, page, index, width, height, canvas, hasAlpha, jpeg, info, inline }] }
   */
  async function extractImages(bytes, o) {
    o = o || {};
    const kit = await getKit(), lib = await kit.pdfjs();
    const index = await rawImageIndex(bytes);
    const doc = await kit.openPdf(bytes, { askPassword: o.askPassword, rawImages: true });
    const OPS = lib.OPS, occurrences = [], decodedJpeg = new Map();
    async function jpegMatches(cand, canvas) {
      if (!decodedJpeg.has(cand.ref)) {
        let px = null;
        try { px = tiny(await PW.loadImageElement(new Blob([cand.bytes], { type: 'image/jpeg' })), 16); } catch (e) { px = null; }
        decodedJpeg.set(cand.ref, px);
      }
      const a = decodedJpeg.get(cand.ref); if (!a) return Infinity;
      const b = tiny(canvas, 16); let s = 0;
      for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      return s / (a.length / 4 * 3);
    }
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        if (o.signal && o.signal()) break;
        if (o.onProgress) o.onProgress(p - 1, doc.numPages);
        const page = await doc.getPage(p);
        let ops;
        try { ops = await page.getOperatorList(); } catch (e) { continue; }
        const seen = new Set(), raw = (index && index[p - 1]) || [];
        let n = 0;
        for (let i = 0; i < ops.fnArray.length; i++) {
          const fn = ops.fnArray[i], args = ops.argsArray[i];
          let img = null, id = null, inline = false;
          if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) {
            id = args[0];
            if (seen.has(id)) continue;
            seen.add(id);
            img = await getObj(page, id);
          } else if (fn === OPS.paintInlineImageXObject) { img = args[0]; inline = true; }
          else continue;
          const dec = img && toCanvas(img);
          if (!dec) continue;
          const w = dec.canvas.width, hh = dec.canvas.height;
          const cands = inline ? [] : raw.filter((r) => r.width === w && r.height === hh && !r.imageMask);
          const refs = Array.from(new Set(cands.map((r) => r.ref)));
          let info = refs.length === 1 ? cands[0] : null, jpeg = null, key = null;
          if (!dec.hasAlpha) {
            let best = null, bestD = Infinity;
            for (const c of cands) {
              if (!c.ref || c.filters.length !== 1 || c.filters[0] !== 'DCTDecode' || c.smask || c.mask || !isJpegBytes(c.bytes)) continue;
              const d = await jpegMatches(c, dec.canvas);
              if (d < bestD) { bestD = d; best = c; }
            }
            if (best && bestD < 14) { jpeg = best.bytes; info = best; key = 'ref:' + best.ref; }
          }
          if (!key) key = 'px:' + w + 'x' + hh + ':' + hashCanvas(dec.canvas);
          occurrences.push({ key, page: p, index: ++n, width: w, height: hh, canvas: dec.canvas, hasAlpha: dec.hasAlpha, jpeg, info, inline });
        }
        page.cleanup();
        await PW.nextFrame();
      }
      if (o.onProgress) o.onProgress(doc.numPages, doc.numPages);
      return { pages: doc.numPages, occurrences, pdfLib: !!index };
    } finally { doc.destroy(); }
  }

  /** Group occurrences into list entries. dedupe merges the same image on several pages (and repeats on one page). */
  function group(occurrences, dedupe) {
    if (!dedupe) return occurrences.map((oc, i) => Object.assign({}, oc, { id: oc.key + '@' + oc.page + '#' + i, pages: [oc.page] }));
    const map = new Map(), out = [];
    occurrences.forEach((oc) => {
      const e = map.get(oc.key);
      if (e) { if (!e.pages.includes(oc.page)) e.pages.push(oc.page); e.count++; return; }
      const n = Object.assign({}, oc, { id: oc.key, pages: [oc.page], count: 1 });
      map.set(oc.key, n); out.push(n);
    });
    return out;
  }
  function visible(entries, minSize) {
    const m = Math.max(0, +minSize || 0);
    return entries.filter((e) => e.width >= m && e.height >= m);
  }

  const DEFAULTS = { minSize: 32, dedupe: true, keepJpeg: true, format: 'png', quality: 90, bg: '#ffffff' };

  PW.addStyle('pdf-images', `
    .pxi-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .pxi-head h3 { margin: 0; }
    .pxi-tools { display: flex; gap: 6px; flex-wrap: wrap; }
    .pxi-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
    .pxi-grid figure { position: relative; cursor: pointer; transition: box-shadow .15s, opacity .15s; user-select: none; margin: 0; }
    .pxi-grid figure:not(.on) { opacity: .55; }
    .pxi-grid figure.on { box-shadow: 0 0 0 2px var(--ink); }
    .pxi-grid figure.cur { box-shadow: 0 0 0 2px var(--persimmon); }
    .pxi-thumb { height: 120px; display: grid; place-items: center; border-radius: 8px; overflow: hidden; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 12px 12px; }
    .pxi-thumb canvas { max-width: 100%; max-height: 120px; display: block; }
    .pxi-check { position: absolute; top: 12px; left: 12px; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; background: rgba(255,255,255,.9); box-shadow: 0 0 0 1px var(--line-2); color: var(--ink); }
    .pxi-grid figure.on .pxi-check { background: var(--ink); color: #fff; box-shadow: none; }
    .pxi-dl { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border-radius: 8px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.92); box-shadow: 0 0 0 1px var(--line); cursor: pointer; opacity: 0; transition: opacity .15s; }
    .pxi-grid figure:hover .pxi-dl, .pxi-dl:focus-visible { opacity: 1; }
    .pxi-grid figcaption { padding-top: 8px; display: grid; gap: 4px; font-size: 12px; color: var(--muted); }
    .pxi-grid figcaption b { font-family: var(--mono); font-size: 12.5px; color: var(--ink); font-weight: 600; }
    .pxi-tags { display: flex; gap: 4px; flex-wrap: wrap; }
    .pxi-tags .tag { font-size: 11px; padding: 1px 7px; }
    .pxi-empty { padding: 26px 12px; text-align: center; color: var(--muted); font-size: 14px; }
    .pxi-actions { display: flex; flex-direction: column; gap: 8px; }
    .pxi-hidden { display: none !important; }
    .pxi-pass { max-width: 440px; margin: 24px auto; display: grid; gap: 12px; text-align: center; }
    .pxi-pass > .pw-icon { justify-self: center; color: var(--ochre); }
    .pxi-pass h3 { margin: 0; font-size: 18px; }
    .pxi-pass p { margin: 0; color: var(--muted); font-size: 14px; }
    .pxi-pass .pxi-err { color: var(--persimmon-ink); }
    .pxi-pass form { display: flex; gap: 8px; }
  `);

  PW.define('pdf-images', {
    testFiles: ['document.pdf'],
    mountWait: 1500,
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:pdf-images', {}));
      const save = PW.debounce(() => PW.store.set('opts:pdf-images', o), 300);
      let res = null, entries = [], shown = [], selected = new Set(), cur = null, base = 'document', gen = 0, busy = false, canWebp = false;
      let gridEl, countTag, summary, passCard, listCard, panel, progress, dlMain, dlOne, dlAll;
      const ready = PW.canEncode('webp').then((v) => { canWebp = v; if (!v && o.format === 'webp') o.format = 'png'; });

      const sh = PW.shell(root, {
        mode: 'file', accept: '.pdf,application/pdf', title: 'Drop a PDF', icon: 'file-box',
        hint: 'See every picture inside it with its size and page. Photos stored as JPEG come out untouched.',
        async onReady(sh) {
          await ready;
          passCard = h('div', { class: 'out-card pxi-hidden' });
          sh.main.insertBefore(passCard, sh.stage);
          gridEl = h('div', { class: 'grid-out pxi-grid' });
          countTag = h('span', { class: 'tag' });
          summary = h('p', { class: 'panel-note' });
          const tb = (label, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { fn(); paintSel(); } }, label);
          listCard = h('div', { class: 'out-card' },
            h('div', { class: 'pxi-head' }, h('h3', null, 'Images ', countTag), h('div', { class: 'pxi-tools' },
              tb('All', () => shown.forEach((e) => selected.add(e.id))),
              tb('None', () => selected.clear()),
              tb('Invert', () => shown.forEach((e) => (selected.has(e.id) ? selected.delete(e.id) : selected.add(e.id)))))),
            gridEl);
          sh.main.appendChild(listCard);

          const fmts = [['png', 'PNG'], ['jpeg', 'JPG']].concat(canWebp ? [['webp', 'WebP']] : []);
          panel = PW.ui.panel([
            { type: 'section', label: 'Which images' },
            { type: 'slider', key: 'minSize', label: 'Skip images smaller than', min: 0, max: 400, step: 1, reset: 32, fmt: (v) => (v ? v + ' px' : 'Off'), hint: 'Hides icons, bullets and lines. Width or height below this is skipped.' },
            { type: 'toggle', key: 'dedupe', label: 'List repeated images once', hint: 'A logo on every page shows up a single time.' },
            { type: 'custom', render: () => summary },
            { type: 'section', label: 'Saving' },
            { type: 'toggle', key: 'keepJpeg', label: 'Keep original JPEGs', hint: 'Photos stored as JPEG are saved exactly as they are in the PDF, with no quality loss.' },
            { type: 'seg', key: 'format', label: 'Format for the other images', options: fmts },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 90, when: (s) => s.format !== 'png' },
            { type: 'color', key: 'bg', label: 'Background for see-through parts', when: (s) => s.format === 'jpeg', swatches: ['#ffffff', '#000000', '#f6f2eb'] },
          ], o, (k) => { save(); if (k === 'minSize' || k === 'dedupe') rebuild(); else paintGrid(); });
          sh.panelBody.appendChild(panel);

          progress = PW.ui.progress();
          dlMain = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('folder-down', 18), h('span', null, 'Download'));
          dlMain.addEventListener('click', () => downloadSelected());
          dlOne = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('download', 17), h('span', null, 'Download this image'));
          dlOne.addEventListener('click', () => cur && downloadOne(cur));
          dlAll = h('button', { type: 'button', class: 'btn btn-ghost btn-block' }, PW.icon('folder-down', 17), h('span', null, 'Download all as ZIP'));
          dlAll.addEventListener('click', () => downloadList(shown, true));
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')),
            h('div', { class: 'pxi-actions' }, dlMain, dlOne, dlAll, progress)));
        },
        async onLoad(items) { await ready; await openFile(items[0]); },
        onReset() { gen++; res = null; entries = []; shown = []; },
      });
      const baseLoad = sh.load;
      sh.load = async (files, sample) => {
        if (sample) { try { files = [await (await getKit()).samplePdf()]; } catch (e) { PW.toast(e.message, 'error'); return; } }
        return baseLoad(files, null);
      };

      function askPassword(wrong) {
        return new Promise((resolve) => {
          const inp = h('input', { type: 'password', class: 'input', placeholder: 'Password', autocomplete: 'off', 'aria-label': 'PDF password' });
          const done = (v) => { passCard.classList.add('pxi-hidden'); PW.clear(passCard); toggleMain(true); resolve(v); };
          const form = h('form', null, inp, h('button', { type: 'submit', class: 'btn btn-primary' }, PW.icon('lock-keyhole', 16), 'Unlock'));
          form.addEventListener('submit', (e) => { e.preventDefault(); done(inp.value); });
          PW.clear(passCard).append(h('div', { class: 'pxi-pass' }, PW.icon('lock', 30), h('h3', null, 'This PDF is protected'),
            h('p', { class: wrong ? 'pxi-err' : '' }, wrong ? 'That password did not work. Try again.' : 'Type its password to open it. The password stays on this device.'),
            form, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => done(null) }, 'Cancel')));
          passCard.classList.remove('pxi-hidden'); toggleMain(false);
          setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 30);
        });
      }
      function toggleMain(on) { [sh.stage, listCard].forEach((el) => el && el.classList.toggle('pxi-hidden', !on)); }

      async function openFile(f) {
        const my = ++gen;
        const kit = await getKit();
        let bytes;
        try { bytes = new Uint8Array(await f.arrayBuffer()); } catch (e) { PW.toast('This file could not be read.', 'error'); return; }
        if (!kit.isPdf(bytes)) { PW.toast((f.name || 'This file') + ' is not a PDF.', 'error'); if (sh.ws) sh.ws.reset.click(); return; }
        base = PW.baseName(f.name || 'document');
        res = null; entries = []; shown = []; selected = new Set(); cur = null;
        PW.clear(gridEl).appendChild(h('div', { class: 'pxi-empty' }, 'Looking for images…'));
        sh.stage.busy(true); setBusy(true);
        try {
          const r = await extractImages(bytes, { askPassword, signal: () => my !== gen,
            onProgress: (d, n) => { if (my === gen) progress.set(n ? d / n : 0, d < n ? 'Reading page ' + (d + 1) + ' of ' + n : 'Done'); } });
          if (my !== gen) return;
          res = r; progress.done();
        } catch (e) {
          if (my !== gen) return;
          progress.done();
          PW.toast(e.cancelled ? 'The PDF stays locked without its password.' : (e.message || 'This PDF could not be read.'), 'error');
          if (sh.ws) sh.ws.reset.click();
          return;
        } finally { sh.stage.busy(false); setBusy(false); }
        rebuild(true);
      }

      function rebuild(fresh) {
        if (!res) return;
        // Keep the user's picks when filters change; images that just appeared start selected.
        const pickedKeys = new Set(entries.filter((e) => selected.has(e.id)).map((e) => e.key));
        const shownKeys = new Set(shown.map((e) => e.key));
        entries = group(res.occurrences, o.dedupe);
        shown = visible(entries, o.minSize);
        selected = new Set(shown.filter((e) => fresh || pickedKeys.has(e.key) || !shownKeys.has(e.key)).map((e) => e.id));
        if (!cur || !shown.find((e) => e.id === cur.id)) cur = shown.find((e) => cur && e.key === cur.key) || shown[0] || null;
        paintGrid(); paintSel(); paintCur();
      }

      function typeTags(e) {
        const tags = [];
        if (e.jpeg && o.keepJpeg) tags.push(h('span', { class: 'tag good' }, 'Original JPEG'));
        else tags.push(h('span', { class: 'tag' }, 'Saves as ' + (PW.FORMAT_LABEL[o.format] || o.format)));
        if (e.hasAlpha) tags.push(h('span', { class: 'tag warn' }, 'Transparent'));
        if (e.inline) tags.push(h('span', { class: 'tag' }, 'Inline'));
        return tags;
      }
      function pagesText(e) { const p = e.pages.slice().sort((a, b) => a - b); return (p.length > 1 ? 'Pages ' : 'Page ') + (p.length > 6 ? p.slice(0, 6).join(', ') + ' +' + (p.length - 6) : p.join(', ')); }
      function detailText(e) {
        const i = e.info, parts = [];
        if (i) { if (i.cs) parts.push(i.cs); if (i.filters.length) parts.push(i.filters.map((f) => f.replace(/Decode$/, '')).join('+')); if (i.bpc) parts.push(i.bpc + '-bit'); }
        if (e.jpeg) parts.push(PW.formatBytes(e.jpeg.length));
        return parts.join(' · ');
      }

      function paintGrid() {
        if (!gridEl) return;
        PW.clear(gridEl);
        if (!res) return;
        if (!shown.length) {
          gridEl.appendChild(h('div', { class: 'pxi-empty' }, entries.length ? 'All ' + entries.length + ' images are smaller than ' + o.minSize + ' px. Lower the size limit to see them.' : 'No images were found in this PDF. Text and vector drawings are not pictures; try PDF to Images to save whole pages.'));
        }
        shown.forEach((e) => {
          const t = PW.fit(e.width, e.height, 240, 240);
          const dl = h('button', { type: 'button', class: 'pxi-dl', title: 'Download this image' }, PW.icon('download', 14));
          dl.addEventListener('click', (ev) => { ev.stopPropagation(); downloadOne(e); });
          const fig = h('figure', { class: 'on', title: 'Click to select or unselect' },
            h('div', { class: 'pxi-thumb' }, PW.cloneCanvas(e.canvas, t.width, t.height)),
            h('span', { class: 'pxi-check' }, PW.icon('check', 13)), dl,
            h('figcaption', null, h('b', null, e.width + ' × ' + e.height), h('span', null, pagesText(e) + (e.count > 1 && e.pages.length === 1 ? ' (' + e.count + ' times)' : '')),
              detailText(e) ? h('span', null, detailText(e)) : null, h('span', { class: 'pxi-tags' }, typeTags(e))));
          fig.addEventListener('click', () => { selected.has(e.id) ? selected.delete(e.id) : selected.add(e.id); cur = e; paintSel(); paintCur(); });
          fig._id = e.id;
          gridEl.appendChild(fig);
        });
        const hiddenSmall = entries.length - shown.length;
        const dupes = res.occurrences.length - entries.length;
        summary.textContent = 'Found ' + res.occurrences.length + ' image' + (res.occurrences.length === 1 ? '' : 's') + ' on ' + res.pages + ' page' + (res.pages === 1 ? '' : 's') + '. '
          + (dupes > 0 ? dupes + ' repeat' + (dupes === 1 ? '' : 's') + ' merged. ' : '') + (hiddenSmall > 0 ? hiddenSmall + ' too small to show.' : '');
        paintSel();
      }
      function paintSel() {
        if (!gridEl || !res) return;
        PW.$$('figure', gridEl).forEach((f) => { f.classList.toggle('on', selected.has(f._id)); f.classList.toggle('cur', !!cur && f._id === cur.id); });
        const n = shown.filter((e) => selected.has(e.id)).length;
        countTag.textContent = n + ' of ' + shown.length + ' selected';
        paintButtons();
      }
      function paintButtons() {
        if (!dlMain) return;
        const n = shown.filter((e) => selected.has(e.id)).length;
        dlMain.lastChild.textContent = n === 0 ? 'Select images to download' : n === 1 ? 'Download the selected image' : 'Download ' + n + ' images as ZIP';
        dlMain.disabled = busy || !n; dlOne.disabled = busy || !cur; dlAll.disabled = busy || !shown.length;
      }
      function paintCur() {
        if (!sh.stage) return;
        if (!cur) { sh.stage.caption(res ? 'No images to show' : ''); return; }
        sh.stage.show(PW.cloneCanvas(cur.canvas));
        sh.stage.caption(cur.width + ' × ' + cur.height + ' · ' + pagesText(cur) + (cur.jpeg && o.keepJpeg ? ' · original JPEG, ' + PW.formatBytes(cur.jpeg.length) : '') + (cur.hasAlpha ? ' · has transparency' : ''));
      }
      function setBusy(on) { busy = on; paintButtons(); }

      function outFormat(e) { return e.jpeg && o.keepJpeg ? 'jpg' : o.format === 'jpeg' ? 'jpg' : o.format; }
      function fileName(e) {
        const total = res ? res.pages : 1;
        return base + '-p' + String(e.page).padStart(Math.max(2, String(total).length), '0') + '-img' + String(e.index).padStart(2, '0') + '.' + outFormat(e);
      }
      async function blobFor(e) {
        if (e.jpeg && o.keepJpeg) return new Blob([e.jpeg], { type: 'image/jpeg' });
        return PW.encode(e.canvas, o.format, { quality: o.quality / 100, background: o.format === 'jpeg' ? o.bg : null });
      }
      async function downloadOne(e) {
        try { PW.download(await blobFor(e), fileName(e)); } catch (err) { PW.toast(err.message || String(err), 'error'); }
      }
      function downloadSelected() {
        const list = shown.filter((e) => selected.has(e.id));
        if (!list.length) { PW.toast('Select at least one image first.', 'error'); return; }
        return downloadList(list, false);
      }
      async function downloadList(list, forceZip) {
        if (busy || !list.length) return;
        if (list.length === 1 && !forceZip) return downloadOne(list[0]);
        setBusy(true);
        try {
          const files = [];
          for (let k = 0; k < list.length; k++) {
            progress.set(k / list.length, 'Preparing image ' + (k + 1) + ' of ' + list.length);
            files.push({ name: fileName(list[k]), blob: await blobFor(list[k]) });
            if (k % 4 === 3) await PW.nextFrame();
          }
          progress.set(1, 'Zipping…');
          PW.download(await PW.zip(files), base + '-images.zip');
          progress.set(1, 'Done. ' + files.length + ' images saved.'); progress.done();
        } catch (e) { PW.toast(e.message || String(e), 'error'); progress.done(); }
        finally { setBusy(false); }
      }

      return {
        load: (files, sample) => sh.load(files, sample), opts: o,
        get entries() { return shown; }, get result() { return res; },
        set(k, v) { o[k] = v; if (panel) panel.refresh(); if (k === 'minSize' || k === 'dedupe') rebuild(); else paintGrid(); },
        select(ids) { selected = new Set(ids); paintSel(); },
        downloadSelected, downloadAll: () => downloadList(shown, true), downloadOne,
      };
    },

    extractImages, rawImageIndex, group, visible, toCanvas,

    async selfTest(t) {
      const PW = t.PW, fflate = await PW.lib('fflate'), L = await PW.lib('pdflib');
      const out = [];
      const file = new Uint8Array(await t.files['document.pdf'].arrayBuffer());
      const r = await extractImages(file);
      const list = group(r.occurrences, true);
      const photo = list.find((e) => e.width === 1000), badge = list.find((e) => e.width === 400);
      // the JPEG stream as stored in the file (starts right after "stream\n" of the 1000 x 650 image)
      const txt = new TextDecoder('latin1').decode(file);
      const at = txt.indexOf('stream', txt.indexOf('/Width 1000')) + 7, len = +(/\/Length (\d+)/.exec(txt.slice(txt.indexOf('/Width 1000'))) || [])[1];
      const stored = file.subarray(at, at + len);
      const same = photo && photo.jpeg && photo.jpeg.length === stored.length && photo.jpeg.every((b, i) => b === stored[i]);
      out.push({ name: 'finds both images with size and page', ok: r.pages === 2 && list.length === 2 && !!photo && photo.height === 650 && photo.page === 1 && !!badge && badge.height === 400 && badge.page === 2, info: list.map((e) => e.width + 'x' + e.height + '@p' + e.page).join(', ') });
      out.push({ name: 'embedded JPEG comes out byte for byte', ok: !!same, info: photo && photo.jpeg ? photo.jpeg.length + ' bytes vs ' + len : 'no jpeg' });
      const bd = badge ? PW.getData(badge.canvas).data : null;
      const a = (x, y) => bd[(y * 400 + x) * 4 + 3];
      out.push({ name: 'PNG keeps its transparency from the soft mask', ok: !!badge && badge.hasAlpha && !badge.jpeg && a(2, 2) === 0 && a(200, 200) === 255, info: badge ? 'corner alpha ' + a(2, 2) + ', centre ' + a(200, 200) : '' });

      // dedupe: one JPEG drawn on two pages, plus a tiny icon
      const d = await L.PDFDocument.create();
      const jpg = await d.embedJpg(new Uint8Array(await (await PW.encode(t.small('photo.jpg', 300).canvas, 'jpeg', { quality: 0.8 })).arrayBuffer()));
      const ic = PW.createCanvas(12, 12); PW.ctx2d(ic).fillStyle = '#123456'; PW.ctx2d(ic).fillRect(0, 0, 12, 12);
      const icon = await d.embedPng(new Uint8Array(await (await PW.encode(ic, 'png')).arrayBuffer()));
      for (let i = 0; i < 2; i++) { const pg = d.addPage([400, 400]); pg.drawImage(jpg, { x: 10, y: 10, width: 300, height: 200 }); pg.drawImage(icon, { x: 350, y: 350, width: 12, height: 12 }); }
      const r2 = await extractImages(await d.save());
      const g1 = group(r2.occurrences, true), g0 = group(r2.occurrences, false);
      out.push({ name: 'repeated images merge, tiny ones filter out', ok: r2.occurrences.length === 4 && g1.length === 2 && g0.length === 4 && g1[0].pages.join() === '1,2' && visible(g1, 32).length === 1 && visible(g1, 0).length === 2, info: r2.occurrences.length + ' found, ' + g1.length + ' unique, ' + visible(g1, 32).length + ' over 32 px' });

      // the UI: ZIP of everything, then a converted JPG
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      api.set('minSize', 32); api.set('dedupe', true); api.set('keepJpeg', true); api.set('format', 'png');
      await api.load([t.files['document.pdf']]);
      const n0 = t.downloads.length;
      await api.downloadAll();
      const zip = t.downloads[n0];
      let names = [], zipOk = false;
      if (zip) {
        const files = fflate.unzipSync(await t.blobBytes(zip.blob));
        names = Object.keys(files).sort();
        const j = files['document-p01-img01.jpg'], p = files['document-p02-img01.png'];
        const pimg = p ? await PW.loadImageElement(new Blob([p], { type: 'image/png' })) : null;
        zipOk = !!j && j.length === stored.length && j.every((b, i) => b === stored[i]) && !!pimg && pimg.width === 400 && p[1] === 0x50;
      }
      out.push({ name: 'ZIP has the original JPEG and a PNG', ok: !!zip && zip.name === 'document-images.zip' && zipOk, info: (zip && zip.name) + ': ' + names.join(', ') });
      api.set('keepJpeg', false); api.set('format', 'jpeg'); api.set('quality', 50);
      const photoEntry = api.entries.find((e) => e.width === 1000);
      await api.downloadOne(photoEntry);
      const conv = t.downloads[t.downloads.length - 1], cb = conv ? await t.blobBytes(conv.blob) : [];
      out.push({ name: 're-encoding as JPG at 50% gives a new, smaller file', ok: !!conv && conv.name === 'document-p01-img01.jpg' && cb[0] === 0xff && cb[1] === 0xd8 && cb.length < stored.length, info: conv && cb.length + ' bytes vs ' + stored.length });
      api.set('minSize', 500);
      out.push({ name: 'size filter in the page hides small images', ok: api.entries.length === 1 && api.entries[0].width === 1000, info: api.entries.length + ' shown' });
      host.remove();
      return out;
    },
  });
})(window.PW);
