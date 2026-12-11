/* Gamma Correction: lift or deepen the midtones with a power curve. One gamma for all channels or one per
 * channel, applied to RGB or to brightness only, an auto setting, and a live curve preview. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('gamma-correction', [
    '.gam-curve{border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);overflow:hidden;max-width:240px}',
    '.gam-curve canvas{display:block;width:100%;aspect-ratio:1}',
    '.gam-legend{display:flex;gap:12px;margin-top:6px;font:500 12px/1.3 var(--font);color:var(--muted)}',
    '.gam-legend i{display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle}',
  ].join(''));

  /** 256-entry table for out = in ^ (1 / gamma). Gamma above 1 brightens the midtones. */
  function lut(gamma) {
    const t = new Float32Array(256), e = 1 / Math.max(0.01, gamma);
    for (let v = 0; v < 256; v++) t[v] = 255 * Math.pow(v / 255, e);
    return t;
  }
  const gammas = (o) => (o.perChannel ? [o.gR, o.gG, o.gB] : [o.gamma, o.gamma, o.gamma]);

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    const [lr, lg, lb] = gammas(o).map(lut);
    const k = PW.clamp(o.amount, 0, 100) / 100;
    if (o.target === 'luma' && !o.perChannel) {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2], y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (y <= 0) continue;
        // Interpolate the curve at the exact luminance, then scale the colour so its hue and saturation stay put.
        const y0 = Math.floor(y), y1 = Math.min(255, y0 + 1), ny = lr[y0] + (lr[y1] - lr[y0]) * (y - y0);
        let f = ny / y;
        const mx = Math.max(r, g, b); if (mx * f > 255) f = 255 / mx;
        d[i] = r + (r * f - r) * k; d[i + 1] = g + (g * f - g) * k; d[i + 2] = b + (b * f - b) * k;
      }
    } else {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = r + (lr[r] - r) * k; d[i + 1] = g + (lg[g] - g) * k; d[i + 2] = b + (lb[b] - b) * k;
      }
    }
    return id;
  }

  /** Gamma that moves the average brightness to mid gray (0.5). */
  function autoGamma(canvas) {
    const f = PW.fit(canvas.width, canvas.height, 256, 256);
    const d = PW.getData(PW.cloneCanvas(canvas, f.width, f.height)).data;
    let s = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 16) continue; s += Math.log(Math.max(1, 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255); n++; }
    if (!n) return 1;
    const mean = Math.exp(s / n); // geometric mean matches how a power curve moves tones
    if (mean <= 0 || mean >= 1) return 1;
    return Math.round(PW.clamp(Math.log(mean) / Math.log(0.5), 0.1, 5) * 100) / 100;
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
    x.setLineDash([4, 4]); x.strokeStyle = v('--faint', '#aaa');
    x.beginPath(); x.moveTo(pad, H - pad); x.lineTo(W - pad, pad); x.stroke(); x.setLineDash([]);
    const plot = (gm, col) => {
      x.strokeStyle = col; x.lineWidth = 3; x.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = i / 64, y = Math.pow(t, 1 / Math.max(0.01, gm));
        const px = pad + t * (W - pad * 2), py = H - pad - y * (H - pad * 2);
        if (i) x.lineTo(px, py); else x.moveTo(px, py);
      }
      x.stroke();
    };
    if (o.perChannel) { plot(o.gR, '#e0453a'); plot(o.gG, '#2f9e5a'); plot(o.gB, '#2f6fd0'); }
    else plot(o.gamma, v('--ink', '#1f1c18'));
    el._legend.hidden = !o.perChannel;
  }

  let apiRef = null;

  PW.define('gamma-correction', PW.simpleTool({
    title: 'Drop images to correct their gamma',
    hint: 'Add one image or a whole batch. Every image gets the same curve, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { gamma: 1.4, perChannel: false, gR: 1, gG: 1, gB: 1, target: 'rgb', amount: 100 },
    presets: [
      { label: 'Lift shadows', values: { gamma: 1.6, perChannel: false, target: 'rgb', amount: 100 } },
      { label: 'Deepen', values: { gamma: 0.7, perChannel: false, target: 'rgb', amount: 100 } },
      { label: 'Linear to sRGB (2.2)', values: { gamma: 2.2, perChannel: false, target: 'rgb', amount: 100 } },
      { label: 'sRGB to linear (0.45)', values: { gamma: 0.4545, perChannel: false, target: 'rgb', amount: 100 } },
      { label: 'Brighten, keep colour', values: { gamma: 1.5, perChannel: false, target: 'luma', amount: 100 } },
      { label: 'Warm midtones', values: { perChannel: true, gR: 1.15, gG: 1.0, gB: 0.85, target: 'rgb', amount: 100 } },
      { label: 'Cool midtones', values: { perChannel: true, gR: 0.88, gG: 1.0, gB: 1.15, target: 'rgb', amount: 100 } },
    ],
    controls: [
      { type: 'slider', key: 'gamma', label: 'Gamma', min: 0.1, max: 5, step: 0.01, reset: 1, when: (s) => !s.perChannel, hint: 'Above 1 brightens the midtones. Below 1 deepens them. Black and white stay put.' },
      { type: 'button', label: 'Auto gamma', icon: 'wand-sparkles', when: (s) => !s.perChannel, onClick: (s, emit) => {
        const src = apiRef && apiRef.sources[apiRef.selected];
        if (!src) return;
        s.gamma = autoGamma(src.canvas); emit('gamma');
        PW.toast('Gamma set to ' + s.gamma.toFixed(2));
      } },
      { type: 'toggle', key: 'perChannel', label: 'Separate gamma for red, green and blue', hint: 'Handy for fixing a colour cast in the midtones.' },
      { type: 'slider', key: 'gR', label: 'Red gamma', min: 0.1, max: 5, step: 0.01, reset: 1, when: (s) => s.perChannel },
      { type: 'slider', key: 'gG', label: 'Green gamma', min: 0.1, max: 5, step: 0.01, reset: 1, when: (s) => s.perChannel },
      { type: 'slider', key: 'gB', label: 'Blue gamma', min: 0.1, max: 5, step: 0.01, reset: 1, when: (s) => s.perChannel },
      { type: 'seg', key: 'target', label: 'Apply to', options: [['rgb', 'Each channel'], ['luma', 'Brightness only']], when: (s) => !s.perChannel,
        hint: 'Brightness only keeps colours from getting washed out or more saturated.' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100 },
      { type: 'custom', render: () => {
        const c = PW.createCanvas(360, 360);
        const legend = h('div', { class: 'gam-legend', hidden: true },
          h('span', null, h('i', { style: { background: '#e0453a' } }), 'Red'), h('span', null, h('i', { style: { background: '#2f9e5a' } }), 'Green'), h('span', null, h('i', { style: { background: '#2f6fd0' } }), 'Blue'));
        const el = h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Curve'), h('span', { class: 'field-value' }, 'input → output')), h('div', { class: 'gam-curve' }, c), legend);
        el._canvas = c; el._legend = legend;
        return el;
      }, sync: (el, s) => drawCurve(el, s) },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-gamma',
    setup(api) { apiRef = api; },
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · gamma ' + (o.perChannel ? [o.gR, o.gG, o.gB].map((g) => (+g).toFixed(2)).join(' / ') : (+o.gamma).toFixed(2)),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const k = PW.createCanvas(4, 1), kd = PW.newImageData(4, 1);
      kd.data.set([64, 64, 64, 255, 0, 0, 0, 255, 255, 255, 255, 255, 200, 80, 40, 255]);
      PW.putData(kd, k);
      const ks = PW.makeSource(k, 'k.png');
      return (async () => {
        const s = t.small('photo.jpg', 160);
        const one = await run(s, { gamma: 1 });
        const g2 = await run(ks, { gamma: 2 });
        const red = await run(ks, { perChannel: true, gR: 2, gG: 1, gB: 1 });
        const luma = await run(ks, { gamma: 2, target: 'luma' });
        const c = px(luma, 3, 0), ratioIn = 80 / 200, ratioOut = c[1] / c[0];
        const dark = PW.createCanvas(40, 40), dx = PW.ctx2d(dark); dx.fillStyle = 'rgb(40,40,40)'; dx.fillRect(0, 0, 40, 40);
        const ag = autoGamma(dark);
        return [
          { name: 'gamma 1 changes nothing', ok: t.diff(one, s.canvas) < 0.001 },
          { name: 'gamma 2 maps 64 to 128, keeps black and white', ok: px(g2, 0, 0)[0] === 128 && px(g2, 1, 0)[0] === 0 && px(g2, 2, 0)[0] === 255, info: String(px(g2, 0, 0)) },
          { name: 'per-channel gamma only changes red', ok: px(red, 3, 0).join() === '226,80,40,255', info: String(px(red, 3, 0)) },
          { name: 'brightness only keeps the colour ratio', ok: c[0] > 200 && Math.abs(ratioOut - ratioIn) < 0.02, info: String(c) },
          { name: 'auto gamma brightens a dark image', ok: ag > 1.5, info: String(ag) },
        ];
      })();
    },
  }));
})(window.PW);
