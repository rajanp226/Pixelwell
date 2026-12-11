/* Colorize: tint a whole image with one colour. Tint that keeps brightness, monotone, multiply, screen,
 * overlay and soft light, with strength and the option to keep highlights (and shadows) clean. */
(function (PW) {
  'use strict';

  const SWATCHES = ['#e4572e', '#f2a541', '#e9c46a', '#3d9970', '#2a9d8f', '#2f6fb0', '#5b4bbf', '#c2457a', '#8a5a3c', '#1f2a5a'];
  const MODES = [['color', 'Tint (keeps brightness)'], ['mono', 'Monotone'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['softlight', 'Soft light']];

  // W3C compositing helpers for the "color" blend mode, on 0..1 values.
  const lumW = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  function setLum(r, g, b, l, out) {
    const d = l - lumW(r, g, b);
    r += d; g += d; b += d;
    const L = lumW(r, g, b), n = Math.min(r, g, b), x = Math.max(r, g, b);
    if (n < 0) { const k = L / (L - n || 1); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
    if (x > 1) { const k = (1 - L) / (x - L || 1); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
    out[0] = r; out[1] = g; out[2] = b;
  }
  const overlay = (b, s) => (b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s));
  const softLight = (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b));

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    const c = PW.hexToRgb(o.color), cr = c.r / 255, cg = c.g / 255, cb = c.b / 255;
    const k = PW.clamp(o.amount, 0, 100) / 100;
    const t = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      let nr, ng, nb;
      switch (o.mode) {
        case 'mono': {
          const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (l < 0.5) { const q = l * 2; nr = cr * q; ng = cg * q; nb = cb * q; }
          else { const q = (l - 0.5) * 2; nr = cr + (1 - cr) * q; ng = cg + (1 - cg) * q; nb = cb + (1 - cb) * q; }
          break;
        }
        case 'multiply': nr = r * cr; ng = g * cg; nb = b * cb; break;
        case 'screen': nr = 1 - (1 - r) * (1 - cr); ng = 1 - (1 - g) * (1 - cg); nb = 1 - (1 - b) * (1 - cb); break;
        case 'overlay': nr = overlay(r, cr); ng = overlay(g, cg); nb = overlay(b, cb); break;
        case 'softlight': nr = softLight(r, cr); ng = softLight(g, cg); nb = softLight(b, cb); break;
        default: setLum(cr, cg, cb, lumW(r, g, b), t); nr = t[0]; ng = t[1]; nb = t[2];
      }
      let w = k;
      if (o.keepHighlights || o.keepShadows) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (o.keepHighlights && l > 0.7) { const f = Math.min(1, (l - 0.7) / 0.25); w *= 1 - f * f * (3 - 2 * f); }
        if (o.keepShadows && l < 0.3) { const f = Math.min(1, (0.3 - l) / 0.25); w *= 1 - f * f * (3 - 2 * f); }
      }
      d[i] = (r + (nr - r) * w) * 255; d[i + 1] = (g + (ng - g) * w) * 255; d[i + 2] = (b + (nb - b) * w) * 255;
    }
    return id;
  }

  PW.define('colorize-image', PW.simpleTool({
    title: 'Drop images to tint them with a colour',
    hint: 'Add one image or a whole batch. Every image gets the same colour, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { color: '#2f6fb0', mode: 'color', amount: 100, keepHighlights: false, keepShadows: false },
    presets: [
      { label: 'Cyanotype', swatch: '#1f4e8c', values: { color: '#1f4e8c', mode: 'mono', amount: 100, keepHighlights: false, keepShadows: false } },
      { label: 'Rose', swatch: '#c2457a', values: { color: '#c2457a', mode: 'color', amount: 80, keepHighlights: true, keepShadows: false } },
      { label: 'Golden', swatch: '#e9a53a', values: { color: '#e9a53a', mode: 'softlight', amount: 100, keepHighlights: false, keepShadows: false } },
      { label: 'Mint', swatch: '#3d9970', values: { color: '#3d9970', mode: 'color', amount: 70, keepHighlights: true, keepShadows: true } },
      { label: 'Night', swatch: '#3a4ea0', values: { color: '#3a4ea0', mode: 'multiply', amount: 85, keepHighlights: false, keepShadows: false } },
      { label: 'Warm glow', swatch: '#f2a541', values: { color: '#f2a541', mode: 'overlay', amount: 55, keepHighlights: false, keepShadows: false } },
      { label: 'Haze', swatch: '#8fb8de', values: { color: '#8fb8de', mode: 'screen', amount: 60, keepHighlights: false, keepShadows: false } },
    ],
    controls: [
      { type: 'color', key: 'color', label: 'Colour', swatches: SWATCHES },
      { type: 'select', key: 'mode', label: 'Blend', options: MODES,
        hint: 'Tint swaps in your colour but keeps the light and dark of the photo. Monotone runs every tone from black through your colour to white.' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100 },
      { type: 'toggle', key: 'keepHighlights', label: 'Keep highlights', hint: 'Bright areas stay clean and untinted.' },
      { type: 'toggle', key: 'keepShadows', label: 'Keep shadows', hint: 'Dark areas stay neutral.' },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-colorized',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · ' + o.color + ', ' + (MODES.find((m) => m[0] === o.mode) || MODES[0])[1].toLowerCase() + ' ' + o.amount + '%',
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const flat = (v) => { const c = PW.createCanvas(6, 6), x = PW.ctx2d(c); x.fillStyle = v; x.fillRect(0, 0, 6, 6); return PW.makeSource(c, 'f.png'); };
      return (async () => {
        const s = t.small('photo.jpg', 160);
        const none = await run(s, { amount: 0 });
        const mulWhite = await run(s, { mode: 'multiply', color: '#ffffff' });
        const tint = await run(s, { mode: 'color', color: '#c2457a' });
        // tint keeps brightness: compare W3C luminance pixel by pixel
        const a = PW.getData(s.canvas).data, b = PW.getData(tint).data; let worst = 0;
        for (let i = 0; i < a.length; i += 4) worst = Math.max(worst, Math.abs((0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]) - (0.3 * b[i] + 0.59 * b[i + 1] + 0.11 * b[i + 2])));
        const mono = px(await run(flat('rgb(128,128,128)'), { mode: 'mono', color: '#2a9d8f' }), 2, 2);
        const keep = px(await run(flat('#ffffff'), { mode: 'multiply', color: '#ff0000', keepHighlights: true }), 2, 2);
        const nokeep = px(await run(flat('#ffffff'), { mode: 'multiply', color: '#ff0000' }), 2, 2);
        return [
          { name: 'strength 0 leaves the image unchanged', ok: t.diff(none, s.canvas) < 0.002 },
          { name: 'multiply with white changes nothing', ok: t.diff(mulWhite, s.canvas) < 0.002 },
          { name: 'tint keeps each pixel\'s brightness', ok: worst <= 3, info: 'max diff ' + worst.toFixed(1) },
          { name: 'monotone maps mid gray to the chosen colour', ok: Math.abs(mono[0] - 42) <= 2 && Math.abs(mono[1] - 157) <= 2 && Math.abs(mono[2] - 143) <= 2, info: String(mono) },
          { name: 'keep highlights leaves white white', ok: keep.slice(0, 3).join() === '255,255,255' && nokeep[1] === 0 },
        ];
      })();
    },
  }));
})(window.PW);
