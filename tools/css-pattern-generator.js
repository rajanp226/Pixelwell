/* CSS Pattern Maker: background patterns made only of CSS gradients.
 * A gallery of patterns with colours, size, weight, angle and opacity, a big live preview drawn by the
 * browser itself, the CSS to copy (longhand or shorthand), and a PNG/JPG/WebP export drawn by a small
 * gradient renderer that follows the CSS rules (stop fix-up, premultiplied blending, tiling). */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000;
  const SIZES = [
    ['Desktop', 1920, 1080], ['4K', 3840, 2160], ['QHD', 2560, 1440], ['iPhone', 1179, 2556], ['Android', 1080, 2400],
    ['Square', 1024, 1024], ['Instagram', 1080, 1080], ['Story', 1080, 1920], ['X header', 1500, 500], ['LinkedIn', 1584, 396], ['Open Graph', 1200, 630], ['Tile 512', 512, 512],
  ];
  const PAIRS = [
    ['Paper', '#f7f3ea', '#1f1c18'], ['Blueprint', '#1d4e89', '#ffffff'], ['Mint', '#e8f6ef', '#1b7f5b'], ['Blush', '#fff0f3', '#e05780'], ['Night', '#0f172a', '#38bdf8'],
    ['Sunny', '#fff6d6', '#e76f51'], ['Lilac', '#f3efff', '#7c5cff'], ['Forest', '#16302b', '#c6e6b8'], ['Slate', '#e2e8f0', '#334155'], ['Coral', '#ff7a6b', '#fff1e6'],
  ];
  const DEFAULTS = { pattern: 'polka', bg: '#f7f3ea', fg: '#1f1c18', opacity: 100, size: 32, weight: 40, angle: 45, transparent: false, shorthand: false, seed: 31, w: 1920, h: 1080, density: 1, pair: 'Paper' };
  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });

  /* ---------- the gallery ---------- */
  const r1 = (v) => Math.max(1, Math.round(v));
  // Each returns [[image, width|null, height|null, x, y], ...]; null size means the layer covers the whole box.
  const PATTERNS = [
    ['dots', 'Dots', 'w', (S, T, P, F) => { const r = r1((S * P) / 200); return [['radial-gradient(circle at 50% 50%, ' + F(1) + ' ' + r + 'px, transparent ' + r + 'px)', S, S, 0, 0]]; }],
    ['polka', 'Polka', 'w', (S, T, P, F) => { const r = r1((S * P) / 200), m = Math.round(S / 2); const l = 'radial-gradient(circle at 50% 50%, ' + F(1) + ' ' + r + 'px, transparent ' + r + 'px)'; return [[l, S, S, 0, 0], [l, S, S, m, m]]; }],
    ['bubbles', 'Rings', 'w', (S, T, P, F) => { const r = r1(S * 0.36), i = Math.max(0, r - T); return [['radial-gradient(circle at 50% 50%, transparent ' + i + 'px, ' + F(1) + ' ' + i + 'px, ' + F(1) + ' ' + r + 'px, transparent ' + r + 'px)', S, S, 0, 0]]; }],
    ['grid', 'Grid', 'w', (S, T, P, F) => [['linear-gradient(180deg, ' + F(1) + ' ' + T + 'px, transparent ' + T + 'px)', S, S, 0, 0], ['linear-gradient(90deg, ' + F(1) + ' ' + T + 'px, transparent ' + T + 'px)', S, S, 0, 0]]],
    ['graph', 'Graph paper', 'w', (S, T, P, F) => { const t = Math.max(1, Math.round(T / 2)), B = S * 5; return [
      ['linear-gradient(180deg, ' + F(1) + ' ' + T + 'px, transparent ' + T + 'px)', B, B, 0, 0], ['linear-gradient(90deg, ' + F(1) + ' ' + T + 'px, transparent ' + T + 'px)', B, B, 0, 0],
      ['linear-gradient(180deg, ' + F(0.45) + ' ' + t + 'px, transparent ' + t + 'px)', S, S, 0, 0], ['linear-gradient(90deg, ' + F(0.45) + ' ' + t + 'px, transparent ' + t + 'px)', S, S, 0, 0]]; }],
    ['stripes', 'Stripes', 'wa', (S, T, P, F, A) => { const b = r1((S * P) / 100); return [['repeating-linear-gradient(' + A + 'deg, ' + F(1) + ' 0px ' + b + 'px, transparent ' + b + 'px ' + S + 'px)', null, null, 0, 0]]; }],
    ['pinstripes', 'Pinstripes', 'wa', (S, T, P, F, A) => [['repeating-linear-gradient(' + A + 'deg, ' + F(1) + ' 0px ' + T + 'px, transparent ' + T + 'px ' + S + 'px)', null, null, 0, 0]]],
    ['crosshatch', 'Cross-hatch', 'wa', (S, T, P, F, A) => [
      ['repeating-linear-gradient(' + A + 'deg, ' + F(1) + ' 0px ' + T + 'px, transparent ' + T + 'px ' + S + 'px)', null, null, 0, 0],
      ['repeating-linear-gradient(' + ((A + 90) % 360) + 'deg, ' + F(1) + ' 0px ' + T + 'px, transparent ' + T + 'px ' + S + 'px)', null, null, 0, 0]]],
    ['checkerboard', 'Checkerboard', '', (S, T, P, F) => [['conic-gradient(' + F(1) + ' 25%, transparent 0% 50%, ' + F(1) + ' 0% 75%, transparent 0%)', S, S, 0, 0]]],
    ['triangles', 'Triangles', '', (S, T, P, F) => [['linear-gradient(45deg, ' + F(1) + ' 50%, transparent 50%)', S, S, 0, 0]]],
    ['zigzag', 'Zigzag', '', (S, T, P, F) => { const m = Math.round(S / 2), l = (a) => 'linear-gradient(' + a + 'deg, ' + F(1) + ' 25%, transparent 25%)'; return [[l(135), S, S, -m, 0], [l(225), S, S, -m, 0], [l(315), S, S, 0, 0], [l(45), S, S, 0, 0]]; }],
    ['diamonds', 'Diamonds', '', (S, T, P, F) => { const l = (a) => 'linear-gradient(' + a + 'deg, ' + F(1) + ' 25%, transparent 25%)'; return [[l(45), S, S, 0, 0], [l(135), S, S, 0, 0], [l(225), S, S, 0, 0], [l(315), S, S, 0, 0]]; }],
    ['squares', 'Squares', 'w', (S, T, P, F) => { const a = r1((S * P) / 100), o = Math.round((S - a) / 2); return [['conic-gradient(at ' + a + 'px ' + a + 'px, transparent 75%, ' + F(1) + ' 0%)', S, S, o, o]]; }],
    ['dashes', 'Dashes', 'w', (S, T, P, F) => { const a = r1((S * P) / 100), m = Math.round(S / 2), l = 'conic-gradient(at ' + a + 'px ' + T + 'px, transparent 75%, ' + F(1) + ' 0%)'; return [[l, S, S, 0, 0], [l, S, S, m, m]]; }],
    ['plaid', 'Plaid', 'w', (S, T, P, F) => { const b = r1((S * P) / 100), c = Math.min(S - T, b + Math.round((S - b) / 2)); return [
      ['repeating-linear-gradient(0deg, transparent 0px ' + c + 'px, ' + F(0.85) + ' ' + c + 'px ' + (c + T) + 'px, transparent ' + (c + T) + 'px ' + S + 'px)', null, null, 0, 0],
      ['repeating-linear-gradient(90deg, transparent 0px ' + c + 'px, ' + F(0.85) + ' ' + c + 'px ' + (c + T) + 'px, transparent ' + (c + T) + 'px ' + S + 'px)', null, null, 0, 0],
      ['repeating-linear-gradient(0deg, ' + F(0.4) + ' 0px ' + b + 'px, transparent ' + b + 'px ' + S + 'px)', null, null, 0, 0],
      ['repeating-linear-gradient(90deg, ' + F(0.4) + ' 0px ' + b + 'px, transparent ' + b + 'px ' + S + 'px)', null, null, 0, 0]]; }],
    ['lattice', 'Lattice', 'w', (S, T, P, F) => { const l = (a) => 'repeating-linear-gradient(' + a + 'deg, ' + F(1) + ' 0px ' + T + 'px, transparent ' + T + 'px ' + S + 'px)'; return [[l(0), null, null, 0, 0], [l(60), null, null, 0, 0], [l(120), null, null, 0, 0]]; }],
    ['pyramids', 'Pyramids', '', (S, T, P, F) => [['conic-gradient(' + F(1) + ' 0% 25%, ' + F(0.7) + ' 0% 50%, ' + F(0.45) + ' 0% 75%, ' + F(0.2) + ' 0%)', S, S, 0, 0]]],
    ['scales', 'Scales', 'w', (S, T, P, F) => { const R = Math.round(S / 2), i = Math.max(0, R - T), m = Math.round(S / 2), l = 'radial-gradient(circle at 50% 0%, transparent ' + i + 'px, ' + F(1) + ' ' + i + 'px, ' + F(1) + ' ' + R + 'px, transparent ' + R + 'px)'; return [[l, S, m, 0, 0], [l, S, m, m, Math.round(m / 2)]]; }],
    ['ripples', 'Ripples', 'w', (S, T, P, F) => [['repeating-radial-gradient(circle at 0% 0%, ' + F(1) + ' 0px ' + T + 'px, transparent ' + T + 'px ' + S + 'px)', null, null, 0, 0]]],
  ];
  const uses = (o, k) => (PATTERNS.find((p) => p[0] === o.pattern) || PATTERNS[0])[2].includes(k);

  function fgColor(o, k) {
    const a = +(PW.clamp(o.opacity, 0, 100) / 100 * k).toFixed(3);
    if (a >= 1) return o.fg.toLowerCase();
    const { r, g, b } = PW.hexToRgb(o.fg); return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')';
  }
  /** Layers for the options at pixel density k. */
  function layers(o, k) {
    k = k || 1;
    const def = PATTERNS.find((p) => p[0] === o.pattern) || PATTERNS[0];
    const S = Math.max(2, Math.round(o.size * k)), T = Math.max(1, Math.round(((o.size * o.weight) / 400) * k));
    return def[3](S, T, o.weight, (m) => fgColor(o, m), Math.round(o.angle));
  }
  /** The CSS as structured properties and as text. */
  function css(o, k) {
    const L = layers(o, k), img = L.map((l) => l[0]), size = L.map((l) => (l[1] ? l[1] + 'px ' + l[2] + 'px' : 'auto')), pos = L.map((l) => px(l[3]) + ' ' + px(l[4]));
    const props = { 'background-color': o.transparent ? 'transparent' : o.bg.toLowerCase(), 'background-image': img.join(', '), 'background-size': size.join(', '), 'background-position': pos.join(', ') };
    const short = L.map((l, i) => l[0] + ' ' + pos[i] + ' / ' + size[i]).join(', ') + (o.transparent ? '' : ', ' + o.bg.toLowerCase());
    const longText = 'background-color: ' + props['background-color'] + ';\nbackground-image:\n  ' + img.join(',\n  ') + ';\nbackground-size: ' + props['background-size'] + ';\nbackground-position: ' + props['background-position'] + ';';
    return { props, shorthand: short, text: o.shorthand ? 'background:\n  ' + short.split(/, (?=(?:repeating-)?(?:linear|radial|conic)-gradient|#)/).join(',\n  ') + ';' : longText };
  }
  const px = (v) => (v === 0 ? '0' : v + 'px');

  /* ---------- a small CSS gradient parser and renderer ---------- */
  function splitTop(s) {
    const out = []; let depth = 0, cur = '';
    for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|transparent)\s*(.*)$/i;
  function parseColor(c) {
    c = c.trim().toLowerCase();
    if (c === 'transparent') return [0, 0, 0, 0];
    if (c[0] === '#') { const { r, g, b, a } = PW.hexToRgb(c); return [r, g, b, a]; }
    const m = c.match(/rgba?\(([^)]*)\)/); if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  function parseLen(t) { const m = String(t).match(/^(-?[\d.]+)(px|%|deg)?$/); return m ? { v: parseFloat(m[1]), u: m[2] || (parseFloat(m[1]) === 0 ? 'px' : 'px') } : null; }
  function parsePos(words) {
    const kw = { left: '0%', center: '50%', right: '100%', top: '0%', bottom: '100%' };
    const w = words.map((x) => kw[x] || x);
    if (w.length === 1) w.push('50%');
    return [parseLen(w[0]), parseLen(w[1])];
  }
  /** Parse one gradient layer into { type, repeating, angle, shape, size, at, from, stops }. Throws on anything else. */
  function parseGradient(str) {
    const m = String(str).trim().match(/^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s);
    if (!m) throw new Error('Not a gradient: ' + str);
    const g = { type: m[2], repeating: !!m[1], angle: 180, shape: 'ellipse', size: 'farthest-corner', at: [{ v: 50, u: '%' }, { v: 50, u: '%' }], from: 0, stops: [] };
    const args = splitTop(m[3]);
    if (!COLOR_RE.test(args[0])) {
      const cfg = args.shift().split(/\s+/);
      if (g.type === 'linear') {
        if (cfg[0] === 'to') { const sides = { top: 0, right: 90, bottom: 180, left: 270 }; g.angle = sides[cfg[1]]; if (cfg[2]) g.angle = (sides[cfg[1]] + sides[cfg[2]]) / 2 + (cfg[1] === 'top' && cfg[2] === 'left' ? 180 : 0); }
        else { const a = parseLen(cfg[0]); if (!a || a.u !== 'deg') throw new Error('Bad angle ' + cfg[0]); g.angle = a.v; }
      } else {
        const at = cfg.indexOf('at'), head = at >= 0 ? cfg.slice(0, at) : cfg;
        if (at >= 0) g.at = parsePos(cfg.slice(at + 1));
        if (g.type === 'radial') {
          head.forEach((w) => { if (w === 'circle' || w === 'ellipse') g.shape = w; else if (/side|corner/.test(w)) g.size = w; else if (parseLen(w)) g.size = (g.size && typeof g.size === 'object' ? g.size : []).concat([parseLen(w)]); });
          if (Array.isArray(g.size) && g.size.length === 1) g.shape = 'circle';
        } else if (head[0] === 'from') { const a = parseLen(head[1]); g.from = a ? a.v : 0; }
      }
    }
    for (const a of args) {
      const cm = a.match(COLOR_RE); if (!cm) throw new Error('Bad stop ' + a);
      const col = parseColor(cm[1]), pos = cm[2] ? cm[2].split(/\s+/).map(parseLen) : [];
      if (!col || pos.some((p) => !p)) throw new Error('Bad stop ' + a);
      if (!pos.length) g.stops.push({ c: col, p: null });
      pos.forEach((p) => g.stops.push({ c: col, p }));
    }
    if (g.stops.length < 2) throw new Error('A gradient needs two colours');
    return g;
  }
  /** Stop positions as fractions of the gradient length, fixed up the way CSS does it. */
  function resolveStops(stops, L) {
    const f = stops.map((s) => (s.p == null ? null : s.p.u === '%' ? s.p.v / 100 : s.p.u === 'deg' ? s.p.v / 360 : s.p.v / L));
    if (f[0] == null) f[0] = 0;
    if (f[f.length - 1] == null) f[f.length - 1] = 1;
    let mx = -Infinity;
    for (let i = 0; i < f.length; i++) if (f[i] != null) { if (f[i] < mx) f[i] = mx; mx = f[i]; }
    for (let i = 1; i < f.length; i++) if (f[i] == null) {
      let j = i; while (f[j] == null) j++;
      for (let k = i; k < j; k++) f[k] = f[i - 1] + ((f[j] - f[i - 1]) * (k - i + 1)) / (j - i + 1);
    }
    // premultiplied colours, alpha 0..1
    return stops.map((s, i) => ({ p: f[i], c: [(s.c[0] * s.c[3]) / 255, (s.c[1] * s.c[3]) / 255, (s.c[2] * s.c[3]) / 255, s.c[3]] }));
  }
  /** Returns f(x, y, out) writing premultiplied rgba (0..1) for a box of w x h. */
  function compile(g, w, hh) {
    const len = (l, ref) => (l.u === '%' ? (l.v / 100) * ref : l.v);
    const cx = len(g.at[0], w), cy = len(g.at[1], hh);
    let L, tOf;
    if (g.type === 'linear') {
      const a = (g.angle * Math.PI) / 180, sx = Math.sin(a), sy = -Math.cos(a); L = Math.abs(w * sx) + Math.abs(hh * sy);
      tOf = (x, y) => ((x - w / 2) * sx + (y - hh / 2) * sy) / L + 0.5;
    } else if (g.type === 'radial') {
      const dxs = [cx, w - cx], dys = [cy, hh - cy];
      let rx, ry;
      if (Array.isArray(g.size)) { rx = len(g.size[0], w); ry = g.size[1] ? len(g.size[1], hh) : rx; }
      else {
        const side = g.size.startsWith('closest') ? Math.min : Math.max;
        if (g.shape === 'circle') {
          if (g.size.endsWith('corner')) { const ds = [[cx, cy], [w - cx, cy], [cx, hh - cy], [w - cx, hh - cy]].map(([p, q]) => Math.hypot(p, q)); rx = ry = side(...ds); }
          else rx = ry = side(side(...dxs), side(...dys));
        } else {
          rx = side(...dxs); ry = side(...dys);
          if (g.size.endsWith('corner')) { rx *= Math.SQRT2; ry *= Math.SQRT2; }
        }
      }
      rx = Math.max(1e-6, rx); ry = Math.max(1e-6, ry); L = rx;
      tOf = (x, y) => Math.hypot((x - cx) / rx, (y - cy) / ry);
    } else {
      L = 360; const from = (g.from * Math.PI) / 180;
      tOf = (x, y) => { let a = Math.atan2(x - cx, -(y - cy)) - from; a /= Math.PI * 2; return a - Math.floor(a); };
    }
    const st = resolveStops(g.stops, L), n = st.length, first = st[0].p, last = st[n - 1].p, span = last - first;
    return (x, y, out) => {
      let t = tOf(x, y);
      if (g.repeating && span > 1e-9) t = first + ((((t - first) % span) + span) % span);
      if (t <= st[0].p) { out[0] = st[0].c[0]; out[1] = st[0].c[1]; out[2] = st[0].c[2]; out[3] = st[0].c[3]; return out; }
      for (let i = 0; i < n - 1; i++) {
        if (t < st[i + 1].p) {
          const a = st[i], b = st[i + 1], k = (t - a.p) / (b.p - a.p);
          for (let c = 0; c < 4; c++) out[c] = a.c[c] + (b.c[c] - a.c[c]) * k;
          return out;
        }
      }
      const z = st[n - 1].c; out[0] = z[0]; out[1] = z[1]; out[2] = z[2]; out[3] = z[3]; return out;
    };
  }
  /** Render the pattern into a W x H canvas at pixel density k. */
  function render(o, k) {
    k = k || 1;
    const { w, h: hh } = dims(o), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(hh * k));
    const acc = new Float32Array(W * H * 4), tmp = [0, 0, 0, 0];
    if (!o.transparent) { const { r, g, b } = PW.hexToRgb(o.bg); for (let i = 0; i < W * H; i++) { acc[i * 4] = r / 255; acc[i * 4 + 1] = g / 255; acc[i * 4 + 2] = b / 255; acc[i * 4 + 3] = 1; } }
    const L = layers(o, k);
    for (let li = L.length - 1; li >= 0; li--) {
      const [img, lw, lh, ox, oy] = L[li], g = parseGradient(img);
      const tw = lw || W, th = lh || H, f = compile(g, tw, th);
      const ss = lw ? 3 : 2, inv = 1 / (ss * ss);
      // Tiled layers are sampled once per tile pixel and then repeated.
      const tile = new Float32Array(tw * th * 4);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
        let r = 0, gg = 0, b = 0, a = 0;
        for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) { f(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss, tmp); r += tmp[0]; gg += tmp[1]; b += tmp[2]; a += tmp[3]; }
        const j = (y * tw + x) * 4; tile[j] = r * inv; tile[j + 1] = gg * inv; tile[j + 2] = b * inv; tile[j + 3] = a * inv;
      }
      for (let y = 0; y < H; y++) {
        const ty = ((((y - oy) % th) + th) % th) * tw;
        for (let x = 0; x < W; x++) {
          const j = (ty + ((((x - ox) % tw) + tw) % tw)) * 4, sa = tile[j + 3];
          if (sa <= 0) continue;
          const i = (y * W + x) * 4, keep = 1 - sa;
          acc[i] = tile[j] + acc[i] * keep; acc[i + 1] = tile[j + 1] + acc[i + 1] * keep; acc[i + 2] = tile[j + 2] + acc[i + 2] * keep; acc[i + 3] = sa + acc[i + 3] * keep;
        }
      }
    }
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c, true), id = x.createImageData(W, H), d = id.data;
    for (let i = 0; i < W * H * 4; i += 4) {
      const a = acc[i + 3], u = a > 0 ? 255 / a : 0;
      d[i] = acc[i] * u; d[i + 1] = acc[i + 1] * u; d[i + 2] = acc[i + 2] * u; d[i + 3] = a * 255;
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  function fromSeed(o, seed) {
    const r = PW.rng((seed >>> 0) + 3), p = PAIRS[Math.floor(r() * PAIRS.length)], flip = r() < 0.3;
    return Object.assign(o, { seed, pattern: PATTERNS[Math.floor(r() * PATTERNS.length)][0], bg: flip ? p[2] : p[1], fg: flip ? p[1] : p[2], pair: '',
      size: 12 + 4 * Math.floor(r() * 12), weight: 15 + Math.round(r() * 50), angle: [0, 30, 45, 60, 90, 135][Math.floor(r() * 6)], opacity: r() < 0.25 ? 50 + Math.round(r() * 40) : 100 });
  }

  PW.addStyle('css-pattern-generator', `
    .cp-preview-wrap { position: relative; border-radius: var(--r-lg); overflow: hidden; box-shadow: var(--sh-2); border: 1px solid var(--line); }
    .cp-preview { height: clamp(280px, 52vh, 560px); transition: background-color .2s; }
    .cp-preview-wrap.transparent { background-color: #fff; background-image: linear-gradient(45deg, #e5e5e5 25%, transparent 25%, transparent 75%, #e5e5e5 75%), linear-gradient(45deg, #e5e5e5 25%, transparent 25%, transparent 75%, #e5e5e5 75%); background-size: 16px 16px; background-position: 0 0, 8px 8px; }
    .cp-badge { position: absolute; right: 10px; bottom: 10px; font: 600 11px var(--mono); background: rgba(0,0,0,.55); color: #fff; border-radius: 999px; padding: 4px 9px; }
    .cp-gallery { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
    .cp-gallery button { display: grid; gap: 4px; padding: 4px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font-size: 11px; color: var(--ink-2); transition: border-color .15s, transform .15s var(--spring); }
    .cp-gallery button:hover { transform: translateY(-1px); border-color: var(--line-2); }
    .cp-gallery button.on { border-color: var(--persimmon); box-shadow: 0 0 0 2px var(--persimmon-soft); color: var(--ink); }
    .cp-gallery .sw { aspect-ratio: 1; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.06); }
    .cp-code { margin-top: 16px; }
    .cp-code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
    .cp-code-head h3 { margin: 0; }
    .cp-code-head .btns { display: flex; gap: 6px; }
    .gx-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
  `);

  function applyCss(el, o, k) {
    const p = css(o, k).props;
    el.style.backgroundColor = p['background-color']; el.style.backgroundImage = p['background-image'];
    el.style.backgroundSize = p['background-size']; el.style.backgroundPosition = p['background-position'];
  }

  PW.define('css-pattern-generator', {
    css, layers, parseGradient, resolveStops, compile, render, fromSeed, PATTERNS, DEFAULTS,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:css-pattern-generator', {}));
      if (!PATTERNS.some((p) => p[0] === state.pattern)) state.pattern = DEFAULTS.pattern;
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:css-pattern-generator', {}));
      let bar, panel, preview, wrap, badge, code;
      const save = PW.debounce(() => { PW.store.set('opts:css-pattern-generator', state); PW.store.set('export:css-pattern-generator', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'css-pattern-' + state.pattern + '-' + dims(state).w + 'x' + dims(state).h + (state.density > 1 ? '@' + state.density + 'x' : '');
      const api = { load: async () => {}, state };
      PW.shell(root, {
        start: true, stage: false,
        onReady(sh) {
          preview = h('div', { class: 'cp-preview', role: 'img', 'aria-label': 'Pattern preview' });
          badge = h('span', { class: 'cp-badge' });
          wrap = h('div', { class: 'cp-preview-wrap' }, preview, badge);
          code = h('textarea', { class: 'code', rows: 9, readonly: true, spellcheck: false, 'aria-label': 'CSS code' });
          const copyBtn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', onClick: () => PW.copyText(code.value) }, PW.icon('copy', 15), 'Copy CSS');
          const ruleBtn = h('button', { type: 'button', class: 'btn btn-soft btn-sm', title: 'Copy as a ready class', onClick: () => PW.copyText('.pattern-' + state.pattern + ' {\n  ' + code.value.split('\n').join('\n  ') + '\n}') }, PW.icon('code', 15), 'Copy as class');
          const codePanel = PW.ui.panel([{ type: 'seg', key: 'shorthand', label: 'Format', options: [[false, 'Longhand'], [true, 'Shorthand']] }], state, () => { save(); paint(); });
          sh.main.appendChild(wrap);
          sh.main.appendChild(h('div', { class: 'out-card cp-code' }, h('div', { class: 'cp-code-head' }, h('h3', null, 'CSS'), h('div', { class: 'btns' }, ruleBtn, copyBtn)), codePanel, code));
          const paint = () => {
            applyCss(preview, state, 1);
            wrap.classList.toggle('transparent', !!state.transparent);
            const L = layers(state, 1);
            badge.textContent = L.length + ' layer' + (L.length === 1 ? '' : 's') + ' · ' + Math.round(state.size) + ' px';
            code.value = css(state, 1).text;
            if (bar) bar.estimate();
          };
          api.draw = paint;
          const draw = PW.rafThrottle(paint);

          const gallery = { type: 'custom', render: (s, set) => {
            const g = h('div', { class: 'cp-gallery' });
            const btns = PATTERNS.map(([id, label]) => {
              const sw = h('span', { class: 'sw' });
              const b = h('button', { type: 'button', title: label, onClick: () => set('pattern', id) }, sw, h('span', null, label));
              b._id = id; b._sw = sw; g.appendChild(b); return b;
            });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Gallery'), h('span', { class: 'field-value' }, PATTERNS.length + ' patterns')), g);
            el._btns = btns; el._sig = ''; return el;
          }, sync: (el, s) => {
            el._btns.forEach((b) => b.classList.toggle('on', b._id === s.pattern));
            const sig = [s.bg, s.fg, s.opacity, s.weight, s.angle, s.transparent].join();
            if (sig === el._sig) return; el._sig = sig;
            el._btns.forEach((b) => applyCss(b._sw, Object.assign({}, s, { pattern: b._id, size: b._id === 'graph' ? 8 : 16 }), 1));
          } };
          const seedCtl = { type: 'custom', render: (s, set) => {
            const inp = h('input', { type: 'number', class: 'input mono', min: 0, max: 999999, value: s.seed, 'aria-label': 'Seed' });
            inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v)) { fromSeed(state, Math.abs(v) % 1000000); set('seed', state.seed); } });
            const btn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', title: 'Random pattern, colours and size' }, PW.icon('shuffle', 15), 'Shuffle');
            btn.addEventListener('click', () => { fromSeed(state, Math.floor(Math.random() * 1000000)); set('seed', state.seed); });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Seed'), h('span', { class: 'field-value' }, 'Same seed, same pick')), h('div', { class: 'gx-seed' }, inp, btn));
            el._inp = inp; return el;
          }, sync: (el, s) => { if (document.activeElement !== el._inp) el._inp.value = s.seed; } };

          panel = PW.ui.panel([
            seedCtl,
            gallery,
            { type: 'section', label: 'Colours' },
            { type: 'chips', key: 'pair', label: 'Colour sets', grid: true, options: PAIRS.map(([n, bg, fg]) => ({ label: n, value: n, thumb: 'linear-gradient(135deg,' + bg + ' 55%,' + fg + ' 55%)' })),
              apply: (opt, s) => { const p = PAIRS.find((x) => x[0] === opt.value); s.bg = p[1]; s.fg = p[2]; s.pair = p[0]; } },
            { type: 'row', items: [{ type: 'color', key: 'fg', label: 'Pattern' }, { type: 'color', key: 'bg', label: 'Background', when: (s) => !s.transparent }] },
            { type: 'slider', key: 'opacity', label: 'Pattern opacity', min: 5, max: 100, unit: '%', reset: 100 },
            { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'Leaves background-color out, so the pattern sits on whatever is behind it.' },
            { type: 'button', label: 'Swap colours', icon: 'arrow-left-right', when: (s) => !s.transparent, onClick: (s, emit) => { const t = s.fg; s.fg = s.bg; s.bg = t; emit('fg'); } },
            { type: 'section', label: 'Shape' },
            { type: 'slider', key: 'size', label: 'Size', min: 4, max: 200, unit: ' px', reset: 32 },
            { type: 'slider', key: 'weight', label: 'Weight', min: 5, max: 95, unit: '%', reset: 40, when: (s) => uses(s, 'w'), hint: 'Dot size, stripe width or line thickness.' },
            { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 180, unit: '°', reset: 45, when: (s) => uses(s, 'a') },
            { type: 'section', label: 'PNG export' },
            { type: 'chips', key: '__size', label: 'Size', options: SIZES.map(([l]) => ({ label: l, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'row', items: [{ type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' }, { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' }] },
            { type: 'seg', key: 'density', label: 'Pixel density', options: [[1, '1×'], [2, '2× (retina)']], hint: 'At 2× the image has twice the pixels and the pattern stays the same size on a retina screen.' },
          ], state, (k) => {
            if (k === 'w' || k === 'h') state.__size = (SIZES.find((p) => p[1] === state.w && p[2] === state.h) || [''])[0];
            if (k === 'fg' || k === 'bg') state.pair = '';
            save(); draw();
          });
          sh.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], getCanvas: async () => render(state, state.density), filename: name, onChange: save, copy: true });
          sh.footer.appendChild(bar);
          paint();
        },
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        // Every gallery pattern gives CSS with the expected keys and layers that parse.
        const parsed = PATTERNS.map(([id]) => {
          const o = Object.assign({}, DEFAULTS, { pattern: id, opacity: 70 }), c = css(o, 1), p = c.props;
          const keys = ['background-color', 'background-image', 'background-size', 'background-position'].every((k) => typeof p[k] === 'string' && p[k].length);
          const imgs = splitTop(p['background-image']), sizes = p['background-size'].split(', '), pos = p['background-position'].split(', ');
          let ok = keys && imgs.length === sizes.length && imgs.length === pos.length && /^background-color: #[0-9a-f]{6};\nbackground-image:/.test(c.text);
          try { imgs.forEach((g) => { const r = parseGradient(g); if (r.stops.length < 2) ok = false; }); } catch (e) { ok = false; }
          const sh = css(Object.assign({}, o, { shorthand: true }), 1).text;
          return ok && /^background:\n/.test(sh) && sh.trim().endsWith(o.bg + ';') ? null : id;
        }).filter(Boolean);
        // Stop fix-up follows the CSS rules
        const fix = resolveStops(parseGradient('linear-gradient(90deg, #000000 30%, #ffffff 10%, #ff0000, #00ff00 80%)').stops, 100).map((s) => +s.p.toFixed(3));
        // Checkerboard: red and blue in quarters
        const o = Object.assign({}, DEFAULTS, { pattern: 'checkerboard', bg: '#0000ff', fg: '#ff0000', size: 40, w: 160, h: 120 });
        const cb = render(o, 1), d = PW.getData(cb).data, at = (x, y) => Array.from(d.slice((y * 160 + x) * 4, (y * 160 + x) * 4 + 3)).join(',');
        let red = 0, blue = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 250 && d[i + 2] < 5) red++; if (d[i + 2] > 250 && d[i] < 5) blue++; }
        // Grid: lines on the tile's top row and left column
        const gr = render(Object.assign({}, DEFAULTS, { pattern: 'grid', bg: '#ffffff', fg: '#000000', size: 20, weight: 40, w: 60, h: 60 }), 1), gd = PW.getData(gr).data;
        const g = (x, y) => gd[(y * 60 + x) * 4];
        // Seamless: the image repeats every tile
        const dots = render(Object.assign({}, DEFAULTS, { pattern: 'polka', size: 24, w: 96, h: 96 }), 1), dd = PW.getData(dots).data; let rep = 0;
        for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) rep += Math.abs(dd[(y * 96 + x) * 4] - dd[((y + 24) * 96 + x + 24) * 4]);
        // Density 2x
        const two = render(Object.assign({}, o, { density: 2 }), 2);
        // Transparent background and opacity
        const tr = render(Object.assign({}, o, { transparent: true }), 1), half = render(Object.assign({}, o, { opacity: 50 }), 1), hd = PW.getData(half).data;
        // Shuffle
        const s1 = fromSeed(Object.assign({}, DEFAULTS), 99), s2 = fromSeed(Object.assign({}, DEFAULTS), 99), s3 = fromSeed(Object.assign({}, DEFAULTS), 100);
        // Every pattern renders with both colours present
        const renders = PATTERNS.map(([id]) => { const c = render(Object.assign({}, DEFAULTS, { pattern: id, bg: '#ffffff', fg: '#000000', w: 120, h: 120 }), 1); const m = t.stats(c).mean; return m > 5 && m < 250 ? null : id; }).filter(Boolean);
        // Export through the UI
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); Object.assign(api.state, { w: 400, h: 250, pattern: 'zigzag', density: 1 }); await t.sleep(200);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(600);
        const dl = t.downloads.slice(before).pop(), img = dl ? await PW.loadImageElement(dl.blob) : null;
        const codeText = host.querySelector('textarea.code').value; host.remove();
        return [
          { name: 'every pattern gives CSS with all four keys and parsable layers', ok: !parsed.length, info: parsed.join(', ') },
          { name: 'gallery has at least 15 patterns', ok: PATTERNS.length >= 15, info: String(PATTERNS.length) },
          { name: 'stop positions are fixed up like CSS', ok: fix.join() === '0.3,0.3,0.55,0.8', info: fix.join() },
          { name: 'checkerboard has both colours in the right quarters', ok: at(30, 10) === '255,0,0' && at(10, 10) === '0,0,255' && at(10, 30) === '255,0,0' && Math.abs(red - blue) < 400, info: at(30, 10) + ' / ' + at(10, 10) + ' ' + red + ':' + blue },
          { name: 'grid lines sit on tile edges', ok: g(10, 0) < 20 && g(0, 10) < 20 && g(10, 10) > 235 && g(20, 10) < 20, info: [g(10, 0), g(0, 10), g(10, 10), g(20, 10)].join(',') },
          { name: 'the pattern repeats every tile', ok: rep === 0 },
          { name: '2x density doubles the pixels', ok: two.width === 320 && two.height === 240 },
          { name: 'transparent background and opacity work', ok: t.stats(tr).transparent > 0.4 && hd[(10 * 160 + 30) * 4] > 120 && hd[(10 * 160 + 30) * 4 + 2] > 120, info: Array.from(hd.slice((10 * 160 + 30) * 4, (10 * 160 + 30) * 4 + 3)).join(',') },
          { name: 'same seed, same shuffle; new seed differs', ok: JSON.stringify(s1) === JSON.stringify(s2) && JSON.stringify(s1) !== JSON.stringify(s3) },
          { name: 'every pattern renders to PNG with both colours', ok: !renders.length, info: renders.join(', ') },
          { name: 'download is the chosen size and the code box shows CSS', ok: !!img && img.width === 400 && img.height === 250 && /background-image/.test(codeText), info: dl ? dl.name : 'none' },
        ];
      })();
    },
  });
})(window.PW);
