/* Blur Image: gaussian, box, motion, zoom and tilt-shift blur, for the whole photo or only inside or
 * outside areas you draw (rectangles or ovals, with soft edges). All maths runs on premultiplied
 * float planes so transparent images blur cleanly. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------------- float planes ---------------- */
  function toPlanes(d) {
    const n = d.width * d.height, s = d.data;
    const P = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const a = s[j + 3] / 255;
      P[0][i] = s[j] * a; P[1][i] = s[j + 1] * a; P[2][i] = s[j + 2] * a; P[3][i] = s[j + 3];
    }
    return P;
  }
  function fromPlanes(P, w, hh) {
    const o = PW.newImageData(w, hh), d = o.data, n = w * hh;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const a = P[3][i], k = a > 0.001 ? 255 / a : 0;
      d[j] = P[0][i] * k; d[j + 1] = P[1][i] * k; d[j + 2] = P[2][i] * k; d[j + 3] = a;
    }
    return o;
  }
  const clonePlanes = (P) => P.map((p) => new Float32Array(p));

  /* ---------------- blurs on one plane ---------------- */
  function boxH(src, dst, w, hh, r) {
    const inv = 1 / (r + r + 1);
    for (let y = 0; y < hh; y++) {
      const row = y * w; let acc = 0;
      for (let x = -r - 1; x < r; x++) acc += src[row + (x < 0 ? 0 : x > w - 1 ? w - 1 : x)];
      for (let x = 0; x < w; x++) {
        acc += src[row + Math.min(x + r, w - 1)] - src[row + Math.max(x - r - 1, 0)];
        dst[row + x] = acc * inv;
      }
    }
  }
  function boxV(src, dst, w, hh, r) {
    const inv = 1 / (r + r + 1);
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r - 1; y < r; y++) acc += src[(y < 0 ? 0 : y > hh - 1 ? hh - 1 : y) * w + x];
      for (let y = 0; y < hh; y++) {
        acc += src[Math.min(y + r, hh - 1) * w + x] - src[Math.max(y - r - 1, 0) * w + x];
        dst[y * w + x] = acc * inv;
      }
    }
  }
  function boxSizes(sigma) {
    const n = 3, wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
    const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    const out = []; for (let i = 0; i < n; i++) out.push(((i < m ? wl : wl + 2) - 1) / 2);
    return out;
  }
  /** In-place gaussian blur of one plane. Exact kernel for small sigma, three box passes above. */
  function gaussPlane(p, w, hh, sigma, tmp) {
    if (sigma < 0.3) return;
    if (sigma <= 3) {
      const r = Math.ceil(sigma * 3), k = new Float32Array(r * 2 + 1); let sum = 0;
      for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); sum += k[i + r]; }
      for (let i = 0; i < k.length; i++) k[i] /= sum;
      for (let y = 0; y < hh; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let acc = 0;
          for (let i = -r; i <= r; i++) { let xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; acc += p[row + xx] * k[i + r]; }
          tmp[row + x] = acc;
        }
      }
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) { let yy = y + i; yy = yy < 0 ? 0 : yy >= hh ? hh - 1 : yy; acc += tmp[yy * w + x] * k[i + r]; }
        p[y * w + x] = acc;
      }
      return;
    }
    for (const r of boxSizes(sigma)) { const rr = Math.max(0, Math.round(r)); boxH(p, tmp, w, hh, rr); boxV(tmp, p, w, hh, rr); }
  }
  function gauss(P, w, hh, sigma) {
    const out = clonePlanes(P), tmp = new Float32Array(w * hh);
    out.forEach((p) => gaussPlane(p, w, hh, sigma, tmp));
    return out;
  }
  function box(P, w, hh, r) {
    r = Math.round(r);
    const out = clonePlanes(P); if (r < 1) return out;
    const tmp = new Float32Array(w * hh);
    out.forEach((p) => { boxH(p, tmp, w, hh, r); boxV(tmp, p, w, hh, r); });
    return out;
  }

  /* ---------------- bilinear two-tap passes ---------------- */
  function sample(p, w, hh, x, y) {
    if (x < 0) x = 0; else if (x > w - 1) x = w - 1;
    if (y < 0) y = 0; else if (y > hh - 1) y = hh - 1;
    const x0 = x | 0, y0 = y | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < hh - 1 ? y0 + 1 : y0, fx = x - x0, fy = y - y0;
    const a = p[y0 * w + x0], b = p[y0 * w + x1], c = p[y1 * w + x0], d = p[y1 * w + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  /** Motion blur along an angle: log2(length) two-tap passes give an even streak of the full length. */
  function motion(P, w, hh, length, angleDeg) {
    let cur = clonePlanes(P);
    if (length < 1) return cur;
    const ux = Math.cos((angleDeg * Math.PI) / 180), uy = Math.sin((angleDeg * Math.PI) / 180);
    const passes = Math.min(14, Math.ceil(Math.log2(length)) + 1);
    for (let j = 0; j < passes; j++) {
      const s = length / Math.pow(2, j + 2), dx = ux * s, dy = uy * s;
      cur = cur.map((p) => {
        const o = new Float32Array(p.length);
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) o[y * w + x] = 0.5 * (sample(p, w, hh, x + dx, y + dy) + sample(p, w, hh, x - dx, y - dy));
        return o;
      });
    }
    return cur;
  }
  /** Zoom blur around (cx, cy): two-tap passes that scale towards and away from the centre. */
  function zoom(P, w, hh, cx, cy, strength) {
    let cur = clonePlanes(P);
    const span = strength * 0.6; // total spread in log scale
    if (span <= 0) return cur;
    const far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, hh - cy), Math.hypot(w - cx, hh - cy));
    const passes = Math.min(14, Math.max(1, Math.ceil(Math.log2(far * span + 1)) + 1));
    for (let j = 0; j < passes; j++) {
      const a = span / Math.pow(2, j + 2), f1 = Math.exp(a), f2 = Math.exp(-a);
      cur = cur.map((p) => {
        const o = new Float32Array(p.length);
        for (let y = 0; y < hh; y++) {
          const vy = y - cy;
          for (let x = 0; x < w; x++) {
            const vx = x - cx;
            o[y * w + x] = 0.5 * (sample(p, w, hh, cx + vx * f1, cy + vy * f1) + sample(p, w, hh, cx + vx * f2, cy + vy * f2));
          }
        }
        return o;
      });
    }
    return cur;
  }

  /* ---------------- masks ---------------- */
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  /** Tilt-shift band geometry in image pixels. */
  function band(w, hh, o) {
    const th = (o.tiltAngle * Math.PI) / 180, nx = -Math.sin(th), ny = Math.cos(th);
    const L = Math.abs(hh * Math.cos(th)) + Math.abs(w * Math.sin(th));
    const off = (o.pos / 100 - 0.5) * L;
    return { cx: w / 2 + nx * off, cy: hh / 2 + ny * off, nx, ny, L, half: (o.band / 100) * L / 2, feather: Math.max(1, (o.feather / 100) * L), th };
  }
  function tiltMask(w, hh, o) {
    const b = band(w, hh, o), m = new Float32Array(w * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const d = Math.abs((x + 0.5 - b.cx) * b.nx + (y + 0.5 - b.cy) * b.ny);
      m[y * w + x] = smooth((d - b.half) / b.feather);
    }
    return m;
  }
  function regionMask(w, hh, o, scale) {
    const list = o.__regions || [];
    const c = PW.createCanvas(w, hh), x = PW.ctx2d(c, true);
    x.fillStyle = '#fff';
    list.forEach((r) => {
      const rx = r.x * w, ry = r.y * hh, rw = r.w * w, rh = r.h * hh;
      if (o.shape === 'ellipse') { x.beginPath(); x.ellipse(rx + rw / 2, ry + rh / 2, Math.max(0.5, rw / 2), Math.max(0.5, rh / 2), 0, 0, Math.PI * 2); x.fill(); }
      else x.fillRect(rx, ry, rw, rh);
    });
    const d = x.getImageData(0, 0, w, hh).data, m = new Float32Array(w * hh);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
    const f = (o.regionFeather || 0) * scale;
    if (f >= 0.5) gaussPlane(m, w, hh, f / 2, new Float32Array(w * hh));
    if (o.area === 'outside') for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
    return m;
  }
  function mix(A, B, m) {
    for (let c = 0; c < 4; c++) { const a = A[c], b = B[c]; for (let i = 0; i < a.length; i++) b[i] = a[i] + (b[i] - a[i]) * m[i]; }
    return B;
  }
  function saturate(P, amount) {
    const k = 1 + amount / 100, [R, G, B, A] = P;
    for (let i = 0; i < R.length; i++) {
      const g = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i], a = A[i];
      R[i] = PW.clamp(g + (R[i] - g) * k, 0, a); G[i] = PW.clamp(g + (G[i] - g) * k, 0, a); B[i] = PW.clamp(g + (B[i] - g) * k, 0, a);
    }
  }

  function blur(srcCanvas, o, scale) {
    const w = srcCanvas.width, hh = srcCanvas.height;
    const P = toPlanes(PW.getData(srcCanvas));
    let out;
    if (o.type === 'gaussian') out = gauss(P, w, hh, o.radius * scale);
    else if (o.type === 'box') out = box(P, w, hh, o.radius * scale);
    else if (o.type === 'motion') out = motion(P, w, hh, o.distance * scale, o.motionAngle);
    else if (o.type === 'zoom') out = zoom(P, w, hh, (o.cx / 100) * w, (o.cy / 100) * hh, o.strength / 100);
    else {
      const r = o.tiltBlur * scale, half = gauss(P, w, hh, r / 2), full = gauss(P, w, hh, r), m = tiltMask(w, hh, o);
      out = clonePlanes(P);
      for (let c = 0; c < 4; c++) {
        const a = P[c], b = half[c], f = full[c], d = out[c];
        for (let i = 0; i < a.length; i++) {
          const t = m[i];
          d[i] = t < 0.5 ? a[i] + (b[i] - a[i]) * t * 2 : b[i] + (f[i] - b[i]) * (t - 0.5) * 2;
        }
      }
      if (o.sat) saturate(out, o.sat);
    }
    if (o.area !== 'whole') out = mix(P, out, regionMask(w, hh, o, scale));
    return PW.putData(fromPlanes(out, w, hh));
  }

  /* ---------------- tool ---------------- */
  let regApi = null; // the drawn areas of the open tool

  const TYPES = [['gaussian', 'Gaussian'], ['box', 'Box'], ['motion', 'Motion'], ['zoom', 'Zoom'], ['tilt', 'Tilt-shift']];
  const tool = PW.simpleTool({
    title: 'Drop a photo to blur',
    suffix: '-blurred',
    previewMax: 1200,
    defaults: {
      type: 'gaussian', radius: 8, distance: 40, motionAngle: 0, strength: 30, cx: 50, cy: 50,
      pos: 55, band: 18, tiltAngle: 0, feather: 22, tiltBlur: 14, sat: 0,
      area: 'whole', shape: 'rect', regionFeather: 24,
    },
    presets: [
      { label: 'Soft focus', values: { type: 'gaussian', radius: 4, area: 'whole' } },
      { label: 'Heavy', values: { type: 'gaussian', radius: 30, area: 'whole' } },
      { label: 'Frosted', values: { type: 'box', radius: 16, area: 'whole' } },
      { label: 'Speed', values: { type: 'motion', distance: 70, motionAngle: 0, area: 'whole' } },
      { label: 'Zoom burst', values: { type: 'zoom', strength: 45, cx: 50, cy: 50, area: 'whole' } },
      { label: 'Miniature', values: { type: 'tilt', pos: 58, band: 14, tiltAngle: 0, feather: 22, tiltBlur: 16, sat: 35, area: 'whole' } },
    ],
    controls: [
      { type: 'chips', key: 'type', label: 'Blur type', options: TYPES.map(([v, l]) => ({ label: l, value: v })) },
      { type: 'slider', key: 'radius', label: 'Radius', min: 0, max: 150, step: 0.5, unit: ' px', reset: 8, when: (s) => s.type === 'gaussian' || s.type === 'box' },
      { type: 'slider', key: 'distance', label: 'Distance', min: 0, max: 300, unit: ' px', reset: 40, when: (s) => s.type === 'motion' },
      { type: 'slider', key: 'motionAngle', label: 'Direction', min: -90, max: 90, unit: '°', reset: 0, when: (s) => s.type === 'motion' },
      { type: 'slider', key: 'strength', label: 'Strength', min: 0, max: 100, unit: '%', reset: 30, when: (s) => s.type === 'zoom' },
      { type: 'row', when: (s) => s.type === 'zoom', items: [
        { type: 'slider', key: 'cx', label: 'Centre across', min: 0, max: 100, unit: '%', reset: 50 },
        { type: 'slider', key: 'cy', label: 'Centre down', min: 0, max: 100, unit: '%', reset: 50 },
      ] },
      { type: 'slider', key: 'tiltBlur', label: 'Blur amount', min: 0, max: 80, step: 0.5, unit: ' px', reset: 14, when: (s) => s.type === 'tilt' },
      { type: 'slider', key: 'pos', label: 'Focus position', min: 0, max: 100, unit: '%', reset: 55, when: (s) => s.type === 'tilt' },
      { type: 'row', when: (s) => s.type === 'tilt', items: [
        { type: 'slider', key: 'band', label: 'Sharp band', min: 0, max: 100, unit: '%', reset: 18 },
        { type: 'slider', key: 'feather', label: 'Fade', min: 0, max: 100, unit: '%', reset: 22 },
      ] },
      { type: 'slider', key: 'tiltAngle', label: 'Band angle', min: -90, max: 90, unit: '°', reset: 0, when: (s) => s.type === 'tilt' },
      { type: 'slider', key: 'sat', label: 'Saturation boost', min: 0, max: 100, unit: '%', reset: 0, when: (s) => s.type === 'tilt', hint: 'A little extra colour sells the toy-model look.' },
      { type: 'note', text: 'Drag on the image to move the centre.', when: (s) => s.type === 'zoom' && s.area === 'whole' },
      { type: 'note', text: 'Drag on the image to move the sharp band.', when: (s) => s.type === 'tilt' && s.area === 'whole' },
      { type: 'section', label: 'Where to blur' },
      { type: 'seg', key: 'area', options: [['whole', 'Whole image'], ['inside', 'Inside areas'], ['outside', 'Outside areas']] },
      { type: 'seg', key: 'shape', label: 'Area shape', when: (s) => s.area !== 'whole', options: [['rect', 'Rectangle', 'square'], ['ellipse', 'Oval', 'circle']] },
      { type: 'slider', key: 'regionFeather', label: 'Soft edge', min: 0, max: 200, unit: ' px', reset: 24, when: (s) => s.area !== 'whole' },
      { type: 'note', when: (s) => s.area !== 'whole', text: 'Drag on the image to draw an area. Drag an area to move it. Draw as many as you like.' },
      { type: 'row', when: (s) => s.area !== 'whole', items: [
        { type: 'button', label: 'Undo area', icon: 'undo-2', onClick: () => { if (regApi && regApi.list.length) regApi.undo(); } },
        { type: 'button', label: 'Clear areas', icon: 'eraser', onClick: () => { if (regApi && regApi.list.length) regApi.clear(); } },
      ] },
    ],
    process(src, o, ctx) {
      return blur(src.canvas, o, ctx && ctx.scale ? ctx.scale : 1);
    },
    caption(src, out, o) {
      const name = TYPES.find((x) => x[0] === o.type)[1].toLowerCase();
      const n = (o.__regions || []).length;
      const where = o.area === 'whole' ? '' : ', ' + o.area + ' ' + n + (n === 1 ? ' area' : ' areas');
      return src.name + ' · ' + name + ' blur' + where + ' · ' + src.width + ' × ' + src.height;
    },
    onLoad(api) {
      api.opts.__regions = [];
      if (regApi) { regApi.list.length = 0; regApi.selected = -1; if (api.stage && api.stage.current()) regApi.paint(); }
    },
    setup(api) {
      const st = api.stage, NS = 'http://www.w3.org/2000/svg';
      const guide = document.createElementNS(NS, 'svg');
      guide.setAttribute('class', 'blur-guide'); guide.setAttribute('preserveAspectRatio', 'none');
      api.__guide = guide;
      let drag = false;
      const place = (e) => {
        const c = st.current(); if (!c) return;
        const p = st.toImage(e), o = api.opts;
        if (o.type === 'zoom') {
          o.cx = Math.round(PW.clamp(p.x / c.width, 0, 1) * 100); o.cy = Math.round(PW.clamp(p.y / c.height, 0, 1) * 100);
        } else {
          const b = band(c.width, c.height, o);
          o.pos = Math.round(PW.clamp(((p.x - c.width / 2) * b.nx + (p.y - c.height / 2) * b.ny) / b.L + 0.5, 0, 1) * 100);
        }
        api.panel.refresh(); api.render();
      };
      st.view.addEventListener('pointerdown', (e) => {
        const o = api.opts;
        if (o.area !== 'whole' || (o.type !== 'zoom' && o.type !== 'tilt')) return;
        if (e.target.closest('.compare-handle,.stage-tools,.ov-draw') || !st.inner.contains(e.target)) return;
        drag = true; place(e);
      });
      st.view.addEventListener('pointermove', (e) => { if (drag) place(e); });
      window.addEventListener('pointerup', () => { drag = false; });
    },
    afterRender(api, out) {
      const st = api.stage, o = api.opts, c = st.current(); if (!c) return;
      if (!regApi || !st.overlay.contains(regApi.el)) {
        regApi = PW.ui.regions(st, { onChange: (list) => {
          const cc = st.current();
          api.opts.__regions = list.map((r) => ({ x: r.x / cc.width, y: r.y / cc.height, w: r.w / cc.width, h: r.h / cc.height }));
          api.render();
        } });
        // Restore areas drawn before (for example after a new preview canvas).
        (o.__regions || []).forEach((r) => regApi.list.push({ x: r.x * c.width, y: r.y * c.height, w: r.w * c.width, h: r.h * c.height }));
        regApi.paint();
      }
      regApi.el.style.display = o.area === 'whole' ? 'none' : '';
      regApi.el.classList.toggle('blur-ovals', o.shape === 'ellipse');
      // Guides for the zoom centre and the tilt-shift band (on screen only).
      const g = api.__guide; PW.clear(g);
      if (!st.overlay.contains(g)) st.overlay.appendChild(g);
      g.setAttribute('viewBox', '0 0 ' + c.width + ' ' + c.height);
      const line = (x1, y1, x2, y2, dash) => {
        const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]].forEach(([k, v]) => l.setAttribute(k, v));
        l.setAttribute('vector-effect', 'non-scaling-stroke'); if (dash) l.setAttribute('class', 'dash');
        g.appendChild(l);
      };
      if (o.type === 'tilt') {
        const b = band(c.width, c.height, o), tx = Math.cos(b.th) * c.width * 2, ty = Math.sin(b.th) * c.width * 2;
        [[b.half, false], [-b.half, false], [b.half + b.feather, true], [-b.half - b.feather, true]].forEach(([d, dash]) => {
          const px = b.cx + b.nx * d, py = b.cy + b.ny * d; line(px - tx, py - ty, px + tx, py + ty, dash);
        });
      } else if (o.type === 'zoom') {
        const x = (o.cx / 100) * c.width, y = (o.cy / 100) * c.height, r = Math.min(c.width, c.height) * 0.04;
        line(x - r, y, x + r, y); line(x, y - r, x, y + r);
      }
    },
    selfTest(t) {
      const s = t.small('photo.jpg', 240);
      const run = (o, scale) => PW.runProcess(tool, s, Object.assign({}, tool.defaults, o), { scale: scale || 1, final: scale ? false : true });
      const roughness = (c, dir) => { // mean squared neighbour difference of luma, along x (0) or y (1)
        const d = PW.getData(c), a = d.data, w = d.width, hh = d.height; let sum = 0, n = 0;
        for (let y = 0; y < hh - 1; y++) for (let x = 0; x < w - 1; x++) {
          const i = (y * w + x) * 4, j = dir ? i + w * 4 : i + 4;
          const v = PW.luma(a[i], a[i + 1], a[i + 2]) - PW.luma(a[j], a[j + 1], a[j + 2]); sum += v * v; n++;
        }
        return sum / n;
      };
      const stripes = (vertical) => {
        const c = PW.createCanvas(120, 80), x = PW.ctx2d(c);
        for (let i = 0; i < 120; i += 4) { x.fillStyle = (i / 4) % 2 ? '#000' : '#fff'; if (vertical) x.fillRect(i, 0, 4, 80); else x.fillRect(0, i, 120, 4); }
        return PW.makeSource(c, 'stripes.png');
      };
      const same = (a, b, x0, y0, x1, y1) => { // max abs difference inside a rectangle
        const da = PW.getData(a).data, db = PW.getData(b).data, w = a.width; let m = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(da[(y * w + x) * 4 + c] - db[(y * w + x) * 4 + c]));
        return m;
      };
      return (async () => {
        const base = roughness(s.canvas, 0);
        const g = await run({ type: 'gaussian', radius: 6 });
        const bx = await run({ type: 'box', radius: 6 });
        const vS = stripes(true), hS = stripes(false);
        const mv = await PW.runProcess(tool, vS, Object.assign({}, tool.defaults, { type: 'motion', distance: 16, motionAngle: 0 }), { scale: 1, final: true });
        const mh = await PW.runProcess(tool, hS, Object.assign({}, tool.defaults, { type: 'motion', distance: 16, motionAngle: 0 }), { scale: 1, final: true });
        const W = s.width, H = s.height;
        const region = [{ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }];
        const inside = await run({ type: 'gaussian', radius: 10, area: 'inside', __regions: region, regionFeather: 0 });
        const outside = await run({ type: 'gaussian', radius: 10, area: 'outside', __regions: region, regionFeather: 0 });
        const softIn = await run({ type: 'gaussian', radius: 10, area: 'inside', __regions: region, regionFeather: 20, shape: 'ellipse' });
        const tilt = await run({ type: 'tilt', pos: 50, band: 30, feather: 10, tiltBlur: 10, tiltAngle: 0, sat: 0 });
        const zm = await run({ type: 'zoom', strength: 60, cx: 50, cy: 50 });
        const half = await run({ type: 'gaussian', radius: 8 }, 0.5), quarter = await run({ type: 'gaussian', radius: 4 });
        const qx0 = Math.ceil(W * 0.25), qx1 = Math.floor(W * 0.75), qy0 = Math.ceil(H * 0.25), qy1 = Math.floor(H * 0.75);
        return [
          { name: 'gaussian lowers local variance', ok: roughness(g, 0) < base * 0.35, info: base.toFixed(1) + ' -> ' + roughness(g, 0).toFixed(1) },
          { name: 'box blur lowers local variance', ok: roughness(bx, 0) < base * 0.35 && t.diff(bx, g) > 0.001 },
          { name: 'horizontal motion smears vertical stripes only', ok: roughness(mv, 0) < roughness(vS.canvas, 0) * 0.2 && roughness(mh, 1) > roughness(hS.canvas, 1) * 0.9, info: roughness(mv, 0).toFixed(0) + ' / ' + roughness(mh, 1).toFixed(0) },
          { name: 'inside-only blur leaves the outside unchanged', ok: same(inside, s.canvas, 0, 0, W, qy0 - 1) === 0 && same(inside, s.canvas, 0, qy1 + 1, W, H) === 0 && same(inside, s.canvas, qx0, qy0, qx1, qy1) > 10 },
          { name: 'outside-only blur leaves the area unchanged', ok: same(outside, s.canvas, qx0, qy0, qx1, qy1) === 0 && same(outside, s.canvas, 0, 0, W, 10) > 10 },
          { name: 'a soft edge still leaves far pixels alone', ok: same(softIn, s.canvas, 0, 0, W, 10) === 0 && t.diff(softIn, inside) > 0.0005 },
          { name: 'tilt-shift keeps the band sharp and blurs the edges', ok: same(tilt, s.canvas, 0, Math.round(H * 0.42), W, Math.round(H * 0.58)) <= 1 && same(tilt, s.canvas, 0, 0, W, 8) > 10 },
          { name: 'zoom blur keeps the centre and streaks the corners', ok: same(zm, s.canvas, Math.floor(W / 2) - 1, Math.floor(H / 2) - 1, Math.floor(W / 2) + 1, Math.floor(H / 2) + 1) < 6 && same(zm, s.canvas, 0, 0, 12, 12) > 10 },
          { name: 'preview scale shrinks the radius to match', ok: t.diff(half, quarter) === 0 },
        ];
      })();
    },
  });

  PW.addStyle('blur-image', `
    .stage-overlay > .blur-guide { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .blur-guide line { stroke: rgba(255,255,255,.9); stroke-width: 1.5; filter: drop-shadow(0 0 1px rgba(0,0,0,.7)); }
    .blur-guide line.dash { stroke-dasharray: 6 5; stroke-width: 1; }
    .ov-draw.blur-ovals .ov-region { border-radius: 50%; }
  `);
  PW.define('blur-image', tool);
})(window.PW);
