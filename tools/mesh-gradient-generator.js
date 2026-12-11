/* Mesh Gradient: 3 to 8 colour points blended into a soft, flowing gradient.
 * Points can be dragged on the preview. Blends in OKLab (or plain RGB), with softness, flow and grain.
 * Exports PNG, JPG or WebP at any size, plus a CSS approximation made of stacked radial gradients.
 * Everything random comes from the seed, so the same settings always give the same pixels. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000, MIN_PTS = 3, MAX_PTS = 8;

  const SIZES = [
    ['Desktop', 1920, 1080], ['4K', 3840, 2160], ['QHD', 2560, 1440], ['Laptop', 2880, 1800], ['Ultrawide', 3440, 1440],
    ['iPhone', 1179, 2556], ['Android', 1080, 2400], ['iPad', 2048, 2732], ['Square', 2048, 2048], ['Instagram', 1080, 1080],
    ['Portrait post', 1080, 1350], ['Story', 1080, 1920], ['X header', 1500, 500], ['LinkedIn', 1584, 396], ['YouTube', 2560, 1440], ['Open Graph', 1200, 630],
  ];
  const PALETTES = [
    ['Peach', ['#ffb38a', '#ff7aa2', '#ffd6a5', '#c084fc', '#fde68a', '#fb7185']],
    ['Lagoon', ['#0ea5e9', '#22d3ee', '#a7f3d0', '#1e3a8a', '#38bdf8', '#2dd4bf']],
    ['Dusk', ['#1e1b4b', '#7c3aed', '#ec4899', '#f97316', '#fcd34d', '#4c1d95']],
    ['Aurora', ['#022c22', '#10b981', '#06b6d4', '#8b5cf6', '#0f172a', '#34d399']],
    ['Candy', ['#f9a8d4', '#a5b4fc', '#99f6e4', '#fef08a', '#fda4af', '#c4b5fd']],
    ['Ember', ['#450a0a', '#b91c1c', '#f97316', '#fbbf24', '#7c2d12', '#ef4444']],
    ['Ocean', ['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#caf0f8', '#023e8a']],
    ['Sorbet', ['#fecaca', '#fed7aa', '#fef3c7', '#d9f99d', '#bfdbfe', '#e9d5ff']],
    ['Berry', ['#3b0764', '#9d174d', '#db2777', '#f472b6', '#6d28d9', '#be185d']],
    ['Forest', ['#14532d', '#4d7c0f', '#a3e635', '#d9f99d', '#065f46', '#84cc16']],
    ['Sand', ['#f5ebe0', '#e3d5ca', '#d5bdaf', '#a98467', '#6c584c', '#edede9']],
    ['Neon', ['#0b0f1a', '#00f5d4', '#f15bb5', '#fee440', '#9b5de5', '#00bbf9']],
  ];

  const DEFAULTS = {
    w: 1920, h: 1080, seed: 2024, softness: 55, blend: 'oklab', flow: 25, grain: 12, grainSize: 1, palette: 'Peach',
    points: [
      { x: 0.12, y: 0.18, c: '#ffb38a' }, { x: 0.82, y: 0.12, c: '#ff7aa2' }, { x: 0.5, y: 0.55, c: '#ffd6a5' },
      { x: 0.18, y: 0.88, c: '#c084fc' }, { x: 0.88, y: 0.86, c: '#fde68a' },
    ],
  };

  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /* ---------- colour maths ---------- */
  const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const fromLin = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055);
  function toOklab(hex) {
    const { r, g, b } = PW.hexToRgb(hex), R = toLin(r), G = toLin(g), B = toLin(b);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function fromOklab(L, a, b, out) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    out[0] = fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
    out[1] = fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
    out[2] = fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
    return out;
  }
  /** Integer hash of (x, y, seed) to 0..1. Order independent, so grain is the same however it is drawn. */
  function hash2(x, y, seed) {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }

  /* ---------- point maths (used by the drag handles and by selfTest) ---------- */
  /** Blend power from softness: low softness keeps colours apart, high softness melts them together. */
  const powerOf = (softness) => 5 - (PW.clamp(softness, 0, 100) / 100) * 3.6;
  /** Seeded warp so the blend flows instead of sitting in round pools. */
  function flowParams(seed) {
    const r = PW.rng((seed ^ 0x9e3779b9) >>> 0);
    return [0, 1, 2, 3].map(() => ({ f: 0.6 + r() * 1.6, p: r() * Math.PI * 2 }));
  }
  function warp(u, v, amt, fp) {
    if (!amt) return [u, v];
    return [u + amt * (Math.sin(v * fp[0].f * Math.PI * 2 + fp[0].p) * 0.6 + Math.sin(u * fp[1].f * Math.PI * 2 + fp[1].p) * 0.4),
      v + amt * (Math.sin(u * fp[2].f * Math.PI * 2 + fp[2].p) * 0.6 + Math.sin(v * fp[3].f * Math.PI * 2 + fp[3].p) * 0.4)];
  }
  /** Normalised weights of every point at (u, v) in 0..1 image space. aspect = width / height. */
  function weightsAt(points, u, v, softness, aspect, out) {
    const p = powerOf(softness), ax = aspect >= 1 ? 1 : aspect, ay = aspect >= 1 ? 1 / aspect : 1;
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      const dx = (u - points[i].x) * ax, dy = (v - points[i].y) * ay;
      const wgt = 1 / Math.pow(dx * dx + dy * dy + 1e-5, p / 2);
      out[i] = wgt; sum += wgt;
    }
    for (let i = 0; i < points.length; i++) out[i] /= sum;
    return out;
  }
  /** Colour [r, g, b] at (u, v) for the given options (no grain). */
  function colorAt(o, u, v) {
    const pts = o.points, labs = pts.map((p) => (o.blend === 'rgb' ? (({ r, g, b }) => [r, g, b])(PW.hexToRgb(p.c)) : toOklab(p.c)));
    const { w, h: hh } = dims(o), [uu, vv] = warp(u, v, (o.flow / 100) * 0.14, flowParams(o.seed));
    const wts = weightsAt(pts, uu, vv, o.softness, w / hh, new Float64Array(pts.length));
    const acc = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) for (let k = 0; k < 3; k++) acc[k] += labs[i][k] * wts[i];
    return o.blend === 'rgb' ? acc.map((c) => Math.round(PW.clamp(c, 0, 255))) : fromOklab(acc[0], acc[1], acc[2], [0, 0, 0]).map((c) => Math.round(PW.clamp(c, 0, 255)));
  }
  /** Index of the point under (u, v), or -1. radius in normalised units. */
  function hitTest(points, u, v, radius, aspect) {
    let best = -1, bd = Infinity; aspect = aspect || 1;
    points.forEach((p, i) => { const dx = (u - p.x) * aspect, dy = v - p.y, d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = i; } });
    return bd <= radius ? best : -1;
  }
  const movePoint = (points, i, u, v) => { points[i].x = +PW.clamp(u, 0, 1).toFixed(4); points[i].y = +PW.clamp(v, 0, 1).toFixed(4); return points[i]; };
  function addPoint(points, u, v, c) {
    if (points.length >= MAX_PTS) return -1;
    points.push({ x: PW.clamp(u, 0, 1), y: PW.clamp(v, 0, 1), c: c || '#ffffff' }); return points.length - 1;
  }
  const removePoint = (points, i) => (points.length > MIN_PTS && i >= 0 && i < points.length ? (points.splice(i, 1), true) : false);
  /** Seeded, spread-out point positions (jittered so points do not bunch up). */
  function seededPositions(n, seed) {
    const r = PW.rng(seed >>> 0), out = [];
    for (let i = 0; i < n; i++) {
      let best = null, bestD = -1;
      for (let k = 0; k < 12; k++) {
        const c = { x: 0.04 + r() * 0.92, y: 0.04 + r() * 0.92 };
        const d = out.length ? Math.min(...out.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : 1;
        if (d > bestD) { bestD = d; best = c; }
      }
      out.push({ x: +best.x.toFixed(4), y: +best.y.toFixed(4) });
    }
    return out;
  }
  /** A colour set from the seed: a curated palette or a fresh harmonious one. */
  function seededColors(n, seed) {
    const r = PW.rng((seed * 7 + 13) >>> 0);
    if (r() < 0.55) {
      const pal = PALETTES[Math.floor(r() * PALETTES.length)][1].slice();
      for (let i = pal.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pal[i], pal[j]] = [pal[j], pal[i]]; }
      return Array.from({ length: n }, (_, i) => pal[i % pal.length]);
    }
    const base = r() * 360, spread = [30, 45, 120, 150, 180][Math.floor(r() * 5)], out = [];
    for (let i = 0; i < n; i++) {
      const hue = base + (i % 3) * spread * (i % 2 ? 1 : -1) * 0.5 + (r() - 0.5) * 24;
      const c = PW.hslToRgb(hue, 0.55 + r() * 0.35, 0.42 + r() * 0.36);
      out.push(PW.rgbToHex(c.r, c.g, c.b));
    }
    return out;
  }

  /* ---------- rendering ---------- */
  /** Render at scale s (1 = full size). Pure: the same options always give the same pixels. */
  function render(o, s) {
    s = s || 1;
    const { w, h: hh } = dims(o), W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(hh * s));
    // The blend is smooth, so it is computed on a grid of up to 640 px and scaled up.
    const g = Math.min(1, 640 / Math.max(W, H)), GW = Math.max(2, Math.round(W * g)), GH = Math.max(2, Math.round(H * g));
    const grid = PW.createCanvas(GW, GH), gx = PW.ctx2d(grid, true), id = gx.createImageData(GW, GH), d = id.data;
    const pts = o.points, n = pts.length, rgbMode = o.blend === 'rgb';
    const cols = pts.map((p) => (rgbMode ? (({ r, g: gg, b }) => [r, gg, b])(PW.hexToRgb(p.c)) : toOklab(p.c)));
    const amt = (o.flow / 100) * 0.14, fp = flowParams(o.seed), wts = new Float64Array(n), tmp = [0, 0, 0], aspect = w / hh;
    for (let y = 0; y < GH; y++) {
      const v = (y + 0.5) / GH;
      for (let x = 0; x < GW; x++) {
        const u = (x + 0.5) / GW, [uu, vv] = warp(u, v, amt, fp);
        weightsAt(pts, uu, vv, o.softness, aspect, wts);
        let a0 = 0, a1 = 0, a2 = 0;
        for (let i = 0; i < n; i++) { const c = cols[i], k = wts[i]; a0 += c[0] * k; a1 += c[1] * k; a2 += c[2] * k; }
        const j = (y * GW + x) * 4;
        if (rgbMode) { d[j] = a0; d[j + 1] = a1; d[j + 2] = a2; } else { fromOklab(a0, a1, a2, tmp); d[j] = tmp[0]; d[j + 1] = tmp[1]; d[j + 2] = tmp[2]; }
        d[j + 3] = 255;
      }
    }
    gx.putImageData(id, 0, 0);
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c, true);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(grid, 0, 0, W, H);
    if (o.grain > 0) addGrain(c, o.grain, o.grainSize || 1, o.seed, s);
    return c;
  }
  /** Mono film grain from a coordinate hash (so preview and export share the same pattern). */
  function addGrain(c, amount, size, seed, s) {
    const x = PW.ctx2d(c, true), id = x.getImageData(0, 0, c.width, c.height), d = id.data, W = c.width, amp = (amount / 100) * 70, k = 1 / (s * size);
    for (let y = 0; y < c.height; y++) {
      const gy = Math.floor(y * k);
      for (let xx = 0; xx < W; xx++) {
        const n = (hash2(Math.floor(xx * k), gy, seed) + hash2(Math.floor(xx * k) + 7919, gy, seed) - 1) * amp, j = (y * W + xx) * 4;
        d[j] += n; d[j + 1] += n; d[j + 2] += n;
      }
    }
    x.putImageData(id, 0, 0);
  }

  /** CSS approximation: an averaged base colour with one radial gradient per point. */
  function css(o) {
    const avg = [0, 0, 0];
    o.points.forEach((p) => { const { r, g, b } = PW.hexToRgb(p.c); avg[0] += r; avg[1] += g; avg[2] += b; });
    const base = PW.rgbToHex(avg[0] / o.points.length, avg[1] / o.points.length, avg[2] / o.points.length);
    const reach = Math.round(38 + (o.softness / 100) * 34);
    const layers = o.points.map((p) => 'radial-gradient(at ' + Math.round(p.x * 100) + '% ' + Math.round(p.y * 100) + '%, ' + p.c + ' 0px, transparent ' + reach + '%)');
    return { backgroundColor: base, backgroundImage: layers,
      text: 'background-color: ' + base + ';\nbackground-image:\n  ' + layers.join(',\n  ') + ';' };
  }

  /** Show a render on the stage. Same-size updates repaint the shown canvas in place, so the
   * overlay (and a handle being dragged) stays in the page. Quick renders are drawn scaled up. */
  function present(stage, out, W, H) {
    const cur = stage.current();
    if (cur && cur.width === W && cur.height === H) {
      const x = PW.ctx2d(cur); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.clearRect(0, 0, W, H); x.drawImage(out, 0, 0, W, H); return;
    }
    if (out.width !== W || out.height !== H) out = PW.cloneCanvas(out, W, H);
    stage.show(out);
  }

  PW.addStyle('mesh-gradient-generator', `
    .mg-handle { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; border: 3px solid #fff;
      box-shadow: 0 0 0 1px rgba(0,0,0,.25), 0 4px 14px rgba(0,0,0,.3); cursor: grab; touch-action: none; transition: transform .15s var(--spring); }
    .mg-handle:hover, .mg-handle.on { transform: scale(1.18); }
    .mg-handle.drag { cursor: grabbing; transform: scale(1.28); transition: none; }
    .mg-handle span { position: absolute; top: 100%; left: 50%; transform: translate(-50%, 4px); font: 600 11px/1 var(--mono); color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.6); pointer-events: none; }
    .mg-overlay-hint { position: absolute; left: 10px; bottom: 10px; font-size: 12px; color: #fff; background: rgba(0,0,0,.35); padding: 4px 8px; border-radius: 999px; pointer-events: none; }
    .mg-points { display: grid; gap: 6px; }
    .mg-pt { display: grid; grid-template-columns: 20px 34px 1fr auto; align-items: center; gap: 8px; padding: 4px 6px; border-radius: var(--r-sm); border: 1px solid transparent; }
    .mg-pt.on { border-color: var(--line-2); background: var(--surface-2); }
    .mg-pt .n { font: 600 12px var(--mono); color: var(--muted); text-align: center; }
    .mg-pt input[type=color] { width: 34px; height: 28px; border: 0; padding: 0; background: none; cursor: pointer; }
    .gx-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
    .gx-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .gx-btns .btn { justify-content: center; }
    .gx-css { margin-top: 16px; }
    .gx-css-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .gx-css-head h3 { margin: 0; }
  `);

  PW.define('mesh-gradient-generator', {
    render, css, colorAt, weightsAt, hitTest, movePoint, addPoint, removePoint, seededPositions, seededColors, powerOf, DEFAULTS, PALETTES,
    mount(root) {
      const saved = PW.store.get('opts:mesh-gradient-generator', {});
      const state = Object.assign(clone(DEFAULTS), saved);
      if (!Array.isArray(state.points) || state.points.length < MIN_PTS) state.points = clone(DEFAULTS.points);
      const ex = Object.assign({ format: 'png', quality: 92 }, PW.store.get('export:mesh-gradient-generator', {}));
      let bar, panel, cssBox, sel = 0, handles = [];
      const save = PW.debounce(() => { PW.store.set('opts:mesh-gradient-generator', state); PW.store.set('export:mesh-gradient-generator', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'mesh-gradient-' + dims(state).w + 'x' + dims(state).h;
      const api = { load: async () => {}, state };

      PW.shell(root, {
        start: true,
        onReady(sh) {
          const stage = sh.stage;
          let quick = false;
          const paint = () => {
            const { w, h: hh } = dims(state), s = Math.min(1, 1400 / Math.max(w, hh));
            present(stage, render(state, quick ? Math.min(s, 720 / Math.max(w, hh)) : s), Math.round(w * s), Math.round(hh * s));
            stage.caption(w + ' × ' + hh + ' · ' + state.points.length + ' points' + (s < 1 ? ' · preview at ' + Math.round(s * 100) + '%' : ''));
            placeHandles();
            if (cssBox) cssBox.value = css(state).text;
          };
          const draw = PW.rafThrottle(paint);
          const settle = PW.debounce(() => { quick = false; draw(); if (bar) bar.estimate(); }, 160);
          const changed = (fast) => { save(); quick = !!fast; draw(); settle(); };
          api.draw = paint;

          // Drag handles over the preview
          const overlay = stage.overlay;
          const hint = h('div', { class: 'mg-overlay-hint' }, 'Drag the dots. Double-click to add one.');
          function placeHandles() {
            if (handles.length !== state.points.length) buildHandles();
            handles.forEach((el, i) => {
              const p = state.points[i]; el.style.left = p.x * 100 + '%'; el.style.top = p.y * 100 + '%'; el.style.background = p.c;
              el.classList.toggle('on', i === sel);
            });
          }
          function buildHandles() {
            handles.forEach((el) => el.remove()); handles = [];
            state.points.forEach((p, i) => {
              const el = h('div', { class: 'mg-handle', title: 'Point ' + (i + 1) + '. Drag to move.', role: 'slider', tabindex: '0', 'aria-label': 'Colour point ' + (i + 1) }, h('span', null, String(i + 1)));
              el.addEventListener('pointerdown', (e) => {
                e.preventDefault(); e.stopPropagation(); sel = i; panel.refresh();
                el.setPointerCapture(e.pointerId); el.classList.add('drag');
                const move = (ev) => { const r = stage.inner.getBoundingClientRect(); if (!r.width) return; movePoint(state.points, i, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); changed(true); };
                const up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); changed(); };
                el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
              });
              el.addEventListener('keydown', (e) => {
                const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                if (k) { e.preventDefault(); const st = e.shiftKey ? 0.05 : 0.01; movePoint(state.points, i, state.points[i].x + k[0] * st, state.points[i].y + k[1] * st); sel = i; changed(); }
                if ((e.key === 'Delete' || e.key === 'Backspace') && removePoint(state.points, i)) { sel = 0; panel.refresh(); changed(); }
              });
              overlay.appendChild(el); handles.push(el);
            });
            if (!hint.parentNode) overlay.appendChild(hint);
          }
          stage.inner.addEventListener('dblclick', (e) => {
            if (e.target.closest && e.target.closest('.mg-handle')) return;
            const r = stage.inner.getBoundingClientRect(); if (!r.width) return;
            const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
            const i = addPoint(state.points, u, v, PW.rgbToHex(...colorAt(state, u, v).map((c) => PW.clamp(c + 40, 0, 255))));
            if (i < 0) { PW.toast('Eight points is the most.', 'error'); return; }
            sel = i; panel.refresh(); changed();
          });

          // Seed, shuffles
          const newSeed = () => Math.floor(Math.random() * 1000000);
          const shuffleAll = (seed) => {
            state.seed = seed; const pos = seededPositions(state.points.length, seed), cols = seededColors(state.points.length, seed);
            state.points = pos.map((p, i) => ({ x: p.x, y: p.y, c: cols[i] })); state.palette = '';
          };
          const seedCtl = { type: 'custom', render: (s, set) => {
            const inp = h('input', { type: 'number', class: 'input mono', min: 0, max: 999999, step: 1, value: s.seed, 'aria-label': 'Seed' });
            inp.addEventListener('change', () => { const v = parseInt(inp.value, 10); if (!isNaN(v)) { shuffleAll(Math.abs(v) % 1000000); set('seed', state.seed); } });
            const btn = h('button', { type: 'button', class: 'btn btn-primary btn-sm', title: 'New seed, new layout and colours' }, PW.icon('shuffle', 15), 'Shuffle');
            btn.addEventListener('click', () => { shuffleAll(newSeed()); set('seed', state.seed); });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Seed'), h('span', { class: 'field-value' }, 'Same seed, same result')), h('div', { class: 'gx-seed' }, inp, btn),
              h('div', { class: 'gx-btns', style: { marginTop: '8px' } },
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => { state.seed = newSeed(); seededPositions(state.points.length, state.seed).forEach((p, i) => { state.points[i].x = p.x; state.points[i].y = p.y; }); set('seed', state.seed); } }, PW.icon('move', 15), 'Move points'),
                h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => { const c = seededColors(state.points.length, newSeed()); state.points.forEach((p, i) => { p.c = c[i]; }); state.palette = ''; set('points', state.points); } }, PW.icon('palette', 15), 'New colours')));
            el._inp = inp; return el;
          }, sync: (el, s) => { if (document.activeElement !== el._inp) el._inp.value = s.seed; } };

          const pointsCtl = { type: 'custom', render: (s, set) => {
            const list = h('div', { class: 'mg-points' });
            const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Colour points'), h('span', { class: 'field-value' }, MIN_PTS + ' to ' + MAX_PTS)), list,
              h('button', { type: 'button', class: 'btn btn-soft btn-sm btn-block', style: { marginTop: '8px' }, onClick: () => {
                const p = seededPositions(state.points.length + 1, state.seed + state.points.length)[state.points.length];
                const c = seededColors(MAX_PTS, state.seed + 99)[state.points.length];
                const i = addPoint(state.points, p.x, p.y, c); if (i < 0) { PW.toast('Eight points is the most.', 'error'); return; }
                sel = i; set('points', state.points);
              } }, PW.icon('plus', 15), 'Add point'));
            el._list = list; el._sig = ''; return el;
          }, sync: (el, s) => {
            const sig = s.points.map((p) => p.c).join() + '|' + sel;
            if (sig === el._sig) return; el._sig = sig;
            PW.clear(el._list);
            s.points.forEach((p, i) => {
              const col = h('input', { type: 'color', value: p.c.slice(0, 7), 'aria-label': 'Colour of point ' + (i + 1) });
              const txt = h('input', { type: 'text', class: 'input mono', value: p.c, maxlength: 7, spellcheck: false });
              col.addEventListener('input', () => { p.c = col.value; txt.value = col.value; sel = i; state.palette = ''; changed(true); placeHandles(); });
              col.addEventListener('change', () => { panel.refresh(); changed(); });
              txt.addEventListener('change', () => { const v = txt.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) { p.c = v[0] === '#' ? v : '#' + v; col.value = p.c; panel.refresh(); changed(); } });
              const del = h('button', { type: 'button', class: 'icon-btn', title: 'Remove point', disabled: s.points.length <= MIN_PTS, onClick: () => { if (removePoint(state.points, i)) { sel = Math.min(sel, state.points.length - 1); panel.refresh(); changed(); } } }, PW.icon('trash-2', 15));
              const row = h('div', { class: 'mg-pt' + (i === sel ? ' on' : '') }, h('span', { class: 'n' }, String(i + 1)), col, txt, del);
              row.addEventListener('pointerdown', () => { if (sel !== i) { sel = i; placeHandles(); el._list.querySelectorAll('.mg-pt').forEach((r, k) => r.classList.toggle('on', k === i)); } });
              el._list.appendChild(row);
            });
          } };

          panel = PW.ui.panel([
            seedCtl,
            { type: 'chips', key: 'palette', label: 'Palettes', grid: true, options: PALETTES.map(([n, c]) => ({ label: n, value: n, thumb: 'linear-gradient(120deg,' + c.slice(0, 5).join(',') + ')' })),
              apply: (opt, s) => { const pal = PALETTES.find((p) => p[0] === opt.value)[1]; s.points.forEach((p, i) => { p.c = pal[i % pal.length]; }); s.palette = opt.value; } },
            pointsCtl,
            { type: 'section', label: 'Blend' },
            { type: 'slider', key: 'softness', label: 'Softness', min: 0, max: 100, unit: '%', reset: 55, hint: 'Low keeps each colour in its own area. High melts them together.' },
            { type: 'slider', key: 'flow', label: 'Flow', min: 0, max: 100, unit: '%', reset: 25, hint: 'Bends the blend into waves. Follows the seed.' },
            { type: 'seg', key: 'blend', label: 'Mix colours in', options: [['oklab', 'OKLab (vivid)'], ['rgb', 'RGB (classic)']] },
            { type: 'slider', key: 'grain', label: 'Grain', min: 0, max: 100, unit: '%', reset: 12 },
            { type: 'seg', key: 'grainSize', label: 'Grain size', options: [[1, 'Fine'], [2, 'Medium'], [3, 'Coarse']], when: (s) => s.grain > 0 },
            { type: 'section', label: 'Size' },
            { type: 'chips', key: '__size', label: 'Presets', options: SIZES.map(([l, w, hh]) => ({ label: l, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'row', items: [
              { type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' },
              { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' },
            ] },
            { type: 'button', label: 'Swap width and height', icon: 'arrow-left-right', onClick: (s, emit) => { const t = s.w; s.w = s.h; s.h = t; emit('w'); } },
          ], state, (k) => { if (k === 'w' || k === 'h') state.__size = (SIZES.find((p) => p[1] === state.w && p[2] === state.h) || [''])[0]; changed(k === 'softness' || k === 'flow' || k === 'grain'); });
          sh.panelBody.appendChild(panel);

          cssBox = h('textarea', { class: 'code', rows: 8, readonly: true, spellcheck: false, 'aria-label': 'CSS' });
          sh.main.appendChild(h('div', { class: 'out-card gx-css' },
            h('div', { class: 'gx-css-head' }, h('h3', null, 'CSS version'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(cssBox.value) }, PW.icon('copy', 15), 'Copy CSS')),
            cssBox, h('p', { class: 'tiny', style: { color: 'var(--muted)', margin: '8px 0 0' } }, 'Stacked radial gradients that come close to the image. Flow and grain only exist in the image.')));

          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], getCanvas: async () => render(state, 1), filename: name, onChange: save });
          sh.footer.appendChild(bar);
          paint();
        },
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        const o = Object.assign(clone(DEFAULTS), { w: 300, h: 200, seed: 77, grain: 20 });
        const a = render(o, 1), b = render(o, 1), c = render(Object.assign(clone(o), { seed: 78 }), 1);
        const d = PW.getData(a).data;
        // Pixel at a point's position should be close to that point's colour (no grain, crisp blend).
        const crisp = Object.assign(clone(o), { grain: 0, flow: 0, softness: 0 });
        const cr = render(crisp, 1), cd = PW.getData(cr).data;
        const near = crisp.points.every((p) => {
          const x = Math.min(299, Math.round(p.x * 300)), y = Math.min(199, Math.round(p.y * 200)), j = (y * 300 + x) * 4, { r, g, b: bb } = PW.hexToRgb(p.c);
          return Math.abs(cd[j] - r) + Math.abs(cd[j + 1] - g) + Math.abs(cd[j + 2] - bb) < 40;
        });
        // Point maths
        const pts = clone(DEFAULTS.points);
        const hit = hitTest(pts, pts[2].x + 0.01, pts[2].y, 0.03, 1), miss = hitTest(pts, 0.5, 0.05, 0.03, 1);
        movePoint(pts, 0, 1.4, -0.2);
        const added = [addPoint(pts, 0.3, 0.3, '#000000'), addPoint(pts, 0.4, 0.4), addPoint(pts, 0.5, 0.5), addPoint(pts, 0.6, 0.6)];
        let removed = 0; while (removePoint(pts, 0)) removed++;
        const wts = weightsAt(DEFAULTS.points, 0.3, 0.7, 50, 1.5, new Float64Array(5));
        const pos1 = seededPositions(6, 5), pos2 = seededPositions(6, 5), pos3 = seededPositions(6, 6);
        // CSS approximation
        const cs = css(o), el = t.document.createElement('div');
        el.style.cssText = cs.text.replace(/\n\s*/g, ' ');
        const parsed = cs.backgroundImage.every((l) => /^radial-gradient\(at \d+% \d+%, #[0-9a-f]{6} 0px, transparent \d+%\)$/i.test(l));
        // Export through the UI
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); Object.assign(api.state, { w: 640, h: 400 }); await t.sleep(300);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(600);
        const dl = t.downloads.slice(before).pop(), img = dl ? await PW.loadImageElement(dl.blob) : null;
        const handles = host.querySelectorAll('.mg-handle').length; host.remove();
        return [
          { name: 'output is exactly the chosen size', ok: a.width === 300 && a.height === 200 && d[3] === 255 },
          { name: 'same seed gives identical pixels', ok: t.diff(a, b) === 0 },
          { name: 'a new seed gives different pixels', ok: t.diff(a, c) > 0.002, info: t.diff(a, c).toFixed(4) },
          { name: 'each point shows its own colour', ok: near },
          { name: 'hit test finds the right point and misses empty space', ok: hit === 2 && miss === -1, info: hit + ' ' + miss },
          { name: 'moving clamps to the image, 3 to 8 points enforced', ok: pts.length === 3 && added.join() === '5,6,7,-1' && removed === 5, info: pts.length + ' ' + added.join() + ' ' + removed },
          { name: 'moved point is clamped', ok: (() => { const q = clone(DEFAULTS.points); movePoint(q, 0, 1.4, -0.2); return q[0].x === 1 && q[0].y === 0; })() },
          { name: 'blend weights add up to 1', ok: Math.abs(wts.reduce((x, y) => x + y, 0) - 1) < 1e-9 },
          { name: 'seeded positions repeat for the same seed', ok: JSON.stringify(pos1) === JSON.stringify(pos2) && JSON.stringify(pos1) !== JSON.stringify(pos3) },
          { name: 'CSS has background-color and one radial gradient per point', ok: parsed && cs.backgroundImage.length === o.points.length && /^background-color: #[0-9a-f]{6};/.test(cs.text) && !!el.style.backgroundColor, info: el.style.backgroundColor },
          { name: 'download is the chosen size', ok: !!img && img.width === 640 && img.height === 400, info: dl ? dl.name : 'none' },
          { name: 'a drag handle per point', ok: handles === DEFAULTS.points.length, info: String(handles) },
        ];
      })();
    },
  });
})(window.PW);
