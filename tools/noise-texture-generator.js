/* Noise Texture: static, gaussian grain, value clouds, Perlin, fractal fBm, turbulence, ridged,
 * marble, wood grain and cells. Scale, octaves, roughness, detail, warp, contrast, brightness, invert,
 * mono, two-colour or full-colour mapping, a seamless tiling mode and a transparent grain overlay
 * mode (noise in the alpha channel). Everything follows the seed. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000;
  const SIZES = [
    ['Tile 256', 256, 256], ['Tile 512', 512, 512], ['Tile 1024', 1024, 1024], ['Tile 2048', 2048, 2048],
    ['Desktop', 1920, 1080], ['4K', 3840, 2160], ['QHD', 2560, 1440], ['iPhone', 1179, 2556], ['Android', 1080, 2400],
    ['Instagram', 1080, 1080], ['Story', 1080, 1920], ['Open Graph', 1200, 630],
  ];
  // [id, label, smooth (uses octaves etc.), default scale]
  const TYPES = [
    ['white', 'Static', false, 1], ['gaussian', 'Gaussian grain', false, 1], ['value', 'Value clouds', true, 160], ['perlin', 'Perlin', true, 120],
    ['fbm', 'Fractal (fBm)', true, 260], ['turbulence', 'Turbulence', true, 260], ['ridged', 'Ridged', true, 300], ['marble', 'Marble', true, 300],
    ['wood', 'Wood grain', true, 220], ['cells', 'Cells', true, 90],
  ];
  const isSmooth = (o) => (TYPES.find((t) => t[0] === o.type) || TYPES[4])[2];
  const usesOctaves = (o) => isSmooth(o) && o.type !== 'perlin';
  const DEFAULTS = {
    type: 'fbm', w: 1024, h: 1024, seed: 1337, scale: 260, octaves: 6, gain: 50, lacunarity: 2, warp: 0, contrast: 0, brightness: 0, invert: false,
    color: 'duo', c1: '#1b1f3b', c2: '#9ad7ff', tile: true, alpha: 'none', tint: '#000000', strength: 60, look: '',
  };
  const LOOKS = [
    ['Film grain', { type: 'gaussian', scale: 1, color: 'mono', alpha: 'both', strength: 35, contrast: 0, brightness: 0, invert: false, warp: 0 }],
    ['Static', { type: 'white', scale: 2, color: 'mono', alpha: 'none', contrast: 10, brightness: 0, invert: false, warp: 0 }],
    ['Clouds', { type: 'value', scale: 240, octaves: 6, gain: 52, lacunarity: 2, color: 'duo', c1: '#3b82f6', c2: '#ffffff', alpha: 'none', contrast: 10, brightness: 5, warp: 0, invert: false }],
    ['Marble', { type: 'marble', scale: 300, octaves: 6, gain: 55, lacunarity: 2, color: 'duo', c1: '#3f3a36', c2: '#f4f1ec', alpha: 'none', contrast: 10, brightness: 0, warp: 0, invert: false }],
    ['Wood', { type: 'wood', scale: 220, octaves: 4, gain: 50, lacunarity: 2, color: 'duo', c1: '#6b3e1e', c2: '#d9a066', alpha: 'none', contrast: 0, brightness: 0, warp: 0, invert: false }],
    ['Lava', { type: 'turbulence', scale: 280, octaves: 6, gain: 55, lacunarity: 2, color: 'duo', c1: '#3b0303', c2: '#ffb000', alpha: 'none', contrast: 30, brightness: 0, warp: 30, invert: true }],
    ['Paper', { type: 'fbm', scale: 40, octaves: 5, gain: 55, lacunarity: 2, color: 'duo', c1: '#e7dfcf', c2: '#fbf8f1', alpha: 'none', contrast: -15, brightness: 0, warp: 0, invert: false }],
    ['Cells', { type: 'cells', scale: 90, octaves: 1, gain: 50, lacunarity: 2, color: 'duo', c1: '#0b132b', c2: '#5bc0be', alpha: 'none', contrast: 10, brightness: 0, warp: 10, invert: false }],
    ['Smoke', { type: 'fbm', scale: 320, octaves: 7, gain: 55, lacunarity: 2, color: 'mono', alpha: 'single', tint: '#ffffff', strength: 70, contrast: 20, brightness: -10, warp: 45, invert: false }],
  ];
  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });

  /* ---------- noise primitives ---------- */
  function hash3(x, y, s) {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return n >>> 0;
  }
  const u01 = (x, y, s) => hash3(x, y, s) / 4294967296;
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const wrap = (i, p) => (p ? ((i % p) + p) % p : i);
  const GX = [], GY = [];
  for (let i = 0; i < 16; i++) { GX.push(Math.cos((i / 16) * Math.PI * 2)); GY.push(Math.sin((i / 16) * Math.PI * 2)); }
  /** Value noise 0..1 at lattice coords (x, y), optionally periodic with period px, py cells. */
  function valueNoise(x, y, s, px, py) {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = fade(x - x0), fy = fade(y - y0);
    const a = wrap(x0, px), b = wrap(x0 + 1, px), c = wrap(y0, py), d = wrap(y0 + 1, py);
    const v00 = u01(a, c, s), v10 = u01(b, c, s), v01 = u01(a, d, s), v11 = u01(b, d, s);
    return (v00 + (v10 - v00) * fx) + ((v01 + (v11 - v01) * fx) - (v00 + (v10 - v00) * fx)) * fy;
  }
  /** Gradient (Perlin) noise mapped to about 0..1. */
  function perlin(x, y, s, px, py) {
    const x0 = Math.floor(x), y0 = Math.floor(y), dx = x - x0, dy = y - y0, u = fade(dx), v = fade(dy);
    const a = wrap(x0, px), b = wrap(x0 + 1, px), c = wrap(y0, py), d = wrap(y0 + 1, py);
    const g = (ix, iy, ox, oy) => { const k = hash3(ix, iy, s) & 15; return GX[k] * ox + GY[k] * oy; };
    const n00 = g(a, c, dx, dy), n10 = g(b, c, dx - 1, dy), n01 = g(a, d, dx, dy - 1), n11 = g(b, d, dx - 1, dy - 1);
    const nx0 = n00 + (n10 - n00) * u, nx1 = n01 + (n11 - n01) * u;
    return PW.clamp((nx0 + (nx1 - nx0) * v) * 0.72 + 0.5, 0, 1);
  }
  /** Worley F1 distance, 0..1, periodic when px/py are set. */
  function cells(x, y, s, px, py) {
    const x0 = Math.floor(x), y0 = Math.floor(y); let best = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = x0 + i, cy = y0 + j, hx = wrap(cx, px), hy = wrap(cy, py);
      const fx = cx + u01(hx, hy, s), fy = cy + u01(hx, hy, s + 7777), d = (x - fx) * (x - fx) + (y - fy) * (y - fy);
      if (d < best) best = d;
    }
    return Math.min(1, Math.sqrt(best));
  }

  /**
   * A sampler for the options: f(x, y) -> 0..1, with x, y in output pixels.
   * With o.tile the field repeats exactly every W x H pixels.
   */
  function field(o, W, H, seedOffset) {
    const seed = ((o.seed >>> 0) + (seedOffset || 0) * 1013) >>> 0, type = o.type;
    // Grain types: one random value per block; when tiling, positions wrap so the image repeats.
    const mx = (v, p) => (o.tile ? ((v % p) + p) % p : v);
    if (type === 'white') { const b = Math.max(1, Math.round(o.scale)); return (x, y) => u01(Math.floor(mx(x, W) / b), Math.floor(mx(y, H) / b), seed); }
    if (type === 'gaussian') {
      const b = Math.max(1, Math.round(o.scale));
      return (x, y) => {
        const ix = Math.floor(mx(x, W) / b), iy = Math.floor(mx(y, H) / b), u1 = Math.max(1e-9, u01(ix, iy, seed)), u2 = u01(ix, iy, seed + 1);
        return PW.clamp(0.5 + Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2) / 6, 0, 1);
      };
    }
    const sc = Math.max(1, +o.scale), tile = !!o.tile;
    const PX = tile ? Math.max(1, Math.round(W / sc)) : 0, PY = tile ? Math.max(1, Math.round(H / sc)) : 0;
    const fx = tile ? PX / W : 1 / sc, fy = tile ? PY / H : 1 / sc;
    const lac = tile ? Math.max(2, Math.round(o.lacunarity)) : Math.max(1.1, +o.lacunarity), gain = PW.clamp(o.gain / 100, 0.05, 0.95);
    const oct = usesOctaves(o) ? PW.clamp(Math.round(o.octaves), 1, 10) : 1;
    const base = type === 'value' ? valueNoise : type === 'cells' ? cells : perlin;
    const fbm = (u, v, sOff, mode) => {
      let sum = 0, amp = 1, norm = 0, f = 1, p = 1;
      for (let k = 0; k < oct; k++) {
        let n = base(u * f, v * f, seed + sOff + k * 101, PX * p, PY * p);
        if (mode === 'turb') n = Math.abs(n * 2 - 1);
        else if (mode === 'ridge') { n = 1 - Math.abs(n * 2 - 1); n *= n; }
        sum += n * amp; norm += amp; amp *= gain; f *= lac; p *= lac;
      }
      return sum / norm;
    };
    const warpAmt = (o.warp / 100) * 2.5;
    return (x, y) => {
      let u = x * fx, v = y * fy;
      if (warpAmt) { const wu = fbm(u + 5.2, v + 1.3, 501), wv = fbm(u + 1.7, v + 9.2, 907); u += (wu - 0.5) * warpAmt * 2; v += (wv - 0.5) * warpAmt * 2; }
      if (type === 'turbulence') return PW.clamp(fbm(u, v, 0, 'turb') * 1.6, 0, 1);
      if (type === 'ridged') return fbm(u, v, 0, 'ridge');
      if (type === 'marble') {
        // Veins across the width; whole cycles per tile when tiling.
        const cyc = tile ? Math.max(1, Math.round(PX / 2)) : 0, t = fbm(u, v, 0, 'turb');
        const phase = tile ? (x / W) * cyc * Math.PI * 2 : u * Math.PI;
        return Math.pow(Math.abs(Math.sin(phase + t * 7)), 0.35);
      }
      if (type === 'wood') {
        // Rings run across; integer multiples of the lattice keep it seamless.
        const rings = tile ? Math.max(1, PY * 3) : 0, t = perlin(u, v * 2, seed + 11, PX, PY * 2);
        const r = (tile ? (y / H) * rings : v * 3) + t * 3;
        const f = r - Math.floor(r);
        return 0.55 * Math.pow(f, 0.6) + 0.45 * fbm(u, v * 8, 300);
      }
      return fbm(u, v, 0);
    };
  }

  /** Render at scale s. Pure: the same options always give the same pixels. */
  function render(o, s) {
    s = s || 1;
    const { w: W, h: H } = dims(o), cw = Math.max(1, Math.round(W * s)), ch = Math.max(1, Math.round(H * s));
    const c = PW.createCanvas(cw, ch), x = PW.ctx2d(c, true), id = x.createImageData(cw, ch), d = id.data;
    const f = field(o, W, H, 0), fg = o.color === 'rgb' ? field(o, W, H, 1) : null, fb = o.color === 'rgb' ? field(o, W, H, 2) : null;
    const ct = +o.contrast, cf = ct >= 0 ? 1 + ct / 25 : 1 + ct / 100, br = (+o.brightness) / 100, inv = !!o.invert;
    const tone = (v) => { v = (v - 0.5) * cf + 0.5 + br; v = v < 0 ? 0 : v > 1 ? 1 : v; return inv ? 1 - v : v; };
    const c1 = PW.hexToRgb(o.c1), c2 = PW.hexToRgb(o.c2), tint = PW.hexToRgb(o.tint), st = PW.clamp(o.strength, 0, 100) / 100;
    const sx = W / cw, sy = H / ch;
    for (let py = 0; py < ch; py++) {
      const yy = (py + 0.5) * sy;
      for (let px = 0; px < cw; px++) {
        const xx = (px + 0.5) * sx, j = (py * cw + px) * 4, v = tone(f(xx, yy));
        let r, g, b;
        if (o.color === 'rgb') { r = v * 255; g = tone(fg(xx, yy)) * 255; b = tone(fb(xx, yy)) * 255; }
        else if (o.color === 'duo') { r = c1.r + (c2.r - c1.r) * v; g = c1.g + (c2.g - c1.g) * v; b = c1.b + (c2.b - c1.b) * v; }
        else { r = g = b = v * 255; }
        if (o.alpha === 'single') { d[j] = tint.r; d[j + 1] = tint.g; d[j + 2] = tint.b; d[j + 3] = v * st * 255; continue; }
        if (o.alpha === 'both') { const k = (v - 0.5) * 2; const on = k > 0 ? 255 : 0; d[j] = d[j + 1] = d[j + 2] = on; d[j + 3] = Math.abs(k) * st * 255; continue; }
        d[j] = r; d[j + 1] = g; d[j + 2] = b; d[j + 3] = 255;
      }
    }
    x.putImageData(id, 0, 0);
    return c;
  }

  PW.addStyle('noise-texture-generator', `
    .gx-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
    .nt-tiled { margin-top: 16px; }
    .nt-tiled .nt-box { height: 220px; border-radius: var(--r); background-repeat: repeat; box-shadow: inset 0 0 0 1px var(--line); }
    .nt-checker { background-color: #fff; background-image: linear-gradient(45deg, #ddd 25%, transparent 25%, transparent 75%, #ddd 75%), linear-gradient(45deg, #ddd 25%, transparent 25%, transparent 75%, #ddd 75%); background-size: 16px 16px; background-position: 0 0, 8px 8px; }
  `);

  PW.define('noise-texture-generator', {
    render, field, valueNoise, perlin, cells, TYPES, LOOKS, DEFAULTS,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:noise-texture-generator', {}));
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:noise-texture-generator', {}));
      let bar, panel, tiledBox, tiledUrl = null;
      const save = PW.debounce(() => { PW.store.set('opts:noise-texture-generator', state); PW.store.set('export:noise-texture-generator', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'noise-' + state.type + '-' + dims(state).w + 'x' + dims(state).h;
      const api = { load: async () => {}, state };
      PW.shell(root, {
        start: true,
        onReady(sh) {
          const stage = sh.stage;
          let quick = false;
          const paint = () => {
            const { w, h: hh } = dims(state), s = Math.min(1, 1000 / Math.max(w, hh)), W = Math.round(w * s), H = Math.round(hh * s);
            const out = render(state, quick ? Math.min(s, 420 / Math.max(w, hh)) : s), cur = stage.current();
            if (cur && cur.width === W && cur.height === H) { const x = PW.ctx2d(cur); x.clearRect(0, 0, W, H); x.drawImage(out, 0, 0, W, H); }
            else stage.show(out.width === W ? out : PW.cloneCanvas(out, W, H));
            stage.caption(w + ' × ' + hh + (state.tile ? ' · seamless' : '') + (state.alpha !== 'none' ? ' · transparent' : '') + (s < 1 ? ' · preview at ' + Math.round(s * 100) + '%' : ''));
            if (!quick) refreshTiled(out, s);
          };
          // A strip that repeats the texture, so seams (or their absence) are easy to see.
          const refreshTiled = PW.debounce(async (out, s) => {
            if (!tiledBox) return;
            try {
              const b = await PW.encode(out, 'png'); if (tiledUrl) URL.revokeObjectURL(tiledUrl); tiledUrl = URL.createObjectURL(b);
              tiledBox.style.backgroundImage = 'url("' + tiledUrl + '")';
              tiledBox.style.backgroundSize = Math.round(out.width * Math.min(1, 220 / out.height)) + 'px ' + Math.round(out.height * Math.min(1, 220 / out.height)) + 'px';
            } catch (e) { /* preview only */ }
          }, 200);
          const draw = PW.rafThrottle(paint);
          const settle = PW.debounce(() => { quick = false; draw(); if (bar) bar.estimate(); }, 200);
          const changed = (fast) => { save(); quick = !!fast; draw(); settle(); };
          api.draw = paint;

          const seedCtl = { type: 'custom', render: (s, set) => {
            const inp = h('input', { type: 'number', class: 'input mono', min: 0, max: 999999, value: s.seed, 'aria-label': 'Seed' });
            inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v)) set('seed', Math.abs(v) % 1000000); });
            const btn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', title: 'New seed' }, PW.icon('shuffle', 15), 'Shuffle');
            btn.addEventListener('click', () => set('seed', Math.floor(Math.random() * 1000000)));
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Seed'), h('span', { class: 'field-value' }, 'Same seed, same result')), h('div', { class: 'gx-seed' }, inp, btn));
            el._inp = inp; return el;
          }, sync: (el, s) => { if (document.activeElement !== el._inp) el._inp.value = s.seed; } };

          panel = PW.ui.panel([
            { type: 'chips', key: 'look', label: 'Looks', grid: true, options: LOOKS.map(([n]) => ({ label: n, value: n })),
              apply: (opt, s) => { Object.assign(s, LOOKS.find((l) => l[0] === opt.value)[1]); s.look = opt.value; } },
            seedCtl,
            { type: 'select', key: 'type', label: 'Noise type', options: TYPES.map(([v, l]) => [v, l]) },
            { type: 'slider', key: 'scale', label: 'Scale', min: 1, max: 1024, unit: ' px', reset: 260, when: isSmooth, hint: 'Size of the features. With seamless on it snaps so whole cells fit the image.' },
            { type: 'slider', key: 'scale', label: 'Grain size', min: 1, max: 32, unit: ' px', reset: 1, when: (s) => !isSmooth(s) },
            { type: 'slider', key: 'octaves', label: 'Octaves', min: 1, max: 10, reset: 6, when: usesOctaves, hint: 'Layers of finer detail.' },
            { type: 'slider', key: 'gain', label: 'Roughness', min: 5, max: 95, unit: '%', reset: 50, when: (s) => usesOctaves(s) && s.octaves > 1, hint: 'How strong each finer layer is.' },
            { type: 'slider', key: 'lacunarity', label: 'Detail step', min: 1.5, max: 4, step: 0.1, reset: 2, when: (s) => usesOctaves(s) && s.octaves > 1, fmt: (v) => '×' + (+v).toFixed(1), hint: 'How much finer each layer is. Whole numbers when seamless.' },
            { type: 'slider', key: 'warp', label: 'Warp', min: 0, max: 100, unit: '%', reset: 0, when: isSmooth, hint: 'Swirls the noise through itself.' },
            { type: 'section', label: 'Tone' },
            { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
            { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
            { type: 'toggle', key: 'invert', label: 'Invert' },
            { type: 'section', label: 'Colour' },
            { type: 'seg', key: 'alpha', label: 'Output', options: [['none', 'Solid'], ['single', 'Grain on alpha'], ['both', 'Light and dark']] },
            { type: 'note', text: 'Transparent output for laying over other images. Light and dark puts white grain on bright spots and black on dark ones.', when: (s) => s.alpha !== 'none' },
            { type: 'row', when: (s) => s.alpha !== 'none', items: [
              { type: 'color', key: 'tint', label: 'Grain colour', when: (s) => s.alpha === 'single' },
              { type: 'slider', key: 'strength', label: 'Strength', min: 1, max: 100, unit: '%', reset: 60 },
            ] },
            { type: 'seg', key: 'color', label: 'Colours', options: [['mono', 'Mono'], ['duo', 'Two colours'], ['rgb', 'Full colour']], when: (s) => s.alpha === 'none' },
            { type: 'row', when: (s) => s.alpha === 'none' && s.color === 'duo', items: [
              { type: 'color', key: 'c1', label: 'Dark' }, { type: 'color', key: 'c2', label: 'Light' },
            ] },
            { type: 'chips', key: '__duo', label: 'Colour pairs', when: (s) => s.alpha === 'none' && s.color === 'duo', options: [
              ['Night sky', '#1b1f3b', '#9ad7ff'], ['Sand', '#a47148', '#f3e9dc'], ['Forest', '#0b3d20', '#a7c957'], ['Ember', '#2b0504', '#ff7b00'],
              ['Slate', '#1f2937', '#e5e7eb'], ['Rose', '#4a0d2c', '#ffb3c6'], ['Ocean', '#03045e', '#48cae4'], ['Mint', '#d8f3dc', '#40916c']].map(([l, a, b]) => ({ label: l, value: l, thumb: 'linear-gradient(90deg,' + a + ',' + b + ')' })),
              apply: (opt, s) => { const m = { 'Night sky': ['#1b1f3b', '#9ad7ff'], Sand: ['#a47148', '#f3e9dc'], Forest: ['#0b3d20', '#a7c957'], Ember: ['#2b0504', '#ff7b00'], Slate: ['#1f2937', '#e5e7eb'], Rose: ['#4a0d2c', '#ffb3c6'], Ocean: ['#03045e', '#48cae4'], Mint: ['#d8f3dc', '#40916c'] }[opt.value]; s.c1 = m[0]; s.c2 = m[1]; s.__duo = opt.value; } },
            { type: 'section', label: 'Size' },
            { type: 'toggle', key: 'tile', label: 'Seamless tiling', hint: 'The edges match, so the texture repeats without a seam.' },
            { type: 'chips', key: '__size', label: 'Presets', options: SIZES.map(([l]) => ({ label: l, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'row', items: [{ type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' }, { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' }] },
          ], state, (k) => {
            if (k === 'type') { const t = TYPES.find((x) => x[0] === state.type); state.scale = t[3]; }
            if (k === 'w' || k === 'h') state.__size = (SIZES.find((p) => p[1] === state.w && p[2] === state.h) || [''])[0];
            if (k !== 'look' && k !== 'seed') state.look = '';
            panel.refresh();
            changed(['scale', 'octaves', 'gain', 'lacunarity', 'warp', 'contrast', 'brightness', 'strength'].includes(k));
          });
          sh.panelBody.appendChild(panel);

          tiledBox = h('div', { class: 'nt-box' });
          sh.main.appendChild(h('div', { class: 'out-card nt-tiled' }, h('h3', null, 'Repeated'), h('div', { class: 'nt-checker', style: { borderRadius: 'var(--r)' } }, tiledBox),
            h('p', { class: 'tiny', style: { color: 'var(--muted)', margin: '8px 0 0' } }, 'Turn on seamless tiling and the joins disappear.')));
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'webp', 'jpeg'], getCanvas: async () => render(state, 1), filename: name, onChange: save });
          sh.footer.appendChild(bar);
          paint();
        },
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        const o = Object.assign({}, DEFAULTS, { w: 192, h: 128, tile: true, scale: 32 });
        const a = render(o, 1), b = render(o, 1), c = render(Object.assign({}, o, { seed: o.seed + 1 }), 1);
        // Seamless: the field repeats exactly every W x H pixels, for every smooth type.
        const periodic = [];
        for (const [type] of TYPES) {
          const oo = Object.assign({}, o, { type, warp: 20 }), f = field(oo, 192, 128, 0);
          let maxErr = 0;
          for (let k = 0; k < 40; k++) { const x = 3.5 + k * 4.25, y = 1.5 + k * 3.1; maxErr = Math.max(maxErr, Math.abs(f(x, y) - f(x + 192, y)), Math.abs(f(x, y) - f(x, y + 128))); }
          periodic.push([type, maxErr]);
        }
        // And in pixels: the jump across the wrap edge is no bigger than the jump between neighbours inside.
        const edge = (canvas) => {
          const d = PW.getData(canvas).data, W = canvas.width, H = canvas.height; let wrapD = 0, inner = 0;
          for (let y = 0; y < H; y++) { const i0 = y * W * 4, i1 = (y * W + W - 1) * 4, i2 = (y * W + W / 2) * 4, i3 = (y * W + W / 2 - 1) * 4; wrapD += Math.abs(d[i0] - d[i1]); inner += Math.abs(d[i2] - d[i3]); }
          return wrapD / Math.max(1, inner);
        };
        const tiled = render(Object.assign({}, o, { color: 'mono', type: 'fbm', scale: 48 }), 1), loose = render(Object.assign({}, o, { color: 'mono', type: 'fbm', scale: 48, tile: false }), 1);
        // Colours: two-colour mapping stays between the two colours, mono is grey
        const duo = render(Object.assign({}, o, { color: 'duo', c1: '#ff0000', c2: '#0000ff', contrast: 60 }), 1), dd = PW.getData(duo).data; let duoOk = true, reds = 0, blues = 0;
        for (let i = 0; i < dd.length; i += 4) { if (dd[i + 1] > 1) duoOk = false; if (dd[i] > 200) reds++; if (dd[i + 2] > 200) blues++; }
        const mono = PW.getData(render(Object.assign({}, o, { color: 'mono', type: 'white' }), 1)).data; let grey = true;
        for (let i = 0; i < mono.length; i += 4) if (mono[i] !== mono[i + 1] || mono[i] !== mono[i + 2]) grey = false;
        const rgb = PW.getData(render(Object.assign({}, o, { color: 'rgb', type: 'white' }), 1)).data; let tinted = 0;
        for (let i = 0; i < rgb.length; i += 4) if (rgb[i] !== rgb[i + 1]) tinted++;
        // Alpha grain
        const al = render(Object.assign({}, o, { alpha: 'single', tint: '#000000', strength: 50, type: 'white' }), 1), ad = PW.getData(al).data; let maxA = 0, minA = 255, black = true;
        for (let i = 0; i < ad.length; i += 4) { maxA = Math.max(maxA, ad[i + 3]); minA = Math.min(minA, ad[i + 3]); if (ad[i] + ad[i + 1] + ad[i + 2]) black = false; }
        // Every type renders with variation
        const varied = TYPES.map(([type]) => { const st = PW.getData(render(Object.assign({}, o, { type, color: 'mono', scale: type === 'white' || type === 'gaussian' ? 1 : 32 }), 1)).data; let mn = 255, mx = 0; for (let i = 0; i < st.length; i += 4) { mn = Math.min(mn, st[i]); mx = Math.max(mx, st[i]); } return mx - mn > 60; });
        // Export through the UI
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); Object.assign(api.state, { w: 300, h: 200, type: 'perlin', scale: 50 }); await t.sleep(300);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(600);
        const dl = t.downloads.slice(before).pop(), img = dl ? await PW.loadImageElement(dl.blob) : null; host.remove();
        return [
          { name: 'output is exactly the chosen size', ok: a.width === 192 && a.height === 128 },
          { name: 'same seed gives identical pixels', ok: t.diff(a, b) === 0 },
          { name: 'a new seed gives different pixels', ok: t.diff(a, c) > 0.02, info: t.diff(a, c).toFixed(3) },
          { name: 'seamless field repeats exactly for every type', ok: periodic.every(([, e]) => e < 1e-6), info: periodic.filter(([, e]) => e >= 1e-6).map(([p, e]) => p + ' ' + e.toExponential(1)).join(', ') },
          { name: 'tile edges match (wrap jump like an inner jump)', ok: edge(tiled) < 1.6 && edge(loose) > edge(tiled), info: edge(tiled).toFixed(2) + ' vs untiled ' + edge(loose).toFixed(2) },
          { name: 'two-colour mapping uses both colours and nothing else', ok: duoOk && reds > 200 && blues > 200, info: reds + ' / ' + blues },
          { name: 'mono is grey, full colour is not', ok: grey && tinted > 1000 },
          { name: 'grain on alpha: tint colour, alpha capped by strength', ok: black && maxA <= 128 && maxA > 100 && minA < 20, info: minA + '..' + maxA },
          { name: 'every noise type has visible variation', ok: varied.every(Boolean), info: varied.join(',') },
          { name: 'download is the chosen size', ok: !!img && img.width === 300 && img.height === 200, info: dl ? dl.name : 'none' },
        ];
      })();
    },
  });
})(window.PW);
