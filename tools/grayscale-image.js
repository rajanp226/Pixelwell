/* Grayscale: turn colour into black and white with a choice of conversion methods,
 * a custom channel mix, partial strength, and contrast and brightness tweaks. Batch with ZIP export. */
(function (PW) {
  'use strict';

  const METHODS = [
    ['rec709', 'Luminosity (Rec. 709)'],
    ['rec601', 'Luma (Rec. 601)'],
    ['desaturate', 'Desaturate (perceptual L*)'],
    ['average', 'Average of R, G, B'],
    ['lightness', 'Lightness (min + max) / 2'],
    ['max', 'Brightest channel'],
    ['min', 'Darkest channel'],
    ['red', 'Red channel only'],
    ['green', 'Green channel only'],
    ['blue', 'Blue channel only'],
    ['custom', 'Custom channel mix'],
  ];

  // sRGB <-> linear lookups for the perceptual L* method.
  const LIN = new Float32Array(256);
  for (let v = 0; v < 256; v++) { const c = v / 255; LIN[v] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lstar(r, g, b) {
    const y = 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];
    const f = y > 216 / 24389 ? Math.cbrt(y) : (24389 / 27 * y + 16) / 116;
    return (116 * f - 16) * 2.55; // L* 0..100 shown as 0..255
  }

  /** Gray value 0..255 (unclamped float) for one pixel. */
  function grayFn(o) {
    switch (o.method) {
      case 'rec601': return (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
      case 'desaturate': return lstar;
      case 'average': return (r, g, b) => (r + g + b) / 3;
      case 'lightness': return (r, g, b) => (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
      case 'max': return (r, g, b) => Math.max(r, g, b);
      case 'min': return (r, g, b) => Math.min(r, g, b);
      case 'red': return (r) => r;
      case 'green': return (r, g) => g;
      case 'blue': return (r, g, b) => b;
      case 'custom': {
        let wr = o.mixR / 100, wg = o.mixG / 100, wb = o.mixB / 100;
        if (o.mixNormalize) { const s = wr + wg + wb; if (Math.abs(s) > 1e-6) { wr /= s; wg /= s; wb /= s; } }
        return (r, g, b) => wr * r + wg * g + wb * b;
      }
      default: return (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
  }

  /** Brightness (-100..100) then contrast (-100..100) as a 256-entry table. */
  function toneLUT(brightness, contrast) {
    const lut = new Float32Array(256);
    const c = contrast * 2.55, f = (259 * (c + 255)) / (255 * (259 - c)), b = brightness * 1.28;
    for (let v = 0; v < 256; v++) lut[v] = PW.clamp((v + b - 128) * f + 128, 0, 255);
    return lut;
  }

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    const gray = grayFn(o), lut = toneLUT(o.brightness, o.contrast), k = PW.clamp(o.amount, 0, 100) / 100;
    const plain = !o.brightness && !o.contrast;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      let v = PW.clamp(gray(r, g, b), 0, 255);
      if (o.invert) v = 255 - v;
      if (!plain) v = lut[Math.round(v)];
      if (k >= 1) { d[i] = d[i + 1] = d[i + 2] = v; }
      else { d[i] = r + (v - r) * k; d[i + 1] = g + (v - g) * k; d[i + 2] = b + (v - b) * k; }
    }
    return id;
  }

  PW.define('grayscale-image', PW.simpleTool({
    title: 'Drop photos to make them black and white',
    hint: 'Add one image or a whole batch. Every image gets the same settings, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { method: 'rec709', amount: 100, brightness: 0, contrast: 0, invert: false, mixR: 40, mixG: 40, mixB: 20, mixNormalize: true },
    presets: [
      { label: 'Classic', values: { method: 'rec709', amount: 100, brightness: 0, contrast: 0, invert: false } },
      { label: 'Punchy', values: { method: 'desaturate', amount: 100, brightness: 0, contrast: 35, invert: false } },
      { label: 'Soft matte', values: { method: 'average', amount: 100, brightness: 12, contrast: -25, invert: false } },
      { label: 'Red filter skies', values: { method: 'custom', mixR: 90, mixG: 30, mixB: -20, mixNormalize: true, amount: 100, brightness: 0, contrast: 20, invert: false } },
      { label: 'Infrared look', values: { method: 'custom', mixR: -40, mixG: 160, mixB: -20, mixNormalize: true, amount: 100, brightness: 5, contrast: 25, invert: false } },
      { label: 'Muted colour', values: { method: 'rec709', amount: 60, brightness: 0, contrast: 0, invert: false } },
    ],
    controls: [
      { type: 'select', key: 'method', label: 'Method', options: METHODS,
        hint: 'Luminosity matches how bright colours look to the eye. Single channels act like a coloured lens filter.' },
      { type: 'section', label: 'Channel mix', aside: 'percent of each channel', when: (s) => s.method === 'custom' },
      { type: 'slider', key: 'mixR', label: 'Red', min: -200, max: 300, unit: '%', reset: 40, when: (s) => s.method === 'custom' },
      { type: 'slider', key: 'mixG', label: 'Green', min: -200, max: 300, unit: '%', reset: 40, when: (s) => s.method === 'custom' },
      { type: 'slider', key: 'mixB', label: 'Blue', min: -200, max: 300, unit: '%', reset: 20, when: (s) => s.method === 'custom' },
      { type: 'toggle', key: 'mixNormalize', label: 'Keep overall brightness', hint: 'Scales the mix so it adds up to 100%.', when: (s) => s.method === 'custom' },
      { type: 'section', label: 'Adjust' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100, hint: 'Below 100% keeps some of the original colour.' },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -100, max: 100, reset: 0 },
      { type: 'slider', key: 'brightness', label: 'Brightness', min: -100, max: 100, reset: 0 },
      { type: 'toggle', key: 'invert', label: 'Invert tones', hint: 'A black and white negative.' },
      { type: 'note', text: 'Transparency is kept as it is.' },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-grayscale',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · ' + (METHODS.find((m) => m[0] === o.method) || METHODS[0])[1] + (o.amount < 100 ? ', ' + o.amount + '%' : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      return (async () => {
        const s = t.small('photo.jpg', 200);
        const out = await run(s, {});
        const d = PW.getData(out).data; let allGray = true;
        for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i + 1] !== d[i + 2]) { allGray = false; break; }
        // Known colours: pure red, pure green, pure blue, half-transparent white
        const k = PW.createCanvas(4, 1), kd = PW.newImageData(4, 1);
        kd.data.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 128]);
        PW.putData(kd, k);
        const ks = PW.makeSource(k, 'k.png');
        const lum = await run(ks, {});
        const redCh = await run(ks, { method: 'red' });
        const none = await run(s, { amount: 0 });
        const inv = await run(ks, { invert: true });
        return [
          { name: 'every pixel has R = G = B', ok: allGray },
          { name: 'Rec. 709 maps pure green to 182', ok: px(lum, 1, 0)[0] === 182, info: String(px(lum, 1, 0)) },
          { name: 'red channel method maps pure red to 255 and green to 0', ok: px(redCh, 0, 0)[0] === 255 && px(redCh, 1, 0)[0] === 0 },
          { name: 'strength 0 leaves the image unchanged', ok: t.diff(none, s.canvas) < 0.002 },
          { name: 'alpha is kept', ok: Math.abs(px(lum, 3, 0)[3] - 128) <= 1 },
          { name: 'invert turns white black', ok: px(inv, 3, 0)[0] <= 1 },
        ];
      })();
    },
  }));
})(window.PW);
