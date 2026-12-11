/* Batch Processor: one pipeline for many images.
 * Resize, rotate and flip, grayscale, text watermark, convert with quality and a fill colour,
 * rename with tokens, then download everything as one ZIP with a before and after summary. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = {
    resize: 'max', maxW: 1920, maxH: 1920, percent: 50,
    rotate: 0, flipH: false, flipV: false, grayscale: false,
    format: 'keep', quality: 85, bg: '#ffffff',
    wm: false, wmText: '© Your name', wmPos: 'bottom-right', wmOpacity: 60, wmSize: 5, wmColor: '#ffffff', wmFont: 'Instrument Sans',
    pattern: '{name}', start: 1, pad: 3,
  };
  const POS = [['top-left', 'Top left'], ['top', 'Top'], ['top-right', 'Top right'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right'],
    ['bottom-left', 'Bottom left'], ['bottom', 'Bottom'], ['bottom-right', 'Bottom right'], ['tile', 'Tiled across']];
  const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp', avif: 'avif', bmp: 'bmp' };
  let canWebp = false, canAvif = false;

  function outFormat(src, o) {
    if (o.format !== 'keep') return o.format;
    const t = PW.EXT[src.type] || PW.extOf(src.name);
    if (t === 'jpg' || t === 'jpeg') return 'jpeg';
    if (t === 'webp' && canWebp) return 'webp';
    if (t === 'avif' && canAvif) return 'avif';
    if (t === 'bmp') return 'bmp';
    return 'png';
  }

  /** Size after the resize step (before rotation). */
  function resized(w, hh, o) {
    let s = 1;
    if (o.resize === 'max') {
      const a = +o.maxW > 0 ? o.maxW / w : Infinity, b = +o.maxH > 0 ? o.maxH / hh : Infinity;
      s = Math.min(1, a, b);
    } else if (o.resize === 'percent') s = Math.max(1, +o.percent || 100) / 100;
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(hh * s)) };
  }
  function finalSize(w, hh, o) {
    const r = resized(w, hh, o), turn = o.rotate === 90 || o.rotate === 270;
    return turn ? { w: r.h, h: r.w } : r;
  }

  function scaleCanvas(src, w, hh) {
    if (src.width === w && src.height === hh) return src;
    let cur = src, cw = src.width, ch = src.height;
    while (cw / 2 >= w && ch / 2 >= hh && cw > 2 && ch > 2) { cw = Math.round(cw / 2); ch = Math.round(ch / 2); cur = PW.cloneCanvas(cur, cw, ch); }
    return cw === w && ch === hh ? cur : PW.cloneCanvas(cur, w, hh);
  }

  function watermark(c, o) {
    const text = String(o.wmText || '').trim();
    if (!o.wm || !text) return;
    const x = PW.ctx2d(c), size = Math.max(6, Math.round(Math.min(c.width, c.height) * (o.wmSize / 100)));
    x.save();
    x.globalAlpha = PW.clamp(o.wmOpacity / 100, 0, 1);
    x.font = '600 ' + size + 'px "' + o.wmFont + '", system-ui, sans-serif';
    x.fillStyle = o.wmColor;
    x.shadowColor = PW.luma(...Object.values(PW.hexToRgb(o.wmColor)).slice(0, 3)) > 128 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.3)';
    x.shadowBlur = size * 0.12;
    x.textBaseline = 'middle';
    const tw = x.measureText(text).width, m = size * 0.9;
    if (o.wmPos === 'tile') {
      x.translate(c.width / 2, c.height / 2); x.rotate(-Math.PI / 6); x.textAlign = 'center';
      const stepX = tw + size * 3, stepY = size * 4, R = Math.hypot(c.width, c.height);
      for (let yy = -R; yy < R; yy += stepY) for (let xx = -R + ((yy / stepY) % 2 ? stepX / 2 : 0); xx < R; xx += stepX) x.fillText(text, xx, yy);
    } else {
      const p = o.wmPos;
      const ax = /left/.test(p) ? 'left' : /right/.test(p) ? 'right' : 'center';
      x.textAlign = ax;
      const px = ax === 'left' ? m : ax === 'right' ? c.width - m : c.width / 2;
      const py = /top/.test(p) ? m + size / 2 : /bottom/.test(p) ? c.height - m - size / 2 : c.height / 2;
      x.fillText(text, px, py);
    }
    x.restore();
  }

  /** Run the pipeline. `k` shrinks the result (for previews); the full size is k = 1. */
  function pipeline(srcCanvas, w, hh, o, k) {
    k = k || 1;
    const r = resized(w, hh, o);
    const rw = Math.max(1, Math.round(r.w * k)), rh = Math.max(1, Math.round(r.h * k));
    let c = scaleCanvas(srcCanvas, rw, rh);
    const rot = ((+o.rotate || 0) % 360 + 360) % 360;
    if (rot || o.flipH || o.flipV) {
      const turn = rot === 90 || rot === 270;
      const out = PW.createCanvas(turn ? rh : rw, turn ? rw : rh), x = PW.ctx2d(out);
      x.translate(out.width / 2, out.height / 2);
      x.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
      x.rotate((rot * Math.PI) / 180);
      x.drawImage(c, -rw / 2, -rh / 2, rw, rh);
      c = out;
    } else if (c === srcCanvas) c = PW.cloneCanvas(c);
    if (o.grayscale) PW.putData(PW.px.grayscale(PW.getData(c)), c);
    watermark(c, o);
    return c;
  }

  function two(n) { return String(n).padStart(2, '0'); }
  function today() { const d = new Date(); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
  /** Build a file name from the pattern. The extension is added unless the pattern already ends with it. */
  function makeName(pattern, src, i, o, w, hh, fmt) {
    const ext = EXT[fmt];
    const n = String((Math.round(+o.start) || 0) + i).padStart(Math.max(0, Math.min(12, Math.round(+o.pad) || 0)), '0');
    let s = String(pattern || '{name}').replace(/\{(name|n|w|h|date|ext)\}/g, (m, k) => (
      k === 'name' ? src.base : k === 'n' ? n : k === 'w' ? w : k === 'h' ? hh : k === 'date' ? today() : ext));
    s = s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '');
    if (!s) s = src.base || 'image';
    return new RegExp('\\.' + ext + '$', 'i').test(s) ? s : s + '.' + ext;
  }

  async function processOne(src, o, i) {
    const c = pipeline(src.canvas, src.width, src.height, o, 1);
    const fmt = outFormat(src, o);
    const blob = await PW.encode(c, fmt, { quality: o.quality / 100, background: fmt === 'jpeg' || fmt === 'bmp' ? o.bg : null });
    return { name: makeName(o.pattern, src, i, o, c.width, c.height, fmt), blob, width: c.width, height: c.height, canvas: c };
  }

  PW.addStyle('batch-images', `
    .bt-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .bt-table th { text-align: left; font-weight: 600; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
    .bt-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); }
    .bt-table tr:last-child td { border-bottom: 0; }
    .bt-table .num { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
    .bt-table .nm { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bt-table tfoot td { font-weight: 650; border-top: 1px solid var(--line-2); }
    .bt-card { padding: 0; overflow: hidden; }
    .bt-card h3 { padding: 14px 16px 2px; }
    .bt-card .bt-empty { padding: 4px 16px 16px; color: var(--muted); font-size: 13px; margin: 0; }
    .bt-scroll { overflow-x: auto; }
    .bt-tokens { display: flex; flex-wrap: wrap; gap: 5px; }
    .bt-tokens button { font-family: var(--mono); font-size: 12px; padding: 3px 8px; border-radius: 7px; border: 1px solid var(--line); background: #fff; cursor: pointer; color: var(--ink-2); }
    .bt-tokens button:hover { border-color: var(--ink); color: var(--ink); }
    .bt-actions { display: flex; flex-direction: column; gap: 8px; }
  `);

  PW.define('batch-images', {
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:batch-images', {}));
      let sel = 0, panel, strip, tbody, tfoot, emptyNote, progress, runBtn, againBtn, lastZip = null;
      const save = PW.debounce(() => PW.store.set('opts:batch-images', o), 300);
      const ready = (async () => {
        canWebp = await PW.canEncode('webp'); canAvif = await PW.canEncode('avif');
        if ((o.format === 'webp' && !canWebp) || (o.format === 'avif' && !canAvif)) o.format = 'keep';
      })();

      const sh = PW.shell(root, {
        multiple: true, accept: 'image/*', title: 'Drop a batch of images', icon: 'layers',
        hint: 'Add as many as you like. Every image goes through the same steps.',
        async onReady(sh) {
          await ready;
          strip = PW.ui.fileStrip({
            reorder: true, accept: 'image/*',
            onAdd: (f) => sh.load(f),
            onSelect: (i) => { sel = i; strip.render(sh.items, sel); preview(); },
            onRemove: (i) => { sh.items.splice(i, 1); if (!sh.items.length) { sh.ws.reset.click(); return; } sel = Math.min(sel, sh.items.length - 1); changed(); },
            onReorder: (a, b) => { const [m] = sh.items.splice(a, 1); sh.items.splice(b, 0, m); sel = b; changed(); },
          });
          sh.main.insertBefore(strip, sh.stage);
          tbody = h('tbody'); tfoot = h('tfoot');
          emptyNote = h('p', { class: 'bt-empty' }, 'Press Process to run every image through the steps. The summary shows up here.');
          sh.main.appendChild(h('div', { class: 'out-card bt-card' }, h('h3', null, 'Summary'), emptyNote,
            h('div', { class: 'bt-scroll' }, h('table', { class: 'bt-table' },
              h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Original'), h('th', null, 'New name'), h('th', null, 'Size in pixels'), h('th', null, 'Before'), h('th', null, 'After'), h('th', null, 'Change'))),
              tbody, tfoot))));

          const fmts = [['keep', 'Keep'], ['png', 'PNG'], ['jpeg', 'JPG']].concat(canWebp ? [['webp', 'WebP']] : [], canAvif ? [['avif', 'AVIF']] : [], [['bmp', 'BMP']]);
          const tokenBtns = h('div', { class: 'bt-tokens' }, ['{name}', '{n}', '{w}', '{h}', '{date}', '{ext}'].map((tk) =>
            h('button', { type: 'button', title: 'Add ' + tk, onClick: () => { o.pattern = (o.pattern || '') + (o.pattern && tk !== '{ext}' ? '-' : '') + tk; panel.refresh(); changed(); } }, tk)));
          panel = PW.ui.panel([
            { type: 'section', label: 'Resize' },
            { type: 'seg', key: 'resize', label: 'Resize', options: [['none', 'Keep'], ['max', 'Fit within'], ['percent', 'Percent']] },
            { type: 'row', when: (s) => s.resize === 'max', items: [
              { type: 'number', key: 'maxW', label: 'Max width', min: 0, unit: 'px' },
              { type: 'number', key: 'maxH', label: 'Max height', min: 0, unit: 'px' },
            ] },
            { type: 'note', when: (s) => s.resize === 'max', text: 'Smaller images are left as they are. Use 0 for no limit on a side.' },
            { type: 'slider', key: 'percent', label: 'Scale', min: 1, max: 200, unit: '%', reset: 50, when: (s) => s.resize === 'percent' },
            { type: 'section', label: 'Rotate and flip' },
            { type: 'seg', key: 'rotate', label: 'Rotate', options: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']] },
            { type: 'row', items: [{ type: 'toggle', key: 'flipH', label: 'Flip horizontal' }, { type: 'toggle', key: 'flipV', label: 'Flip vertical' }] },
            { type: 'toggle', key: 'grayscale', label: 'Black and white' },
            { type: 'section', label: 'Watermark' },
            { type: 'toggle', key: 'wm', label: 'Add a text watermark' },
            { type: 'text', key: 'wmText', label: 'Text', maxlength: 120, when: (s) => s.wm },
            { type: 'select', key: 'wmPos', label: 'Position', options: POS, when: (s) => s.wm },
            { type: 'row', when: (s) => s.wm, items: [
              { type: 'slider', key: 'wmOpacity', label: 'Opacity', min: 5, max: 100, unit: '%', reset: 60 },
              { type: 'slider', key: 'wmSize', label: 'Size', min: 1, max: 20, unit: '%', reset: 5 },
            ] },
            { type: 'select', key: 'wmFont', label: 'Font', options: PW.FONTS, when: (s) => s.wm },
            { type: 'color', key: 'wmColor', label: 'Text colour', when: (s) => s.wm, swatches: ['#ffffff', '#000000', '#e0552e', '#1f6b5c', '#f6c344'] },
            { type: 'section', label: 'Format' },
            { type: 'seg', key: 'format', label: 'Save as', options: fmts },
            { type: 'note', when: (s) => s.format === 'keep', text: 'JPG, PNG' + (canWebp ? ', WebP' : '') + (canAvif ? ', AVIF' : '') + ' and BMP keep their format. Others, such as GIF and SVG, become PNG.' },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 85, when: (s) => s.format === 'keep' || /jpeg|webp|avif/.test(s.format), hint: 'Used for JPG, WebP and AVIF.' },
            { type: 'color', key: 'bg', label: 'Background for JPG and BMP', when: (s) => s.format === 'keep' || s.format === 'jpeg' || s.format === 'bmp', swatches: ['#ffffff', '#000000', '#f6f2eb'] },
            { type: 'section', label: 'Rename' },
            { type: 'text', key: 'pattern', label: 'File name pattern', placeholder: '{name}' },
            { type: 'custom', render: () => tokenBtns },
            { type: 'row', items: [
              { type: 'number', key: 'start', label: 'Start at', min: 0, step: 1 },
              { type: 'number', key: 'pad', label: 'Digits', min: 1, max: 8, step: 1 },
            ] },
            { type: 'note', text: (s) => exampleName(s) },
            { type: 'note', text: 'Every file is re-encoded, so EXIF and other metadata (camera, GPS location) are removed.' },
          ], o, () => { save(); changed(); });
          sh.panelBody.appendChild(panel);

          progress = PW.ui.progress();
          runBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block' }, PW.icon('folder-down', 18), h('span', null, 'Process and download ZIP'));
          againBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block', hidden: true }, PW.icon('download', 17), 'Download the ZIP again');
          runBtn.addEventListener('click', () => runAll(true));
          againBtn.addEventListener('click', () => { if (lastZip) PW.download(lastZip, zipName()); });
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Process')),
            h('div', { class: 'bt-actions' }, runBtn, againBtn), progress));
        },
        async onLoad(items, sh) {
          await ready;
          strip.render(sh.items, sel);
          changed();
        },
        onReset() { sel = 0; lastZip = null; },
      });

      function exampleName(s) {
        const src = sh.items[0]; if (!src) return '';
        const f = finalSize(src.width, src.height, s);
        return 'First file: ' + makeName(s.pattern, src, 0, s, f.w, f.h, outFormat(src, s));
      }
      function zipName() { return 'batch-' + today() + '.zip'; }

      function changed() {
        lastZip = null;
        if (againBtn) againBtn.hidden = true;
        if (strip) strip.render(sh.items, sel);
        if (runBtn) runBtn.lastChild.textContent = 'Process ' + sh.items.length + (sh.items.length === 1 ? ' image' : ' images') + ' and download ZIP';
        if (panel) panel.refresh();
        if (tbody) { PW.clear(tbody); PW.clear(tfoot); emptyNote.hidden = false; }
        preview();
      }

      const preview = PW.debounce(async () => {
        const src = sh.items[sel]; if (!src || !sh.stage) return;
        if (o.wm) await PW.fontsReady('600 32px "' + o.wmFont + '"');
        const f = finalSize(src.width, src.height, o);
        const k = Math.min(1, 1400 / Math.max(f.w, f.h));
        // draw from a smaller copy of the source when the preview is small
        const r = resized(src.width, src.height, o);
        const base = k < 1 ? PW.cloneCanvas(src.canvas, Math.max(1, Math.round(r.w * k * 1.5)), Math.max(1, Math.round(r.h * k * 1.5))) : src.canvas;
        const c = pipeline(base, src.width, src.height, o, k);
        sh.stage.show(c);
        sh.stage.caption(src.name + ' → ' + makeName(o.pattern, src, sel, o, f.w, f.h, outFormat(src, o)) + ' · ' + f.w + ' × ' + f.h);
      }, 120);

      async function runAll(download) {
        if (!sh.items.length) return null;
        runBtn.disabled = true;
        const out = [], n = sh.items.length;
        PW.clear(tbody); PW.clear(tfoot); emptyNote.hidden = true;
        let before = 0, after = 0;
        try {
          if (o.wm) await PW.fontsReady('600 32px "' + o.wmFont + '"');
          for (let i = 0; i < n; i++) {
            const src = sh.items[i];
            progress.set(i / n, 'Processing ' + (i + 1) + ' of ' + n + ': ' + src.name);
            await PW.nextFrame();
            try {
              const r = await processOne(src, o, i);
              out.push(r);
              before += src.size || 0; after += r.blob.size;
              const ch = src.size ? Math.round((r.blob.size / src.size - 1) * 100) : null;
              tbody.appendChild(h('tr', null,
                h('td', { class: 'num' }, i + 1),
                h('td', { class: 'nm', title: src.name }, src.name),
                h('td', { class: 'nm', title: r.name }, r.name),
                h('td', { class: 'num' }, src.width + '×' + src.height + ' → ' + r.width + '×' + r.height),
                h('td', { class: 'num' }, src.size ? PW.formatBytes(src.size) : 'n/a'),
                h('td', { class: 'num' }, PW.formatBytes(r.blob.size)),
                h('td', null, ch == null ? '' : h('span', { class: 'tag ' + (ch < 0 ? 'good' : ch > 0 ? 'warn' : '') }, (ch > 0 ? '+' : ch < 0 ? '−' : '') + Math.abs(ch) + '%'))));
            } catch (e) {
              tbody.appendChild(h('tr', null, h('td', { class: 'num' }, i + 1), h('td', { class: 'nm' }, src.name), h('td', { colspan: 5 }, h('span', { class: 'tag bad' }, e.message))));
            }
          }
          const ch = before ? Math.round((after / before - 1) * 100) : null;
          tfoot.appendChild(h('tr', null, h('td', null, ''), h('td', null, n + ' files'), h('td', null, out.length + ' saved'), h('td', null, ''),
            h('td', { class: 'num' }, before ? PW.formatBytes(before) : 'n/a'), h('td', { class: 'num' }, PW.formatBytes(after)),
            h('td', null, ch == null ? '' : h('span', { class: 'tag ' + (ch < 0 ? 'good' : 'warn') }, (ch > 0 ? '+' : ch < 0 ? '−' : '') + Math.abs(ch) + '%'))));
          progress.set(1, 'Zipping…');
          lastZip = await PW.zip(out.map((r) => ({ name: r.name, blob: r.blob })));
          if (download) PW.download(lastZip, zipName());
          progress.set(1, 'Done. ' + out.length + ' files, ' + PW.formatBytes(lastZip.size) + ' ZIP'); progress.done();
          againBtn.hidden = false;
        } catch (e) { PW.toast(e.message, 'error'); }
        runBtn.disabled = false;
        return out;
      }

      return { load: sh.load, opts: o, shell: sh, runAll };
    },

    pipeline, makeName, processOne, finalSize,

    async selfTest(t) {
      const PW = t.PW, a = t.small('photo.jpg', 400), b = t.small('logo.png', 200);
      a.type = 'image/jpeg'; a.base = 'photo'; b.base = 'logo';
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const rot = pipeline(a.canvas, a.width, a.height, o({ resize: 'max', maxW: 200, maxH: 200, rotate: 90 }));
      const gray = pipeline(a.canvas, a.width, a.height, o({ resize: 'none', grayscale: true }));
      const gd = PW.getData(gray).data; let grayOk = true;
      for (let i = 0; i < gd.length; i += 4 * 97) if (gd[i] !== gd[i + 1] || gd[i + 1] !== gd[i + 2]) { grayOk = false; break; }
      const plain = pipeline(a.canvas, a.width, a.height, o({ resize: 'none' }));
      const wm = pipeline(a.canvas, a.width, a.height, o({ resize: 'none', wm: true, wmText: 'SAMPLE', wmPos: 'center', wmOpacity: 100, wmSize: 15, wmColor: '#000000' }));
      const flip = pipeline(a.canvas, a.width, a.height, o({ resize: 'none', flipH: true }));
      const fd = PW.getData(flip).data, ad = PW.getData(a.canvas).data, wdt = a.width;
      const flipOk = [0, 5, 50].every((y) => [0, 3, 20].every((x) => { const i = (y * wdt + x) * 4, j = (y * wdt + (wdt - 1 - x)) * 4; return Math.abs(fd[i] - ad[j]) < 3; }));
      const name = makeName('trip-{n}-{w}x{h}', a, 4, o({ start: 1, pad: 3 }), 200, 133, 'jpeg');
      const keepPng = await processOne(b, o({ format: 'keep', pattern: '{name}' }), 0);
      // UI flow: two images through the whole pipeline into a ZIP
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg'], t.files['logo.png']]);
      Object.assign(api.opts, { resize: 'percent', percent: 25, format: 'jpeg', pattern: 'img-{n}', start: 1, pad: 2 });
      const n0 = t.downloads.length;
      const res = await api.runAll(true);
      const zip = t.downloads[n0];
      const fflate = await PW.lib('fflate');
      const files = zip ? fflate.unzipSync(await t.blobBytes(zip.blob)) : {};
      const names = Object.keys(files).sort();
      host.remove();
      return [
        { name: 'fit within then rotate 90 swaps the sides', ok: rot.width === Math.round(a.height * 200 / a.width) && rot.height === 200, info: rot.width + 'x' + rot.height },
        { name: 'black and white makes equal channels', ok: grayOk },
        { name: 'horizontal flip mirrors the pixels', ok: flipOk },
        { name: 'watermark changes the image', ok: t.diff(plain, wm) > 0.002, info: t.diff(plain, wm).toFixed(4) },
        { name: 'rename tokens and padding', ok: name === 'trip-005-200x133.jpg', info: name },
        { name: 'keep format leaves PNG as PNG', ok: keepPng.name === 'logo.png' && keepPng.blob.type === 'image/png' },
        { name: 'ZIP has the renamed JPG files', ok: names.join(',') === 'img-01.jpg,img-02.jpg' && files['img-01.jpg'][0] === 0xff && res.length === 2 && res[0].width === 400, info: names.join(',') + ' ' + (res && res[0] && res[0].width) },
      ];
    },
  });
})(window.PW);
