/* Remove White Background: turn white (or any picked colour) into transparency.
 * Tolerance and edge softness set which pixels go and how gently the edge fades, feather blurs the
 * edge, "every white pixel" also clears white inside letters while "connected to the edges" keeps
 * enclosed white. Halo removal un-mixes the background colour from edge pixels, so a logo looks
 * clean on dark backgrounds. Pick the colour by clicking the image. Batch with ZIP. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------------- pixel work (pure) ---------------- */
  function blurAlpha(a, w, hh, sigma) {
    if (sigma < 0.3) return a;
    const id = PW.newImageData(w, hh), d = id.data;
    for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(a[i] * 255); }
    const b = PW.px.blur(id, sigma).data;
    for (let i = 0; i < a.length; i++) a[i] = b[i * 4 + 3] / 255;
    return a;
  }
  /** Shrink the visible area by r pixels (minimum filter on alpha). */
  function choke(a, w, hh, r) {
    if (r < 1) return a;
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      let m = 1; for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) { const v = a[y * w + k]; if (v < m) m = v; }
      t[y * w + x] = m;
    }
    for (let x = 0; x < w; x++) for (let y = 0; y < hh; y++) {
      let m = 1; for (let k = Math.max(0, y - r), e = Math.min(hh - 1, y + r); k <= e; k++) { const v = t[k * w + x]; if (v < m) m = v; }
      o[y * w + x] = m;
    }
    return o;
  }

  /**
   * The removal itself. Returns { data: ImageData, alpha: Float32Array, removed: 0..1 share made clear }.
   * o: { color, tolerance 0..100, softness 0..100, mode 'edges'|'all', defringe, shrink px, feather px }
   */
  function removeColour(src, o, scale) {
    scale = scale || 1;
    const w = src.width, hh = src.height, n = w * hh, s = src.data;
    const T = PW.hexToRgb(o.color || '#ffffff'), TT = [T.r, T.g, T.b];
    const lo = (o.tolerance / 100) * 0.6, soft = Math.max(1 / 255, (o.softness / 100) * 0.6);
    const a = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      // Distance as the largest channel gap, measured against how far that channel could go.
      let dist = 0;
      for (let c = 0; c < 3; c++) {
        const v = s[p + c], t = TT[c], room = v < t ? t : 255 - t;
        const g = room > 0 ? Math.abs(v - t) / room : (v === t ? 0 : 1);
        if (g > dist) dist = g;
      }
      a[i] = PW.clamp((dist - lo) / soft, 0, 1);
    }
    if (o.mode === 'edges') {
      const seen = new Uint8Array(n), stack = new Int32Array(n); let sp = 0;
      const push = (i) => { if (!seen[i] && a[i] < 1) { seen[i] = 1; stack[sp++] = i; } };
      for (let x = 0; x < w; x++) { push(x); push((hh - 1) * w + x); }
      for (let y = 0; y < hh; y++) { push(y * w); push(y * w + w - 1); }
      while (sp) {
        const i = stack[--sp]; if (a[i] >= 0.5) continue;
        const x = i % w;
        if (x > 0) push(i - 1); if (x < w - 1) push(i + 1);
        if (i >= w) push(i - w); if (i < n - w) push(i + w);
      }
      for (let i = 0; i < n; i++) if (!seen[i]) a[i] = 1;
    }
    const rgb = new Uint8ClampedArray(s);
    if (o.defringe) {
      // Edge pixels are a blend of the subject and the background. Find the nearest solid subject
      // colour and work out how much of it the pixel holds, then take the background back out.
      const dist = (p) => { const dr = s[p] - TT[0], dg = s[p + 1] - TT[1], db = s[p + 2] - TT[2]; return dr * dr + dg * dg + db * db; };
      const out0 = new Float32Array(a);
      for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (a[i] <= 0) continue;
        let edge = a[i] < 1;
        for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= hh) continue;
          if (a[yy * w + xx] < 0.5) { edge = true; break; }
        }
        if (!edge) continue;
        let best = -1, bi = -1;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= hh || (!dx && !dy)) continue;
          const j = yy * w + xx; if (a[j] >= 1) { const dd = dist(j * 4); if (dd > best) { best = dd; bi = j; } }
        }
        const p = i * 4;
        let mix;
        if (bi >= 0 && best > dist(p)) {
          const q = bi * 4; let num = 0, den = 0;
          for (let c = 0; c < 3; c++) { const f = s[q + c] - TT[c]; num += (s[p + c] - TT[c]) * f; den += f * f; }
          mix = den > 1 ? PW.clamp(num / den, 0, 1) : 1;
        } else {
          // No clearer neighbour: assume the most saturated colour this pixel could come from.
          mix = 0;
          for (let c = 0; c < 3; c++) { const t = TT[c], room = s[p + c] < t ? t : 255 - t; if (room > 0) mix = Math.max(mix, Math.abs(s[p + c] - t) / room); }
        }
        const al = Math.min(a[i], mix);
        out0[i] = al < 0.02 ? 0 : al;
        if (al >= 0.02) for (let c = 0; c < 3; c++) rgb[p + c] = TT[c] + (s[p + c] - TT[c]) / Math.max(al, 0.02);
      }
      a.set(out0);
    }
    let alpha = a;
    const r = o.shrink ? Math.max(1, Math.round(o.shrink * scale)) : 0;
    if (r) alpha = choke(alpha, w, hh, r);
    if (o.feather > 0) blurAlpha(alpha, w, hh, o.feather * scale * 0.6);
    const out = PW.newImageData(w, hh), d = out.data;
    let clear = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const al = alpha[i] * (s[p + 3] / 255);
      if (al <= 0.002) { clear++; d[p + 3] = 0; continue; }
      d[p] = rgb[p]; d[p + 1] = rgb[p + 1]; d[p + 2] = rgb[p + 2];
      d[p + 3] = Math.round(al * 255);
    }
    return { data: out, alpha, removed: clear / n };
  }

  /** Average colour of a (2r+1)² block around (x, y) of a canvas, as #hex. The eyedropper. */
  function pickColour(canvas, x, y, r) {
    r = r == null ? 1 : r;
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(canvas.width - 1, x + r), y1 = Math.min(canvas.height - 1, y + r);
    const d = PW.ctx2d(canvas, true).getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1).data;
    let R = 0, G = 0, B = 0, k = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 8) continue; R += d[i]; G += d[i + 1]; B += d[i + 2]; k++; }
    return k ? PW.rgbToHex(R / k, G / k, B / k) : null;
  }

  function trimBox(alpha, w, hh) {
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 0.02) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  let last = { removed: 0, ox: 0, oy: 0, src: null };

  function run(src, o, ctx) {
    const scale = (ctx && ctx.scale) || 1;
    const r = removeColour(PW.getData(src.canvas), o, scale);
    let out = r.data;
    if (o.view === 'mask') {
      const m = PW.newImageData(out.width, out.height), md = m.data, od = out.data;
      for (let i = 0; i < od.length; i += 4) { md[i] = md[i + 1] = md[i + 2] = od[i + 3]; md[i + 3] = 255; }
      out = m;
    }
    let canvas = PW.putData(out), ox = 0, oy = 0;
    if (o.trim) {
      const b = trimBox(r.alpha, src.width, src.height);
      if (b) {
        const m = Math.round(o.margin * scale), c = PW.createCanvas(b.w + 2 * m, b.h + 2 * m), x = PW.ctx2d(c);
        if (o.view === 'mask') { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(canvas, b.x, b.y, b.w, b.h, m, m, b.w, b.h);
        canvas = c; ox = b.x - m; oy = b.y - m;
      }
    }
    if (!(ctx && ctx.final)) last = { removed: r.removed, ox, oy, src };
    return canvas;
  }

  const BACKDROPS = { checker: '', white: '#ffffff', dark: '#24221f' };

  const tool = PW.simpleTool({
    title: 'Drop images with a white background',
    hint: 'Logos, signatures, icons and product shots. Add several at once to do them all.',
    multiple: true,
    suffix: '-transparent',
    formats: ['png', 'webp', 'avif'],
    defaults: { color: '#ffffff', tolerance: 8, softness: 12, mode: 'all', defringe: true, shrink: 0, feather: 0, trim: false, margin: 0, view: 'result', backdrop: 'checker', backdropColor: '#2f6fa8' },
    presets: [
      { label: 'Logo', values: { tolerance: 8, softness: 12, mode: 'all', defringe: true, shrink: 0, feather: 0 } },
      { label: 'Signature or scan', values: { tolerance: 22, softness: 30, mode: 'all', defringe: true, shrink: 0, feather: 0 } },
      { label: 'Product photo', values: { tolerance: 6, softness: 10, mode: 'edges', defringe: true, shrink: 1, feather: 1 } },
      { label: 'Hard cut', values: { tolerance: 4, softness: 1, mode: 'all', defringe: false, shrink: 0, feather: 0 } },
    ],
    controls: [
      { type: 'section', label: 'Colour to remove' },
      { type: 'color', key: 'color', swatches: ['#ffffff', '#f5f5f5', '#fffdf5', '#000000', '#00b140'] },
      { type: 'button', key: '__pick', label: 'Pick it from the image', icon: 'pipette', onClick: () => tool.__arm && tool.__arm() },
      { type: 'slider', key: 'tolerance', label: 'Tolerance', min: 0, max: 100, unit: '%', reset: 8, hint: 'How close to the colour a pixel must be to vanish completely.' },
      { type: 'slider', key: 'softness', label: 'Smooth edges', min: 0, max: 100, unit: '%', reset: 12, hint: 'How gradually near-white pixels fade out.' },
      { type: 'seg', key: 'mode', label: 'Remove', options: [['all', 'Every white pixel'], ['edges', 'Connected to the edges']], hint: 'Every pixel also clears white inside letters. Connected keeps white that is enclosed.' },
      { type: 'section', label: 'Edges' },
      { type: 'toggle', key: 'defringe', label: 'Remove white halos', hint: 'Takes the white out of soft edge pixels so they look clean on dark colours.' },
      { type: 'slider', key: 'shrink', label: 'Shrink edge', min: 0, max: 4, unit: ' px', reset: 0 },
      { type: 'slider', key: 'feather', label: 'Feather', min: 0, max: 10, step: 0.5, unit: ' px', reset: 0 },
      { type: 'section', label: 'Output' },
      { type: 'toggle', key: 'trim', label: 'Trim empty space' },
      { type: 'slider', key: 'margin', label: 'Margin after trim', min: 0, max: 200, unit: ' px', reset: 0, when: (s) => s.trim },
      { type: 'seg', key: 'view', label: 'Show', options: [['result', 'Result', 'image'], ['mask', 'Mask', 'contrast']], hint: 'The mask is saved as black and white when chosen.' },
      { type: 'section', label: 'Preview background' },
      { type: 'seg', key: 'backdrop', options: [['checker', 'Checks'], ['white', 'White'], ['dark', 'Dark'], ['color', 'Colour']], hint: 'Only for checking. The file stays transparent.' },
      { type: 'color', key: 'backdropColor', label: 'Preview colour', when: (s) => s.backdrop === 'color', swatches: ['#2f6fa8', '#1f6b5c', '#e0552e', '#ff5fa8', '#000000'] },
    ],
    process: run,
    caption(src, out, o) {
      return src.name + ' · ' + Math.round(last.removed * 100) + '% cleared' + (o.trim ? ' · trimmed to ' + out.width + ' × ' + out.height : '');
    },
    setup(api) {
      const st = api.stage;
      const applyBackdrop = () => {
        const o = api.opts;
        st.view.style.background = o.backdrop === 'checker' ? '' : o.backdrop === 'color' ? o.backdropColor : BACKDROPS[o.backdrop];
      };
      api.__backdrop = applyBackdrop; applyBackdrop();
      let armed = false;
      const btn = api.panel.querySelector('.btn-block');
      const setArmed = (on) => { armed = on; st.classList.toggle('rwb-armed', on); if (btn) btn.classList.toggle('btn-primary', on); };
      tool.__arm = () => setArmed(!armed);
      st.view.addEventListener('pointerdown', (e) => {
        if (!armed || e.target.closest('.compare-handle,.stage-tools') || !last.src) return;
        const p = st.toImage(e);
        const hex = pickColour(last.src.canvas, p.x + last.ox, p.y + last.oy, 1);
        if (!hex) return;
        e.preventDefault();
        api.opts.color = hex; setArmed(false);
        api.panel.refresh(); api.render();
        PW.toast('Removing ' + hex);
      });
    },
    onLoad(api) { api.opts.__compare = !api.opts.trim && api.opts.view !== 'mask'; },
    onOption(api, k) {
      api.opts.__compare = !api.opts.trim && api.opts.view !== 'mask';
      if ((k === 'backdrop' || k === 'backdropColor') && api.__backdrop) api.__backdrop();
    },
    selfTest(t) {
      const def = this;
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const at = (c, x, y) => PW.ctx2d(c, true).getImageData(Math.round(x), Math.round(y), 1, 1).data;
      // A white canvas with a red square, a blue ring around a white hole, and an anti-aliased dark edge.
      const make = () => {
        const c = PW.createCanvas(120, 80), x = PW.ctx2d(c);
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, 120, 80);
        x.fillStyle = '#d02020'; x.fillRect(10, 10, 30, 30);
        x.fillStyle = '#2040d0'; x.fillRect(60, 10, 40, 40); x.fillStyle = '#ffffff'; x.fillRect(72, 22, 16, 16);
        const d = x.getImageData(0, 0, 120, 80);
        for (let y = 60; y < 75; y++) { const i = (y * 120 + 20) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = 128; for (let k = 21; k < 40; k++) { const j = (y * 120 + k) * 4; d.data[j] = d.data[j + 1] = d.data[j + 2] = 0; } }
        x.putImageData(d, 0, 0);
        return PW.makeSource(c, 'test.png');
      };
      return (async () => {
        const s = make();
        const all = await run(s, { mode: 'all' }), edges = await run(s, { mode: 'edges' });
        const bg = at(all, 2, 2), red = at(all, 25, 25), blue = at(all, 62, 12), holeAll = at(all, 80, 30), holeEdge = at(edges, 80, 30);
        const half = at(all, 20, 65), halfRaw = at(await run(s, { defringe: false }), 20, 65);
        const tol0 = PW.getData(await run(s, { tolerance: 0, softness: 0, defringe: false })).data;
        const picked = pickColour(s.canvas, 25, 25, 1), pickedBg = pickColour(s.canvas, 3, 3, 2);
        const green = await run(s, { color: picked });
        const g = at(green, 25, 25), gw = at(green, 2, 2);
        const trimmed = await run(s, { trim: true, margin: 0 });
        const big = t.small('white-bg.png', 300), bigOut = await run(big, {});
        return [
          { name: 'white pixels become transparent', ok: bg[3] === 0, info: 'alpha ' + bg[3] },
          { name: 'coloured pixels stay opaque and unchanged', ok: red[3] === 255 && red[0] === 0xd0 && red[1] === 0x20 && blue[3] === 255 && blue[2] === 0xd0, info: Array.from(red).join(',') },
          { name: 'every white pixel clears the enclosed hole, edge mode keeps it', ok: holeAll[3] === 0 && holeEdge[3] === 255, info: holeAll[3] + ' / ' + holeEdge[3] },
          { name: 'halo removal turns a grey edge pixel into half-transparent black', ok: half[3] > 90 && half[3] < 200 && half[0] < 40 && halfRaw[0] === 128, info: Array.from(half).join(',') + ' vs ' + Array.from(halfRaw).join(',') },
          { name: 'tolerance 0 with no smoothing removes only pure white', ok: tol0[(65 * 120 + 20) * 4 + 3] === 255 && tol0[3] === 0 },
          { name: 'eyedropper reads the clicked colour', ok: picked === '#d02020' && pickedBg === '#ffffff', info: picked + ' ' + pickedBg },
          { name: 'a picked colour is removed instead of white', ok: g[3] === 0 && gw[3] === 255, info: g[3] + ' / ' + gw[3] },
          { name: 'trim crops to the coloured content', ok: trimmed.width < 120 && trimmed.width >= 89 && trimmed.height <= 66, info: trimmed.width + ' × ' + trimmed.height },
          { name: 'sample logo on white loses its background', ok: t.stats(bigOut).transparent > 0.3 && at(bigOut, 1, 1)[3] === 0, info: t.stats(bigOut).transparent.toFixed(2) },
        ];
      })();
    },
  });

  PW.addStyle('remove-white-background', `
    .stage.rwb-armed .stage-canvas, .stage.rwb-armed .stage-view { cursor: crosshair; }
  `);
  PW.define('remove-white-background', Object.assign(tool, { testSample: 'white-bg.png', pickColour, removeColour }));
})(window.PW);
