/* Duotone: map the tones of a photo onto a gradient between a shadow colour and a highlight colour,
 * with an optional midtone colour (tritone), contrast, and an intensity mix with the original. */
(function (PW) {
  'use strict';

  const PAIRS = [
    { label: 'Ink and peach', sh: '#1b1f4b', hi: '#ffb38a' },
    { label: 'Ocean', sh: '#04263f', hi: '#7ee0d6' },
    { label: 'Berry pop', sh: '#3a0647', hi: '#ff5fa2' },
    { label: 'Lemon slate', sh: '#21333f', hi: '#f6e94c' },
    { label: 'Forest mint', sh: '#0e2a1f', hi: '#a8f0c6' },
    { label: 'Sunset', sh: '#4a0d2a', hi: '#ffc24a' },
    { label: 'Electric', sh: '#1d0b6b', hi: '#29e3ff' },
    { label: 'Rust', sh: '#2b140e', hi: '#f2a65a' },
    { label: 'Lavender', sh: '#2c2350', hi: '#e6d7ff' },
    { label: 'Coral teal', sh: '#004a52', hi: '#ff8a70' },
    { label: 'Newsprint', sh: '#1c1c1c', hi: '#efe6d2' },
    { label: 'Blueprint', sh: '#0b2a6b', hi: '#dfeaff' },
    { label: 'Tomato', sh: '#280808', hi: '#ff4d3a' },
    { label: 'Moss gold', sh: '#26301a', hi: '#e9c46a' },
  ];

  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  /** Build a 256-entry gradient LUT [r,g,b,...] from shadow -> (mid) -> highlight. */
  function gradientLUT(o) {
    const a = PW.hexToRgb(o.shadow), b = PW.hexToRgb(o.highlight), m = PW.hexToRgb(o.midtone);
    const lut = new Float32Array(256 * 3), mp = PW.clamp(o.midPos, 5, 95) / 100;
    for (let v = 0; v < 256; v++) {
      const t = v / 255;
      let c;
      if (!o.tritone) c = [a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t];
      else if (t <= mp) { const k = t / mp; c = [a.r + (m.r - a.r) * k, a.g + (m.g - a.g) * k, a.b + (m.b - a.b) * k]; }
      else { const k = (t - mp) / (1 - mp); c = [m.r + (b.r - m.r) * k, m.g + (b.g - m.g) * k, m.b + (b.b - m.b) * k]; }
      lut[v * 3] = c[0]; lut[v * 3 + 1] = c[1]; lut[v * 3 + 2] = c[2];
    }
    return lut;
  }
  /** Tone curve before the colour mapping: contrast (S-curve around the middle) and brightness. */
  function toneLUT(o) {
    const lut = new Uint8Array(256), k = o.contrast / 100, br = o.brightness / 100 * 0.5;
    for (let v = 0; v < 256; v++) {
      let t = v / 255 + br;
      t = PW.clamp(t, 0, 1);
      if (k > 0) { const p = 1 + k * 2.5; t = t < 0.5 ? 0.5 * Math.pow(2 * t, p) : 1 - 0.5 * Math.pow(2 - 2 * t, p); }
      else if (k < 0) t = 0.5 + (t - 0.5) * (1 + k * 0.8);
      lut[v] = Math.round(PW.clamp(t, 0, 1) * 255);
    }
    return lut;
  }

  function render(srcCanvas, o) {
    const id = PW.getData(srcCanvas), d = id.data, out = PW.newImageData(id.width, id.height), od = out.data;
    const g = gradientLUT(o), tone = toneLUT(o), mix = PW.clamp(o.intensity, 0, 100) / 100;
    for (let i = 0; i < d.length; i += 4) {
      let l = Math.round(lum(d[i], d[i + 1], d[i + 2]));
      if (o.invert) l = 255 - l;
      const j = tone[l] * 3;
      od[i] = d[i] + (g[j] - d[i]) * mix; od[i + 1] = d[i + 1] + (g[j + 1] - d[i + 1]) * mix; od[i + 2] = d[i + 2] + (g[j + 2] - d[i + 2]) * mix;
      od[i + 3] = d[i + 3];
    }
    return out;
  }

  PW.define('duotone', PW.simpleTool({
    title: 'Drop a photo to make a duotone',
    hint: 'Shadows take one colour and highlights another. Add a third colour for a tritone.',
    multiple: true,
    defaults: { shadow: '#1b1f4b', highlight: '#ffb38a', tritone: false, midtone: '#d6456b', midPos: 50, contrast: 10, brightness: 0, intensity: 100, invert: false, pair: 'Ink and peach' },
    controls: [
      { type: 'chips', key: 'pair', label: 'Colour pairs',
        options: PAIRS.map((p) => ({ label: p.label, value: p.label, swatch: 'linear-gradient(135deg,' + p.sh + ' 0 50%,' + p.hi + ' 50% 100%)' })),
        apply: (o, s) => { const p = PAIRS.find((x) => x.label === o.value); s.shadow = p.sh; s.highlight = p.hi; s.pair = p.label; } },
      { type: 'row', items: [
        { type: 'color', key: 'shadow', label: 'Shadows', swatches: ['#000000', '#1b1f4b', '#04263f', '#3a0647', '#0e2a1f', '#2b140e'] },
        { type: 'color', key: 'highlight', label: 'Highlights', swatches: ['#ffffff', '#ffb38a', '#7ee0d6', '#ff5fa2', '#f6e94c', '#29e3ff'] }] },
      { type: 'button', label: 'Swap colours', icon: 'arrow-left-right', onClick: (s, emit) => { const t = s.shadow; s.shadow = s.highlight; s.highlight = t; s.pair = null; emit('shadow'); } },
      { type: 'toggle', key: 'tritone', label: 'Add a midtone colour', hint: 'Three colours instead of two (tritone).' },
      { type: 'color', key: 'midtone', label: 'Midtones', when: (s) => s.tritone, swatches: ['#d6456b', '#e07a3f', '#3fa7a0', '#8a5cd6', '#9a9a9a'] },
      { type: 'slider', key: 'midPos', label: 'Midtone position', min: 5, max: 95, unit: '%', reset: 50, when: (s) => s.tritone },
      { type: 'section', label: 'Tone' },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 10 },
      { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'intensity', label: 'Intensity', min: 0, max: 100, unit: '%', reset: 100, hint: 'Lower values let the original colours show through.' },
      { type: 'toggle', key: 'invert', label: 'Invert tones', hint: 'Dark areas take the highlight colour.' },
    ],
    onOption(api, key) {
      if (key !== 'shadow' && key !== 'highlight') return;
      const p = PAIRS.find((x) => x.sh === api.opts.shadow && x.hi === api.opts.highlight);
      api.opts.pair = p ? p.label : null;
      api.panel.refresh();
    },
    process(src, o) { return render(src.canvas, o); },
    suffix: '-duotone',
    caption: (src, out, o) => src.name + ' · ' + o.shadow + ' to ' + o.highlight + (o.tritone ? ' via ' + o.midtone : ''),
    selfTest(t) {
      const def = this;
      const s = t.small('photo.jpg', 160);
      const run = (o) => PW.runProcess(def, s, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      return (async () => {
        const res = [];
        const A = { r: 20, g: 200, b: 60 }, B = { r: 240, g: 30, b: 180 };
        const d = PW.getData(await run({ shadow: '#14c83c', highlight: '#f01eb4', intensity: 100 })).data;
        let between = true;
        const inside = (v, a, b) => v >= Math.min(a, b) - 1 && v <= Math.max(a, b) + 1;
        for (let i = 0; i < d.length; i += 4) if (!inside(d[i], A.r, B.r) || !inside(d[i + 1], A.g, B.g) || !inside(d[i + 2], A.b, B.b)) { between = false; break; }
        // ...and on the line between them: the position t is the same for every channel.
        let onLine = true;
        for (let i = 0; i < d.length; i += 4 * 7) { const tr = (d[i] - A.r) / (B.r - A.r), tg = (d[i + 1] - A.g) / (B.g - A.g); if (Math.abs(tr - tg) > 0.02) { onLine = false; break; } }
        res.push({ name: 'output colours lie between the two chosen colours', ok: between && onLine });
        // Black pixel -> shadow colour, white pixel -> highlight colour; swap reverses that.
        const bw = PW.createCanvas(2, 1), x = PW.ctx2d(bw); x.fillStyle = '#000'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#fff'; x.fillRect(1, 0, 1, 1);
        const bsrc = PW.makeSource(bw, 'bw.png');
        const o1 = PW.getData(await PW.runProcess(def, bsrc, Object.assign({}, def.defaults, { shadow: '#102030', highlight: '#f0e0d0', contrast: 0 }))).data;
        const o2 = PW.getData(await PW.runProcess(def, bsrc, Object.assign({}, def.defaults, { shadow: '#f0e0d0', highlight: '#102030', contrast: 0 }))).data;
        res.push({ name: 'black maps to shadow, white to highlight, swap reverses', ok: o1[0] === 16 && o1[4] === 240 && o2[0] === 240 && o2[4] === 16, info: [o1[0], o1[4], o2[0], o2[4]].join(',') });
        // Tritone: mid grey takes the midtone colour.
        const g = PW.createCanvas(1, 1), gx = PW.ctx2d(g); gx.fillStyle = 'rgb(128,128,128)'; gx.fillRect(0, 0, 1, 1);
        const lumG = Math.round(0.2126 * 128 + 0.7152 * 128 + 0.0722 * 128);
        const tri = PW.getData(await PW.runProcess(def, PW.makeSource(g, 'g.png'), Object.assign({}, def.defaults, { tritone: true, midtone: '#00ff00', midPos: lumG / 255 * 100, contrast: 0, shadow: '#000000', highlight: '#ffffff' }))).data;
        res.push({ name: 'tritone puts the midtone colour in the middle', ok: tri[1] > 240 && tri[0] < 15 && tri[2] < 15, info: [tri[0], tri[1], tri[2]].join(',') });
        // Intensity 0 is the original; 50 is halfway.
        const z = await run({ intensity: 0 }), f = await run({ intensity: 100 }), hlf = await run({ intensity: 50 });
        res.push({ name: 'intensity mixes with the original', ok: t.diff(z, s.canvas) < 0.002 && Math.abs(t.diff(hlf, s.canvas) - t.diff(f, s.canvas) / 2) < 0.01 });
        res.push({ name: PAIRS.length + ' colour pair presets', ok: PAIRS.length >= 10 });
        return res;
      })();
    },
  }));
})(window.PW);
