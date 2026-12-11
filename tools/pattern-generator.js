/* Pattern Generator: seamless vector patterns (dots, grids, stripes, checks, zigzags, waves, triangles,
 * hexagons, crosses, circles, diamonds, scales, bricks, plaid, confetti and more).
 * Every motif is built as path commands for one tile, so the canvas render, the PNG tile and the SVG all
 * come from the same geometry. Exports a filled image (PNG, JPG, WebP, SVG), the single tile (PNG, SVG)
 * and a CSS background. Random motifs follow the seed. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000, SQ3 = Math.sqrt(3), TAU = Math.PI * 2;

  const SIZES = [
    ['Desktop', 1920, 1080], ['4K', 3840, 2160], ['QHD', 2560, 1440], ['Laptop', 2880, 1800], ['iPhone', 1179, 2556], ['Android', 1080, 2400],
    ['iPad', 2048, 2732], ['Square', 2048, 2048], ['Instagram', 1080, 1080], ['Portrait post', 1080, 1350], ['Story', 1080, 1920],
    ['X header', 1500, 500], ['LinkedIn', 1584, 396], ['YouTube', 2560, 1440], ['Open Graph', 1200, 630],
  ];
  const PAIRS = [
    ['Paper', '#f7f3ea', '#1f1c18', '#d9480f'], ['Mint', '#d8f3dc', '#2d6a4f', '#95d5b2'], ['Navy', '#0b1d3a', '#f1c40f', '#4ea8de'],
    ['Blush', '#ffe5ec', '#fb6f92', '#8338ec'], ['Slate', '#1e293b', '#94a3b8', '#f472b6'], ['Sunny', '#fff3b0', '#e09f3e', '#9e2a2b'],
    ['Lilac', '#ede7f6', '#7e57c2', '#26a69a'], ['Forest', '#1b4332', '#d8f3dc', '#f4a261'], ['Coral', '#ff6b6b', '#ffe66d', '#4ecdc4'],
    ['Mono', '#ffffff', '#111111', '#888888'], ['Sea', '#e0fbfc', '#3d5a80', '#ee6c4d'], ['Night', '#111827', '#374151', '#f59e0b'],
  ];
  // [id, label, uses: s=size g=gap t=thickness o=outline a=accent d=density]
  const PATTERNS = [
    ['dots', 'Dots', 'sgo'], ['polka', 'Polka', 'sgo'], ['grid', 'Grid', 'sgt'], ['stripes', 'Stripes', 'sg'], ['diagonal', 'Diagonal stripes', 'sg'],
    ['checks', 'Checks', 's'], ['zigzag', 'Zigzag', 'sgt'], ['waves', 'Waves', 'sgt'], ['triangles', 'Triangles', 'sgo'], ['hexagons', 'Hexagons', 'sgto'],
    ['crosses', 'Crosses', 'sgt'], ['xmarks', 'X marks', 'sgt'], ['circles', 'Circles', 'sgt'], ['diamonds', 'Diamonds', 'sgo'], ['squares', 'Squares', 'sgo'],
    ['scales', 'Scales', 'st'], ['bricks', 'Bricks', 'st'], ['plaid', 'Plaid', 'sgta'], ['chevron', 'Chevron', 'sg'], ['confetti', 'Confetti', 'sgad'], ['stipple', 'Stipple', 'sgd'],
  ];
  const DEFAULTS = {
    pattern: 'polka', size: 18, gap: 22, stroke: 3, outline: false, rotation: 0, opacity: 100, density: 30,
    bg: '#f7f3ea', fg: '#1f1c18', fg2: '#d9480f', transparent: false, seed: 7, w: 1920, h: 1080, view: 'fill', tileScale: 2, pair: 'Paper',
  };
  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });
  const uses = (o, k) => (PATTERNS.find((p) => p[0] === o.pattern) || PATTERNS[0])[2].includes(k);

  /* ---------- geometry helpers (all clockwise on screen so unions fill solid) ---------- */
  const circle = (cx, cy, r) => [['M', cx + r, cy], ['A', cx, cy, r, 0, TAU], ['Z']];
  const rect = (x, y, w, hh) => [['M', x, y], ['L', x + w, y], ['L', x + w, y + hh], ['L', x, y + hh], ['Z']];
  function poly(pts, closed) {
    if (closed !== false) {
      let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (a < 0) pts = pts.slice().reverse();
    }
    const c = pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);
    if (closed !== false) c.push(['Z']);
    return c;
  }
  const rot = (pts, cx, cy, a) => pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
  const rectPts = (x, y, w, hh) => [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]];
  const ngon = (cx, cy, r, n, a0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(a0 + (i * TAU) / n), cy + r * Math.sin(a0 + (i * TAU) / n)]);

  /** Build one tile: { w, h, groups: [{ mode, col, a, cmds }], cap, join }. Pure function of the options. */
  function buildTile(o) {
    const S = Math.max(1, +o.size), G = Math.max(0, +o.gap), T = Math.max(0.5, +o.stroke), C = S + G, out = o.outline && uses(o, 'o');
    const mode = out ? 'stroke' : 'fill';
    const one = (w, hh, cmds, m, extra) => Object.assign({ w, h: hh, groups: [{ mode: m || mode, col: 'fg', a: 1, cmds }], cap: 'butt', join: 'miter' }, extra || {});
    switch (o.pattern) {
      case 'dots': return one(C, C, circle(C / 2, C / 2, S / 2));
      case 'polka': { const P = C * Math.SQRT2; return one(P, P, circle(0, 0, S / 2).concat(circle(P / 2, P / 2, S / 2))); }
      case 'grid': return one(C, C, rect(-T / 2, 0, T, C).concat(rect(0, -T / 2, C, T)), 'fill');
      case 'stripes': return one(C, C, rect(0, 0, C, S), 'fill');
      case 'diagonal': { const D = C * Math.SQRT2, b = S * Math.SQRT2; return one(D, D, poly([[0, D], [D, 0], [D + b, 0], [b, D]]), 'fill'); }
      case 'checks': return one(2 * S, 2 * S, rect(0, 0, S, S).concat(rect(S, S, S, S)), 'fill');
      case 'zigzag': {
        const A = S / 2, H = A + G + T, pts = [];
        for (let k = -1; k <= 2; k++) { pts.push([k * S, A + T / 2]); pts.push([k * S + S / 2, T / 2]); }
        return one(S, H, poly(pts, false), 'stroke');
      }
      case 'chevron': {
        // Filled V bands: a zigzag with thickness S/2 drawn as solid polygons.
        const A = S / 2, th = S / 2, H = A + th + G, pts = [];
        for (let k = -1; k <= 2; k++) { pts.push([k * S, A]); pts.push([k * S + S / 2, 0]); }
        const lower = pts.map(([x, y]) => [x, y + th]).reverse();
        return one(S, H, poly(pts.concat(lower)), 'fill');
      }
      case 'waves': {
        const a = S / 4, m = a + T / 2, H = 2 * a + G + T, c = [['M', -S, m]];
        for (let k = -1; k <= 1; k++) { const x = k * S; c.push(['Q', x + S / 4, m - 2 * a, x + S / 2, m]); c.push(['Q', x + (3 * S) / 4, m + 2 * a, x + S, m]); }
        return one(S, H, c, 'stroke', { cap: 'butt', join: 'round' });
      }
      case 'triangles': {
        const th = (S * SQ3) / 2, W = S + G, R = th + G * 0.866, tri = (x, y) => poly([[x, y + th], [x + S / 2, y], [x + S, y + th]]);
        return one(W, 2 * R, tri(G / 2, G / 2).concat(tri(G / 2 + W / 2, G / 2 + R)));
      }
      case 'hexagons': {
        const r = S / 2, dx = SQ3 * r + G, dy = (dx * SQ3) / 2, hx = (cx, cy) => poly(ngon(cx, cy, r, 6, -Math.PI / 2));
        return one(dx, 2 * dy, hx(0, 0).concat(hx(dx / 2, dy)), null, { join: 'round' });
      }
      case 'crosses': { const c = C / 2; return one(C, C, rect(c - S / 2, c - T / 2, S, T).concat(rect(c - T / 2, c - S / 2, T, S)), 'fill'); }
      case 'xmarks': {
        const c = C / 2, a = poly(rot(rectPts(c - S / 2, c - T / 2, S, T), c, c, Math.PI / 4)), b = poly(rot(rectPts(c - T / 2, c - S / 2, T, S), c, c, Math.PI / 4));
        return one(C, C, a.concat(b), 'fill');
      }
      case 'circles': return one(C, C, circle(C / 2, C / 2, S / 2).concat(circle(0, 0, S / 2)), 'stroke');
      case 'diamonds': { const c = C / 2; return one(C, C, poly([[c, c - S / 2], [c + S / 2, c], [c, c + S / 2], [c - S / 2, c]])); }
      case 'squares': { const c = C / 2; return one(C, C, rect(c - S / 2, c - S / 2, S, S)); }
      case 'scales': {
        const r = S / 2, arc = (cx, cy) => [['M', cx + r, cy], ['A', cx, cy, r, 0, Math.PI]];
        return one(S, S, arc(S / 2, 0).concat(arc(0, S / 2)), 'stroke', { cap: 'butt' });
      }
      case 'bricks': {
        const W = 2 * S;
        return one(W, 2 * S, rect(0, -T / 2, W, T).concat(rect(0, S - T / 2, W, T), rect(-T / 2, 0, T, S), rect(S - T / 2, S, T, S)), 'fill');
      }
      case 'plaid': {
        const P = 2 * S + G, mid = S + G / 2;
        return { w: P, h: P, cap: 'butt', join: 'miter', groups: [
          { mode: 'fill', col: 'fg', a: 0.45, cmds: rect(0, 0, P, S) },
          { mode: 'fill', col: 'fg', a: 0.45, cmds: rect(0, 0, S, P) },
          { mode: 'fill', col: 'fg2', a: 0.9, cmds: rect(0, mid - T / 2, P, T).concat(rect(mid - T / 2, 0, T, P)) },
        ] };
      }
      case 'confetti': case 'stipple': {
        const P = Math.max(S * 2, C * 4), r = PW.rng(((o.seed >>> 0) * 2654435761) >>> 0), n = Math.max(1, Math.round(o.density)), g1 = [], g2 = [];
        for (let i = 0; i < n; i++) {
          const x = r() * P, y = r() * P, a = r() * TAU, k = r(), z = S * (0.25 + r() * 0.35), grp = r() < 0.5 ? g1 : g2;
          if (o.pattern === 'stipple') { grp.push(...circle(x, y, (S / 6) * (0.35 + k * 0.9))); continue; }
          if (k < 0.3) grp.push(...circle(x, y, z / 2));
          else if (k < 0.6) grp.push(...poly(rot(rectPts(x - z / 2, y - z * 0.14, z, z * 0.28), x, y, a)));
          else if (k < 0.85) grp.push(...poly(rot(ngon(x, y, z * 0.55, 3, -Math.PI / 2), x, y, a)));
          else grp.push(...poly(rot(rectPts(x - z * 0.32, y - z * 0.32, z * 0.64, z * 0.64), x, y, a)));
        }
        return { w: P, h: P, cap: 'butt', join: 'miter', groups: [{ mode: 'fill', col: 'fg', a: 1, cmds: g1 }, { mode: 'fill', col: o.pattern === 'stipple' ? 'fg' : 'fg2', a: 1, cmds: g2 }] };
      }
      default: return one(C, C, circle(C / 2, C / 2, S / 2));
    }
  }

  /* ---------- canvas ---------- */
  function runCmds(x, cmds) {
    for (const c of cmds) {
      switch (c[0]) {
        case 'M': x.moveTo(c[1], c[2]); break;
        case 'L': x.lineTo(c[1], c[2]); break;
        case 'Q': x.quadraticCurveTo(c[1], c[2], c[3], c[4]); break;
        case 'A': x.arc(c[1], c[2], c[3], c[4], c[5], false); break;
        case 'Z': x.closePath(); break;
      }
    }
  }
  const mul = (m, tx, ty) => [m[0], m[1], m[2], m[3], m[0] * tx + m[2] * ty + m[4], m[1] * tx + m[3] * ty + m[5]];
  /** Draw every group of the tile at lattice cells i0..i1, j0..j1 under matrix M. */
  function paintLattice(x, tile, o, M, i0, i1, j0, j1) {
    for (const g of tile.groups) {
      if (!g.cmds.length) continue;
      x.beginPath();
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { x.setTransform(...mul(M, i * tile.w, j * tile.h)); runCmds(x, g.cmds); }
      x.setTransform(...M);
      x.globalAlpha = g.a;
      const col = g.col === 'fg2' ? o.fg2 : o.fg;
      if (g.mode === 'stroke') { x.strokeStyle = col; x.lineWidth = Math.max(0.5, +o.stroke); x.lineCap = tile.cap; x.lineJoin = tile.join; x.miterLimit = 10; x.stroke(); }
      else { x.fillStyle = col; x.fill(); }
    }
    x.globalAlpha = 1;
  }
  function background(x, o, W, H) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); if (!o.transparent) { x.fillStyle = o.bg; x.fillRect(0, 0, W, H); } }
  function composite(x, layer, o) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = PW.clamp(o.opacity, 0, 100) / 100; x.drawImage(layer, 0, 0); x.globalAlpha = 1; }

  /** One seamless tile as a canvas, k pixels per tile unit (rounded to whole pixels). */
  function renderTile(o, k) {
    const t = buildTile(o); k = k || 1;
    const W = Math.max(1, Math.round(t.w * k)), H = Math.max(1, Math.round(t.h * k));
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c, true), layer = PW.createCanvas(W, H), lx = PW.ctx2d(layer);
    paintLattice(lx, t, o, [W / t.w, 0, 0, H / t.h, 0, 0], -1, 1, -1, 1);
    background(x, o, W, H); composite(x, layer, o);
    return c;
  }
  /** The pattern filling a W x H image (in real pixels), drawn at scale s. */
  function renderFill(o, s) {
    s = s || 1;
    const { w: W, h: H } = dims(o), cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(H * s));
    const t = buildTile(o), th = ((+o.rotation || 0) * Math.PI) / 180, cos = Math.cos(th), sin = Math.sin(th);
    // world = R(p - c) + c, then scaled by s.  M maps pattern space to canvas pixels.
    const cx = W / 2, cy = H / 2;
    const M = [s * cos, s * sin, -s * sin, s * cos, s * (cx - cos * cx + sin * cy), s * (cy - sin * cx - cos * cy)];
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const [wx, wy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const px = cos * (wx - cx) + sin * (wy - cy) + cx, py = -sin * (wx - cx) + cos * (wy - cy) + cy;
      minx = Math.min(minx, px); maxx = Math.max(maxx, px); miny = Math.min(miny, py); maxy = Math.max(maxy, py);
    }
    const i0 = Math.floor(minx / t.w) - 1, i1 = Math.ceil(maxx / t.w) + 1, j0 = Math.floor(miny / t.h) - 1, j1 = Math.ceil(maxy / t.h) + 1;
    const c = PW.createCanvas(cw, ch), x = PW.ctx2d(c, true), layer = PW.createCanvas(cw, ch), lx = PW.ctx2d(layer);
    const cells = (i1 - i0 + 1) * (j1 - j0 + 1);
    if (cells <= 60000) paintLattice(lx, t, o, M, i0, i1, j0, j1);
    else {
      // Very small tiles on a big image: draw a block of k x k tiles once, then stamp the block.
      // The block is drawn at the output resolution and is at least 96 px wide, so stamping it is close to 1:1.
      const k = Math.max(Math.ceil(Math.sqrt(cells / 20000)), Math.ceil(96 / (Math.min(t.w, t.h) * s)));
      const bw = t.w * k, bh = t.h * k, block = PW.createCanvas(Math.ceil(bw * s), Math.ceil(bh * s)), bx = PW.ctx2d(block);
      const sx = block.width / bw, sy = block.height / bh;
      paintLattice(bx, t, o, [sx, 0, 0, sy, 0, 0], -1, k, -1, k);
      lx.imageSmoothingEnabled = true; lx.imageSmoothingQuality = 'high';
      for (let j = Math.floor(j0 / k); j <= Math.ceil(j1 / k); j++) for (let i = Math.floor(i0 / k); i <= Math.ceil(i1 / k); i++) {
        lx.setTransform(...mul(M, i * bw, j * bh)); lx.drawImage(block, 0, 0, bw, bh);
      }
      lx.setTransform(1, 0, 0, 1, 0, 0);
    }
    background(x, o, cw, ch); composite(x, layer, o);
    return c;
  }

  /* ---------- SVG ---------- */
  const f3 = (n) => String(Math.round(n * 1000) / 1000);
  function cmdsToD(cmds, dx, dy) {
    let d = '';
    for (const c of cmds) {
      if (c[0] === 'M' || c[0] === 'L') d += c[0] + f3(c[1] + dx) + ' ' + f3(c[2] + dy);
      else if (c[0] === 'Q') d += 'Q' + f3(c[1] + dx) + ' ' + f3(c[2] + dy) + ' ' + f3(c[3] + dx) + ' ' + f3(c[4] + dy);
      else if (c[0] === 'Z') d += 'Z';
      else if (c[0] === 'A') {
        const [, cx, cy, r, a0, a1] = c, span = a1 - a0;
        const pt = (a) => f3(cx + dx + r * Math.cos(a)) + ' ' + f3(cy + dy + r * Math.sin(a));
        if (span >= TAU - 1e-9) d += 'A' + f3(r) + ' ' + f3(r) + ' 0 0 1 ' + pt(a0 + Math.PI) + 'A' + f3(r) + ' ' + f3(r) + ' 0 0 1 ' + pt(a0 + TAU);
        else d += 'A' + f3(r) + ' ' + f3(r) + ' 0 ' + (span > Math.PI ? 1 : 0) + ' 1 ' + pt(a1);
      }
    }
    return d;
  }
  function svgGroups(t, o) {
    return t.groups.filter((g) => g.cmds.length).map((g) => {
      let d = '';
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) d += cmdsToD(g.cmds, i * t.w, j * t.h);
      const col = g.col === 'fg2' ? o.fg2 : o.fg, op = g.a < 1 ? (g.mode === 'stroke' ? ' stroke-opacity="' : ' fill-opacity="') + g.a + '"' : '';
      return g.mode === 'stroke'
        ? '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + f3(Math.max(0.5, +o.stroke)) + '" stroke-linecap="' + t.cap + '" stroke-linejoin="' + t.join + '" stroke-miterlimit="10"' + op + '/>'
        : '<path d="' + d + '" fill="' + col + '"' + op + '/>';
    }).join('');
  }
  const opac = (o) => (o.opacity < 100 ? ' opacity="' + PW.clamp(o.opacity, 0, 100) / 100 + '"' : '');
  /** The single tile as SVG. withBg false leaves the background out (for CSS, where background-color carries it). */
  function svgTile(o, withBg) {
    const t = buildTile(o), W = f3(t.w), H = f3(t.h);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
      (withBg !== false && !o.transparent ? '<rect width="100%" height="100%" fill="' + o.bg + '"/>' : '') + '<g' + opac(o) + '>' + svgGroups(t, o) + '</g></svg>';
  }
  /** The filled image as SVG, using a <pattern> so it stays tiny and sharp. */
  function svgFill(o) {
    const t = buildTile(o), { w: W, h: H } = dims(o), r = +o.rotation || 0;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '"><defs><pattern id="pw" width="' + f3(t.w) + '" height="' + f3(t.h) +
      '" patternUnits="userSpaceOnUse"' + (r ? ' patternTransform="rotate(' + r + ' ' + W / 2 + ' ' + H / 2 + ')"' : '') + '>' + svgGroups(t, o) + '</pattern></defs>' +
      (o.transparent ? '' : '<rect width="100%" height="100%" fill="' + o.bg + '"/>') + '<rect width="100%" height="100%" fill="url(#pw)"' + opac(o) + '/></svg>';
  }
  const dataUri = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%22/g, "'");
  function css(o) {
    const t = buildTile(o);
    return (o.transparent ? '' : 'background-color: ' + o.bg + ';\n') + 'background-image: url("' + dataUri(svgTile(o, false)) + '");\nbackground-size: ' + f3(t.w) + 'px ' + f3(t.h) + 'px;';
  }

  /** Random but reproducible look from a seed. */
  function fromSeed(o, seed) {
    const r = PW.rng((seed >>> 0) + 1), p = PAIRS[Math.floor(r() * PAIRS.length)], pat = PATTERNS[Math.floor(r() * PATTERNS.length)][0];
    const flip = r() < 0.3;
    return Object.assign(o, { seed, pattern: pat, bg: flip ? p[2] : p[1], fg: flip ? p[1] : p[2], fg2: flip ? p[1] : p[3], pair: '', size: 10 + Math.round(r() * 40),
      gap: Math.round(r() * 30), stroke: 1 + Math.round(r() * 5), outline: r() < 0.25, rotation: r() < 0.25 ? [15, 30, 45, -30][Math.floor(r() * 4)] : 0, opacity: 100, density: 15 + Math.round(r() * 40) });
  }

  PW.addStyle('pattern-generator', `
    .pg-gallery { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .pg-gallery button { display: grid; gap: 4px; padding: 4px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font-size: 11px; color: var(--ink-2); transition: border-color .15s, transform .15s var(--spring); }
    .pg-gallery button:hover { transform: translateY(-1px); border-color: var(--line-2); }
    .pg-gallery button.on { border-color: var(--persimmon); box-shadow: 0 0 0 2px var(--persimmon-soft); color: var(--ink); }
    .pg-gallery canvas { width: 100%; aspect-ratio: 1; border-radius: 6px; display: block; }
    .gx-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
    .gx-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .gx-btns .btn { justify-content: center; }
  `);

  PW.define('pattern-generator', {
    buildTile, renderTile, renderFill, svgTile, svgFill, css, fromSeed, PATTERNS, PAIRS, DEFAULTS,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:pattern-generator', {}));
      if (!PATTERNS.some((p) => p[0] === state.pattern)) state.pattern = DEFAULTS.pattern;
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:pattern-generator', {}));
      let bar, panel;
      const save = PW.debounce(() => { PW.store.set('opts:pattern-generator', state); PW.store.set('export:pattern-generator', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'pattern-' + state.pattern + '-' + dims(state).w + 'x' + dims(state).h;
      const api = { load: async () => {}, state };
      PW.shell(root, {
        start: true,
        onReady(sh) {
          const stage = sh.stage;
          const draw = PW.rafThrottle(() => {
            const { w, h: hh } = dims(state), t = buildTile(state);
            if (state.view === 'tile') {
              const k = PW.clamp(480 / Math.max(t.w, t.h), 1, 16), c = renderTile(state, k);
              stage.show(c); stage.caption('One tile · ' + f3(t.w) + ' × ' + f3(t.h) + ' px, shown at ' + Math.round(k * 100) + '%');
            } else {
              const s = Math.min(1, 1400 / Math.max(w, hh));
              stage.show(renderFill(state, s)); stage.caption(w + ' × ' + hh + ' · tile ' + f3(t.w) + ' × ' + f3(t.h) + ' px' + (s < 1 ? ' · preview at ' + Math.round(s * 100) + '%' : ''));
            }
            if (bar) bar.estimate();
          });
          api.draw = draw;
          const newSeed = () => Math.floor(Math.random() * 1000000);

          const gallery = { type: 'custom', render: (s, set) => {
            const wrap = h('div', { class: 'pg-gallery' });
            const btns = PATTERNS.map(([id, label]) => {
              const cv = PW.createCanvas(96, 96);
              const b = h('button', { type: 'button', title: label, onClick: () => set('pattern', id) }, cv, h('span', null, label));
              b._id = id; b._cv = cv; wrap.appendChild(b); return b;
            });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Pattern')), wrap);
            el._btns = btns; el._sig = ''; return el;
          }, sync: (el, s) => {
            el._btns.forEach((b) => b.classList.toggle('on', b._id === s.pattern));
            const sig = [s.bg, s.fg, s.fg2, s.transparent, s.outline, s.seed].join();
            if (sig === el._sig) return; el._sig = sig;
            el._btns.forEach((b) => {
              const o = Object.assign({}, s, { pattern: b._id, w: 96, h: 96, rotation: 0, opacity: 100, density: 24, stroke: 2.5, size: b._id === 'checks' ? 12 : b._id === 'bricks' || b._id === 'scales' ? 16 : 14, gap: 10 });
              const out = renderFill(o, 1), x = PW.ctx2d(b._cv); x.clearRect(0, 0, 96, 96); x.drawImage(out, 0, 0);
            });
          } };
          const seedCtl = { type: 'custom', render: (s, set) => {
            const inp = h('input', { type: 'number', class: 'input mono', min: 0, max: 999999, value: s.seed, 'aria-label': 'Seed' });
            inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v)) set('seed', Math.abs(v) % 1000000); });
            const btn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', title: 'New random pattern and colours' }, PW.icon('shuffle', 15), 'Shuffle');
            btn.addEventListener('click', () => { fromSeed(state, newSeed()); set('seed', state.seed); });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Seed'), h('span', { class: 'field-value' }, 'Same seed, same result')),
              h('div', { class: 'gx-seed' }, inp, btn),
              h('div', { class: 'gx-btns' },
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', title: 'Keep the pattern, try new colours', onClick: () => { const p = PAIRS[Math.floor(Math.random() * PAIRS.length)]; state.bg = p[1]; state.fg = p[2]; state.fg2 = p[3]; state.pair = p[0]; set('bg', state.bg); } }, PW.icon('palette', 15), 'New colours'),
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', title: 'Scatter the random motifs again', onClick: () => set('seed', newSeed()) }, PW.icon('dices', 15), 'New scatter')));
            el._inp = inp; return el;
          }, sync: (el, s) => { if (document.activeElement !== el._inp) el._inp.value = s.seed; } };

          panel = PW.ui.panel([
            seedCtl,
            gallery,
            { type: 'section', label: 'Colours' },
            { type: 'chips', key: 'pair', label: 'Colour sets', grid: true, options: PAIRS.map(([n, bg, fg, fg2]) => ({ label: n, value: n, thumb: 'linear-gradient(135deg,' + bg + ' 50%,' + fg + ' 50% 80%,' + fg2 + ' 80%)' })),
              apply: (opt, s) => { const p = PAIRS.find((x) => x[0] === opt.value); s.bg = p[1]; s.fg = p[2]; s.fg2 = p[3]; s.pair = p[0]; } },
            { type: 'row', items: [{ type: 'color', key: 'fg', label: 'Pattern' }, { type: 'color', key: 'bg', label: 'Background', when: (s) => !s.transparent }] },
            { type: 'color', key: 'fg2', label: 'Accent', when: (s) => uses(s, 'a') },
            { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'Only the pattern is drawn. Use PNG, WebP or SVG.' },
            { type: 'button', label: 'Swap pattern and background', icon: 'arrow-left-right', when: (s) => !s.transparent, onClick: (s, emit) => { const t = s.fg; s.fg = s.bg; s.bg = t; emit('fg'); } },
            { type: 'section', label: 'Shape' },
            { type: 'slider', key: 'size', label: 'Size', min: 4, max: 300, unit: ' px', reset: DEFAULTS.size },
            { type: 'slider', key: 'gap', label: 'Spacing', min: 0, max: 200, unit: ' px', reset: DEFAULTS.gap, when: (s) => uses(s, 'g') },
            { type: 'slider', key: 'stroke', label: 'Thickness', min: 0.5, max: 60, step: 0.5, unit: ' px', reset: 3, when: (s) => uses(s, 't') || (s.outline && uses(s, 'o')) },
            { type: 'toggle', key: 'outline', label: 'Outline only', when: (s) => uses(s, 'o') },
            { type: 'slider', key: 'density', label: 'Amount', min: 3, max: 120, reset: 30, when: (s) => uses(s, 'd'), hint: 'Pieces per tile. Where they land follows the seed.' },
            { type: 'slider', key: 'rotation', label: 'Rotation', min: -180, max: 180, unit: '°', reset: 0, hint: 'Turns the pattern in the image and SVG. The single tile stays straight so it still repeats.' },
            { type: 'slider', key: 'opacity', label: 'Pattern opacity', min: 5, max: 100, unit: '%', reset: 100 },
            { type: 'section', label: 'Image size' },
            { type: 'chips', key: '__size', label: 'Presets', options: SIZES.map(([l]) => ({ label: l, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'row', items: [{ type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' }, { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' }] },
            { type: 'seg', key: 'view', label: 'Preview', options: [['fill', 'Filled image', 'image'], ['tile', 'One tile', 'square']] },
          ], state, (k) => {
            if (k === 'w' || k === 'h') state.__size = (SIZES.find((p) => p[1] === state.w && p[2] === state.h) || [''])[0];
            if (k === 'fg' || k === 'bg' || k === 'fg2') state.pair = k === 'bg' && PAIRS.some((p) => p[1] === state.bg && p[2] === state.fg) ? state.pair : '';
            save(); draw();
          });
          sh.panelBody.appendChild(panel);

          const tileName = () => 'pattern-' + state.pattern + '-tile';
          const svgBtns = h('div', { class: 'gx-btns' },
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: async () => PW.download(await PW.encode(renderTile(state, state.tileScale), 'png'), tileName() + '.png') }, PW.icon('square', 15), 'Tile PNG'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(new Blob([svgTile(state)], { type: 'image/svg+xml' }), tileName() + '.svg') }, PW.icon('file-code', 15), 'Tile SVG'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(new Blob([svgFill(state)], { type: 'image/svg+xml' }), name() + '.svg') }, PW.icon('file-code', 15), 'Image SVG'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(svgFill(state)) }, PW.icon('code', 15), 'Copy SVG'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(css(state)) }, PW.icon('copy', 15), 'Copy CSS'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyImage(renderTile(state, state.tileScale)) }, PW.icon('copy', 15), 'Copy tile'));
          const tilePanel = PW.ui.panel([{ type: 'seg', key: 'tileScale', label: 'Tile PNG scale', options: [[1, '1×'], [2, '2×'], [4, '4×']] }], state, () => save());
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], getCanvas: async () => renderFill(state, 1), filename: name, onChange: save,
            extra: h('div', { class: 'pg-extra', style: { marginTop: '10px' } }, tilePanel, svgBtns) });
          sh.footer.appendChild(bar);
          draw();
        },
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        const base = Object.assign({}, DEFAULTS, { w: 64, h: 64 });
        // Seamless: with no rotation the filled image is the tile repeated exactly.
        const seam = [];
        for (const [pattern, extra] of [['grid', { size: 20, gap: 12, stroke: 3 }], ['checks', { size: 16 }], ['crosses', { size: 18, gap: 14, stroke: 4 }], ['bricks', { size: 16, stroke: 3 }], ['dots', { size: 20, gap: 12, outline: true, stroke: 2 }]]) {
          const o = Object.assign({}, base, extra, { pattern }), tile = renderTile(o, 1), fill = renderFill(o, 1);
          const tw = tile.width, th = tile.height, td = PW.getData(tile).data, fd = PW.getData(fill).data;
          let err = 0, n = 0;
          for (let y = 0; y < th && th + y < 64; y++) for (let x = 0; x < tw && tw + x < 64; x++) {
            for (const [ox, oy] of [[0, 0], [tw, 0], [0, th], [tw, th]]) { const i = ((y + oy) * 64 + x + ox) * 4, j = (y * tw + x) * 4; err += Math.abs(fd[i] - td[j]); n++; }
          }
          seam.push([pattern, err / n]);
        }
        // Tile edges continue into the next tile: column 0 of the second copy equals column 0 of the first.
        // Every pattern draws something, with the right colours.
        const shares = PATTERNS.map(([id]) => {
          const c = renderFill(Object.assign({}, DEFAULTS, { pattern: id, w: 160, h: 160, bg: '#ffffff', fg: '#000000', fg2: '#000000', size: 20, gap: 12 }), 1);
          return [id, 1 - t.stats(c).mean / 255];
        });
        const blank = shares.filter(([, v]) => v < 0.01 || v > 0.99);
        const col = renderFill(Object.assign({}, DEFAULTS, { pattern: 'stripes', w: 100, h: 100, size: 10, gap: 10, bg: '#ff0000', fg: '#0000ff' }), 1);
        const cd = PW.getData(col).data; let red = 0, blue = 0;
        for (let i = 0; i < cd.length; i += 4) { if (cd[i] > 250 && cd[i + 2] < 5) red++; if (cd[i + 2] > 250 && cd[i] < 5) blue++; }
        // Rotation by 90 turns horizontal stripes into vertical ones.
        const v = renderFill(Object.assign({}, DEFAULTS, { pattern: 'stripes', w: 80, h: 80, size: 10, gap: 10, rotation: 90, bg: '#ffffff', fg: '#000000' }), 1);
        const vd = PW.getData(v).data; let colConst = true;
        for (let x = 2; x < 78; x += 7) { const a = vd[(5 * 80 + x) * 4], b = vd[(70 * 80 + x) * 4]; if (Math.abs(a - b) > 8) colConst = false; }
        // Seeded confetti
        const conf = Object.assign({}, DEFAULTS, { pattern: 'confetti', w: 200, h: 200, seed: 11 });
        const c1 = renderFill(conf, 1), c2 = renderFill(conf, 1), c3 = renderFill(Object.assign({}, conf, { seed: 12 }), 1);
        // Transparent background
        const tr = t.stats(renderTile(Object.assign({}, DEFAULTS, { transparent: true }), 1)).transparent;
        // SVG
        const svgOk = [];
        for (const [id] of PATTERNS) {
          const o = Object.assign({}, base, { pattern: id, w: 321, h: 123, rotation: 30 });
          const doc = new t.window.DOMParser().parseFromString(svgFill(o), 'image/svg+xml'), el = doc.documentElement;
          svgOk.push(!doc.querySelector('parsererror') && el.getAttribute('width') === '321' && !!doc.querySelector('pattern path'));
        }
        const img = await PW.loadImageElement(new t.window.Blob([svgFill(Object.assign({}, base, { w: 300, h: 150 }))], { type: 'image/svg+xml' }));
        const tileImg = await PW.loadImageElement(new t.window.Blob([svgTile(Object.assign({}, base, { pattern: 'dots', size: 20, gap: 12 }))], { type: 'image/svg+xml' }));
        const cs = css(base);
        // Big image with tiny tiles uses the block path and still fills the frame
        const big = renderFill(Object.assign({}, DEFAULTS, { pattern: 'dots', size: 4, gap: 0, w: 2400, h: 1600, bg: '#ffffff', fg: '#000000' }), 0.25);
        const bigShare = 1 - t.stats(big).mean / 255;
        // Export through the UI
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); Object.assign(api.state, { w: 500, h: 300, pattern: 'hexagons' }); await t.sleep(300);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(500);
        const dl = t.downloads.slice(before).pop(), dimg = dl ? await PW.loadImageElement(dl.blob) : null;
        const tb = Array.from(host.querySelectorAll('.pg-extra .btn')).find((b) => /Tile PNG/.test(b.textContent)); tb.click(); await t.sleep(300);
        const tdl = t.downloads.slice(before).pop(), timg = tdl ? await PW.loadImageElement(tdl.blob) : null, ht = buildTile(Object.assign({}, api.state));
        host.remove();
        return [
          { name: 'filled image repeats the tile exactly (seamless)', ok: seam.every(([, e]) => e < 1.5), info: seam.map(([p, e]) => p + ' ' + e.toFixed(2)).join(', ') },
          { name: 'every pattern draws something', ok: !blank.length, info: blank.map((b) => b[0] + ' ' + b[1].toFixed(3)).join(', ') },
          { name: 'pattern and background colours are in the output', ok: red > 3000 && blue > 3000, info: red + ' / ' + blue },
          { name: 'rotation 90 makes stripes vertical', ok: colConst },
          { name: 'same seed same pixels, new seed differs', ok: t.diff(c1, c2) === 0 && t.diff(c1, c3) > 0.01, info: t.diff(c1, c3).toFixed(3) },
          { name: 'transparent background keeps alpha', ok: tr > 0.5, info: tr.toFixed(2) },
          { name: 'SVG parses for every pattern with a <pattern>', ok: svgOk.every(Boolean) },
          { name: 'SVG renders at the chosen size and tile size', ok: img.width === 300 && img.height === 150 && tileImg.width === 32 && tileImg.height === 32, info: tileImg.width + 'x' + tileImg.height },
          { name: 'CSS has background-color, image and size', ok: /^background-color: #[0-9a-f]{6};\nbackground-image: url\("data:image\/svg\+xml,.+"\);\nbackground-size: [\d.]+px [\d.]+px;$/s.test(cs) },
          { name: 'tiny tiles on a big image still fill the frame', ok: big.width === 600 && bigShare > 0.4 && bigShare < 0.95, info: bigShare.toFixed(2) },
          { name: 'download is the chosen size', ok: !!dimg && dimg.width === 500 && dimg.height === 300, info: dl ? dl.name : 'none' },
          { name: 'tile PNG download is the tile size at the chosen scale', ok: !!timg && timg.width === Math.round(ht.w * 2) && timg.height === Math.round(ht.h * 2), info: timg ? timg.width + 'x' + timg.height : 'none' },
        ];
      })();
    },
  });
})(window.PW);
