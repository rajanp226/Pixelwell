/* Palette Extractor: k-means (k-means++ seeded) or median cut, 2 to 16 colours, sorting, an eyedropper,
 * and exports as HEX, CSS, SCSS, Tailwind, JSON, GIMP .gpl, Adobe .ase and a PNG swatch strip. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const DEFAULTS = { count: 6, method: 'kmeans', sort: 'share', seed: 1, name: '', format: 'css', pick: false, labels: true };

  /* ------------------------------------------------------------------ *
   * Colour maths
   * ------------------------------------------------------------------ */
  function toLab(r, g, b) {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const R = f(r), G = f(g), B = f(b);
    let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    x = t(x); y = t(y); z = t(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function sample(canvas, max) {
    const f = PW.fit(canvas.width, canvas.height, max || 200, max || 200);
    const c = f.width === canvas.width && f.height === canvas.height ? canvas : PW.cloneCanvas(canvas, f.width, f.height);
    const d = PW.getData(c).data, px = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) px.push(d[i], d[i + 1], d[i + 2]);
    return new Uint8Array(px);
  }
  function uniqueCount(px, cap) {
    const s = new Set();
    for (let i = 0; i < px.length; i += 3) { s.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]); if (s.size > cap) break; }
    return s.size;
  }

  /** k-means in Lab with k-means++ seeding. Returns [{ r, g, b, share }]. */
  function kmeans(px, k, seed) {
    const n = px.length / 3; if (!n) return [];
    k = Math.min(k, uniqueCount(px, k));
    const rnd = PW.rng(seed || 1), lab = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const l = toLab(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]); lab[i * 3] = l[0]; lab[i * 3 + 1] = l[1]; lab[i * 3 + 2] = l[2]; }
    const C = new Float32Array(k * 3), d2 = new Float32Array(n).fill(Infinity);
    let first = Math.floor(rnd() * n); C.set(lab.subarray(first * 3, first * 3 + 3), 0);
    for (let c = 1; c < k; c++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const dx = lab[i * 3] - C[(c - 1) * 3], dy = lab[i * 3 + 1] - C[(c - 1) * 3 + 1], dz = lab[i * 3 + 2] - C[(c - 1) * 3 + 2];
        const d = dx * dx + dy * dy + dz * dz; if (d < d2[i]) d2[i] = d; sum += d2[i];
      }
      let r = rnd() * sum, pick = n - 1;
      for (let i = 0; i < n; i++) { r -= d2[i]; if (r <= 0) { pick = i; break; } }
      C.set(lab.subarray(pick * 3, pick * 3 + 3), c * 3);
    }
    const asg = new Int32Array(n).fill(-1);
    for (let it = 0; it < 30; it++) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        let best = 0, bd = Infinity;
        for (let c = 0; c < k; c++) { const dx = lab[i * 3] - C[c * 3], dy = lab[i * 3 + 1] - C[c * 3 + 1], dz = lab[i * 3 + 2] - C[c * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = c; } }
        if (asg[i] !== best) { asg[i] = best; moved++; }
      }
      const S = new Float64Array(k * 3), N = new Uint32Array(k);
      for (let i = 0; i < n; i++) { const c = asg[i]; S[c * 3] += lab[i * 3]; S[c * 3 + 1] += lab[i * 3 + 1]; S[c * 3 + 2] += lab[i * 3 + 2]; N[c]++; }
      for (let c = 0; c < k; c++) if (N[c]) { C[c * 3] = S[c * 3] / N[c]; C[c * 3 + 1] = S[c * 3 + 1] / N[c]; C[c * 3 + 2] = S[c * 3 + 2] / N[c]; }
      if (!moved) break;
    }
    // Report the average sRGB colour of each cluster.
    const R = new Float64Array(k * 3), N = new Uint32Array(k);
    for (let i = 0; i < n; i++) { const c = asg[i]; R[c * 3] += px[i * 3]; R[c * 3 + 1] += px[i * 3 + 1]; R[c * 3 + 2] += px[i * 3 + 2]; N[c]++; }
    const out = [];
    for (let c = 0; c < k; c++) if (N[c]) out.push({ r: Math.round(R[c * 3] / N[c]), g: Math.round(R[c * 3 + 1] / N[c]), b: Math.round(R[c * 3 + 2] / N[c]), share: N[c] / n });
    return out;
  }

  /** Median cut in RGB. */
  function medianCut(px, k) {
    const n = px.length / 3; if (!n) return [];
    let boxes = [Array.from({ length: n }, (_, i) => i)];
    const range = (b) => { const mn = [255, 255, 255], mx = [0, 0, 0]; for (const i of b) for (let c = 0; c < 3; c++) { const v = px[i * 3 + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; } return [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]]; };
    while (boxes.length < k) {
      let bi = -1, score = 0, axis = 0;
      boxes.forEach((b, i) => { if (b.length < 2) return; const r = range(b), a = r.indexOf(Math.max(...r)), s = r[a] * Math.sqrt(b.length); if (r[a] > 0 && s > score) { score = s; bi = i; axis = a; } });
      if (bi < 0) break;
      const b = boxes[bi].sort((p, q) => px[p * 3 + axis] - px[q * 3 + axis]);
      let mid = b.length >> 1; const mv = px[b[mid] * 3 + axis];
      // keep equal values together so a two-colour image splits cleanly
      let lo = mid; while (lo > 0 && px[b[lo - 1] * 3 + axis] === mv) lo--;
      let hi = mid; while (hi < b.length && px[b[hi] * 3 + axis] === mv) hi++;
      mid = lo > 0 ? lo : hi < b.length ? hi : mid;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    return boxes.filter((b) => b.length).map((b) => {
      let r = 0, g = 0, bl = 0; for (const i of b) { r += px[i * 3]; g += px[i * 3 + 1]; bl += px[i * 3 + 2]; }
      return { r: Math.round(r / b.length), g: Math.round(g / b.length), b: Math.round(bl / b.length), share: b.length / n };
    });
  }

  function extract(canvas, o) {
    const px = sample(canvas, 200);
    const list = o.method === 'median' ? medianCut(px, o.count) : kmeans(px, o.count, o.seed);
    return list;
  }
  function sorted(list, how) {
    const l = list.slice();
    if (how === 'hue') l.sort((a, b) => { const A = PW.rgbToHsl(a.r, a.g, a.b), B = PW.rgbToHsl(b.r, b.g, b.b); const ga = A.s < 0.08, gb = B.s < 0.08; return ga !== gb ? (ga ? 1 : -1) : ga ? B.l - A.l : A.h - B.h; });
    else if (how === 'light') l.sort((a, b) => toLab(b.r, b.g, b.b)[0] - toLab(a.r, a.g, a.b)[0]);
    else l.sort((a, b) => (b.share || 0) - (a.share || 0));
    return l;
  }
  const hex = (c) => PW.rgbToHex(c.r, c.g, c.b);
  const hsl = (c) => { const x = PW.rgbToHsl(c.r, c.g, c.b); return [Math.round(x.h), Math.round(x.s * 100), Math.round(x.l * 100)]; };
  const slug = (s) => (String(s || 'palette').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'palette');

  /* ------------------------------------------------------------------ *
   * Exports
   * ------------------------------------------------------------------ */
  const FORMATS = [['hex', 'HEX list'], ['css', 'CSS variables'], ['scss', 'SCSS variables'], ['tailwind', 'Tailwind config'], ['tailwind4', 'Tailwind v4 @theme'], ['json', 'JSON'], ['gpl', 'GIMP .gpl']];
  function exportText(list, fmt, name) {
    const s = slug(name);
    if (fmt === 'hex') return list.map(hex).join('\n');
    if (fmt === 'css') return ':root {\n' + list.map((c, i) => '  --' + s + '-' + (i + 1) + ': ' + hex(c) + ';').join('\n') + '\n}';
    if (fmt === 'scss') return list.map((c, i) => '$' + s + '-' + (i + 1) + ': ' + hex(c) + ';').join('\n') + '\n\n$' + s + ': (' + list.map((c, i) => (i + 1) + ': ' + hex(c)).join(', ') + ');';
    if (fmt === 'tailwind') return '// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        \'' + s + '\': {\n' + list.map((c, i) => "          '" + (i + 1) + "': '" + hex(c) + "',").join('\n') + '\n        },\n      },\n    },\n  },\n};';
    if (fmt === 'tailwind4') return '@theme {\n' + list.map((c, i) => '  --color-' + s + '-' + (i + 1) + ': ' + hex(c) + ';').join('\n') + '\n}';
    if (fmt === 'json') return JSON.stringify({ name: name || 'Palette', colors: list.map((c) => ({ hex: hex(c), rgb: [c.r, c.g, c.b], hsl: hsl(c), share: c.share != null ? +(c.share * 100).toFixed(2) : null, picked: !!c.picked })) }, null, 2);
    if (fmt === 'gpl') return 'GIMP Palette\nName: ' + (name || 'Palette') + '\nColumns: ' + Math.min(list.length, 8) + '\n#\n' + list.map((c) => String(c.r).padStart(3) + ' ' + String(c.g).padStart(3) + ' ' + String(c.b).padStart(3) + '\t' + hex(c)).join('\n') + '\n';
    return '';
  }
  /** Adobe Swatch Exchange (.ase), version 1.0, one group of RGB process colours. */
  function ase(list, name) {
    const str = (s) => { const u = new Uint8Array((s.length + 1) * 2); for (let i = 0; i < s.length; i++) { u[i * 2] = s.charCodeAt(i) >> 8; u[i * 2 + 1] = s.charCodeAt(i) & 255; } return u; };
    const blocks = [];
    const gname = str(name || 'Palette');
    blocks.push([0xc001, concat([u16(gname.length / 2), gname])]);
    list.forEach((c) => {
      const nm = str(hex(c).toUpperCase()), body = new Uint8Array(4 + 12 + 2), v = new DataView(body.buffer);
      body[0] = 82; body[1] = 71; body[2] = 66; body[3] = 32; // 'RGB '
      v.setFloat32(4, c.r / 255); v.setFloat32(8, c.g / 255); v.setFloat32(12, c.b / 255); v.setUint16(16, 2); // normal colour
      blocks.push([0x0001, concat([u16(nm.length / 2), nm, body])]);
    });
    blocks.push([0xc002, new Uint8Array(0)]);
    const head = new Uint8Array(12), hv = new DataView(head.buffer);
    head.set([65, 83, 69, 70]); hv.setUint16(4, 1); hv.setUint16(6, 0); hv.setUint32(8, blocks.length);
    return concat([head].concat(blocks.map(([type, data]) => { const b = new Uint8Array(6), bv = new DataView(b.buffer); bv.setUint16(0, type); bv.setUint32(2, data.length); return concat([b, data]); })));
  }
  function u16(n) { return new Uint8Array([n >> 8, n & 255]); }
  function concat(parts) { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; }); return out; }
  /** Read an .ase back (tests). */
  function parseAse(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = { sig: String.fromCharCode(b[0], b[1], b[2], b[3]), version: [v.getUint16(4), v.getUint16(6)], count: v.getUint32(8), colors: [], groups: 0 };
    let p = 12;
    for (let i = 0; i < out.count; i++) {
      const type = v.getUint16(p), len = v.getUint32(p + 2); let q = p + 6;
      if (type === 0x0001) { const nl = v.getUint16(q); q += 2 + nl * 2; const model = String.fromCharCode(b[q], b[q + 1], b[q + 2], b[q + 3]); out.colors.push({ model, rgb: [v.getFloat32(q + 4), v.getFloat32(q + 8), v.getFloat32(q + 12)], type: v.getUint16(q + 16) }); }
      if (type === 0xc001) out.groups++;
      p += 6 + len;
    }
    out.end = p === b.length;
    return out;
  }
  function strip(list, labels) {
    const sw = 160, sh = labels ? 210 : 160, c = PW.createCanvas(Math.max(1, list.length) * sw, sh), x = PW.ctx2d(c);
    list.forEach((col, i) => {
      x.fillStyle = hex(col); x.fillRect(i * sw, 0, sw, 160);
      if (labels) {
        x.fillStyle = '#ffffff'; x.fillRect(i * sw, 160, sw, 50);
        x.fillStyle = '#1f1c18'; x.font = '600 17px "JetBrains Mono", ui-monospace, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(hex(col).toUpperCase(), i * sw + sw / 2, 185);
      }
    });
    return c;
  }

  PW.addStyle('image-palette', `
    .pal-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
    .pal-card { border: 1px solid var(--line); border-radius: 14px; overflow: hidden; background: var(--surface); display: flex; flex-direction: column; }
    .pal-chip { height: 84px; border: 0; cursor: copy; position: relative; display: grid; place-items: end start; padding: 8px; }
    .pal-chip .tag { font-size: 11px; }
    .pal-info { padding: 8px 10px 10px; display: grid; gap: 2px; font-family: var(--mono); font-size: 12px; color: var(--ink-2); }
    .pal-info b { font-size: 14px; color: var(--ink); }
    .pal-info button { all: unset; cursor: copy; border-radius: 5px; padding: 1px 3px; margin: 0 -3px; }
    .pal-info button:hover { background: var(--paper-2); }
    .pal-x { position: absolute; top: 6px; right: 6px; background: rgba(255,255,255,.85); border-radius: 999px; border: 0; width: 22px; height: 22px; display: grid; place-items: center; cursor: pointer; }
    .pal-bar { display: flex; height: 26px; border-radius: 9px; overflow: hidden; margin-bottom: 12px; }
    .pal-bar span { display: block; }
    .pal-exp { display: grid; gap: 10px; }
    .pal-exp-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .stage.pal-picking .stage-view { cursor: crosshair; }
  `);

  PW.define('image-palette', {
    kmeans, medianCut, extract, sorted, exportText, ase, parseAse, strip, sample,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:image-palette', {}), { pick: false });
      const ex = { format: 'png' };
      let src = null, auto = [], picked = [], grid, bar, code, panel, barEl;
      const save = PW.debounce(() => PW.store.set('opts:image-palette', Object.assign({}, state, { pick: false })), 400);
      const list = () => sorted(auto, state.sort).concat(picked);
      const recompute = PW.debounce(() => { if (!src) return; auto = extract(src.canvas, state); paint(); }, 60);
      function paint() {
        const l = list();
        PW.clear(barEl); sorted(auto, 'share').forEach((c) => barEl.appendChild(h('span', { style: { background: hex(c), flex: String(c.share) }, title: hex(c) + ' ' + (c.share * 100).toFixed(1) + '%' })));
        PW.clear(grid);
        l.forEach((c) => {
          const H = hsl(c), light = PW.luma(c.r, c.g, c.b) > 150;
          const chip = h('button', { type: 'button', class: 'pal-chip', style: { background: hex(c) }, title: 'Copy ' + hex(c), onClick: () => PW.copyText(hex(c)) },
            h('span', { class: 'tag', style: { background: light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.2)', color: light ? '#1f1c18' : '#fff' } }, c.picked ? 'Picked' : (c.share * 100).toFixed(1) + '%'));
          if (c.picked) chip.appendChild(h('span', { class: 'pal-x', title: 'Remove', onClick: (e) => { e.stopPropagation(); picked.splice(picked.indexOf(c), 1); paint(); } }, PW.icon('x', 13)));
          const line = (t) => h('button', { type: 'button', title: 'Copy', onClick: () => PW.copyText(t) }, t);
          grid.appendChild(h('div', { class: 'pal-card' }, chip, h('div', { class: 'pal-info' },
            h('b', null, line(hex(c).toUpperCase())), line('rgb(' + c.r + ', ' + c.g + ', ' + c.b + ')'), line('hsl(' + H[0] + ', ' + H[1] + '%, ' + H[2] + '%)'))));
        });
        code.value = exportText(l, state.format, state.name || (src && src.base));
        if (panel) panel.refresh();
        if (bar) bar.estimate();
      }
      const nm = () => state.name || (src ? src.base + ' palette' : 'Palette');
      const sh = PW.shell(root, {
        title: 'Drop an image to pull its colours', hint: 'Photos, artwork, screenshots or logos.',
        onReady(sh) {
          barEl = h('div', { class: 'pal-bar' }); grid = h('div', { class: 'pal-grid' });
          code = h('textarea', { class: 'code', rows: 10, readonly: true, spellcheck: false });
          const fmtSel = PW.ui.panel([{ type: 'select', key: 'format', label: 'Format', options: FORMATS }], state, () => { save(); paint(); });
          sh.main.append(
            h('div', { class: 'out-card' }, h('h3', null, 'Palette'), barEl, grid),
            h('div', { class: 'out-card pal-exp' }, h('h3', null, 'Export'), fmtSel, code, h('div', { class: 'pal-exp-row' },
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(code.value) }, PW.icon('copy', 15), 'Copy'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => {
                const ext = { hex: 'txt', css: 'css', scss: 'scss', tailwind: 'js', tailwind4: 'css', json: 'json', gpl: 'gpl' }[state.format];
                PW.download(new Blob([code.value], { type: 'text/plain' }), slug(nm()) + (state.format === 'tailwind' ? '.tailwind.config' : '') + '.' + ext);
              } }, PW.icon('download', 15), 'Download file'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(new Blob([ase(list(), nm())], { type: 'application/octet-stream' }), slug(nm()) + '.ase') }, PW.icon('palette', 15), 'Adobe .ase'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(new Blob([exportText(list(), 'gpl', nm())], { type: 'text/plain' }), slug(nm()) + '.gpl') }, PW.icon('download', 15), 'GIMP .gpl'))));
          // eyedropper
          sh.stage.view.addEventListener('pointerdown', (e) => {
            if (!state.pick || !src || e.target.closest('.stage-tools')) return;
            const cur = sh.stage.current(); const p = sh.stage.toImage(e);
            const x = Math.floor(PW.clamp(p.x, 0, cur.width - 1)), y = Math.floor(PW.clamp(p.y, 0, cur.height - 1));
            const d = PW.ctx2d(cur).getImageData(x, y, 1, 1).data;
            if (d[3] < 10) { PW.toast('That spot is transparent.', 'error'); return; }
            picked.push({ r: d[0], g: d[1], b: d[2], picked: true }); paint();
          });
          panel = PW.ui.panel([
            { type: 'slider', key: 'count', label: 'Colours', min: 2, max: 16, reset: 6 },
            { type: 'seg', key: 'method', label: 'Method', options: [['kmeans', 'K-means'], ['median', 'Median cut']] },
            { type: 'note', text: (s) => s.method === 'kmeans' ? 'K-means groups similar colours by how they look. The seed changes the starting points.' : 'Median cut splits the colour space in half again and again. It is fast and always gives the same result.' },
            { type: 'row', when: (s) => s.method === 'kmeans', items: [
              { type: 'number', key: 'seed', label: 'Seed', min: 1, max: 99999 },
              { type: 'button', label: 'New seed', icon: 'shuffle', onClick: (s, emit) => { s.seed = 1 + Math.floor(Math.random() * 99999); emit('seed'); } },
            ] },
            { type: 'seg', key: 'sort', label: 'Sort by', options: [['share', 'Share'], ['hue', 'Hue'], ['light', 'Lightness']] },
            { type: 'section', label: 'Eyedropper' },
            { type: 'toggle', key: 'pick', label: 'Pick colours from the image', hint: 'Click the image to add a colour.' },
            { type: 'button', label: 'Clear picked colours', icon: 'trash-2', when: () => picked.length > 0, onClick: (s, emit) => { picked = []; emit('pick'); } },
            { type: 'section', label: 'Names' },
            { type: 'text', key: 'name', label: 'Palette name', placeholder: 'Used in the exports' },
            { type: 'toggle', key: 'labels', label: 'HEX labels on the PNG strip' },
          ], state, (k) => {
            save(); sh.stage.classList.toggle('pal-picking', !!state.pick);
            if (k === 'count' || k === 'method' || k === 'seed') recompute(); else paint();
          });
          sh.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({ state: ex, formats: ['png'], label: 'Download swatch PNG', getCanvas: async () => strip(list(), state.labels), filename: () => slug(nm()) + '-swatches' });
          sh.footer.appendChild(bar);
        },
        async onLoad(items) {
          src = items[0]; picked = [];
          const f = PW.fit(src.width, src.height, 1600, 1600);
          sh.stage.show(f.width === src.width ? src.canvas : PW.cloneCanvas(src.canvas, f.width, f.height));
          sh.stage.caption(src.name + ' · ' + src.width + ' × ' + src.height);
          auto = extract(src.canvas, state); paint(); if (panel) panel.refresh();
        },
      });
      return { load: sh.load, state, list };
    },
    selfTest(t) {
      return (async () => {
        const c = PW.createCanvas(100, 50), x = PW.ctx2d(c);
        x.fillStyle = '#ff0000'; x.fillRect(0, 0, 70, 50); x.fillStyle = '#0000ff'; x.fillRect(70, 0, 30, 50);
        const two = sorted(extract(c, { count: 2, method: 'kmeans', seed: 3 }), 'share').map(hex);
        const twoM = sorted(extract(c, { count: 2, method: 'median' }), 'share');
        const asked5 = extract(c, { count: 5, method: 'kmeans', seed: 1 });
        const photo = t.small('photo.jpg', 300);
        const a = extract(photo.canvas, { count: 16, method: 'kmeans', seed: 7 }), b = extract(photo.canvas, { count: 16, method: 'kmeans', seed: 7 });
        const mc = extract(photo.canvas, { count: 8, method: 'median' });
        const pal = [{ r: 255, g: 0, b: 0 }, { r: 0, g: 128, b: 255 }];
        const A = parseAse(ase(pal, 'Test'));
        const gpl = exportText(pal, 'gpl', 'Test');
        const json = JSON.parse(exportText(pal, 'json', 'Test'));
        const s = strip(pal, true);
        const lightSort = sorted([{ r: 10, g: 10, b: 10 }, { r: 250, g: 250, b: 250 }, { r: 128, g: 128, b: 128 }], 'light').map((q) => q.r).join();
        return [
          { name: 'two-colour image gives those two colours (k-means)', ok: two.join() === '#ff0000,#0000ff', info: two.join() },
          { name: 'median cut agrees, with 70/30 shares', ok: hex(twoM[0]) === '#ff0000' && hex(twoM[1]) === '#0000ff' && Math.abs(twoM[0].share - 0.7) < 0.01, info: twoM.map((q) => hex(q) + ' ' + q.share.toFixed(2)).join() },
          { name: 'never invents colours that are not there', ok: asked5.length === 2 },
          { name: 'k-means with a seed is repeatable, 16 colours', ok: a.length === 16 && a.map(hex).join() === b.map(hex).join() && mc.length === 8 },
          { name: 'ASE: ASEF 1.0, group + colours + end, floats right', ok: A.sig === 'ASEF' && A.version.join() === '1,0' && A.count === 4 && A.groups === 1 && A.colors.length === 2 && A.colors[0].model === 'RGB ' && A.colors[0].rgb[0] === 1 && Math.abs(A.colors[1].rgb[1] - 128 / 255) < 1e-6 && A.end },
          { name: 'GIMP palette header and rows', ok: /^GIMP Palette\nName: Test\n/.test(gpl) && gpl.includes('255   0   0\t#ff0000') },
          { name: 'JSON and CSS exports', ok: json.colors.length === 2 && json.colors[1].hex === '#0080ff' && exportText(pal, 'css', 'My Brand').includes('--my-brand-1: #ff0000;') && exportText(pal, 'tailwind', 'x').includes("'2': '#0080ff'") },
          { name: 'PNG strip size and colour', ok: s.width === 320 && s.height === 210 && PW.ctx2d(s).getImageData(200, 50, 1, 1).data[2] === 255 },
          { name: 'lightness sort goes light to dark', ok: lightSort === '250,128,10' },
        ];
      })();
    },
  });
})(window.PW);
