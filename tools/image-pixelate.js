/* Pixelate: big blocks over the whole image. Square, circle-dot or hexagon cells, averaged or centre-sampled
 * colour, grid alignment that keeps edge blocks whole, gaps and rounded tiles, a background for the gaps,
 * and optional grid lines. Batch with ZIP export. (For pixelating just one area, use Blur & Redact.) */
(function (PW) {
  'use strict';

  /** Square-grid geometry along one axis: offset and cell size for the chosen alignment. */
  function axis(len, size, align) {
    if (align === 'fit') { const n = Math.max(1, Math.round(len / size)); return { off: 0, cell: len / n, n }; }
    const n = Math.ceil(len / size - 1e-9);
    return { off: align === 'centre' ? -(n * size - len) / 2 : 0, cell: size, n };
  }

  /** Average (alpha-weighted) or centre colour per cell. cellOf(x, y) -> cell index; centres for 'centre' sampling. */
  function cellColours(id, count, cellOf, centreOf, sample) {
    const d = id.data, w = id.width, h = id.height;
    const out = new Float32Array(count * 4);
    if (sample === 'centre') {
      for (let c = 0; c < count; c++) {
        const p = centreOf(c);
        const x = PW.clamp(Math.floor(p.x), 0, w - 1), y = PW.clamp(Math.floor(p.y), 0, h - 1), i = (y * w + x) * 4;
        out[c * 4] = d[i]; out[c * 4 + 1] = d[i + 1]; out[c * 4 + 2] = d[i + 2]; out[c * 4 + 3] = d[i + 3];
      }
      return out;
    }
    const n = new Float32Array(count);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = cellOf(x + 0.5, y + 0.5); if (c < 0) continue;
      const i = (y * w + x) * 4, a = d[i + 3];
      out[c * 4] += d[i] * a; out[c * 4 + 1] += d[i + 1] * a; out[c * 4 + 2] += d[i + 2] * a; out[c * 4 + 3] += a; n[c]++;
    }
    for (let c = 0; c < count; c++) {
      const a = out[c * 4 + 3];
      if (a > 0) { out[c * 4] /= a; out[c * 4 + 1] /= a; out[c * 4 + 2] /= a; }
      out[c * 4 + 3] = n[c] ? a / n[c] : 0;
    }
    return out;
  }

  const rgba = (col, c) => 'rgba(' + Math.round(col[c * 4]) + ',' + Math.round(col[c * 4 + 1]) + ',' + Math.round(col[c * 4 + 2]) + ',' + (col[c * 4 + 3] / 255).toFixed(3) + ')';

  function render(src, o, scale) {
    const canvas = src.canvas, w = canvas.width, h = canvas.height;
    const id = PW.getData(canvas);
    const size = Math.max(1, o.size * scale);
    const out = PW.createCanvas(w, h), x = PW.ctx2d(out);
    const gap = PW.clamp(o.gap, 0, 90) / 100;
    const lineW = Math.max(0.5, o.gridWidth * scale);

    const paintBg = () => {
      if (o.bg === 'color') { x.fillStyle = o.bgColor; x.fillRect(0, 0, w, h); }
      else if (o.bg === 'image') { x.drawImage(canvas, 0, 0); x.fillStyle = 'rgba(255,255,255,' + (o.bgFade / 100) + ')'; x.fillRect(0, 0, w, h); }
    };
    const gridStyle = () => { const c = PW.hexToRgb(o.gridColor); x.strokeStyle = 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (o.gridOpacity / 100) + ')'; x.lineWidth = lineW; };

    if (o.shape === 'hex') {
      // Pointy-top hexagons, size = width across the flats.
      const R = size / Math.sqrt(3), ox = o.align === 'start' ? 0 : w / 2, oy = o.align === 'start' ? 0 : h / 2;
      const toHex = (px, py) => {
        const fx = px - ox, fy = py - oy;
        const q = (Math.sqrt(3) / 3 * fx - fy / 3) / R, r = (2 / 3 * fy) / R;
        // cube rounding
        let cx = q, cz = r, cy = -cx - cz, rx = Math.round(cx), ry = Math.round(cy), rz = Math.round(cz);
        const dx = Math.abs(rx - cx), dy = Math.abs(ry - cy), dz = Math.abs(rz - cz);
        if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
        return [rx, rz];
      };
      const centre = (q, r) => ({ x: ox + R * Math.sqrt(3) * (q + r / 2), y: oy + R * 1.5 * r });
      // Range of axial coordinates touching the image
      const corners = [toHex(0, 0), toHex(w, 0), toHex(0, h), toHex(w, h)];
      const rMin = Math.min(...corners.map((c) => c[1])) - 1, rMax = Math.max(...corners.map((c) => c[1])) + 1;
      const qMin = Math.min(...corners.map((c) => c[0])) - Math.ceil((rMax - rMin) / 2) - 1, qMax = Math.max(...corners.map((c) => c[0])) + Math.ceil((rMax - rMin) / 2) + 1;
      const QW = qMax - qMin + 1, RW = rMax - rMin + 1, count = QW * RW;
      const index = (q, r) => (r - rMin) * QW + (q - qMin);
      const cellOf = (px, py) => { const a = toHex(px, py); return index(a[0], a[1]); };
      const centreOf = (c) => centre((c % QW) + qMin, Math.floor(c / QW) + rMin);
      const col = cellColours(id, count, cellOf, centreOf, o.sample);
      paintBg();
      const rr = R * (1 - gap) + (gap ? 0 : 0.35);
      const path = (cx, cy, rad) => { x.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; const px = cx + rad * Math.cos(a), py = cy + rad * Math.sin(a); if (k) x.lineTo(px, py); else x.moveTo(px, py); } x.closePath(); };
      for (let c = 0; c < count; c++) {
        const p = centreOf(c);
        if (p.x < -size || p.y < -size || p.x > w + size || p.y > h + size) continue;
        if (o.sample !== 'centre' && col[c * 4 + 3] === 0 && !(col[c * 4] || col[c * 4 + 1] || col[c * 4 + 2])) continue;
        path(p.x, p.y, rr); x.fillStyle = rgba(col, c); x.fill();
        if (!gap) { x.strokeStyle = x.fillStyle; x.lineWidth = 0.6; x.stroke(); }
      }
      if (o.grid) {
        gridStyle();
        for (let c = 0; c < count; c++) { const p = centreOf(c); if (p.x < -size || p.y < -size || p.x > w + size || p.y > h + size) continue; path(p.x, p.y, R); x.stroke(); }
      }
      return out;
    }

    // Square grid (squares, rounded tiles and circle dots share it)
    const ax = axis(w, size, o.align), ay = axis(h, size, o.align);
    const nx = Math.ceil((w - ax.off) / ax.cell - 1e-9), ny = Math.ceil((h - ay.off) / ay.cell - 1e-9), count = nx * ny;
    const cellOf = (px, py) => {
      const cx = PW.clamp(Math.floor((px - ax.off) / ax.cell), 0, nx - 1), cy = PW.clamp(Math.floor((py - ay.off) / ay.cell), 0, ny - 1);
      return cy * nx + cx;
    };
    const bounds = (c) => {
      const cx = c % nx, cy = Math.floor(c / nx);
      const x0 = Math.max(0, ax.off + cx * ax.cell), y0 = Math.max(0, ay.off + cy * ay.cell);
      const x1 = Math.min(w, ax.off + (cx + 1) * ax.cell), y1 = Math.min(h, ay.off + (cy + 1) * ay.cell);
      return { x0, y0, x1, y1, fx0: ax.off + cx * ax.cell, fy0: ay.off + cy * ay.cell };
    };
    const centreOf = (c) => { const b = bounds(c); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }; };
    const col = cellColours(id, count, cellOf, centreOf, o.sample);

    if (o.shape === 'square' && !gap && !o.round) {
      // Crisp blocks, written pixel by pixel so fractional cell sizes never leave seams.
      const od = PW.newImageData(w, h), dd = od.data;
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
        const c = cellOf(xx + 0.5, y + 0.5), i = (y * w + xx) * 4;
        dd[i] = col[c * 4]; dd[i + 1] = col[c * 4 + 1]; dd[i + 2] = col[c * 4 + 2]; dd[i + 3] = col[c * 4 + 3];
      }
      PW.putData(od, out);
    } else {
      paintBg();
      for (let c = 0; c < count; c++) {
        const b = bounds(c), cw = ax.cell, ch = ay.cell;
        const cx = b.fx0 + cw / 2, cy = b.fy0 + ch / 2;
        x.fillStyle = rgba(col, c);
        if (o.shape === 'circle') {
          const r = (Math.min(cw, ch) / 2) * (1 - gap);
          x.beginPath(); x.arc(cx, cy, Math.max(0.3, r), 0, Math.PI * 2); x.fill();
        } else {
          const sw = cw * (1 - gap), sh = ch * (1 - gap), rad = (Math.min(sw, sh) / 2) * (o.round / 100);
          PW.roundRect(x, cx - sw / 2, cy - sh / 2, sw, sh, rad); x.fill();
        }
      }
    }
    if (o.grid) {
      gridStyle(); x.beginPath();
      for (let i = 1; i < nx; i++) { const gx = ax.off + i * ax.cell; x.moveTo(gx, 0); x.lineTo(gx, h); }
      for (let i = 1; i < ny; i++) { const gy = ay.off + i * ay.cell; x.moveTo(0, gy); x.lineTo(w, gy); }
      x.stroke();
    }
    return out;
  }

  PW.define('image-pixelate', PW.simpleTool({
    title: 'Drop images to pixelate them',
    hint: 'Add one image or a whole batch. To blur or pixelate just one area, use Blur & Redact.',
    multiple: true,
    defaults: { size: 16, shape: 'square', sample: 'average', align: 'fit', gap: 0, round: 0, bg: 'color', bgColor: '#ffffff', bgFade: 70, grid: false, gridColor: '#000000', gridWidth: 1, gridOpacity: 35 },
    presets: [
      { label: 'Mosaic', values: { size: 16, shape: 'square', sample: 'average', gap: 0, round: 0, grid: false } },
      { label: 'Censor', values: { size: 40, shape: 'square', sample: 'average', gap: 0, round: 0, grid: false } },
      { label: 'Retro game', values: { size: 8, shape: 'square', sample: 'centre', gap: 0, round: 0, grid: false } },
      { label: 'LED dots', values: { size: 14, shape: 'circle', sample: 'average', gap: 12, bg: 'color', bgColor: '#111111', grid: false } },
      { label: 'Tiles', values: { size: 24, shape: 'square', sample: 'average', gap: 10, round: 25, bg: 'color', bgColor: '#f3efe7', grid: false } },
      { label: 'Honeycomb', values: { size: 22, shape: 'hex', sample: 'average', gap: 0, grid: true, gridColor: '#000000', gridWidth: 1, gridOpacity: 25 } },
      { label: 'Graph paper', values: { size: 12, shape: 'square', sample: 'average', gap: 0, round: 0, grid: true, gridColor: '#ffffff', gridWidth: 1, gridOpacity: 50 } },
    ],
    controls: [
      { type: 'slider', key: 'size', label: 'Block size', min: 2, max: 200, unit: ' px', reset: 16 },
      { type: 'seg', key: 'shape', label: 'Shape', options: [['square', 'Squares', 'square'], ['circle', 'Dots', 'circle'], ['hex', 'Hexagons', 'hexagon']] },
      { type: 'seg', key: 'sample', label: 'Colour from', options: [['average', 'Average'], ['centre', 'Centre pixel']], hint: 'Average is smooth. Centre keeps colours crisp and punchy.' },
      { type: 'seg', key: 'align', label: 'Edge blocks', options: [['fit', 'Even'], ['centre', 'Centred'], ['start', 'From top left']],
        hint: 'Even stretches blocks slightly so none are cut off at the edges.' },
      { type: 'section', label: 'Spacing' },
      { type: 'slider', key: 'gap', label: 'Gap between blocks', min: 0, max: 60, unit: '%', reset: 0 },
      { type: 'slider', key: 'round', label: 'Round corners', min: 0, max: 100, unit: '%', reset: 0, when: (s) => s.shape === 'square' },
      { type: 'seg', key: 'bg', label: 'Behind the gaps', options: [['color', 'Colour'], ['transparent', 'Transparent'], ['image', 'Faded photo']], when: (s) => s.gap > 0 || s.shape !== 'square' || s.round > 0 },
      { type: 'color', key: 'bgColor', label: 'Gap colour', swatches: ['#ffffff', '#000000', '#111111', '#f3efe7', '#1d2b45'], when: (s) => s.bg === 'color' && (s.gap > 0 || s.shape !== 'square' || s.round > 0) },
      { type: 'slider', key: 'bgFade', label: 'Fade photo', min: 0, max: 100, unit: '%', reset: 70, when: (s) => s.bg === 'image' && (s.gap > 0 || s.shape !== 'square' || s.round > 0) },
      { type: 'section', label: 'Grid lines' },
      { type: 'toggle', key: 'grid', label: 'Show grid lines' },
      { type: 'row', when: (s) => s.grid, items: [
        { type: 'slider', key: 'gridWidth', label: 'Width', min: 0.5, max: 8, step: 0.5, unit: ' px', reset: 1 },
        { type: 'slider', key: 'gridOpacity', label: 'Opacity', min: 5, max: 100, unit: '%', reset: 35 },
      ] },
      { type: 'color', key: 'gridColor', label: 'Line colour', when: (s) => s.grid, swatches: ['#000000', '#ffffff', '#888888', '#e4572e'] },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-pixelated',
    process: (src, o, ctx) => render(src, o, (ctx && ctx.scale) || 1),
    caption: (src, out, o) => src.name + ' · ' + o.size + ' px ' + (o.shape === 'hex' ? 'hexagons' : o.shape === 'circle' ? 'dots' : 'blocks'),
    selfTest(t) {
      const run = (s, o, scale) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: scale || 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      // 40 x 30 gradient test image
      const gc = PW.createCanvas(45, 30), gd = PW.newImageData(45, 30);
      for (let y = 0; y < 30; y++) for (let x = 0; x < 45; x++) { const i = (y * 45 + x) * 4; gd.data[i] = x * 5; gd.data[i + 1] = y * 8; gd.data[i + 2] = 100; gd.data[i + 3] = 255; }
      PW.putData(gd, gc);
      const gs = PW.makeSource(gc, 'grad.png');
      const uniformBlock = (c, x0, y0, bw, bh) => { const d = PW.ctx2d(c).getImageData(x0, y0, bw, bh).data; for (let i = 4; i < d.length; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) return false; return true; };
      return (async () => {
        const avg = await run(gs, { size: 10, align: 'start' });
        const cen = await run(gs, { size: 10, align: 'start', sample: 'centre' });
        const fit = await run(gs, { size: 10, align: 'fit' });
        const half = await run(gs, { size: 10, align: 'start' }, 0.5);
        const dots = await run(gs, { size: 10, align: 'start', shape: 'circle', bg: 'transparent' });
        const hc = PW.createCanvas(60, 60), hx = PW.ctx2d(hc); hx.fillStyle = 'rgb(30,160,90)'; hx.fillRect(0, 0, 60, 60);
        const hex = await run(PW.makeSource(hc, 'h.png'), { size: 12, shape: 'hex' });
        // expected average of block (0..9, 0..9): R mean of x*5 = 22.5, G mean of y*8 = 36
        const a = px(avg, 3, 3);
        return [
          { name: 'each 10 × 10 block is one colour', ok: uniformBlock(avg, 0, 0, 10, 10) && uniformBlock(avg, 10, 10, 10, 10) && uniformBlock(avg, 40, 20, 5, 10) },
          { name: 'average sampling gives the block mean', ok: Math.abs(a[0] - 22.5) <= 1 && Math.abs(a[1] - 36) <= 1, info: String(a) },
          { name: 'centre sampling takes the centre pixel', ok: px(cen, 1, 1)[0] === 25 && px(cen, 1, 1)[1] === 40, info: String(px(cen, 1, 1)) },
          { name: 'even edges: 45 px wide splits into 5 whole blocks of 9', ok: uniformBlock(fit, 36, 0, 9, 10) && !uniformBlock(fit, 35, 0, 2, 1) },
          { name: 'preview scale 0.5 halves the block size', ok: uniformBlock(half, 0, 0, 5, 5) && !uniformBlock(half, 0, 0, 6, 1) },
          { name: 'dots leave transparent corners', ok: px(dots, 0, 0)[3] === 0 && px(dots, 5, 5)[3] === 255 },
          { name: 'hexagons on a flat colour keep that colour', ok: px(hex, 30, 30).slice(0, 3).join() === '30,160,90' },
          { name: 'size is unchanged', ok: avg.width === 45 && avg.height === 30 },
        ];
      })();
    },
  }));
})(window.PW);
