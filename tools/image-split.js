/* Image Splitter: cut one image into a grid of tiles (rows × columns) or tiles of a fixed size.
 * Carousel and grid presets, square tiles, cut lines on the preview, naming and order,
 * one tile or all as a ZIP, in the format you pick. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX_TILES = 400;

  /** Tile rectangles in source pixels. */
  function plan(W, H, o) {
    const tiles = [];
    let crop = { x: 0, y: 0, w: W, h: H }, rows, cols, tw, th;
    if (o.mode === 'size') {
      tw = Math.max(1, Math.round(+o.tileW || 1));
      th = o.square ? tw : Math.max(1, Math.round(+o.tileH || 1));
      const fc = o.edge === 'drop' ? Math.floor : Math.ceil;
      cols = Math.max(o.edge === 'drop' ? 0 : 1, fc(W / tw)); rows = Math.max(o.edge === 'drop' ? 0 : 1, fc(H / th));
      if (!cols || !rows) return { crop, rows: 0, cols: 0, tiles };
      if (rows * cols > MAX_TILES) return { crop, rows, cols, tiles, tooMany: true };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = c * tw, y = r * th;
        tiles.push({ r, c, x, y, w: Math.min(tw, W - x), h: Math.min(th, H - y), fw: tw, fh: th });
      }
    } else {
      rows = PW.clamp(Math.round(+o.rows || 1), 1, 50); cols = PW.clamp(Math.round(+o.cols || 1), 1, 50);
      if (o.square) {
        // Crop the middle so every tile is square: the crop has the shape cols : rows.
        const a = cols / rows;
        let cw = W, ch = Math.round(W / a);
        if (ch > H) { ch = H; cw = Math.round(H * a); }
        crop = { x: Math.floor((W - cw) / 2), y: Math.floor((H - ch) / 2), w: cw, h: ch };
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x0 = crop.x + Math.round((c * crop.w) / cols), x1 = crop.x + Math.round(((c + 1) * crop.w) / cols);
        const y0 = crop.y + Math.round((r * crop.h) / rows), y1 = crop.y + Math.round(((r + 1) * crop.h) / rows);
        tiles.push({ r, c, x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) });
      }
    }
    return { crop, rows, cols, tiles };
  }

  /** Tiles in the chosen order, each with its file name. */
  function ordered(p, o, base) {
    let list = p.tiles.slice();
    if (o.order === 'columns') list.sort((a, b) => a.c - b.c || a.r - b.r);
    else if (o.order === 'reverse') list.reverse();
    const pad = String(list.length).length < 2 ? 2 : String(list.length).length;
    return list.map((tl, i) => {
      const num = String(i + 1).padStart(pad, '0'), rc = 'r' + (tl.r + 1) + 'c' + (tl.c + 1);
      const name = o.naming === 'rc' ? rc : o.naming === 'number' ? num : num + '-' + rc;
      return Object.assign({}, tl, { n: i + 1, name: (base ? base + '-' : '') + name });
    });
  }

  function makeTile(src, tl, o) {
    const pad = o.mode === 'size' && o.edge === 'pad' && tl.fw;
    const w = pad ? tl.fw : tl.w, hh = pad ? tl.fh : tl.h;
    const k = +o.resize ? +o.resize / w : 1;
    const c = PW.createCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k))), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.drawImage(src.canvas, tl.x, tl.y, tl.w, tl.h, 0, 0, Math.round(tl.w * k), Math.round(tl.h * k));
    return c;
  }

  async function buildZip(src, o, ex, onProgress) {
    const p = plan(src.width, src.height, o);
    if (p.tooMany) throw new Error('That makes more than ' + MAX_TILES + ' tiles. Use bigger tiles.');
    const list = ordered(p, o, src.base), files = [];
    for (let i = 0; i < list.length; i++) {
      if (onProgress) { onProgress(i / list.length); await PW.nextFrame(); }
      files.push({ name: PW.fileName(list[i].name, ex.format), blob: await PW.encode(makeTile(src, list[i], o), ex.format, { quality: ex.quality / 100 }) });
    }
    return PW.zip(files);
  }

  const DEFAULTS = { mode: 'grid', rows: 1, cols: 3, tileW: 1080, tileH: 1080, square: false, edge: 'keep', lines: true, order: 'rows', naming: 'both', resize: 0 };
  const PRESETS = [
    { label: '2-panel carousel', icon: 'columns-2', v: { mode: 'grid', rows: 1, cols: 2, square: true } },
    { label: '3-panel carousel', icon: 'columns-3', v: { mode: 'grid', rows: 1, cols: 3, square: true } },
    { label: '3 × 3 grid', icon: 'grid-3x3', v: { mode: 'grid', rows: 3, cols: 3, square: true, order: 'reverse' } },
    { label: '2 × 2 grid', icon: 'grid-2x2', v: { mode: 'grid', rows: 2, cols: 2, square: false } },
    { label: 'Top and bottom', icon: 'rows-2', v: { mode: 'grid', rows: 2, cols: 1, square: false } },
  ];

  const def = {
    defaults: DEFAULTS, plan, ordered, makeTile, buildZip,
    mount(root) {
      const opts = Object.assign({}, DEFAULTS);
      const saved = PW.store.get('opts:image-split', {});
      for (const k in saved) if (k in DEFAULTS && typeof saved[k] === typeof DEFAULTS[k]) opts[k] = saved[k];
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:image-split', {}));
      const save = PW.debounce(() => { const o = {}; for (const k in DEFAULTS) o[k] = opts[k]; PW.store.set('opts:image-split', o); PW.store.set('export:image-split', { format: ex.format, quality: ex.quality }); }, 400);
      let panel, bar, gridOut, lines, note, progress;
      const api = { opts, ex };
      const src = () => sh.items[0];

      async function downloadOne(tl) {
        try {
          const b = await PW.encode(makeTile(src(), tl, opts), ex.format, { quality: ex.quality / 100 });
          PW.download(b, PW.fileName(tl.name, ex.format));
        } catch (e) { PW.toast(e.message, 'error'); }
      }

      const refresh = PW.rafThrottle(() => {
        const s = src(); if (!s || !sh.stage) return;
        const p = plan(s.width, s.height, opts);
        // Cut lines, dimmed crop and tile numbers on the stage.
        PW.clear(lines);
        lines.hidden = !opts.lines;
        const pct = (v, tot) => (v / tot) * 100 + '%';
        if (p.crop.w < s.width || p.crop.h < s.height) {
          lines.appendChild(h('div', { class: 'split-crop', style: { left: pct(p.crop.x, s.width), top: pct(p.crop.y, s.height), width: pct(p.crop.w, s.width), height: pct(p.crop.h, s.height) } }));
        }
        const list = p.tooMany ? [] : ordered(p, opts, '');
        list.forEach((tl) => {
          lines.appendChild(h('div', { class: 'split-tile', style: { left: pct(tl.x, s.width), top: pct(tl.y, s.height), width: pct(tl.w, s.width), height: pct(tl.h, s.height) } },
            list.length <= 64 ? h('span', { class: 'split-n mono' }, tl.n) : null));
        });
        // Thumbnails of every tile.
        PW.clear(gridOut);
        PW.clear(note);
        if (p.tooMany) note.appendChild(PW.ui.error('That makes ' + p.rows * p.cols + ' tiles. The limit is ' + MAX_TILES + ', so use bigger tiles.'));
        else if (!list.length) note.appendChild(PW.ui.error('The tiles are larger than the image. Make them smaller or keep the edge pieces.'));
        const thumbScale = Math.min(1, 160 / Math.max(...list.map((tl) => Math.max(tl.w, tl.h)), 1));
        const namedList = p.tooMany ? [] : ordered(p, opts, s.base);
        list.slice(0, 60).forEach((tl, i) => {
          const named = namedList[i];
          const th = PW.createCanvas(Math.max(1, Math.round(tl.w * thumbScale)), Math.max(1, Math.round(tl.h * thumbScale)));
          PW.ctx2d(th).drawImage(s.canvas, tl.x, tl.y, tl.w, tl.h, 0, 0, th.width, th.height);
          const out = makeTileSize(tl);
          gridOut.appendChild(h('figure', { class: 'split-card', title: 'Download ' + PW.fileName(named.name, ex.format) }, th,
            h('figcaption', null, named.name.slice(s.base.length + 1)),
            h('span', { class: 'tiny split-dim' }, out.w + ' × ' + out.h),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => downloadOne(named) }, PW.icon('download', 14), 'Save')));
        });
        if (list.length > 60) gridOut.appendChild(h('p', { class: 'tiny' }, 'And ' + (list.length - 60) + ' more in the ZIP.'));
        sh.stage.caption(s.name + ' · ' + s.width + ' × ' + s.height + ' · ' + (p.tooMany ? 'too many tiles' : list.length + ' tile' + (list.length === 1 ? '' : 's') + (p.rows && p.cols ? ' (' + p.rows + ' × ' + p.cols + ')' : '')));
        bar.estimate();
      });
      function makeTileSize(tl) {
        const pad = opts.mode === 'size' && opts.edge === 'pad';
        const w = pad ? tl.fw : tl.w, hh = pad ? tl.fh : tl.h, k = +opts.resize ? +opts.resize / w : 1;
        return { w: Math.round(w * k), h: Math.round(hh * k) };
      }

      const sh = PW.shell(root, {
        multiple: false, title: 'Drop an image to split', icon: 'grid-2x2',
        hint: 'Make carousel panels, a profile grid or tiles of any size.',
        onReady(s) {
          lines = h('div', { class: 'split-lines' });
          s.stage.overlay.appendChild(lines);
          gridOut = h('div', { class: 'grid-out split-grid' });
          note = h('div');
          s.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'Tiles'), note, gridOut));
          panel = PW.ui.panel([
            { type: 'chips', key: '__preset', label: 'Presets', options: PRESETS.map((p) => ({ label: p.label, value: p.label, icon: p.icon })),
              apply: (o, st) => { Object.assign(st, PRESETS.find((p) => p.label === o.value).v); st.__preset = o.value; } },
            { type: 'seg', key: 'mode', label: 'Split by', options: [['grid', 'Rows and columns'], ['size', 'Tile size']] },
            { type: 'row', when: (st) => st.mode === 'grid', items: [
              { type: 'number', key: 'rows', label: 'Rows', min: 1, max: 50 },
              { type: 'number', key: 'cols', label: 'Columns', min: 1, max: 50 },
            ] },
            { type: 'row', when: (st) => st.mode === 'size', items: [
              { type: 'number', key: 'tileW', label: 'Tile width', min: 1, unit: 'px' },
              { type: 'number', key: 'tileH', label: 'Tile height', min: 1, unit: 'px', when: (st) => !st.square },
            ] },
            { type: 'toggle', key: 'square', label: 'Square tiles', hint: 'Crops the middle of the image so each tile is square.' },
            { type: 'seg', key: 'edge', label: 'Edge pieces', when: (st) => st.mode === 'size', options: [['keep', 'Keep smaller'], ['pad', 'Pad to size'], ['drop', 'Leave out']] },
            { type: 'select', key: 'resize', label: 'Tile width on export', options: [[0, 'Original pixels'], [1080, '1080 px'], [1440, '1440 px'], [2048, '2048 px'], [512, '512 px']] },
            { type: 'toggle', key: 'lines', label: 'Show cut lines' },
            { type: 'section', label: 'Names and order' },
            { type: 'select', key: 'order', label: 'Order', options: [['rows', 'Row by row'], ['columns', 'Column by column'], ['reverse', 'Reversed (post the last tile first)']] },
            { type: 'seg', key: 'naming', label: 'File names', options: [['both', '01-r1c1'], ['rc', 'r1c1'], ['number', '01']] },
            { type: 'note', text: 'Tip: for a profile grid, post the tiles in reversed order so they line up.' },
          ], opts, (k) => { if (k !== '__preset') opts.__preset = null; refresh(); save(); });
          s.panelBody.appendChild(panel);
          progress = PW.ui.progress();
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp', 'avif'], label: 'Download all as ZIP', copy: false, estimate: false, extra: progress,
            getCanvas: async () => {
              try { const z = await buildZip(src(), opts, ex, (v) => progress.set(v, 'Saving tiles')); progress.done(); return z; }
              catch (e) { PW.toast(e.message, 'error'); return null; }
            },
            fullName: () => (src() ? src().base : 'image') + '-tiles.zip',
            onChange: () => { save(); refresh(); } });
          s.footer.appendChild(bar);
        },
        async onLoad(items, s) { s.stage.show(s.items[0].canvas); refresh(); },
      });
      api.load = sh.load;
      api.sh = sh;
      api.exportBar = () => bar;
      return api;
    },
    selfTest(t) {
      const s = t.small('photo.jpg', 300);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      return (async () => {
        const g = o({ rows: 3, cols: 3 });
        const p = plan(s.width, s.height, g), list = ordered(p, g, s.base);
        const back = PW.createCanvas(s.width, s.height), bx = PW.ctx2d(back);
        list.forEach((tl) => bx.drawImage(makeTile(s, tl, g), tl.x, tl.y));
        const fflate = await PW.lib('fflate');
        const zip = await buildZip(s, g, { format: 'png', quality: 90 });
        const names = Object.keys(fflate.unzipSync(await t.blobBytes(zip))).sort();
        const want = list.map((tl) => tl.name + '.png').sort();
        const rev = ordered(p, o({ rows: 3, cols: 3, order: 'reverse', naming: 'rc' }), 'x');
        const col = ordered(p, o({ rows: 3, cols: 3, order: 'columns', naming: 'number' }), '');
        const car = plan(s.width, s.height, o({ rows: 1, cols: 3, square: true }));
        const sz = plan(300, 200, o({ mode: 'size', tileW: 128, tileH: 128, edge: 'keep' }));
        const drop = plan(300, 200, o({ mode: 'size', tileW: 128, tileH: 128, edge: 'drop' }));
        const padded = makeTile(s, sz.tiles[sz.tiles.length - 1], o({ mode: 'size', tileW: 128, tileH: 128, edge: 'pad' }));
        const big = makeTile(s, p.tiles[0], o({ rows: 3, cols: 3, resize: 512 }));
        // Through the mounted UI's export bar as well.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const ui = this.mount(host); await ui.load(null, s); await t.sleep(50);
        Object.assign(ui.opts, { mode: 'grid', rows: 2, cols: 2, square: false });
        const uiZip = await ui.exportBar().makeBlob();
        const uiNames = Object.keys(fflate.unzipSync(await t.blobBytes(uiZip)));
        host.remove();
        return [
          { name: 'rows × columns makes 9 tiles', ok: list.length === 9 },
          { name: 'tiles put back together match the original', ok: t.diff(back, s.canvas) === 0 },
          { name: 'ZIP holds every tile with r1c1 names', ok: names.length === 9 && names.join() === want.join() && names.includes(s.base + '-01-r1c1.png'), info: names.slice(0, 3).join(', ') },
          { name: 'reversed order starts with the last tile', ok: rev[0].name === 'x-r3c3' && rev[8].name === 'x-r1c1' },
          { name: 'column order goes down first', ok: col[1].r === 1 && col[1].c === 0 && col[1].name === '02' },
          { name: 'square carousel tiles are square', ok: car.tiles.every((tl) => Math.abs(tl.w - tl.h) <= 1) && car.tiles.length === 3 },
          { name: 'tile size: keep 3×2 edge pieces, leave out gives 2×1', ok: sz.tiles.length === 6 && drop.tiles.length === 2 && padded.width === 128 && padded.height === 128 },
          { name: 'export width resizes tiles', ok: big.width === 512 },
          { name: 'download all from the UI gives a 4-tile ZIP', ok: uiNames.length === 4, info: uiNames.join(', ') },
        ];
      })();
    },
  };

  PW.addStyle('image-split', `
    .split-lines { position: absolute; inset: 0; overflow: hidden; pointer-events: none !important; }
    .split-tile { position: absolute; box-shadow: inset 0 0 0 1px rgba(255,255,255,.9), 0 0 0 0.5px rgba(0,0,0,.45); display: grid; place-items: center; }
    .split-crop { position: absolute; box-shadow: 0 0 0 9999px rgba(20,18,15,.5); }
    .split-n { font-size: 12px; min-width: 22px; text-align: center; padding: 2px 6px; border-radius: 8px; background: rgba(31,28,24,.7); color: #fff; }
    .split-grid { margin-top: 4px; }
    .split-card canvas { box-shadow: 0 0 0 1px var(--line); }
    .split-dim { color: var(--muted); }
  `);
  PW.define('image-split', def);
})(window.PW);
