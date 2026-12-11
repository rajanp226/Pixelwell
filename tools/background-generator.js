/* Background Generator: wallpapers and backgrounds at any size.
 * Styles: linear, radial and conic gradients, mesh, organic blobs, layered waves, layered peaks and soft glow.
 * Editable colour stops, angle, centre, blur, vignette, a pattern overlay, grain, curated palettes and looks,
 * size presets, a seeded shuffle, PNG/JPG/WebP export and a CSS version for the styles CSS can draw.
 * The mesh style and the pattern overlay reuse the Mesh Gradient and Pattern Generator tools. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000, MIN_STOPS = 2, MAX_STOPS = 8;
  let MESH = null, PAT = null;
  /** Load the two sibling tools this one builds on. */
  async function ensureLibs() {
    if (!PW.tools['mesh-gradient-generator']) await PW.loadScript('tools/mesh-gradient-generator.js');
    if (!PW.tools['pattern-generator']) await PW.loadScript('tools/pattern-generator.js');
    MESH = PW.tools['mesh-gradient-generator']; PAT = PW.tools['pattern-generator'];
  }

  const SIZES = [
    ['Desktop', 1920, 1080], ['4K', 3840, 2160], ['QHD', 2560, 1440], ['Laptop', 2880, 1800], ['Ultrawide', 3440, 1440],
    ['iPhone', 1179, 2556], ['Android', 1080, 2400], ['iPad', 2048, 2732], ['Square', 2048, 2048], ['Instagram', 1080, 1080],
    ['Portrait post', 1080, 1350], ['Story', 1080, 1920], ['X header', 1500, 500], ['LinkedIn', 1584, 396], ['YouTube', 2560, 1440], ['Open Graph', 1200, 630],
  ];
  const STYLES = [['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic'], ['mesh', 'Mesh'], ['blobs', 'Blobs'], ['waves', 'Waves'], ['peaks', 'Peaks'], ['glow', 'Glow']];
  const CSS_STYLES = ['linear', 'radial', 'conic', 'mesh'];
  const SHAPE_STYLES = ['blobs', 'waves', 'peaks', 'glow'];
  const PALETTES = [
    ['Peach', ['#ffb38a', '#ff7aa2', '#ffd6a5', '#c084fc']], ['Lagoon', ['#0ea5e9', '#22d3ee', '#a7f3d0', '#1e3a8a']],
    ['Dusk', ['#1e1b4b', '#7c3aed', '#ec4899', '#f97316', '#fcd34d']], ['Aurora', ['#10b981', '#06b6d4', '#8b5cf6', '#34d399']],
    ['Candy', ['#f9a8d4', '#a5b4fc', '#99f6e4', '#fef08a']], ['Ember', ['#7c2d12', '#b91c1c', '#f97316', '#fbbf24']],
    ['Ocean', ['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#caf0f8']], ['Sorbet', ['#fecaca', '#fed7aa', '#fef3c7', '#d9f99d', '#bfdbfe']],
    ['Berry', ['#3b0764', '#9d174d', '#db2777', '#f472b6']], ['Forest', ['#14532d', '#4d7c0f', '#a3e635', '#d9f99d']],
    ['Sand', ['#f5ebe0', '#d5bdaf', '#a98467', '#6c584c']], ['Neon', ['#00f5d4', '#f15bb5', '#fee440', '#9b5de5']],
    ['Mono', ['#0f172a', '#334155', '#94a3b8', '#e2e8f0']], ['Rainbow', ['#f43f5e', '#f59e0b', '#84cc16', '#06b6d4', '#8b5cf6', '#f43f5e']],
  ];
  const even = (cols) => cols.map((c, i) => ({ c, p: Math.round((i / Math.max(1, cols.length - 1)) * 100) }));
  const LOOKS = [
    ['Peach blobs', { style: 'blobs', base: '#ffe8dc', stops: even(['#ffb38a', '#ff7aa2', '#ffd6a5', '#c084fc']), count: 6, size: 55, blur: 55, grain: 10, vignette: 0 }],
    ['Aurora', { style: 'glow', base: '#04111f', stops: even(['#22d3ee', '#a78bfa', '#34d399', '#f472b6']), count: 5, size: 60, blur: 25, grain: 8, vignette: 30 }],
    ['Sunset waves', { style: 'waves', base: '#ffedd5', stops: even(['#fdba74', '#fb923c', '#f97316', '#c2410c', '#7c2d12']), count: 5, amp: 55, blur: 0, grain: 4, vignette: 0 }],
    ['Dusk peaks', { style: 'peaks', base: '#fde2e4', stops: even(['#c4b5fd', '#8b5cf6', '#6d28d9', '#4c1d95', '#2e1065']), count: 5, amp: 55, blur: 0, grain: 6, vignette: 15 }],
    ['Ocean mesh', { style: 'mesh', stops: even(['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#caf0f8']), blur: 0, grain: 10, vignette: 0 }],
    ['Candy', { style: 'linear', angle: 135, stops: even(['#f9a8d4', '#a5b4fc', '#99f6e4']), blur: 0, grain: 6, vignette: 0 }],
    ['Midnight', { style: 'radial', cx: 50, cy: 20, shape: 'ellipse', stops: [{ c: '#4338ca', p: 0 }, { c: '#1e1b4b', p: 55 }, { c: '#020617', p: 100 }], blur: 0, grain: 12, vignette: 20 }],
    ['Prism', { style: 'conic', angle: 0, cx: 50, cy: 50, stops: even(['#f43f5e', '#f59e0b', '#84cc16', '#06b6d4', '#8b5cf6', '#f43f5e']), blur: 60, grain: 8, vignette: 0 }],
  ];
  const DEFAULTS = {
    w: 1920, h: 1080, seed: 4242, style: 'blobs', stops: LOOKS[0][1].stops, base: '#ffe8dc', angle: 135, cx: 50, cy: 50, shape: 'circle',
    count: 6, size: 55, amp: 50, blur: 55, grain: 10, grainSize: 1, vignette: 0, overlay: 'none', overlayColor: '#ffffff', overlayOpacity: 18, overlaySize: 24,
    shuffleColours: true, look: 'Peach blobs',
  };
  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sorted = (stops) => stops.slice().sort((a, b) => a.p - b.p);
  const rgba = (hex, a) => { const { r, g, b } = PW.hexToRgb(hex); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
  function sampleStops(stops, t) {
    const s = sorted(stops); t *= 100;
    if (t <= s[0].p) return s[0].c;
    for (let i = 1; i < s.length; i++) if (t <= s[i].p) {
      const a = PW.hexToRgb(s[i - 1].c), b = PW.hexToRgb(s[i].c), k = (t - s[i - 1].p) / Math.max(1e-6, s[i].p - s[i - 1].p);
      return PW.rgbToHex(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k);
    }
    return s[s.length - 1].c;
  }
  function hash2(x, y, seed) {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  /* ---------- styles (drawn in full-size units; the context is already scaled) ---------- */
  function addStops(g, stops) { sorted(stops).forEach((s) => g.addColorStop(PW.clamp(s.p / 100, 0, 1), s.c)); return g; }
  /** CSS gradient line for an angle (0deg points up, 90deg points right). */
  function linearLine(W, H, deg) {
    const a = (deg * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), L = Math.abs(W * dx) + Math.abs(H * dy);
    return [W / 2 - (dx * L) / 2, H / 2 - (dy * L) / 2, W / 2 + (dx * L) / 2, H / 2 + (dy * L) / 2];
  }
  function drawLinear(x, o, W, H) { const l = linearLine(W, H, o.angle); x.fillStyle = addStops(x.createLinearGradient(...l), o.stops); x.fillRect(0, 0, W, H); }
  function drawRadial(x, o, W, H) {
    const cx = (o.cx / 100) * W, cy = (o.cy / 100) * H;
    if (o.shape === 'ellipse') {
      // CSS farthest-corner ellipse: the farthest-side radii times sqrt(2).
      const rx = Math.max(cx, W - cx) * Math.SQRT2, ry = Math.max(cy, H - cy) * Math.SQRT2;
      x.save(); x.translate(cx, cy); x.scale(1, ry / rx);
      x.fillStyle = addStops(x.createRadialGradient(0, 0, 0, 0, 0, rx), o.stops);
      x.fillRect(-cx - 1, (-cy - 1) * (rx / ry), W + 2, (H + 2) * (rx / ry)); x.restore();
    } else {
      const r = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
      x.fillStyle = addStops(x.createRadialGradient(cx, cy, 0, cx, cy, r), o.stops); x.fillRect(0, 0, W, H);
    }
  }
  function drawConic(x, o, W, H, s) {
    const cx = (o.cx / 100) * W, cy = (o.cy / 100) * H, start = ((o.angle - 90) * Math.PI) / 180;
    if (typeof x.createConicGradient === 'function') { x.fillStyle = addStops(x.createConicGradient(start, cx, cy), o.stops); x.fillRect(0, 0, W, H); return; }
    // Fallback for browsers without conic gradients: per pixel.
    const c = x.canvas, id = x.createImageData(c.width, c.height), d = id.data, st = sorted(o.stops), lut = [];
    for (let i = 0; i < 1024; i++) lut.push(PW.hexToRgb(sampleStops(st, i / 1023)));
    for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) {
      let a = Math.atan2(py / s - cy, px / s - cx) - start; a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const col = lut[Math.round((a / (Math.PI * 2)) * 1023)], j = (py * c.width + px) * 4;
      d[j] = col.r; d[j + 1] = col.g; d[j + 2] = col.b; d[j + 3] = 255;
    }
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.putImageData(id, 0, 0); x.restore();
  }
  function meshOpts(o) {
    const pos = MESH.seededPositions(o.stops.length, o.seed);
    return { w: o.w, h: o.h, points: sorted(o.stops).map((st, i) => ({ x: pos[i].x, y: pos[i].y, c: st.c })), softness: 60, flow: 30, blend: 'oklab', grain: 0, seed: o.seed };
  }
  function blobPath(x, cx, cy, r, r1) {
    const n = 7, pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r1() * 0.4, rr = r * (0.72 + r1() * 0.56); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
    x.beginPath();
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m0 = mid(pts[n - 1], pts[0]);
    x.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) { const p = pts[i], m = mid(p, pts[(i + 1) % n]); x.quadraticCurveTo(p[0], p[1], m[0], m[1]); }
    x.closePath();
  }
  function drawBlobs(x, o, W, H) {
    const r = PW.rng(o.seed >>> 0), M = Math.max(W, H), k = 0.5 + o.size / 100, cols = sorted(o.stops).map((s) => s.c);
    x.fillStyle = o.base; x.fillRect(0, 0, W, H);
    for (let i = 0; i < o.count; i++) {
      const cx = (-0.1 + r() * 1.2) * W, cy = (-0.1 + r() * 1.2) * H, rad = (0.12 + r() * 0.2) * M * k;
      x.globalAlpha = 0.82 + r() * 0.18; x.fillStyle = cols[i % cols.length]; blobPath(x, cx, cy, rad, r); x.fill();
    }
    x.globalAlpha = 1;
  }
  function drawWaves(x, o, W, H) {
    const r = PW.rng(o.seed >>> 0), L = Math.max(1, o.count), amp = (o.amp / 100) * H * 0.11;
    x.fillStyle = o.base; x.fillRect(0, 0, W, H);
    for (let i = 0; i < L; i++) {
      const t = L === 1 ? 0.5 : i / (L - 1), base = H * (0.32 + 0.56 * t), f1 = 1 + r() * 1.5, f2 = 2 + r() * 2.5, p1 = r() * 6.28, p2 = r() * 6.28, a2 = 0.25 + r() * 0.3;
      x.fillStyle = sampleStops(o.stops, t);
      x.beginPath(); x.moveTo(0, H);
      for (let k = 0; k <= 160; k++) { const u = k / 160; x.lineTo(u * W, base + amp * (Math.sin(u * f1 * Math.PI * 2 + p1) + a2 * Math.sin(u * f2 * Math.PI * 2 + p2))); }
      x.lineTo(W, H); x.closePath(); x.fill();
    }
  }
  function ridge(r, n, rough) {
    const pts = new Array(n + 1).fill(0); pts[0] = r() - 0.5; pts[n] = r() - 0.5;
    for (let step = n; step > 1; step >>= 1) {
      for (let i = 0; i < n; i += step) pts[i + step / 2] = (pts[i] + pts[i + step]) / 2 + (r() - 0.5) * rough * (step / n);
    }
    return pts;
  }
  function drawPeaks(x, o, W, H) {
    const r = PW.rng(o.seed >>> 0), L = Math.max(1, o.count), amp = (o.amp / 100) * H * 0.5;
    x.fillStyle = o.base; x.fillRect(0, 0, W, H);
    for (let i = 0; i < L; i++) {
      const t = L === 1 ? 0.5 : i / (L - 1), base = H * (0.42 + 0.46 * t), pts = ridge(r, 64, 2.2);
      x.fillStyle = sampleStops(o.stops, t);
      x.beginPath(); x.moveTo(0, H);
      pts.forEach((p, k) => x.lineTo((k / 64) * W, base + p * amp * (1 - t * 0.45)));
      x.lineTo(W, H); x.closePath(); x.fill();
    }
  }
  function drawGlow(x, o, W, H) {
    const r = PW.rng(o.seed >>> 0), M = Math.max(W, H), k = 0.5 + o.size / 100, cols = sorted(o.stops).map((s) => s.c);
    x.fillStyle = o.base; x.fillRect(0, 0, W, H);
    // On dark bases the light adds up (screen), on light bases it lays over normally.
    const b = PW.hexToRgb(o.base); x.globalCompositeOperation = PW.luma(b.r, b.g, b.b) < 110 ? 'screen' : 'source-over';
    for (let i = 0; i < o.count; i++) {
      const cx = r() * W, cy = r() * H, rad = (0.22 + r() * 0.3) * M * k, c = cols[i % cols.length];
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const k0 = x.globalCompositeOperation === 'screen' ? 0.72 : 0.85;
      g.addColorStop(0, rgba(c, k0)); g.addColorStop(0.45, rgba(c, k0 * 0.38)); g.addColorStop(1, rgba(c, 0));
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    x.globalCompositeOperation = 'source-over';
  }

  /* ---------- finishing passes ---------- */
  /** Gaussian-like blur of radius px. Big radii are blurred on a smaller copy and scaled back (same look, far faster). */
  function blurCanvas(c, radius) {
    if (radius < 0.5) return c;
    const f = Math.max(1, radius / 10), sw = Math.max(2, Math.round(c.width / f)), shh = Math.max(2, Math.round(c.height / f));
    const small = f > 1 ? PW.cloneCanvas(c, sw, shh) : c;
    const out = PW.putData(PW.px.blur(PW.getData(small), radius / f));
    if (f === 1) return out;
    const big = PW.createCanvas(c.width, c.height), x = PW.ctx2d(big); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(out, 0, 0, c.width, c.height); return big;
  }
  function addGrain(c, amount, size, seed, s) {
    const x = PW.ctx2d(c, true), id = x.getImageData(0, 0, c.width, c.height), d = id.data, W = c.width, amp = (amount / 100) * 70, k = 1 / (s * size);
    for (let y = 0; y < c.height; y++) {
      const gy = Math.floor(y * k);
      for (let xx = 0; xx < W; xx++) {
        const gx = Math.floor(xx * k), n = (hash2(gx, gy, seed) + hash2(gx + 7919, gy, seed) - 1) * amp, j = (y * W + xx) * 4;
        d[j] += n; d[j + 1] += n; d[j + 2] += n;
      }
    }
    x.putImageData(id, 0, 0);
  }

  /** Render at scale s (1 = full size). Pure: the same options always give the same pixels. */
  function render(o, s) {
    s = s || 1;
    const { w: W, h: H } = dims(o), cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(H * s));
    let c = PW.createCanvas(cw, ch);
    const x = PW.ctx2d(c, true);
    x.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    const st = o.style;
    if (st === 'linear') drawLinear(x, o, W, H);
    else if (st === 'radial') drawRadial(x, o, W, H);
    else if (st === 'conic') drawConic(x, o, W, H, cw / W);
    else if (st === 'mesh' && MESH) x.drawImage(MESH.render(meshOpts(o), s), 0, 0, W, H);
    else if (st === 'blobs') drawBlobs(x, o, W, H);
    else if (st === 'waves') drawWaves(x, o, W, H);
    else if (st === 'peaks') drawPeaks(x, o, W, H);
    else if (st === 'glow') drawGlow(x, o, W, H);
    else drawLinear(x, o, W, H);
    x.setTransform(1, 0, 0, 1, 0, 0);
    if (o.blur > 0) c = blurCanvas(c, (o.blur / 100) * 0.1 * Math.max(W, H) * s);
    const y = PW.ctx2d(c, true);
    if (o.overlay && o.overlay !== 'none' && PAT) {
      const z = Math.max(2, +o.overlaySize), shapes = /dots|polka|circles|diamonds|squares|crosses|xmarks|hexagons|triangles/.test(o.overlay);
      const po = Object.assign({}, PAT.DEFAULTS, { pattern: o.overlay, w: W, h: H, size: shapes ? z * 0.5 : z, gap: shapes ? z * 0.9 : z, stroke: Math.max(1, z / 14),
        fg: o.overlayColor, fg2: o.overlayColor, transparent: true, opacity: o.overlayOpacity, rotation: 0, seed: o.seed, density: 30 });
      y.drawImage(PAT.renderFill(po, s), 0, 0, cw, ch);
    }
    if (o.vignette > 0) {
      const g = y.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.25, cw / 2, ch / 2, Math.hypot(cw, ch) / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + (o.vignette / 100) * 0.85 + ')');
      y.fillStyle = g; y.fillRect(0, 0, cw, ch);
    }
    if (o.grain > 0) addGrain(c, o.grain, o.grainSize || 1, o.seed, s);
    return c;
  }

  /** CSS for the styles CSS can draw, or null. */
  function css(o) {
    const stops = sorted(o.stops).map((s) => s.c + ' ' + s.p + '%').join(', ');
    let bg = null;
    if (o.style === 'linear') bg = 'linear-gradient(' + Math.round(o.angle) + 'deg, ' + stops + ')';
    else if (o.style === 'radial') bg = 'radial-gradient(' + (o.shape === 'ellipse' ? 'ellipse' : 'circle') + ' at ' + o.cx + '% ' + o.cy + '%, ' + stops + ')';
    else if (o.style === 'conic') bg = 'conic-gradient(from ' + Math.round(o.angle) + 'deg at ' + o.cx + '% ' + o.cy + '%, ' + stops + ')';
    else if (o.style === 'mesh' && MESH) { const m = MESH.css(meshOpts(o)); return { background: null, backgroundColor: m.backgroundColor, backgroundImage: m.backgroundImage.join(', '), text: m.text }; }
    if (!bg) return null;
    const extra = o.blur > 0 ? '\nfilter: blur(' + Math.round((o.blur / 100) * 0.1 * Math.max(o.w, o.h)) + 'px); /* blurs the whole element */' : '';
    return { background: bg, text: 'background: ' + sorted(o.stops)[0].c + ';\nbackground: ' + bg + ';' + extra };
  }

  /** New colours from a seed: stops plus a matching base. */
  function seededColours(o, seed) {
    const n = Math.max(MIN_STOPS, Math.min(MAX_STOPS, o.stops.length)), r = PW.rng((seed ^ 0x5bd1e995) >>> 0);
    let cols;
    if (MESH) cols = MESH.seededColors(n, seed);
    else { const p = PALETTES[Math.floor(r() * PALETTES.length)][1]; cols = Array.from({ length: n }, (_, i) => p[i % p.length]); }
    const lum = (hx) => { const { r: R, g, b } = PW.hexToRgb(hx); return PW.luma(R, g, b); };
    const sortedCols = cols.slice().sort((a, b) => lum(a) - lum(b));
    const dark = r() < 0.4, pick = dark ? sortedCols[0] : sortedCols[sortedCols.length - 1], { r: R, g, b } = PW.hexToRgb(pick);
    const base = dark ? PW.rgbToHex(R * 0.35, g * 0.35, b * 0.35) : PW.rgbToHex(R + (255 - R) * 0.7, g + (255 - g) * 0.7, b + (255 - b) * 0.7);
    return { stops: even(cols), base };
  }

  PW.addStyle('background-generator', `
    .bg-stops { display: grid; gap: 6px; }
    .bg-stop { display: grid; grid-template-columns: 34px 78px 1fr auto; align-items: center; gap: 8px; }
    .bg-stop.nopos { grid-template-columns: 34px 1fr auto; }
    .bg-stop input[type=color] { width: 34px; height: 28px; border: 0; padding: 0; background: none; cursor: pointer; }
    .bg-stop input[type=range] { width: 100%; }
    .bg-bar { height: 14px; border-radius: 999px; margin-bottom: 8px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
    .gx-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
    .gx-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .gx-btns .btn { justify-content: center; }
    .gx-css { margin-top: 16px; }
    .gx-css-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .gx-css-head h3 { margin: 0; }
  `);

  PW.define('background-generator', {
    render, css, sampleStops, linearLine, ensureLibs, seededColours, STYLES, LOOKS, PALETTES, DEFAULTS,
    mount(root) {
      const state = Object.assign(clone(DEFAULTS), PW.store.get('opts:background-generator', {}));
      if (!Array.isArray(state.stops) || state.stops.length < MIN_STOPS) state.stops = clone(DEFAULTS.stops);
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:background-generator', {}));
      let bar, panel, cssBox, cssCard, ready = false;
      const save = PW.debounce(() => { PW.store.set('opts:background-generator', state); PW.store.set('export:background-generator', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'background-' + state.style + '-' + dims(state).w + 'x' + dims(state).h;
      const api = { load: async () => {}, state, ready: ensureLibs() };
      PW.shell(root, {
        start: true,
        onReady(sh) {
          const stage = sh.stage;
          let quick = false;
          const paint = () => {
            if (!ready) return;
            const { w, h: hh } = dims(state), s = Math.min(1, 1400 / Math.max(w, hh)), W = Math.round(w * s), H = Math.round(hh * s);
            const out = render(state, quick ? Math.min(s, 640 / Math.max(w, hh)) : s);
            const cur = stage.current();
            if (cur && cur.width === W && cur.height === H) { const x = PW.ctx2d(cur); x.imageSmoothingQuality = 'high'; x.drawImage(out, 0, 0, W, H); }
            else stage.show(out.width === W && out.height === H ? out : PW.cloneCanvas(out, W, H));
            stage.caption(w + ' × ' + hh + ' · ' + (STYLES.find((p) => p[0] === state.style) || ['', ''])[1] + (s < 1 ? ' · preview at ' + Math.round(s * 100) + '%' : ''));
            const cs = css(state);
            cssCard.hidden = false;
            cssBox.value = cs ? cs.text : '/* ' + (STYLES.find((p) => p[0] === state.style) || ['', 'This style'])[1] + ' is drawn as an image, so it has no CSS version.\n   Download it and use it like this: */\nbackground: url("' + name() + '.' + (ex.format === 'jpeg' ? 'jpg' : ex.format) + '") center / cover no-repeat;';
          };
          const draw = PW.rafThrottle(paint);
          const settle = PW.debounce(() => { quick = false; draw(); if (bar) bar.estimate(); }, 180);
          const changed = (fast) => { save(); quick = !!fast; draw(); settle(); };
          api.draw = paint;
          const newSeed = () => Math.floor(Math.random() * 1000000);
          const usesStops = (s) => ['linear', 'radial', 'conic'].includes(s.style);

          const seedCtl = { type: 'custom', render: (s, set) => {
            const inp = h('input', { type: 'number', class: 'input mono', min: 0, max: 999999, value: s.seed, 'aria-label': 'Seed' });
            inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v)) set('seed', Math.abs(v) % 1000000); });
            const btn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', title: 'New seed' }, PW.icon('shuffle', 15), 'Shuffle');
            btn.addEventListener('click', () => {
              state.seed = newSeed();
              if (state.shuffleColours) { const c = seededColours(state, state.seed); state.stops = c.stops; state.base = c.base; state.look = ''; }
              set('seed', state.seed);
            });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Seed'), h('span', { class: 'field-value' }, 'Same seed, same result')), h('div', { class: 'gx-seed' }, inp, btn));
            el._inp = inp; return el;
          }, sync: (el, s) => { if (document.activeElement !== el._inp) el._inp.value = s.seed; } };

          const stopsCtl = { type: 'custom', render: (s, set) => {
            const bar2 = h('div', { class: 'bg-bar' }), list = h('div', { class: 'bg-stops' });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Colours'), h('span', { class: 'field-value' }, MIN_STOPS + ' to ' + MAX_STOPS)), bar2, list,
              h('div', { class: 'gx-btns' },
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => {
                  if (state.stops.length >= MAX_STOPS) { PW.toast('Eight colours is the most.', 'error'); return; }
                  const st = sorted(state.stops); let gi = 0, gap = -1;
                  for (let i = 1; i < st.length; i++) if (st[i].p - st[i - 1].p > gap) { gap = st[i].p - st[i - 1].p; gi = i; }
                  const p = Math.round((st[gi - 1].p + st[gi].p) / 2); state.stops = st.concat([{ c: sampleStops(st, p / 100), p }]); state.look = ''; set('stops', state.stops);
                } }, PW.icon('plus', 15), 'Add colour'),
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => { state.stops = sorted(state.stops).map((st) => ({ c: st.c, p: 100 - st.p })).reverse(); state.look = ''; set('stops', state.stops); } }, PW.icon('arrow-left-right', 15), 'Reverse')));
            el._bar = bar2; el._list = list; el._sig = ''; return el;
          }, sync: (el, s) => {
            el._bar.style.background = 'linear-gradient(90deg, ' + sorted(s.stops).map((st) => st.c + ' ' + st.p + '%').join(', ') + ')';
            const sig = s.stops.map((st) => st.c + st.p).join() + usesStops(s);
            if (sig === el._sig) return; el._sig = sig;
            PW.clear(el._list);
            s.stops.forEach((st, i) => {
              const col = h('input', { type: 'color', value: st.c.slice(0, 7), 'aria-label': 'Colour ' + (i + 1) });
              const txt = h('input', { type: 'text', class: 'input mono', value: st.c, maxlength: 7, spellcheck: false });
              const pos = h('input', { type: 'range', min: 0, max: 100, value: st.p, 'aria-label': 'Position of colour ' + (i + 1), title: st.p + '%' });
              col.addEventListener('input', () => { st.c = col.value; txt.value = col.value; state.look = ''; el._bar.style.background = 'linear-gradient(90deg, ' + sorted(s.stops).map((q) => q.c + ' ' + q.p + '%').join(', ') + ')'; changed(true); });
              col.addEventListener('change', () => { el._sig = ''; panel.refresh(); changed(); });
              txt.addEventListener('change', () => { const v = txt.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) { st.c = v[0] === '#' ? v : '#' + v; col.value = st.c; panel.refresh(); changed(); } });
              pos.addEventListener('input', () => { st.p = +pos.value; pos.title = st.p + '%'; state.look = ''; el._bar.style.background = 'linear-gradient(90deg, ' + sorted(s.stops).map((q) => q.c + ' ' + q.p + '%').join(', ') + ')'; changed(true); });
              pos.addEventListener('change', () => changed());
              const del = h('button', { type: 'button', class: 'icon-btn', title: 'Remove colour', disabled: s.stops.length <= MIN_STOPS, onClick: () => { if (state.stops.length > MIN_STOPS) { state.stops.splice(i, 1); state.look = ''; panel.refresh(); changed(); } } }, PW.icon('trash-2', 15));
              el._list.appendChild(usesStops(s) ? h('div', { class: 'bg-stop' }, col, txt, pos, del) : h('div', { class: 'bg-stop nopos' }, col, txt, del));
            });
          } };

          const schema = [
            { type: 'chips', key: 'look', label: 'Looks', grid: true, options: LOOKS.map(([n, v]) => ({ label: n, value: n, thumb: 'linear-gradient(135deg,' + (v.base ? v.base + ',' : '') + v.stops.map((s) => s.c).join(',') + ')' })),
              apply: (opt, s) => { const v = LOOKS.find((l) => l[0] === opt.value)[1]; Object.assign(s, clone(v)); s.look = opt.value; } },
            seedCtl,
            { type: 'toggle', key: 'shuffleColours', label: 'Shuffle colours too' },
            { type: 'section', label: 'Style' },
            { type: 'chips', key: 'style', label: 'Style', grid: true, options: STYLES.map(([v, l]) => ({ label: l, value: v })) },
            stopsCtl,
            { type: 'chips', key: '__pal', label: 'Palettes', grid: true, options: PALETTES.map(([n, c]) => ({ label: n, value: n, thumb: 'linear-gradient(90deg,' + c.join(',') + ')' })),
              apply: (opt, s) => { s.stops = even(PALETTES.find((p) => p[0] === opt.value)[1]); s.__pal = opt.value; s.look = ''; } },
            { type: 'color', key: 'base', label: 'Base colour', when: (s) => SHAPE_STYLES.includes(s.style), swatches: ['#ffffff', '#f8f5f0', '#ffe8dc', '#e0f2fe', '#0f172a', '#04111f', '#1e1b4b', '#000000'] },
            { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.style === 'linear' },
            { type: 'slider', key: 'angle', label: 'Start angle', min: 0, max: 360, unit: '°', reset: 0, when: (s) => s.style === 'conic' },
            { type: 'row', when: (s) => s.style === 'radial' || s.style === 'conic', items: [
              { type: 'slider', key: 'cx', label: 'Centre X', min: 0, max: 100, unit: '%', reset: 50 },
              { type: 'slider', key: 'cy', label: 'Centre Y', min: 0, max: 100, unit: '%', reset: 50 },
            ] },
            { type: 'seg', key: 'shape', label: 'Shape', options: [['circle', 'Circle'], ['ellipse', 'Ellipse']], when: (s) => s.style === 'radial' },
            { type: 'slider', key: 'count', label: 'Shapes', min: 1, max: 14, reset: 6, when: (s) => s.style === 'blobs' || s.style === 'glow' },
            { type: 'slider', key: 'count', label: 'Layers', min: 1, max: 10, reset: 5, when: (s) => s.style === 'waves' || s.style === 'peaks' },
            { type: 'slider', key: 'size', label: 'Shape size', min: 0, max: 100, unit: '%', reset: 55, when: (s) => s.style === 'blobs' || s.style === 'glow' },
            { type: 'slider', key: 'amp', label: 'Height', min: 0, max: 100, unit: '%', reset: 50, when: (s) => s.style === 'waves' || s.style === 'peaks' },
            { type: 'section', label: 'Finish' },
            { type: 'slider', key: 'blur', label: 'Blur', min: 0, max: 100, unit: '%', reset: 0 },
            { type: 'slider', key: 'vignette', label: 'Vignette', min: 0, max: 100, unit: '%', reset: 0 },
            { type: 'slider', key: 'grain', label: 'Grain', min: 0, max: 100, unit: '%', reset: 10 },
            { type: 'seg', key: 'grainSize', label: 'Grain size', options: [[1, 'Fine'], [2, 'Medium'], [3, 'Coarse']], when: (s) => s.grain > 0 },
            { type: 'select', key: 'overlay', label: 'Pattern overlay', options: () => [['none', 'None']].concat(PAT ? PAT.PATTERNS.map((p) => [p[0], p[1]]) : []) },
            { type: 'row', when: (s) => s.overlay !== 'none', items: [
              { type: 'color', key: 'overlayColor', label: 'Overlay colour' },
              { type: 'slider', key: 'overlayOpacity', label: 'Strength', min: 2, max: 100, unit: '%', reset: 18 },
            ] },
            { type: 'slider', key: 'overlaySize', label: 'Overlay scale', min: 4, max: 200, unit: ' px', reset: 24, when: (s) => s.overlay !== 'none' },
            { type: 'section', label: 'Size' },
            { type: 'chips', key: '__size', label: 'Presets', options: SIZES.map(([l]) => ({ label: l, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'row', items: [{ type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' }, { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' }] },
            { type: 'button', label: 'Swap width and height', icon: 'arrow-left-right', onClick: (s, emit) => { const t = s.w; s.w = s.h; s.h = t; emit('w'); } },
          ];
          const onChange = (k) => {
            if (k === 'w' || k === 'h') state.__size = (SIZES.find((p) => p[1] === state.w && p[2] === state.h) || [''])[0];
            if (['style', 'base', 'angle', 'cx', 'cy', 'shape', 'count', 'size', 'amp', 'blur', 'vignette', 'grain', 'grainSize'].includes(k)) state.look = '';
            changed(['angle', 'cx', 'cy', 'count', 'size', 'amp', 'blur', 'vignette', 'grain', 'overlayOpacity', 'overlaySize', 'base'].includes(k));
          };
          panel = PW.ui.panel(schema, state, onChange);
          sh.panelBody.appendChild(panel);

          cssBox = h('textarea', { class: 'code', rows: 6, readonly: true, spellcheck: false, 'aria-label': 'CSS' });
          cssCard = h('div', { class: 'out-card gx-css' },
            h('div', { class: 'gx-css-head' }, h('h3', null, 'CSS'), h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(cssBox.value) }, PW.icon('copy', 15), 'Copy CSS')),
            cssBox, h('p', { class: 'tiny', style: { color: 'var(--muted)', margin: '8px 0 0' } }, 'Grain, vignette and the pattern overlay are only in the image.'));
          sh.main.appendChild(cssCard);

          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], getCanvas: async () => { await api.ready; return render(state, 1); }, filename: name, onChange: () => { save(); paint(); } });
          sh.footer.appendChild(bar);
          stage.busy(true);
          api.ready.then(() => {
            // Build the panel again now that the overlay list (from the Pattern Generator) is known.
            ready = true; stage.busy(false);
            const fresh = PW.ui.panel(schema, state, onChange); panel.replaceWith(fresh); panel = fresh;
            paint();
          }).catch((e) => { stage.busy(false); PW.toast(e.message || String(e), 'error'); });
        },
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        await ensureLibs();
        const base = Object.assign(clone(DEFAULTS), { w: 240, h: 160, grain: 0, blur: 0, vignette: 0 });
        // Every style renders at the exact size
        const sizes = STYLES.map(([st]) => { const c = render(Object.assign(clone(base), { style: st }), 1); return c.width === 240 && c.height === 160 && t.stats(c).transparent === 0; });
        // Linear 90deg goes from the first colour on the left to the last on the right
        const lin = render(Object.assign(clone(base), { style: 'linear', angle: 90, stops: [{ c: '#ff0000', p: 0 }, { c: '#0000ff', p: 100 }] }), 1), ld = PW.getData(lin).data;
        const L = [ld[(80 * 240) * 4], ld[(80 * 240) * 4 + 2]], R = [ld[(80 * 240 + 239) * 4], ld[(80 * 240 + 239) * 4 + 2]];
        // Radial: the centre is the first stop
        const rad = render(Object.assign(clone(base), { style: 'radial', cx: 25, cy: 50, stops: [{ c: '#00ff00', p: 0 }, { c: '#000000', p: 100 }] }), 1), rd = PW.getData(rad).data, rc = (80 * 240 + 60) * 4;
        // Conic: the start angle points up, so just right of the top centre is the first colour, just left is the last
        const con = render(Object.assign(clone(base), { style: 'conic', angle: 0, cx: 50, cy: 50, stops: [{ c: '#ff0000', p: 0 }, { c: '#0000ff', p: 100 }] }), 1), cd = PW.getData(con).data;
        const cR = cd[(20 * 240 + 124) * 4], cL = cd[(20 * 240 + 116) * 4 + 2];
        // Seeds
        const o = Object.assign(clone(base), { style: 'blobs', grain: 25, blur: 20 }), a = render(o, 1), b = render(o, 1), c = render(Object.assign(clone(o), { seed: o.seed + 1 }), 1);
        const waves1 = render(Object.assign(clone(base), { style: 'peaks', seed: 3 }), 1), waves2 = render(Object.assign(clone(base), { style: 'peaks', seed: 4 }), 1);
        // Colours from the stops are in the output (waves use the stops for the layers)
        const wv = render(Object.assign(clone(base), { style: 'waves', base: '#ffffff', stops: [{ c: '#ff0000', p: 0 }, { c: '#ff0000', p: 100 }] }), 1), wd = PW.getData(wv).data;
        let red = 0, white = 0; for (let i = 0; i < wd.length; i += 4) { if (wd[i] === 255 && wd[i + 1] === 0) red++; if (wd[i] === 255 && wd[i + 1] === 255 && wd[i + 2] === 255) white++; }
        // Overlay, vignette and grain all change pixels
        const plain = render(Object.assign(clone(base), { style: 'linear' }), 1);
        const ov = render(Object.assign(clone(base), { style: 'linear', overlay: 'grid', overlayOpacity: 60, overlayColor: '#000000', overlaySize: 20 }), 1);
        const vg = render(Object.assign(clone(base), { style: 'linear', vignette: 80 }), 1);
        // CSS
        const cl = css(Object.assign(clone(base), { style: 'linear', angle: 45 })), cr = css(Object.assign(clone(base), { style: 'radial', shape: 'ellipse', cx: 30, cy: 70 })), cc = css(Object.assign(clone(base), { style: 'conic' }));
        const cm = css(Object.assign(clone(base), { style: 'mesh' })), cb = css(Object.assign(clone(base), { style: 'waves' }));
        const stopRe = '(#[0-9a-f]{6} \\d+%)(, #[0-9a-f]{6} \\d+%)+';
        const cssOk = new RegExp('^linear-gradient\\(45deg, ' + stopRe + '\\)$').test(cl.background) && new RegExp('^radial-gradient\\(ellipse at 30% 70%, ' + stopRe + '\\)$').test(cr.background) &&
          new RegExp('^conic-gradient\\(from \\d+deg at 50% 50%, ' + stopRe + '\\)$').test(cc.background) && /^background: #[0-9a-f]{6};\nbackground: linear-gradient/.test(cl.text) &&
          /^background-color: #[0-9a-f]{6};\nbackground-image:/.test(cm.text) && cb === null;
        // Export through the UI
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); await api.ready; Object.assign(api.state, { w: 720, h: 1280, style: 'glow' }); await t.sleep(300);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(800);
        const dl = t.downloads.slice(before).pop(), img = dl ? await PW.loadImageElement(dl.blob) : null; host.remove();
        return [
          { name: 'every style renders at the chosen size, fully opaque', ok: sizes.every(Boolean), info: sizes.join(',') },
          { name: 'linear 90deg runs left to right through the stops', ok: L[0] > 240 && L[1] < 15 && R[1] > 240 && R[0] < 15, info: L.join(',') + ' / ' + R.join(',') },
          { name: 'radial centre is the first colour', ok: rd[rc + 1] > 240 && rd[rc] < 10, info: Array.from(rd.slice(rc, rc + 3)).join(',') },
          { name: 'conic starts at the top and goes clockwise', ok: cR > 230 && cL > 230, info: cR + ' ' + cL },
          { name: 'same seed gives identical pixels', ok: t.diff(a, b) === 0 },
          { name: 'a new seed gives different pixels', ok: t.diff(a, c) > 0.01 && t.diff(waves1, waves2) > 0.005, info: t.diff(a, c).toFixed(3) + ' ' + t.diff(waves1, waves2).toFixed(3) },
          { name: 'stop and base colours are in the output', ok: red > 5000 && white > 3000, info: red + ' red, ' + white + ' white' },
          { name: 'overlay and vignette change the image', ok: t.diff(plain, ov) > 0.01 && t.stats(vg).mean < t.stats(plain).mean - 5 },
          { name: 'CSS strings have the expected form for each style', ok: cssOk, info: cl.background },
          { name: 'download is the chosen size', ok: !!img && img.width === 720 && img.height === 1280, info: dl ? dl.name : 'none' },
        ];
      })();
    },
  });
})(window.PW);
