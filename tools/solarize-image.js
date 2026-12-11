/* Solarize: the darkroom effect that flips part of the tone range. Invert above or below a threshold,
 * or a smooth peak curve (Sabattier style), in colour, gray or brightness only, with strength,
 * optional contrast stretch afterwards, and a live curve preview. Batch with ZIP export. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('solarize-image', [
    '.sol-curve{border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);overflow:hidden;max-width:240px}',
    '.sol-curve canvas{display:block;width:100%;aspect-ratio:1}',
  ].join(''));

  /** Solarize curve as a 256-entry table (before strength). */
  function curveLUT(o) {
    const t = PW.clamp(o.threshold, 0, 255), lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      let out;
      if (o.mode === 'below') out = v < t ? 255 - v : v;
      else if (o.mode === 'peak') out = v <= t ? (t ? (v * 255) / t : 255) : (255 - t ? ((255 - v) * 255) / (255 - t) : 255);
      else out = v > t ? 255 - v : v;
      lut[v] = out;
    }
    return lut;
  }

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    const lut = curveLUT(o), k = PW.clamp(o.amount, 0, 100) / 100;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      let nr, ng, nb;
      if (o.result === 'gray') {
        const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b), v = lut[y];
        nr = y + (v - y) * k; ng = nb = nr;
      } else if (o.result === 'luma') {
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, ny = lut[Math.round(y)];
        // Move the colour to its new brightness while keeping its hue: shift all channels by the same amount.
        let s = ny - y;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mx + s > 255) s = 255 - mx; if (mn + s < 0) s = -mn;
        nr = r + s * k; ng = g + s * k; nb = b + s * k;
      } else {
        nr = r + (lut[r] - r) * k; ng = g + (lut[g] - g) * k; nb = b + (lut[b] - b) * k;
      }
      d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
    }
    if (o.stretch) {
      // Solarized images sit in a narrow tone range; stretch them back to full black and white (1% clip).
      const hist = new Uint32Array(256); let n = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 16) continue; hist[d[i]]++; hist[d[i + 1]]++; hist[d[i + 2]]++; n += 3; }
      let lo = 0, hi = 255, acc = 0;
      while (lo < 255 && (acc += hist[lo]) < n * 0.005) lo++;
      acc = 0; while (hi > 0 && (acc += hist[hi]) < n * 0.005) hi--;
      if (hi - lo > 4) {
        const f = 255 / (hi - lo);
        for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] - lo) * f; d[i + 1] = (d[i + 1] - lo) * f; d[i + 2] = (d[i + 2] - lo) * f; }
      }
    }
    return id;
  }

  function drawCurve(el, o) {
    const c = el._canvas, x = PW.ctx2d(c), W = c.width, H = c.height, pad = 10;
    const css = (typeof getComputedStyle === 'function') ? getComputedStyle(document.documentElement) : null;
    const v = (n, f) => (css && css.getPropertyValue(n).trim()) || f;
    x.clearRect(0, 0, W, H);
    x.strokeStyle = v('--line', '#ddd'); x.lineWidth = 1;
    for (let q = 0; q <= 4; q++) {
      const p = pad + ((W - pad * 2) * q) / 4;
      x.beginPath(); x.moveTo(p, pad); x.lineTo(p, H - pad); x.stroke();
      x.beginPath(); x.moveTo(pad, p); x.lineTo(W - pad, p); x.stroke();
    }
    const tx = pad + (o.threshold / 255) * (W - pad * 2);
    x.setLineDash([4, 4]); x.strokeStyle = v('--persimmon', '#e4572e');
    x.beginPath(); x.moveTo(tx, pad); x.lineTo(tx, H - pad); x.stroke(); x.setLineDash([]);
    const lut = curveLUT(o), k = PW.clamp(o.amount, 0, 100) / 100;
    x.strokeStyle = v('--ink', '#1f1c18'); x.lineWidth = 3; x.lineJoin = 'round'; x.beginPath();
    for (let i = 0; i < 256; i++) {
      const y = (i + (lut[i] - i) * k) / 255, px = pad + (i / 255) * (W - pad * 2), py = H - pad - y * (H - pad * 2);
      if (i) x.lineTo(px, py); else x.moveTo(px, py);
    }
    x.stroke();
  }

  PW.define('solarize-image', PW.simpleTool({
    title: 'Drop images to solarize them',
    hint: 'Add one image or a whole batch. Every image gets the same curve, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { mode: 'above', threshold: 128, result: 'color', amount: 100, stretch: false },
    presets: [
      { label: 'Classic', values: { mode: 'above', threshold: 128, result: 'color', amount: 100, stretch: false } },
      { label: 'Man Ray', values: { mode: 'peak', threshold: 140, result: 'gray', amount: 100, stretch: true } },
      { label: 'Psychedelic', values: { mode: 'peak', threshold: 100, result: 'color', amount: 100, stretch: true } },
      { label: 'Dark flip', values: { mode: 'below', threshold: 90, result: 'color', amount: 100, stretch: false } },
      { label: 'Silver print', values: { mode: 'above', threshold: 170, result: 'gray', amount: 100, stretch: true } },
      { label: 'Gentle', values: { mode: 'above', threshold: 180, result: 'luma', amount: 60, stretch: false } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Flip', options: [['above', 'Above'], ['below', 'Below'], ['peak', 'Peak curve']],
        hint: 'Above inverts the highlights, the classic look. Below inverts the shadows. Peak curve is a smooth darkroom-style turn.' },
      { type: 'slider', key: 'threshold', label: 'Threshold', min: 0, max: 255, reset: 128 },
      { type: 'seg', key: 'result', label: 'Apply to', options: [['color', 'Each channel'], ['luma', 'Brightness'], ['gray', 'Gray']],
        hint: 'Each channel gives wild colours. Brightness keeps hues. Gray is the black and white print look.' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100 },
      { type: 'toggle', key: 'stretch', label: 'Stretch contrast after', hint: 'Solarizing flattens tones. This brings back full blacks and whites.' },
      { type: 'custom', render: () => {
        const c = PW.createCanvas(360, 360);
        const el = h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Curve'), h('span', { class: 'field-value' }, 'input → output')), h('div', { class: 'sol-curve' }, c));
        el._canvas = c;
        return el;
      }, sync: (el, s) => drawCurve(el, s) },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-solarized',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · solarized ' + (o.mode === 'peak' ? 'peak' : o.mode) + ' ' + o.threshold,
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const k = PW.createCanvas(3, 1), kd = PW.newImageData(3, 1);
      kd.data.set([200, 200, 200, 255, 100, 100, 100, 255, 230, 60, 20, 255]);
      PW.putData(kd, k);
      const ks = PW.makeSource(k, 'k.png');
      return (async () => {
        const s = t.small('photo.jpg', 160);
        const above = await run(ks, { mode: 'above', threshold: 128 });
        const below = await run(ks, { mode: 'below', threshold: 128 });
        const none = await run(s, { amount: 0 });
        const gray = await run(s, { result: 'gray' });
        const peak = await run(ks, { mode: 'peak', threshold: 200 });
        const d = PW.getData(gray).data; let isGray = true;
        for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) { isGray = false; break; }
        return [
          { name: 'above 128: 200 becomes 55, 100 stays', ok: px(above, 0, 0)[0] === 55 && px(above, 1, 0)[0] === 100 },
          { name: 'per channel: (230, 60, 20) becomes (25, 60, 20)', ok: px(above, 2, 0).slice(0, 3).join() === '25,60,20' },
          { name: 'below 128: 100 becomes 155, 200 stays', ok: px(below, 1, 0)[0] === 155 && px(below, 0, 0)[0] === 200 },
          { name: 'peak curve puts the threshold at white', ok: px(peak, 0, 0)[0] === 255 },
          { name: 'strength 0 leaves the image unchanged', ok: t.diff(none, s.canvas) < 0.002 },
          { name: 'gray result has R = G = B', ok: isGray },
        ];
      })();
    },
  }));
})(window.PW);
