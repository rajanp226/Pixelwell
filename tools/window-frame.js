/* Browser & Window Frame: wrap a screenshot in a macOS, Windows 11, Chrome-like, Safari-like or minimal window.
 * This file also carries a small drawing kit (backgrounds, shadows, projective tilt, window chrome) that
 * device-mockup and screenshot-studio reuse via PW.tools['window-frame'].lib. */
(function (PW) {
  'use strict';
  const lib = {};
  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Instrument Sans", Helvetica, Arial, sans-serif';

  /* ------------------------------------------------------------------ *
   * Colour helpers
   * ------------------------------------------------------------------ */
  lib.rgba = function (hex, a) { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; };
  lib.mix = function (a, b, t) {
    const x = PW.hexToRgb(a), y = PW.hexToRgb(b);
    return PW.rgbToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
  };
  lib.shade = (hex, amt) => (amt >= 0 ? lib.mix(hex, '#ffffff', amt) : lib.mix(hex, '#000000', -amt));
  lib.isDark = (hex) => { const c = PW.hexToRgb(hex); return PW.luma(c.r, c.g, c.b) < 128; };

  /* ------------------------------------------------------------------ *
   * Backgrounds
   * ------------------------------------------------------------------ */
  /** CSS-style angle (0 = to top, 90 = to right) to a canvas linear gradient covering w x h. */
  lib.linear = function (ctx, w, h, angle, stops) {
    const a = (angle * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
    const L = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);
    const g = ctx.createLinearGradient(w / 2 - dx * L, h / 2 - dy * L, w / 2 + dx * L, h / 2 + dy * L);
    stops.forEach((s, i) => { if (Array.isArray(s)) g.addColorStop(s[0], s[1]); else g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), s); });
    return g;
  };
  lib.cssGradient = (angle, stops) => 'linear-gradient(' + angle + 'deg, ' + stops.map((s, i) => (Array.isArray(s) ? s[1] + ' ' + Math.round(s[0] * 100) + '%' : s + ' ' + Math.round((i / Math.max(1, stops.length - 1)) * 100) + '%')).join(', ') + ')';

  /** Gradient presets shared by the frame tools. */
  lib.GRADIENTS = [
    { id: 'peach', label: 'Peach', angle: 135, stops: ['#ffd3a5', '#fd6585'] },
    { id: 'ocean', label: 'Ocean', angle: 135, stops: ['#5ee7df', '#3a7bd5'] },
    { id: 'violet', label: 'Violet', angle: 135, stops: ['#a18cd1', '#5b5bd6'] },
    { id: 'sunset', label: 'Sunset', angle: 120, stops: ['#ff9a5a', '#ff5e62', '#7b2ff7'] },
    { id: 'mint', label: 'Mint', angle: 135, stops: ['#d4fc79', '#43c6ac'] },
    { id: 'candy', label: 'Candy', angle: 135, stops: ['#fbc2eb', '#a6c1ee'] },
    { id: 'dusk', label: 'Dusk', angle: 160, stops: ['#2b2d5c', '#7a5a8c', '#e7a58a'] },
    { id: 'forest', label: 'Forest', angle: 135, stops: ['#2f5d54', '#9bb3a2'] },
    { id: 'citrus', label: 'Citrus', angle: 135, stops: ['#f6d365', '#fda085'] },
    { id: 'night', label: 'Night', angle: 135, stops: ['#0f2027', '#203a43', '#2c5364'] },
    { id: 'blush', label: 'Blush', angle: 135, stops: ['#ffecd2', '#fcb69f'] },
    { id: 'aurora', label: 'Aurora', angle: 120, stops: ['#00c9a7', '#845ec2'] },
    { id: 'steel', label: 'Steel', angle: 135, stops: ['#e0e5ec', '#9aa5b8'] },
    { id: 'ember', label: 'Ember', angle: 135, stops: ['#f83600', '#f9d423'] },
    { id: 'lagoon', label: 'Lagoon', angle: 135, stops: ['#43e97b', '#38f9d7'] },
    { id: 'ink', label: 'Ink', angle: 135, stops: ['#232526', '#414345'] },
  ];
  lib.MESHES = [
    { id: 'm-pastel', label: 'Pastel', base: '#f6eefe', colors: ['#ffc8dd', '#bde0fe', '#cdb4db', '#a2d2ff', '#ffafcc'] },
    { id: 'm-sunrise', label: 'Sunrise', base: '#ffe5c2', colors: ['#ff8fab', '#ffb347', '#ffd166', '#f78c6b', '#ffcad4'] },
    { id: 'm-lagoon', label: 'Lagoon', base: '#d8f3f0', colors: ['#48cae4', '#90e0ef', '#06d6a0', '#a9def9', '#00b4d8'] },
    { id: 'm-grape', label: 'Grape', base: '#2a1747', colors: ['#7b2ff7', '#f107a3', '#4361ee', '#b5179e', '#3a0ca3'] },
    { id: 'm-forest', label: 'Moss', base: '#e3ecd9', colors: ['#95d5b2', '#52b788', '#d8f3dc', '#b7e4c7', '#74c69d'] },
    { id: 'm-ember', label: 'Ember', base: '#2b0f0e', colors: ['#f94144', '#f3722c', '#f8961e', '#9d0208', '#ffba08'] },
    { id: 'm-mono', label: 'Fog', base: '#eceff3', colors: ['#cfd8e3', '#ffffff', '#b8c4d4', '#e4e9f0', '#a9b6c8'] },
    { id: 'm-midnight', label: 'Midnight', base: '#0b1026', colors: ['#3a86ff', '#8338ec', '#06d6a0', '#1b263b', '#4cc9f0'] },
  ];

  /**
   * Paint a background. bg = { type: 'solid'|'gradient'|'mesh'|'image'|'transparent',
   *   color, angle, stops, mesh: {base, colors}, seed, image (canvas), blur (px), dim (0..1) }
   */
  lib.paintBg = function (ctx, w, h, bg) {
    if (!bg || bg.type === 'transparent') return;
    if (bg.type === 'solid') { ctx.fillStyle = bg.color || '#ffffff'; ctx.fillRect(0, 0, w, h); return; }
    if (bg.type === 'gradient') { ctx.fillStyle = lib.linear(ctx, w, h, bg.angle || 0, bg.stops || ['#fff', '#000']); ctx.fillRect(0, 0, w, h); return; }
    if (bg.type === 'mesh') {
      const m = bg.mesh || lib.MESHES[0], rnd = PW.rng((bg.seed || 1) * 7919 + 13);
      ctx.fillStyle = m.base; ctx.fillRect(0, 0, w, h);
      const big = Math.max(w, h);
      m.colors.forEach((c) => {
        const x = rnd() * w, y = rnd() * h, r = big * (0.35 + rnd() * 0.4);
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.7 + rnd() * 0.6);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, lib.rgba(c, 0.95)); g.addColorStop(0.45, lib.rgba(c, 0.55)); g.addColorStop(1, lib.rgba(c, 0));
        ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
      });
      return;
    }
    if (bg.type === 'image' && bg.image) {
      const img = bg.image, iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih);
      const blur = Math.max(0, bg.blur || 0);
      if (blur >= 1) {
        // Blur a quarter-size copy (cheap) and scale it up; upscaling smooths further.
        const q = 4, sw = Math.max(2, Math.round(w / q)), sh = Math.max(2, Math.round(h / q));
        const small = PW.createCanvas(sw, sh), sx = PW.ctx2d(small);
        sx.imageSmoothingQuality = 'high';
        sx.drawImage(img, (sw - iw * s / q) / 2, (sh - ih * s / q) / 2, iw * s / q, ih * s / q);
        const pad = Math.ceil(blur / q * 2);
        const ext = PW.createCanvas(sw + pad * 2, sh + pad * 2), ex = PW.ctx2d(ext);
        ex.drawImage(small, pad, pad); // edge-extend so the blur does not darken the borders
        ex.drawImage(small, 0, 0, 1, sh, 0, pad, pad, sh); ex.drawImage(small, sw - 1, 0, 1, sh, pad + sw, pad, pad, sh);
        ex.drawImage(ext, 0, pad, ext.width, 1, 0, 0, ext.width, pad); ex.drawImage(ext, 0, pad + sh - 1, ext.width, 1, 0, pad + sh, ext.width, pad);
        const bl = PW.putData(PW.px.blur(PW.getData(ext), blur / q));
        ctx.save(); ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bl, pad, pad, sw, sh, 0, 0, w, h); ctx.restore();
      } else {
        ctx.save(); ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s); ctx.restore();
      }
      if (bg.dim) { ctx.fillStyle = 'rgba(0,0,0,' + bg.dim + ')'; ctx.fillRect(0, 0, w, h); }
      return;
    }
    ctx.fillStyle = bg.color || '#ffffff'; ctx.fillRect(0, 0, w, h);
  };

  /* ------------------------------------------------------------------ *
   * Shadows: draw a canvas with layered shadows. sh = { blur, y, alpha, spread? } in px.
   * ------------------------------------------------------------------ */
  lib.SHADOWS = {
    none: [],
    subtle: [{ blur: 12, y: 4, a: 0.12 }, { blur: 2, y: 1, a: 0.08 }],
    soft: [{ blur: 40, y: 18, a: 0.22 }, { blur: 8, y: 3, a: 0.08 }],
    medium: [{ blur: 60, y: 28, a: 0.32 }, { blur: 14, y: 6, a: 0.12 }],
    deep: [{ blur: 100, y: 50, a: 0.45 }, { blur: 24, y: 10, a: 0.16 }],
    float: [{ blur: 80, y: 70, a: 0.3 }, { blur: 30, y: 20, a: 0.1 }],
    hard: [{ blur: 0, y: 14, x: 14, a: 0.85 }],
  };
  lib.drawWithShadow = function (ctx, el, x, y, layers, k, strength, color) {
    const s = strength == null ? 1 : strength;
    const col = PW.hexToRgb(color || '#000000');
    (layers || []).forEach((L) => {
      if (s <= 0) return;
      ctx.save();
      ctx.shadowColor = 'rgba(' + col.r + ',' + col.g + ',' + col.b + ',' + Math.min(1, L.a * s) + ')';
      ctx.shadowBlur = L.blur * k; ctx.shadowOffsetX = (L.x || 0) * k; ctx.shadowOffsetY = L.y * k;
      // Draw far off-canvas and offset the shadow back, so only the shadow lands (the element is drawn once below).
      const far = Math.ceil(x + el.width + (L.blur + Math.abs(L.x || 0)) * k * 3 + 16);
      ctx.shadowOffsetX += far;
      ctx.drawImage(el, x - far, y);
      ctx.restore();
    });
    ctx.drawImage(el, x, y);
  };
  /** How far a shadow reaches outside the element (for automatic margins). */
  lib.shadowReach = function (layers, k, strength) {
    let r = 0; (layers || []).forEach((L) => { r = Math.max(r, (L.blur + Math.abs(L.y) + Math.abs(L.x || 0)) * k); });
    return strength > 0 ? r : 0;
  };

  /* ------------------------------------------------------------------ *
   * Projective tilt
   * ------------------------------------------------------------------ */
  function sq2quad(p) {
    const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    let g = 0, hh = 0;
    if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1; g = (sx * dy2 - dx2 * sy) / den; hh = (dx1 * sy - sx * dy1) / den; }
    return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh, 1];
  }
  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  lib.applyH = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w }; };
  /** Corners of a w x h card rotated by rx (tilt back) and ry (turn) degrees, with perspective, in 2D. */
  lib.tiltCorners = function (w, h, rx, ry, persp) {
    const ax = (-rx * Math.PI) / 180, ay = (ry * Math.PI) / 180, f = (persp || 2.4) * Math.max(w, h);
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => {
      // rotate about Y, then X
      let x1 = x * Math.cos(ay), z1 = -x * Math.sin(ay);
      const y2 = y * Math.cos(ax) - z1 * Math.sin(ax), z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
      const s = f / (f + z2);
      return [x1 * s, y2 * s];
    });
  };
  /**
   * Warp a canvas by a 3D rotation. Returns { canvas, H, Hinv } where H maps source pixels to output pixels.
   * Inverse mapping with premultiplied bilinear sampling and anti-aliased edges.
   */
  lib.warp = function (src, rx, ry, persp) {
    const W = src.width, Hh = src.height;
    const pts = lib.tiltCorners(W, Hh, rx, ry, persp);
    const minX = Math.min(...pts.map((p) => p[0])), minY = Math.min(...pts.map((p) => p[1]));
    const maxX = Math.max(...pts.map((p) => p[0])), maxY = Math.max(...pts.map((p) => p[1]));
    const ow = Math.ceil(maxX - minX) + 2, oh = Math.ceil(maxY - minY) + 2;
    const q = pts.map(([x, y]) => [x - minX + 1, y - minY + 1]);
    const Hu = sq2quad(q); // unit square -> out
    const S = [1 / W, 0, 0, 0, 1 / Hh, 0, 0, 0, 1]; // src px -> unit
    const H = mul3(Hu, S), Hinv = inv3(Hu);
    const out = PW.createCanvas(ow, oh), od = PW.newImageData(ow, oh), o = od.data;
    const sd = PW.getData(src).data;
    // Bounding scan per row using the quad edges is overkill; test every pixel of the box.
    for (let y = 0; y < oh; y++) {
      const py = y + 0.5;
      for (let x = 0; x < ow; x++) {
        const px = x + 0.5;
        const wq = Hinv[6] * px + Hinv[7] * py + Hinv[8];
        const u = (Hinv[0] * px + Hinv[1] * py + Hinv[2]) / wq, v = (Hinv[3] * px + Hinv[4] * py + Hinv[5]) / wq;
        const fx = u * W, fy = v * Hh;
        const edge = Math.min(fx, W - fx, fy, Hh - fy);
        if (edge <= -0.5) continue;
        const cov = edge >= 0.5 ? 1 : edge + 0.5;
        let sx = fx - 0.5, sy = fy - 0.5;
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx; sy = sy < 0 ? 0 : sy > Hh - 1 ? Hh - 1 : sy;
        const x0 = sx | 0, y0 = sy | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(Hh - 1, y0 + 1), tx = sx - x0, ty = sy - y0;
        const i00 = (y0 * W + x0) * 4, i10 = (y0 * W + x1) * 4, i01 = (y1 * W + x0) * 4, i11 = (y1 * W + x1) * 4;
        const w00 = (1 - tx) * (1 - ty) * sd[i00 + 3], w10 = tx * (1 - ty) * sd[i10 + 3], w01 = (1 - tx) * ty * sd[i01 + 3], w11 = tx * ty * sd[i11 + 3];
        const a = w00 + w10 + w01 + w11;
        if (a <= 0) continue;
        const oi = (y * ow + x) * 4;
        o[oi] = (sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11) / a;
        o[oi + 1] = (sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11) / a;
        o[oi + 2] = (sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11) / a;
        o[oi + 3] = a * cov;
      }
    }
    PW.ctx2d(out).putImageData(od, 0, 0);
    return { canvas: out, H, Hinv: inv3(H) };
  };
  function mul3(a, b) {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  }
  lib.mul3 = mul3; lib.inv3 = inv3;

  /* ------------------------------------------------------------------ *
   * Window chrome
   * ------------------------------------------------------------------ */
  function ellipsize(ctx, text, max) {
    text = String(text || '');
    if (ctx.measureText(text).width <= max) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ctx.measureText(text.slice(0, m) + '…').width <= max) lo = m; else hi = m - 1; }
    return lo ? text.slice(0, lo) + '…' : '';
  }
  lib.ellipsize = ellipsize;
  function lights(ctx, x, y, u, dim) {
    [['#ff5f57', '#e0443e'], ['#febc2e', '#dea123'], ['#28c840', '#1aab29']].forEach(([f, s], i) => {
      ctx.beginPath(); ctx.arc(x + i * 20 * u, y, 6 * u, 0, Math.PI * 2);
      ctx.fillStyle = dim ? '#c9c9cc' : f; ctx.fill();
      ctx.lineWidth = Math.max(0.5, 0.6 * u); ctx.strokeStyle = dim ? '#b5b5b8' : s; ctx.stroke();
    });
  }
  function winButtons(ctx, right, top, hgt, u, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, u); ctx.lineCap = 'butt';
    const cy = top + hgt / 2, s = 5 * u;
    const xs = [right - 46 * u * 2.5, right - 46 * u * 1.5, right - 46 * u * 0.5];
    ctx.beginPath(); ctx.moveTo(xs[0] - s, cy + 0.5); ctx.lineTo(xs[0] + s, cy + 0.5); ctx.stroke();
    PW.roundRect(ctx, xs[1] - s, cy - s, s * 2, s * 2, 1.5 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(xs[2] - s, cy - s); ctx.lineTo(xs[2] + s, cy + s); ctx.moveTo(xs[2] + s, cy - s); ctx.lineTo(xs[2] - s, cy + s); ctx.stroke();
    ctx.restore();
  }
  function text(ctx, str, x, y, size, color, weight, align, max) {
    ctx.save(); ctx.font = (weight || 400) + ' ' + size + 'px ' + SANS; ctx.fillStyle = color;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(max ? ellipsize(ctx, str, max) : str, x, y); ctx.restore();
  }
  function lock(ctx, x, y, u, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.2 * u;
    PW.roundRect(ctx, x - 4 * u, y - 1 * u, 8 * u, 6.5 * u, 1.2 * u); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 1.5 * u, 2.6 * u, Math.PI, 0); ctx.stroke(); ctx.restore();
  }
  function chevron(ctx, x, y, u, color, dir) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.6 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x + 3 * u * dir, y - 6 * u); ctx.lineTo(x - 3 * u * dir, y); ctx.lineTo(x + 3 * u * dir, y + 6 * u); ctx.stroke(); ctx.restore();
  }
  function arrowIcon(ctx, x, y, u, color, dir) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1.6 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x + 6 * u * dir, y); ctx.lineTo(x - 6 * u * dir, y); ctx.moveTo(x - 1 * u * dir, y - 5 * u); ctx.lineTo(x - 6 * u * dir, y); ctx.lineTo(x - 1 * u * dir, y + 5 * u); ctx.stroke(); ctx.restore();
  }
  function reloadIcon(ctx, x, y, u, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.6 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, 5.5 * u, -Math.PI * 0.35, Math.PI * 1.45); ctx.stroke();
    const ax = x + 5.5 * u * Math.cos(-Math.PI * 0.35), ay = y + 5.5 * u * Math.sin(-Math.PI * 0.35);
    ctx.beginPath(); ctx.moveTo(ax + 3 * u, ay - 3.2 * u); ctx.lineTo(ax + 3 * u, ay + 1 * u); ctx.lineTo(ax - 1.2 * u, ay + 0.6 * u); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function favicon(ctx, x, y, u, dark) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, 7 * u, 0, Math.PI * 2); ctx.fillStyle = dark ? '#8ab4f8' : '#4c8bf5'; ctx.fill();
    ctx.strokeStyle = dark ? '#35363a' : '#ffffff'; ctx.lineWidth = 1.1 * u;
    ctx.beginPath(); ctx.ellipse(x, y, 3 * u, 7 * u, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 7 * u, y); ctx.lineTo(x + 7 * u, y); ctx.stroke(); ctx.restore();
  }

  const THEMES = {
    macos: { light: { bar: '#f3f3f3', line: '#d6d6d6', text: '#4a4a4a' }, dark: { bar: '#2c2c2e', line: '#121212', text: '#d5d5d7' } },
    windows: { light: { bar: '#f3f3f3', line: '#e2e2e2', text: '#1b1b1b' }, dark: { bar: '#202020', line: '#0f0f0f', text: '#f3f3f3' } },
    chrome: { light: { strip: '#dee1e6', tab: '#ffffff', bar: '#ffffff', box: '#f1f3f4', text: '#202124', dim: '#5f6368', line: '#dadce0' },
      dark: { strip: '#202124', tab: '#35363a', bar: '#35363a', box: '#202124', text: '#e8eaed', dim: '#9aa0a6', line: '#121212' } },
    safari: { light: { bar: '#f6f6f6', tabs: '#e3e3e5', tab: '#f6f6f6', box: '#e5e5e7', text: '#1d1d1f', dim: '#7a7a7e', line: '#d2d2d4' },
      dark: { bar: '#2b2b2d', tabs: '#1f1f21', tab: '#2b2b2d', box: '#3b3b3e', text: '#f2f2f4', dim: '#9d9da1', line: '#141414' } },
    minimal: { light: { bar: '#f0f0f0', line: '#e0e0e0', text: '#555555' }, dark: { bar: '#2a2a2a', line: '#151515', text: '#bbbbbb' } },
  };
  /** Height of the chrome above the content, in px, for a unit u. */
  lib.barHeight = function (style, u) {
    return { macos: 30, windows: 32, chrome: 78, safari: 82, minimal: 22, none: 0 }[style] * u || 0;
  };

  /**
   * Draw a window around content. o = { style, theme, title, url, tab, controls: 'mac'|'win', radius (px), border }
   * u = chrome unit (1 = 1x UI). Returns { canvas, content: {x,y,w,h}, radius }.
   */
  lib.drawWindow = function (content, o, u) {
    const style = o.style || 'macos', dark = o.theme === 'dark';
    const w = content.width, bar = Math.round(lib.barHeight(style, u)), H = content.height + bar;
    const c = PW.createCanvas(w, H), x = PW.ctx2d(c);
    const r = Math.min(o.radius || 0, w / 2, H / 2);
    x.save();
    PW.roundRect(x, 0, 0, w, H, r); x.clip();
    const T = (THEMES[style] || THEMES.minimal)[dark ? 'dark' : 'light'];
    if (style !== 'none') {
      x.fillStyle = T.bar || T.strip; x.fillRect(0, 0, w, bar);
    }
    x.drawImage(content, 0, bar);
    const ctl = o.controls === 'win' ? 'win' : 'mac';
    if (style === 'macos') {
      lights(x, 20 * u, bar / 2, u);
      if (o.title) text(x, o.title, w / 2, bar / 2, 13 * u, T.text, 600, 'center', w - 160 * u);
      x.fillStyle = T.line; x.fillRect(0, bar - Math.max(1, u), w, Math.max(1, u));
    } else if (style === 'windows') {
      const ix = 14 * u, iy = bar / 2;
      x.fillStyle = dark ? '#4cc2ff' : '#0067c0';
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([i, j]) => x.fillRect(ix + i * 7 * u, iy - 6.5 * u + j * 7 * u, 6 * u, 6 * u));
      if (o.title) text(x, o.title, ix + 24 * u, iy, 12 * u, T.text, 400, 'left', w - 200 * u);
      winButtons(x, w, 0, bar, u, T.text);
    } else if (style === 'chrome') {
      x.fillStyle = T.strip; x.fillRect(0, 0, w, 40 * u);
      let tx = ctl === 'mac' ? 78 * u : 8 * u;
      if (ctl === 'mac') lights(x, 20 * u, 20 * u, u);
      const right = ctl === 'win' ? w - 46 * 3 * u : w;
      const tw = Math.max(60 * u, Math.min(240 * u, right - tx - 50 * u)), top = 8 * u, tb = 40 * u, tr = 8 * u;
      x.fillStyle = T.tab; x.beginPath();
      x.moveTo(tx - tr, tb); x.arcTo(tx, tb, tx, tb - tr, tr); x.lineTo(tx, top + tr); x.arcTo(tx, top, tx + tr, top, tr);
      x.lineTo(tx + tw - tr, top); x.arcTo(tx + tw, top, tx + tw, top + tr, tr); x.lineTo(tx + tw, tb - tr); x.arcTo(tx + tw, tb, tx + tw + tr, tb, tr);
      x.closePath(); x.fill();
      favicon(x, tx + 18 * u, 24 * u, u * 0.85, dark);
      text(x, o.tab || 'New Tab', tx + 32 * u, 24 * u, 12 * u, T.text, 400, 'left', tw - 60 * u);
      x.save(); x.strokeStyle = T.dim; x.lineWidth = 1.3 * u; const cx = tx + tw - 16 * u, cy = 24 * u, s = 3.5 * u;
      x.beginPath(); x.moveTo(cx - s, cy - s); x.lineTo(cx + s, cy + s); x.moveTo(cx + s, cy - s); x.lineTo(cx - s, cy + s); x.stroke();
      const px = tx + tw + 18 * u; x.beginPath(); x.moveTo(px - 5 * u, cy); x.lineTo(px + 5 * u, cy); x.moveTo(px, cy - 5 * u); x.lineTo(px, cy + 5 * u); x.stroke(); x.restore();
      if (ctl === 'win') winButtons(x, w, 0, 32 * u, u, T.text);
      // toolbar
      const ty = 40 * u, th = 38 * u, my = ty + th / 2;
      x.fillStyle = T.bar; x.fillRect(0, ty, w, th);
      arrowIcon(x, 20 * u, my, u, T.dim, 1); arrowIcon(x, 48 * u, my, u, lib.mix(T.dim, T.bar, 0.5), -1); reloadIcon(x, 76 * u, my, u, T.dim);
      const bx = 98 * u, bw = Math.max(40 * u, w - bx - 44 * u), bh = 28 * u;
      x.fillStyle = T.box; PW.roundRect(x, bx, my - bh / 2, bw, bh, bh / 2); x.fill();
      lock(x, bx + 16 * u, my, u, T.dim);
      text(x, o.url || '', bx + 30 * u, my, 13 * u, T.text, 400, 'left', bw - 44 * u);
      x.fillStyle = T.dim; [-5, 0, 5].forEach((d) => { x.beginPath(); x.arc(w - 22 * u, my + d * u, 1.6 * u, 0, Math.PI * 2); x.fill(); });
      x.fillStyle = T.line; x.fillRect(0, bar - Math.max(1, u), w, Math.max(1, u));
    } else if (style === 'safari') {
      const th = 52 * u, my = th / 2;
      if (ctl === 'mac') lights(x, 20 * u, my, u); else winButtons(x, w, 0, 32 * u, u, T.text);
      const lx = ctl === 'mac' ? 84 * u : 16 * u;
      x.save(); x.strokeStyle = T.dim; x.lineWidth = 1.4 * u; PW.roundRect(x, lx, my - 7 * u, 20 * u, 14 * u, 3 * u); x.stroke();
      x.beginPath(); x.moveTo(lx + 7 * u, my - 7 * u); x.lineTo(lx + 7 * u, my + 7 * u); x.stroke(); x.restore();
      chevron(x, lx + 40 * u, my, u, T.dim, 1); chevron(x, lx + 64 * u, my, u, lib.mix(T.dim, T.bar, 0.5), -1);
      const rightEdge = ctl === 'win' ? w - 46 * 3 * u : w;
      const bw = PW.clamp(w * 0.46, Math.min(160 * u, w * 0.5), 620 * u), bh = 30 * u;
      let bx = (w - bw) / 2; bx = Math.max(bx, lx + 84 * u); const bwr = Math.max(40 * u, Math.min(bw, rightEdge - 90 * u - bx));
      x.fillStyle = T.box; PW.roundRect(x, bx, my - bh / 2, bwr, bh, 8 * u); x.fill();
      x.save(); x.font = '400 ' + 13 * u + 'px ' + SANS; const url = ellipsize(x, o.url || '', bwr - 40 * u); const tw = x.measureText(url).width; x.restore();
      lock(x, bx + bwr / 2 - tw / 2 - 10 * u, my, u * 0.9, T.dim);
      text(x, url, bx + bwr / 2 + 4 * u, my, 13 * u, T.text, 400, 'center');
      if (ctl === 'mac') {
        x.save(); x.strokeStyle = T.dim; x.lineWidth = 1.4 * u; x.lineJoin = 'round'; x.lineCap = 'round';
        const sx = w - 84 * u; x.beginPath(); x.moveTo(sx - 5 * u, my - 2 * u); x.lineTo(sx - 5 * u, my + 7 * u); x.lineTo(sx + 5 * u, my + 7 * u); x.lineTo(sx + 5 * u, my - 2 * u);
        x.moveTo(sx, my + 2 * u); x.lineTo(sx, my - 8 * u); x.moveTo(sx - 3 * u, my - 5 * u); x.lineTo(sx, my - 8 * u); x.lineTo(sx + 3 * u, my - 5 * u); x.stroke();
        const pxp = w - 56 * u; x.beginPath(); x.moveTo(pxp - 6 * u, my); x.lineTo(pxp + 6 * u, my); x.moveTo(pxp, my - 6 * u); x.lineTo(pxp, my + 6 * u); x.stroke();
        const qx = w - 28 * u; PW.roundRect(x, qx - 6 * u, my - 4 * u, 10 * u, 10 * u, 2 * u); x.stroke();
        x.beginPath(); x.moveTo(qx - 3 * u, my - 7 * u); x.lineTo(qx + 7 * u, my - 7 * u); x.lineTo(qx + 7 * u, my + 3 * u); x.stroke(); x.restore();
      }
      // tab row
      const ty = th, tr = 30 * u;
      x.fillStyle = T.tabs; x.fillRect(0, ty, w, tr);
      x.fillStyle = T.tab; PW.roundRect(x, 6 * u, ty + 3 * u, w - 12 * u, tr - 6 * u, 6 * u); x.fill();
      x.save(); x.font = '500 ' + 12 * u + 'px ' + SANS; const tt = ellipsize(x, o.tab || 'Start Page', w - 80 * u); const ttw = x.measureText(tt).width; x.restore();
      favicon(x, w / 2 - ttw / 2 - 12 * u, ty + tr / 2, u * 0.75, dark);
      text(x, tt, w / 2 + 2 * u, ty + tr / 2, 12 * u, T.text, 500, 'center');
      x.fillStyle = T.line; x.fillRect(0, ty, w, Math.max(1, u * 0.8)); x.fillRect(0, bar - Math.max(1, u), w, Math.max(1, u));
    } else if (style === 'minimal') {
      if (o.title) text(x, o.title, w / 2, bar / 2, 11 * u, T.text, 500, 'center', w - 40 * u);
      x.fillStyle = T.line; x.fillRect(0, bar - Math.max(1, u * 0.8), w, Math.max(1, u * 0.8));
    }
    x.restore();
    if (o.border !== false && style !== 'none') {
      x.save(); PW.roundRect(x, 0.5, 0.5, w - 1, H - 1, Math.max(0, r - 0.5));
      x.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'; x.lineWidth = 1; x.stroke(); x.restore();
    }
    return { canvas: c, content: { x: 0, y: bar, w, h: content.height }, radius: r };
  };

  /* ------------------------------------------------------------------ *
   * The tool
   * ------------------------------------------------------------------ */
  const STYLES = [['macos', 'macOS'], ['windows', 'Windows 11'], ['chrome', 'Chrome'], ['safari', 'Safari'], ['minimal', 'Minimal']];
  const isBrowser = (s) => s.style === 'chrome' || s.style === 'safari';
  function uiScale(o, src) {
    if (o.ui !== 'auto') return +o.ui;
    const full = src.full || src;
    return full.width >= 2200 ? 2 : full.width >= 1600 ? 1.5 : 1;
  }
  function bgOf(o) {
    if (o.bg === 'transparent') return { type: 'transparent' };
    if (o.bg === 'solid') return { type: 'solid', color: o.bgColor };
    return { type: 'gradient', angle: o.angle, stops: [o.c1, o.c2] };
  }

  function render(src, o, ctx) {
    const k = ctx.scale || 1, u = uiScale(o, src) * k;
    const win = lib.drawWindow(src.canvas, {
      style: o.style, theme: o.theme, title: o.showTitle ? o.title : '', url: o.url, tab: o.tab,
      controls: o.controls, radius: o.radius * k, border: o.border,
    }, u);
    const pad = Math.round(o.padding * k), el = win.canvas;
    const out = PW.createCanvas(el.width + pad * 2, el.height + pad * 2), x = PW.ctx2d(out);
    lib.paintBg(x, out.width, out.height, bgOf(o));
    const layers = [{ blur: 70, y: 30, a: 0.38 }, { blur: 16, y: 6, a: 0.16 }];
    lib.drawWithShadow(x, el, pad, pad, layers, k * Math.max(0.3, o.padding / 64), o.shadow / 100, '#000000');
    return out;
  }

  PW.define('window-frame', PW.simpleTool({
    title: 'Drop a screenshot to frame',
    hint: 'PNG, JPG or WebP. You can also paste a screenshot straight from the clipboard.',
    compare: false,
    previewMax: 1600,
    suffix: '-framed',
    formats: ['png', 'webp', 'jpeg'],
    testSample: 'screenshot.png',
    defaults: { style: 'macos', theme: 'light', controls: 'mac', showTitle: true, title: 'My App', url: 'example.com/dashboard', tab: 'Dashboard',
      radius: 12, ui: 'auto', border: true, shadow: 60, padding: 64, bg: 'gradient', bgColor: '#e9e5de', c1: '#a18cd1', c2: '#5b5bd6', angle: 135 },
    presets: [
      { label: 'Mac on violet', values: { style: 'macos', theme: 'light', bg: 'gradient', c1: '#a18cd1', c2: '#5b5bd6', angle: 135, radius: 12, shadow: 60, padding: 64 } },
      { label: 'Chrome dark', values: { style: 'chrome', theme: 'dark', bg: 'gradient', c1: '#0f2027', c2: '#2c5364', angle: 135, radius: 10, shadow: 70, padding: 64 } },
      { label: 'Safari clean', values: { style: 'safari', theme: 'light', bg: 'solid', bgColor: '#f4f1ea', radius: 12, shadow: 40, padding: 56 } },
      { label: 'Windows 11', values: { style: 'windows', theme: 'light', bg: 'gradient', c1: '#5ee7df', c2: '#3a7bd5', angle: 135, radius: 8, shadow: 50, padding: 56 } },
      { label: 'Cut out', values: { bg: 'transparent', padding: 48, shadow: 50 } },
    ],
    controls: [
      { type: 'seg', key: 'style', label: 'Window', options: STYLES },
      { type: 'seg', key: 'theme', label: 'Theme', options: [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']] },
      { type: 'seg', key: 'controls', label: 'Window buttons', when: isBrowser, options: [['mac', 'Mac style'], ['win', 'Windows style']] },
      { type: 'text', key: 'url', label: 'Address bar', when: isBrowser, placeholder: 'example.com' },
      { type: 'text', key: 'tab', label: 'Tab title', when: isBrowser, placeholder: 'Page title' },
      { type: 'toggle', key: 'showTitle', label: 'Show title', when: (s) => !isBrowser(s) },
      { type: 'text', key: 'title', label: 'Title', when: (s) => !isBrowser(s) && s.showTitle, placeholder: 'Window title' },
      { type: 'select', key: 'ui', label: 'Bar size', hint: 'Auto picks a larger bar for high-resolution screenshots.', options: [['auto', 'Auto'], ['1', '1× (standard screen)'], ['1.5', '1.5×'], ['2', '2× (Retina)'], ['3', '3×']] },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 40, unit: ' px', reset: 12 },
      { type: 'toggle', key: 'border', label: 'Thin outline', hint: 'Helps the window stand out on similar colours.' },
      { type: 'section', label: 'Around the window' },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 240, unit: ' px', reset: 64 },
      { type: 'slider', key: 'shadow', label: 'Shadow', min: 0, max: 100, unit: '%', reset: 60 },
      { type: 'seg', key: 'bg', label: 'Background', options: [['gradient', 'Gradient'], ['solid', 'Colour'], ['transparent', 'None']] },
      { type: 'chips', key: '__grad', label: 'Gradients', when: (s) => s.bg === 'gradient', options: lib.GRADIENTS.map((g) => ({ label: g.label, value: g.id, swatch: lib.cssGradient(g.angle, g.stops) })),
        apply: (opt, s) => { const g = lib.GRADIENTS.find((x) => x.id === opt.value); s.c1 = g.stops[0]; s.c2 = g.stops[g.stops.length - 1]; s.angle = g.angle; s.__grad = g.id; } },
      { type: 'row', when: (s) => s.bg === 'gradient', items: [
        { type: 'color', key: 'c1', label: 'From' },
        { type: 'color', key: 'c2', label: 'To' },
      ] },
      { type: 'slider', key: 'angle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.bg === 'gradient' },
      { type: 'color', key: 'bgColor', label: 'Colour', when: (s) => s.bg === 'solid', swatches: ['#ffffff', '#f4f1ea', '#e9e5de', '#1f1c18', '#0b1026', '#ffd3a5', '#bde0fe'] },
      { type: 'note', text: 'Transparent backgrounds keep the shadow. JPG fills them with white.' },
    ],
    process(src, o, ctx) { return render(src, o, ctx); },
    caption: (src, out, o) => src.name + ' · ' + (STYLES.find((s) => s[0] === o.style) || [, ''])[1] + ' window, ' + o.theme,
    selfTest(t) {
      const s = t.small('screenshot.png', 400);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      return (async () => {
        const mac = await run({ style: 'macos', padding: 40, ui: '1' });
        const d = PW.getData(mac).data, at = (x, y) => { const i = (y * mac.width + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
        const red = at(40 + 20, 40 + 15);
        const tr = await run({ bg: 'transparent', padding: 30, shadow: 0 });
        const light = await run({ style: 'chrome', theme: 'light', padding: 0, ui: '1', radius: 0 });
        const dark = await run({ style: 'chrome', theme: 'dark', padding: 0, ui: '1', radius: 0 });
        const barMean = (c) => { const p = PW.ctx2d(c).getImageData(0, 0, c.width, 40).data; let m = 0; for (let i = 0; i < p.length; i += 4) m += p[i] + p[i + 1] + p[i + 2]; return m / (p.length / 4) / 3; };
        const saf = await run({ style: 'safari', padding: 0, ui: '1' });
        return [
          { name: 'size is window plus padding', ok: mac.width === s.width + 80 && mac.height === s.height + 30 + 80, info: mac.width + 'x' + mac.height },
          { name: 'red traffic light where expected', ok: red[0] > 220 && red[1] < 120 && red[2] < 120, info: red.join(',') },
          { name: 'transparent background corners are clear', ok: PW.ctx2d(tr).getImageData(0, 0, 1, 1).data[3] === 0 && t.stats(tr).transparent > 0.05 },
          { name: 'dark theme bar is darker than light', ok: barMean(dark) < barMean(light) - 60, info: barMean(light).toFixed(0) + ' vs ' + barMean(dark).toFixed(0) },
          { name: 'safari bar height (toolbar + tabs)', ok: saf.height === s.height + 82 },
        ];
      })();
    },
  }));
  PW.tools['window-frame'].lib = lib;
})(window.PW);
