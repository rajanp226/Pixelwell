/* Hue Shift: rotate colours around the wheel, with saturation and lightness, optionally only within one
 * colour range (reds, yellows, greens, cyans, blues, magentas or any centre you pick) with a soft edge.
 * A spectrum strip shows where every colour ends up. Batch with ZIP export. */
(function (PW) {
  'use strict';
  const h = PW.h;

  PW.addStyle('hue-shift', [
    '.hs-strip{display:grid;gap:4px}',
    '.hs-strip div{height:14px;border-radius:999px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}',
    '.hs-strip small{font:500 11.5px/1.2 var(--font);color:var(--muted)}',
  ].join(''));

  const RANGES = [['all', 'All colours'], ['reds', 'Reds'], ['yellows', 'Yellows'], ['greens', 'Greens'], ['cyans', 'Cyans'], ['blues', 'Blues'], ['magentas', 'Magentas'], ['custom', 'Pick a hue']];
  const CENTRES = { reds: 0, yellows: 60, greens: 120, cyans: 180, blues: 240, magentas: 300 };

  /** Returns a function (r, g, b, out) -> writes shifted rgb (0..255) into out. */
  function shifter(o) {
    const sel = o.range !== 'all';
    const centre = o.range === 'custom' ? o.centre : CENTRES[o.range] || 0;
    const half = o.width / 2, feather = Math.max(0.0001, o.feather);
    const dh = o.hue, ks = o.saturation / 100, kl = o.lightness / 100;
    const keep = o.keepLuma;
    return function (R, G, B, out) {
      const r = R / 255, g = G / 255, b = B / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      let l = (mx + mn) / 2, s = 0, hh = 0;
      if (d > 0) {
        s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        hh *= 60;
      }
      let w = 1;
      if (sel) {
        let dist = Math.abs(hh - centre) % 360; if (dist > 180) dist = 360 - dist;
        if (dist > half + feather) w = 0;
        else if (dist > half) { const f = 1 - (dist - half) / feather; w = f * f * (3 - 2 * f); }
        // Grays have no real hue, so they are left out of a colour range.
        const sw = Math.min(1, s * 8); w *= sw;
        if (w <= 0) { out[0] = R; out[1] = G; out[2] = B; return; }
      }
      hh += dh * w;
      if (ks) s = Math.min(1, Math.max(0, s * (1 + ks * w)));
      if (kl > 0) l = l + (1 - l) * kl * w; else if (kl < 0) l = l * (1 + kl * w);
      let nr, ng, nb;
      if (s === 0) { nr = ng = nb = l; }
      else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, H = ((((hh % 360) + 360) % 360)) / 360;
        const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
        nr = f(H + 1 / 3); ng = f(H); nb = f(H - 1 / 3);
      }
      nr *= 255; ng *= 255; nb *= 255;
      if (keep) {
        const y0 = 0.2126 * R + 0.7152 * G + 0.0722 * B, y1 = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
        if (y1 > 0.5) {
          let f = y0 / y1; const m = Math.max(nr, ng, nb); if (m * f > 255) f = 255 / m;
          nr *= f; ng *= f; nb *= f;
        }
      }
      out[0] = nr; out[1] = ng; out[2] = nb;
    };
  }

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    if (!o.hue && !o.saturation && !o.lightness) return id;
    const fn = shifter(o), t = [0, 0, 0], k = PW.clamp(o.amount, 0, 100) / 100;
    const cache = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], key = (r << 16) | (g << 8) | b;
      let v = cache.get(key);
      if (v === undefined) {
        fn(r, g, b, t); v = [t[0], t[1], t[2]];
        if (cache.size < 300000) cache.set(key, v);
      }
      d[i] = r + (v[0] - r) * k; d[i + 1] = g + (v[1] - g) * k; d[i + 2] = b + (v[2] - b) * k;
    }
    return id;
  }

  /** CSS gradients for the spectrum strip: the wheel before and after the shift. */
  function strip(o) {
    const fn = shifter(o), t = [0, 0, 0], a = [], b = [];
    for (let i = 0; i <= 24; i++) {
      const c = PW.hslToRgb(i * 15, 1, 0.5);
      a.push(PW.rgbToHex(c.r, c.g, c.b));
      fn(c.r, c.g, c.b, t);
      const k = PW.clamp(o.amount, 0, 100) / 100;
      b.push(PW.rgbToHex(c.r + (t[0] - c.r) * k, c.g + (t[1] - c.g) * k, c.b + (t[2] - c.b) * k));
    }
    return ['linear-gradient(90deg,' + a.join(',') + ')', 'linear-gradient(90deg,' + b.join(',') + ')'];
  }

  PW.define('hue-shift', PW.simpleTool({
    title: 'Drop images to shift their colours',
    hint: 'Add one image or a whole batch. Every image gets the same shift, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { hue: 60, saturation: 0, lightness: 0, range: 'all', centre: 30, width: 60, feather: 30, keepLuma: false, amount: 100 },
    presets: [
      { label: 'Opposite colours', values: { hue: 180, saturation: 0, lightness: 0, range: 'all', keepLuma: false, amount: 100 } },
      { label: 'Warmer', values: { hue: -12, saturation: 8, lightness: 0, range: 'all', keepLuma: false, amount: 100 } },
      { label: 'Cooler', values: { hue: 15, saturation: 0, lightness: 0, range: 'all', keepLuma: false, amount: 100 } },
      { label: 'Autumn leaves', values: { hue: -70, saturation: 15, lightness: 0, range: 'greens', width: 80, feather: 30, keepLuma: true, amount: 100 } },
      { label: 'Teal skies', values: { hue: -25, saturation: 10, lightness: 0, range: 'blues', width: 70, feather: 30, keepLuma: false, amount: 100 } },
      { label: 'Pink to purple', values: { hue: -40, saturation: 0, lightness: 0, range: 'magentas', width: 70, feather: 30, keepLuma: false, amount: 100 } },
      { label: 'Psychedelic', values: { hue: 120, saturation: 40, lightness: 0, range: 'all', keepLuma: false, amount: 100 } },
    ],
    controls: [
      { type: 'slider', key: 'hue', label: 'Hue', min: -180, max: 180, unit: '°', reset: 0, hint: '120° turns red into green, 180° gives the opposite colour.' },
      { type: 'slider', key: 'saturation', label: 'Saturation', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'lightness', label: 'Lightness', min: -100, max: 100, reset: 0 },
      { type: 'custom', render: () => {
        const before = h('div'), after = h('div');
        const el = h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Colour wheel')),
          h('div', { class: 'hs-strip' }, h('small', null, 'Before'), before, h('small', null, 'After'), after));
        el._a = before; el._b = after;
        return el;
      }, sync: (el, s) => { const g = strip(s); el._a.style.background = g[0]; el._b.style.background = g[1]; } },
      { type: 'section', label: 'Colour range' },
      { type: 'select', key: 'range', label: 'Change', options: RANGES, hint: 'Pick one range to shift only those colours and leave the rest alone.' },
      { type: 'slider', key: 'centre', label: 'Centre hue', min: 0, max: 359, unit: '°', reset: 30, when: (s) => s.range === 'custom' },
      { type: 'slider', key: 'width', label: 'Range width', min: 10, max: 180, unit: '°', reset: 60, when: (s) => s.range !== 'all' },
      { type: 'slider', key: 'feather', label: 'Soft edge', min: 0, max: 90, unit: '°', reset: 30, when: (s) => s.range !== 'all' },
      { type: 'section', label: 'Finish' },
      { type: 'toggle', key: 'keepLuma', label: 'Keep brightness', hint: 'Stops yellows going dark and blues going bright when hues move.' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100 },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-hue',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · hue ' + (o.hue > 0 ? '+' : '') + o.hue + '°' + (o.range !== 'all' ? ' on ' + (RANGES.find((r) => r[0] === o.range) || RANGES[0])[1].toLowerCase() : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const k = PW.createCanvas(4, 1), kd = PW.newImageData(4, 1);
      kd.data.set([255, 0, 0, 255, 0, 0, 255, 255, 128, 128, 128, 255, 200, 120, 60, 255]);
      PW.putData(kd, k);
      const ks = PW.makeSource(k, 'k.png');
      return (async () => {
        const s = t.small('photo.jpg', 160);
        const r120 = await run(ks, { hue: 120 });
        const r240 = await run(ks, { hue: -120 });
        const blues = await run(ks, { hue: 120, range: 'blues', width: 60, feather: 0 });
        const desat = await run(ks, { hue: 0, saturation: -100 });
        const there = await run(s, { hue: 180 });
        const back = await run(PW.makeSource(there, 'x.png'), { hue: -180 });
        const d = PW.getData(desat).data; let gray = true;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[i + 1]) > 1 || Math.abs(d[i + 1] - d[i + 2]) > 1) gray = false;
        return [
          { name: 'hue +120 turns pure red into pure green', ok: px(r120, 0, 0).join() === '0,255,0,255', info: String(px(r120, 0, 0)) },
          { name: 'hue -120 turns pure red into pure blue', ok: px(r240, 0, 0).join() === '0,0,255,255' },
          { name: 'blues only: blue moves, red and gray stay', ok: px(blues, 0, 0).join() === '255,0,0,255' && px(blues, 1, 0).join() === '255,0,0,255' && px(blues, 2, 0).join() === '128,128,128,255', info: String(px(blues, 1, 0)) },
          { name: 'saturation -100 gives gray', ok: gray },
          { name: 'gray stays gray under any hue shift', ok: px(r120, 2, 0).join() === '128,128,128,255' },
          { name: 'shifting 180 and back returns the original', ok: t.diff(back, s.canvas) < 0.004, info: t.diff(back, s.canvas).toFixed(4) },
        ];
      })();
    },
  }));
})(window.PW);
