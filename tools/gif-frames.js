/* GIF Frame Extractor: split an animated GIF into full frames.
 * Frames are composited with each frame's disposal method, so partial and transparent frames come out whole.
 * Info, a frame grid with delays, selection tools, PNG/JPG/WebP downloads (single, selected or all as ZIP),
 * sprite sheets (row, column or grid with padding) and a new GIF from the selected frames. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = { format: 'png', quality: 92, bg: '#ffffff', sheet: 'row', cols: 4, pad: 0, sheetBg: '#ffffff', sheetClear: true, sheetFrom: 'selected', nth: 2 };

  /** Find the NETSCAPE/ANIMEXTS loop count. null when the file has none (plays once), 0 = forever. */
  function loopCount(bytes) {
    for (let i = 13; i < bytes.length - 18; i++) {
      if (bytes[i] !== 0x21 || bytes[i + 1] !== 0xff || bytes[i + 2] !== 0x0b) continue;
      const id = String.fromCharCode(...bytes.slice(i + 3, i + 14));
      if ((id === 'NETSCAPE2.0' || id === 'ANIMEXTS1.0') && bytes[i + 14] === 3 && bytes[i + 15] === 1) return bytes[i + 16] | (bytes[i + 17] << 8);
    }
    return null;
  }

  /** Decode every frame into a full canvas, applying disposal and transparency. */
  async function decodeGif(buffer) {
    const gifuct = await PW.lib('gifuct');
    const bytes = new Uint8Array(buffer);
    if (String.fromCharCode(...bytes.slice(0, 3)) !== 'GIF') throw new Error('This file is not a GIF.');
    const parsed = gifuct.parseGIF(bytes);
    const W = parsed.lsd.width, H = parsed.lsd.height;
    const raw = parsed.frames.filter((f) => f.image);
    const parts = gifuct.decompressFrames(parsed, false);
    if (!parts.length) throw new Error('No frames were found in this GIF.');
    let buf = new Uint8ClampedArray(W * H * 4);
    const frames = [];
    parts.forEach((p, n) => {
      const gce = raw[n] && raw[n].gce;
      const disposal = gce ? gce.extras.disposal : 0;
      const delay = gce ? gce.delay * 10 : 0;
      const saved = disposal === 3 ? buf.slice() : null;
      const { left, top, width, height } = p.dims, tIdx = p.transparentIndex, table = p.colorTable || [];
      for (let y = 0; y < height; y++) {
        const yy = top + y; if (yy >= H) break;
        for (let x = 0; x < width; x++) {
          const xx = left + x; if (xx >= W) continue;
          const k = p.pixels[y * width + x];
          if (k === tIdx) continue;
          const c = table[k]; if (!c) continue;
          const o = (yy * W + xx) * 4;
          buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
        }
      }
      const img = PW.newImageData(W, H); img.data.set(buf);
      frames.push({ canvas: PW.putData(img), delay, effective: delay <= 10 ? 100 : delay, disposal, rect: p.dims });
      if (disposal === 2) {
        for (let y = top; y < Math.min(H, top + height); y++) buf.fill(0, (y * W + left) * 4, (y * W + Math.min(W, left + width)) * 4);
      } else if (disposal === 3 && saved) buf = saved;
    });
    return { width: W, height: H, frames, loop: loopCount(bytes), size: bytes.length };
  }

  /** Lay frames out in a sheet. o: { sheet: 'row'|'column'|'grid', cols, pad, clear, bg } */
  function spriteSheet(canvases, o) {
    const n = canvases.length, fw = canvases[0].width, fh = canvases[0].height, pad = Math.max(0, Math.round(+o.pad || 0));
    const cols = o.sheet === 'column' ? 1 : o.sheet === 'grid' ? PW.clamp(Math.round(+o.cols || 1), 1, n) : n;
    const rows = Math.ceil(n / cols);
    const c = PW.createCanvas(cols * fw + (cols - 1) * pad, rows * fh + (rows - 1) * pad), x = PW.ctx2d(c);
    if (!o.clear) { x.fillStyle = o.bg || '#ffffff'; x.fillRect(0, 0, c.width, c.height); }
    canvases.forEach((f, i) => x.drawImage(f, (i % cols) * (fw + pad), Math.floor(i / cols) * (fh + pad)));
    return { canvas: c, cols, rows };
  }

  /** Re-encode full frames as a GIF with their delays and loop count. */
  async function framesToGif(canvases, delays, loop) {
    const gifenc = await PW.lib('gifenc');
    const enc = gifenc.GIFEncoder();
    const repeat = loop == null ? -1 : loop;
    canvases.forEach((cv, i) => {
      const raw = PW.getData(cv).data, d = new Uint8Array(raw.buffer, raw.byteOffset, raw.length), n = d.length / 4;
      let clear = 0; for (let k = 0; k < n; k++) if (d[k * 4 + 3] < 128) clear++;
      let pal, idx, ti = -1;
      if (!clear) { pal = gifenc.quantize(d, 256); idx = gifenc.applyPalette(d, pal); }
      else {
        const op = new Uint8Array(Math.max(1, n - clear) * 4);
        for (let k = 0, j = 0; k < n; k++) if (d[k * 4 + 3] >= 128) { op[j++] = d[k * 4]; op[j++] = d[k * 4 + 1]; op[j++] = d[k * 4 + 2]; op[j++] = 255; }
        pal = clear === n ? [[0, 0, 0]] : gifenc.quantize(op, 255);
        idx = gifenc.applyPalette(d, pal); ti = pal.length; pal = pal.concat([[0, 0, 0]]);
        for (let k = 0; k < n; k++) if (d[k * 4 + 3] < 128) idx[k] = ti;
      }
      enc.writeFrame(idx, cv.width, cv.height, { palette: pal, delay: delays[i], repeat, transparent: ti >= 0, transparentIndex: Math.max(0, ti), dispose: ti >= 0 ? 2 : -1 });
    });
    enc.finish();
    return new Blob([enc.bytes()], { type: 'image/gif' });
  }

  function loopText(l) { return l == null ? 'Plays once' : l === 0 ? 'Repeats forever' : 'Plays ' + (l + 1) + ' times'; }

  PW.addStyle('gif-frames', `
    .gx-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .gx-bar .gx-pos { font-family: var(--mono); font-size: 12.5px; color: var(--muted); margin-right: auto; }
    .gx-bar .seg { width: auto; }
    .gx-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .gx-head h3 { margin: 0; }
    .gx-tools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .gx-nth { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink-2); }
    .gx-nth input { width: 62px; padding: 5px 8px; font-family: var(--mono); font-size: 13px; }
    .gx-grid { grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); }
    .gx-grid figure { position: relative; cursor: pointer; transition: box-shadow .15s, opacity .15s; user-select: none; }
    .gx-grid figure:not(.on) { opacity: .5; }
    .gx-grid figure.on { box-shadow: 0 0 0 2px var(--ink); }
    .gx-grid figure.cur { box-shadow: 0 0 0 2px var(--persimmon); }
    .gx-grid figure canvas { width: 100%; height: auto; max-height: 110px; object-fit: contain; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 12px 12px; border-radius: 6px; }
    .gx-check { position: absolute; top: 12px; left: 12px; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; background: rgba(255,255,255,.9); box-shadow: 0 0 0 1px var(--line-2); color: var(--ink); }
    .gx-grid figure.on .gx-check { background: var(--ink); color: #fff; box-shadow: none; }
    .gx-dl { position: absolute; top: 10px; right: 10px; width: 26px; height: 26px; border-radius: 8px; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.92); box-shadow: 0 0 0 1px var(--line); cursor: pointer; opacity: 0; transition: opacity .15s; }
    .gx-grid figure:hover .gx-dl, .gx-dl:focus-visible { opacity: 1; }
    .gx-actions { display: flex; flex-direction: column; gap: 8px; }
  `);

  PW.define('gif-frames', {
    testFiles: ['animation.gif'],
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:gif-frames', {}));
      let gif = null, base = 'animation', cur = 0, selected = new Set(), playing = false, timer = null, view = 'frame';
      let infoEl, gridEl, selCount, posEl, playBtn, panel, viewSeg, sheetNote, canWebp = false;
      const save = PW.debounce(() => PW.store.set('opts:gif-frames', o), 300);
      const ready = PW.canEncode('webp').then((v) => { canWebp = v; if (!v && o.format === 'webp') o.format = 'png'; });

      const sh = PW.shell(root, {
        mode: 'file', accept: 'image/gif', title: 'Drop an animated GIF', icon: 'images',
        hint: 'See every frame with its delay, then save frames, a sprite sheet or a shorter GIF.',
        async onReady(sh) {
          await ready;
          const btn = (icon, title, fn) => h('button', { type: 'button', class: 'icon-btn', title, onClick: fn }, PW.icon(icon, 16));
          posEl = h('span', { class: 'gx-pos' });
          playBtn = h('button', { type: 'button', class: 'btn btn-soft btn-sm' });
          playBtn.addEventListener('click', () => { playing = !playing; paintPlay(); if (playing) { view = 'frame'; paintView(); tick(); } else clearTimeout(timer); });
          viewSeg = PW.ui.panel([{ type: 'seg', key: 'v', options: [['frame', 'Frame'], ['sheet', 'Sprite sheet']] }], { v: view }, (k, s) => { view = s.v; if (view === 'sheet') { playing = false; paintPlay(); clearTimeout(timer); } paintView(); });
          sh.main.insertBefore(h('div', { class: 'gx-bar' },
            btn('arrow-left', 'Previous frame', () => step(-1)), playBtn, btn('arrow-right', 'Next frame', () => step(1)), posEl, viewSeg), sh.stage.nextSibling);
          paintPlay();
          infoEl = h('table', { class: 'kv' });
          sh.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'About this GIF'), infoEl));
          gridEl = h('div', { class: 'grid-out gx-grid' });
          selCount = h('span', { class: 'tag' });
          const nth = h('input', { type: 'number', class: 'input', min: 2, max: 999, value: o.nth });
          nth.addEventListener('change', () => { o.nth = Math.max(2, Math.round(+nth.value) || 2); nth.value = o.nth; save(); });
          const tb = (label, fn) => h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { fn(); paintSel(); } }, label);
          sh.main.appendChild(h('div', { class: 'out-card' },
            h('div', { class: 'gx-head' }, h('h3', null, 'Frames ', selCount), h('div', { class: 'gx-tools' },
              tb('All', () => gif.frames.forEach((_, i) => selected.add(i))),
              tb('None', () => selected.clear()),
              tb('Invert', () => gif.frames.forEach((_, i) => (selected.has(i) ? selected.delete(i) : selected.add(i)))),
              h('span', { class: 'gx-nth' }, 'Every', nth, tb('Pick', () => { selected.clear(); for (let i = 0; i < gif.frames.length; i += o.nth) selected.add(i); })))),
            gridEl));

          const fmts = [['png', 'PNG'], ['jpeg', 'JPG']].concat(canWebp ? [['webp', 'WebP']] : []);
          sheetNote = h('p', { class: 'panel-note' });
          panel = PW.ui.panel([
            { type: 'section', label: 'Save frames' },
            { type: 'seg', key: 'format', label: 'Format', options: fmts },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 92, when: (s) => s.format !== 'png' },
            { type: 'color', key: 'bg', label: 'Background for see-through parts', when: (s) => s.format === 'jpeg', swatches: ['#ffffff', '#000000', '#f6f2eb'] },
            { type: 'button', label: 'Download this frame', icon: 'download', onClick: () => downloadFrame(cur) },
            { type: 'button', label: 'Download selected as ZIP', icon: 'folder-down', style: 'btn-primary', onClick: () => downloadZip(true) },
            { type: 'button', label: 'Download all as ZIP', icon: 'folder-down', onClick: () => downloadZip(false) },
            { type: 'section', label: 'Sprite sheet' },
            { type: 'seg', key: 'sheet', label: 'Layout', options: [['row', 'Row'], ['column', 'Column'], ['grid', 'Grid']] },
            { type: 'number', key: 'cols', label: 'Columns', min: 1, max: 200, when: (s) => s.sheet === 'grid' },
            { type: 'slider', key: 'pad', label: 'Padding between frames', min: 0, max: 64, unit: ' px', reset: 0 },
            { type: 'seg', key: 'sheetFrom', label: 'Frames to use', options: [['selected', 'Selected'], ['all', 'All']] },
            { type: 'toggle', key: 'sheetClear', label: 'Transparent background' },
            { type: 'color', key: 'sheetBg', label: 'Sheet background', when: (s) => !s.sheetClear, swatches: ['#ffffff', '#000000', '#f6f2eb'] },
            { type: 'custom', render: () => sheetNote },
            { type: 'button', label: 'Download sprite sheet (PNG)', icon: 'layout-grid', onClick: downloadSheet },
            { type: 'section', label: 'New GIF' },
            { type: 'note', text: 'Makes a GIF from the selected frames only, keeping their delays and the loop setting.' },
            { type: 'button', label: 'Download GIF of selected frames', icon: 'film', onClick: downloadGif },
          ], o, (k) => { save(); if (['sheet', 'cols', 'pad', 'sheetFrom', 'sheetClear', 'sheetBg'].includes(k)) { view = 'sheet'; viewSeg.set('v', 'sheet'); playing = false; paintPlay(); clearTimeout(timer); } paintView(); });
          sh.panelBody.appendChild(panel);
        },
        async onLoad(items) {
          await ready;
          const f = items[0];
          try { gif = await decodeGif(await f.arrayBuffer()); }
          catch (e) { PW.toast(e.message || 'This GIF could not be read.', 'error'); sh.ws.reset.click(); return; }
          base = PW.baseName(f.name || 'animation');
          cur = 0; selected = new Set(gif.frames.map((_, i) => i)); playing = false; clearTimeout(timer); view = 'frame'; viewSeg.set('v', 'frame');
          paintInfo(); paintGrid(); paintPlay(); paintView();
        },
        onReset() { gif = null; clearTimeout(timer); playing = false; },
      });

      function digits() { return Math.max(3, String(gif.frames.length).length); }
      function frameName(i, fmt) { return base + '-frame-' + String(i + 1).padStart(digits(), '0') + '.' + (fmt === 'jpeg' ? 'jpg' : fmt); }
      function encodeFrame(i) { return PW.encode(gif.frames[i].canvas, o.format, { quality: o.quality / 100, background: o.format === 'jpeg' ? o.bg : null }); }
      function sheetFrames() {
        const idx = o.sheetFrom === 'all' ? gif.frames.map((_, i) => i) : Array.from(selected).sort((a, b) => a - b);
        return idx.map((i) => gif.frames[i].canvas);
      }

      function paintPlay() { PW.clear(playBtn).append(PW.icon(playing ? 'pause' : 'play', 15), h('span', null, playing ? 'Pause' : 'Play')); }
      function step(d) { if (!gif) return; playing = false; paintPlay(); clearTimeout(timer); cur = (cur + d + gif.frames.length) % gif.frames.length; view = 'frame'; viewSeg.set('v', 'frame'); paintView(); }
      function tick() {
        if (!gif || !playing || !document.body.contains(root)) return;
        timer = setTimeout(() => { cur = (cur + 1) % gif.frames.length; paintView(); tick(); }, gif.frames[cur].effective);
      }

      function paintView() {
        if (!gif || !sh.stage) return;
        const all = PW.$$('figure', gridEl);
        all.forEach((f, i) => f.classList.toggle('cur', i === cur && view === 'frame'));
        if (view === 'sheet') {
          const list = sheetFrames();
          if (!list.length) { sheetNote.textContent = 'Select at least one frame.'; return; }
          const s = spriteSheet(list, { sheet: o.sheet, cols: o.cols, pad: o.pad, clear: o.sheetClear, bg: o.sheetBg });
          sheetNote.textContent = list.length + ' frames, ' + s.cols + ' × ' + s.rows + ' cells, ' + s.canvas.width + ' × ' + s.canvas.height + ' px.';
          sh.stage.show(s.canvas);
          sh.stage.caption('Sprite sheet · ' + s.canvas.width + ' × ' + s.canvas.height + ' · ' + list.length + ' frames');
          posEl.textContent = '';
          return;
        }
        const f = gif.frames[cur];
        sh.stage.show(PW.cloneCanvas(f.canvas));
        sh.stage.caption('Frame ' + (cur + 1) + ' of ' + gif.frames.length + ' · ' + f.effective + ' ms' + (f.delay !== f.effective ? ' (stored as ' + f.delay + ' ms)' : ''));
        posEl.textContent = (cur + 1) + ' / ' + gif.frames.length;
        const sheetList = sheetFrames();
        if (sheetList.length) { const fw = gif.width, fh = gif.height, n = sheetList.length, pad = Math.round(o.pad) || 0; const cols = o.sheet === 'column' ? 1 : o.sheet === 'grid' ? PW.clamp(Math.round(o.cols) || 1, 1, n) : n, rows = Math.ceil(n / cols); sheetNote.textContent = n + ' frames, ' + cols + ' × ' + rows + ' cells, ' + (cols * fw + (cols - 1) * pad) + ' × ' + (rows * fh + (rows - 1) * pad) + ' px.'; }
        else sheetNote.textContent = 'Select at least one frame.';
      }

      function paintInfo() {
        const total = gif.frames.reduce((a, f) => a + f.effective, 0);
        const rows = [['Size', gif.width + ' × ' + gif.height + ' px'], ['Frames', gif.frames.length], ['Length', (total / 1000).toFixed(2) + ' s per loop'],
          ['Average speed', (gif.frames.length / (total / 1000)).toFixed(1) + ' fps'], ['Looping', loopText(gif.loop)], ['File size', PW.formatBytes(gif.size)]];
        PW.clear(infoEl).appendChild(h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v))))));
      }

      function paintGrid() {
        PW.clear(gridEl);
        gif.frames.forEach((f, i) => {
          const t = PW.fit(f.canvas.width, f.canvas.height, 200, 200);
          const dl = h('button', { type: 'button', class: 'gx-dl', title: 'Download frame ' + (i + 1) }, PW.icon('download', 14));
          dl.addEventListener('click', (e) => { e.stopPropagation(); downloadFrame(i); });
          const fig = h('figure', { class: 'on', title: 'Click to select, double-click to view' },
            PW.cloneCanvas(f.canvas, t.width, t.height), h('span', { class: 'gx-check' }, PW.icon('check', 13)), dl,
            h('figcaption', null, '#' + (i + 1) + ' · ' + f.effective + ' ms'));
          fig.addEventListener('click', () => { selected.has(i) ? selected.delete(i) : selected.add(i); cur = i; playing = false; paintPlay(); clearTimeout(timer); paintSel(); });
          gridEl.appendChild(fig);
        });
        paintSel();
      }
      function paintSel() {
        if (!gif) return;
        PW.$$('figure', gridEl).forEach((f, i) => f.classList.toggle('on', selected.has(i)));
        selCount.textContent = selected.size + ' of ' + gif.frames.length + ' selected';
        paintView();
      }

      async function downloadFrame(i) {
        if (!gif) return;
        try { PW.download(await encodeFrame(i), frameName(i, o.format)); } catch (e) { PW.toast(e.message, 'error'); }
      }
      async function downloadZip(onlySelected) {
        if (!gif) return;
        const idx = onlySelected ? Array.from(selected).sort((a, b) => a - b) : gif.frames.map((_, i) => i);
        if (!idx.length) { PW.toast('Select at least one frame first.', 'error'); return; }
        try {
          const files = [];
          for (const i of idx) files.push({ name: frameName(i, o.format), blob: await encodeFrame(i) });
          PW.download(await PW.zip(files), base + '-frames.zip');
        } catch (e) { PW.toast(e.message, 'error'); }
      }
      async function downloadSheet() {
        if (!gif) return;
        const list = sheetFrames();
        if (!list.length) { PW.toast('Select at least one frame first.', 'error'); return; }
        const s = spriteSheet(list, { sheet: o.sheet, cols: o.cols, pad: o.pad, clear: o.sheetClear, bg: o.sheetBg });
        PW.download(await PW.encode(s.canvas, 'png'), base + '-sprite-' + s.cols + 'x' + s.rows + '.png');
      }
      async function downloadGif() {
        if (!gif) return;
        const idx = Array.from(selected).sort((a, b) => a - b);
        if (!idx.length) { PW.toast('Select at least one frame first.', 'error'); return; }
        try {
          const blob = await framesToGif(idx.map((i) => gif.frames[i].canvas), idx.map((i) => gif.frames[i].effective), gif.loop);
          PW.download(blob, base + '-' + idx.length + '-frames.gif');
        } catch (e) { PW.toast(e.message, 'error'); }
      }

      return { load: sh.load, opts: o, shell: sh, get gif() { return gif; }, selected: () => selected, select: (list) => { selected = new Set(list); paintSel(); }, downloadZip, downloadSheet, downloadGif };
    },

    decodeGif, spriteSheet, framesToGif, loopCount,

    async selfTest(t) {
      const PW = t.PW, gifenc = await PW.lib('gifenc'), fflate = await PW.lib('fflate');
      const g = await decodeGif(await t.files['animation.gif'].arrayBuffer());
      const moved = t.diff(g.frames[0].canvas, g.frames[4].canvas);
      // disposal check: frame 1 is solid red; frame 2 is clear except one blue pixel.
      const mk = (dispose) => {
        const enc = gifenc.GIFEncoder(), red = new Uint8Array(16).fill(0);
        enc.writeFrame(red, 4, 4, { palette: [[255, 0, 0], [0, 0, 255]], delay: 100, dispose });
        const f2 = new Uint8Array(16).fill(0); f2[5] = 1;
        enc.writeFrame(f2, 4, 4, { palette: [[0, 0, 0], [0, 0, 255]], delay: 100, transparent: true, transparentIndex: 0, dispose: 1 });
        enc.finish(); return enc.bytes();
      };
      const keep = await decodeGif(mk(1)), clear = await decodeGif(mk(2));
      const px = (c, i) => Array.from(PW.getData(c).data.slice(i * 4, i * 4 + 4)).join(',');
      const sheet = spriteSheet(g.frames.map((f) => f.canvas), { sheet: 'row', pad: 4, clear: true });
      const grid = spriteSheet(g.frames.map((f) => f.canvas), { sheet: 'grid', cols: 3, pad: 2, clear: false, bg: '#000000' });
      // UI: select every other frame, then ZIP and GIF
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['animation.gif']]);
      api.select([0, 2, 4, 6]);
      api.opts.format = 'png';
      const n0 = t.downloads.length;
      await api.downloadZip(true); await api.downloadGif(); await api.downloadSheet();
      const [zipDl, gifDl, sheetDl] = t.downloads.slice(n0);
      const names = zipDl ? Object.keys(fflate.unzipSync(await t.blobBytes(zipDl.blob))).sort() : [];
      const again = gifDl ? await decodeGif(await gifDl.blob.arrayBuffer()) : null;
      const sheetImg = sheetDl ? await PW.loadImageElement(sheetDl.blob) : null;
      host.remove();
      return [
        { name: 'sample decodes to 8 frames of 200 × 140 at 120 ms', ok: g.frames.length === 8 && g.width === 200 && g.height === 140 && g.frames.every((f) => f.delay === 120), info: g.frames.length + ' frames' },
        { name: 'frames are different pictures', ok: moved > 0.005, info: moved.toFixed(4) },
        { name: 'loop count is read', ok: g.loop === 0 && loopCount(new Uint8Array([0x47, 0x49, 0x46])) === null },
        { name: '"keep" disposal composites onto the last frame', ok: px(keep.frames[1].canvas, 0) === '255,0,0,255' && px(keep.frames[1].canvas, 5) === '0,0,255,255' },
        { name: '"clear" disposal empties the area', ok: px(clear.frames[1].canvas, 0) === '0,0,0,0' && px(clear.frames[1].canvas, 5) === '0,0,255,255' },
        { name: 'sprite sheets have the right size', ok: sheet.canvas.width === 8 * 200 + 7 * 4 && sheet.canvas.height === 140 && grid.canvas.width === 3 * 200 + 4 && grid.canvas.height === 3 * 140 + 4 },
        { name: 'ZIP of selected frames', ok: names.join(',') === 'animation-frame-001.png,animation-frame-003.png,animation-frame-005.png,animation-frame-007.png', info: names.join(',') },
        { name: 'new GIF keeps 4 frames and their delays', ok: !!again && again.frames.length === 4 && again.frames.every((f) => f.delay === 120) && again.loop === 0 },
        { name: 'sprite sheet download uses the selected frames', ok: !!sheetImg && sheetImg.width === 4 * 200 && sheetImg.height === 140, info: sheetImg && sheetImg.width + 'x' + sheetImg.height },
      ];
    },
  });
})(window.PW);
