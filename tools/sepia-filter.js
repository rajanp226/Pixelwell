/* Sepia: warm brown old-photo toning. Two toning styles, strength, warmth, fade (lifted blacks and
 * softened whites), contrast, and an optional vignette. Batch with ZIP export. */
(function (PW) {
  'use strict';

  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  /** Toned style: luminance through a dark brown -> sepia -> cream gradient. */
  const TONE_STOPS = [[0, [28, 16, 8]], [0.5, [150, 105, 62]], [1, [255, 244, 222]]];
  function toneLUT() {
    const lut = new Float32Array(256 * 3);
    for (let v = 0; v < 256; v++) {
      const t = v / 255; let a = TONE_STOPS[0], b = TONE_STOPS[1];
      if (t > TONE_STOPS[1][0]) { a = TONE_STOPS[1]; b = TONE_STOPS[2]; }
      const k = (t - a[0]) / (b[0] - a[0]);
      for (let c = 0; c < 3; c++) lut[v * 3 + c] = a[1][c] + (b[1][c] - a[1][c]) * k;
    }
    return lut;
  }

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data, w = id.width, h = id.height;
    const k = PW.clamp(o.amount, 0, 100) / 100;
    const warm = o.warmth / 50; // -1 cool .. +1 warm
    const fade = o.fade / 100, lo = fade * 62, hi = 255 - fade * 30;
    const c = o.contrast * 2.55, cf = (259 * (c + 255)) / (255 * (259 - c));
    const tlut = o.style === 'toned' ? toneLUT() : null;
    const vig = o.vignette / 100;
    const cx = w / 2, cy = h / 2, maxR = Math.hypot(cx, cy) || 1;
    const inner = PW.clamp(o.vignetteSize, 5, 100) / 100;
    for (let y = 0; y < h; y++) {
      let vy = 0;
      if (vig > 0) vy = (y - cy) * (y - cy);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        let nr, ng, nb;
        if (tlut) {
          const j = Math.round(PW.clamp(lum(r, g, b), 0, 255)) * 3;
          nr = tlut[j]; ng = tlut[j + 1]; nb = tlut[j + 2];
        } else {
          nr = 0.393 * r + 0.769 * g + 0.189 * b;
          ng = 0.349 * r + 0.686 * g + 0.168 * b;
          nb = 0.272 * r + 0.534 * g + 0.131 * b;
        }
        // Warmth: push red/yellow up and blue down (or the reverse for a cooler, greener print).
        if (warm) { nr += warm * 28; ng += warm * 8; nb -= warm * 34; }
        if (o.contrast) { nr = (nr - 128) * cf + 128; ng = (ng - 128) * cf + 128; nb = (nb - 128) * cf + 128; }
        nr = PW.clamp(nr, 0, 255); ng = PW.clamp(ng, 0, 255); nb = PW.clamp(nb, 0, 255);
        if (fade) { nr = lo + nr * (hi - lo) / 255; ng = lo + ng * (hi - lo) / 255; nb = lo * 0.92 + nb * (hi - lo) / 255; }
        if (vig > 0) {
          const dist = Math.sqrt((x - cx) * (x - cx) + vy) / maxR; // 0 centre .. 1 corner
          let f = (dist - inner * 0.75) / (1 - inner * 0.75);
          f = f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f);
          const m = 1 - vig * 0.85 * f;
          nr *= m; ng *= m; nb *= m;
        }
        d[i] = r + (nr - r) * k; d[i + 1] = g + (ng - g) * k; d[i + 2] = b + (nb - b) * k;
      }
    }
    return id;
  }

  PW.define('sepia-filter', PW.simpleTool({
    title: 'Drop photos for a sepia tone',
    hint: 'Add one image or a whole batch. Every image gets the same look, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { style: 'classic', amount: 100, warmth: 0, contrast: 0, fade: 0, vignette: 0, vignetteSize: 55 },
    presets: [
      { label: 'Classic', values: { style: 'classic', amount: 100, warmth: 0, contrast: 0, fade: 0, vignette: 0 } },
      { label: 'Old print', values: { style: 'toned', amount: 100, warmth: 10, contrast: 10, fade: 35, vignette: 45, vignetteSize: 55 } },
      { label: 'Faded', values: { style: 'classic', amount: 85, warmth: -5, contrast: -15, fade: 60, vignette: 0 } },
      { label: 'Golden hour', values: { style: 'classic', amount: 70, warmth: 30, contrast: 10, fade: 10, vignette: 25, vignetteSize: 60 } },
      { label: 'Antique', values: { style: 'toned', amount: 100, warmth: 25, contrast: 25, fade: 25, vignette: 70, vignetteSize: 40 } },
      { label: 'Hint of warmth', values: { style: 'classic', amount: 35, warmth: 10, contrast: 0, fade: 0, vignette: 0 } },
    ],
    controls: [
      { type: 'seg', key: 'style', label: 'Toning', options: [['classic', 'Classic'], ['toned', 'Darkroom']],
        hint: 'Classic is the familiar brown mix. Darkroom maps tones from deep brown to cream.' },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100 },
      { type: 'slider', key: 'warmth', label: 'Warmth', min: -50, max: 50, reset: 0, hint: 'Left for a cooler, greener tone. Right for golden.' },
      { type: 'slider', key: 'contrast', label: 'Contrast', min: -50, max: 50, reset: 0 },
      { type: 'slider', key: 'fade', label: 'Fade', min: 0, max: 100, unit: '%', reset: 0, hint: 'Lifts the blacks and softens the whites, like an old print.' },
      { type: 'section', label: 'Vignette' },
      { type: 'slider', key: 'vignette', label: 'Darken edges', min: 0, max: 100, unit: '%', reset: 0 },
      { type: 'slider', key: 'vignetteSize', label: 'Clear centre', min: 5, max: 100, unit: '%', reset: 55, when: (s) => s.vignette > 0 },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-sepia',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · sepia ' + o.amount + '%' + (o.vignette ? ' with vignette' : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const flat = (w, h, v) => { const c = PW.createCanvas(w, h), x = PW.ctx2d(c); x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(0, 0, w, h); return PW.makeSource(c, 'flat.png'); };
      return (async () => {
        const s = t.small('photo.jpg', 200);
        const none = await run(s, { amount: 0 });
        const gray = flat(40, 40, 128), black = flat(8, 8, 0), white = flat(60, 60, 200);
        const toned = px(await run(gray, {}), 5, 5);
        const toned2 = px(await run(gray, { style: 'toned' }), 5, 5);
        const faded = px(await run(black, { fade: 100 }), 2, 2);
        const vig = await run(white, { vignette: 100, vignetteSize: 30 });
        const warmer = px(await run(gray, { warmth: 50 }), 5, 5);
        return [
          { name: 'strength 0 leaves the image unchanged', ok: t.diff(none, s.canvas) < 0.002 },
          { name: 'mid gray turns warm (R > G > B)', ok: toned[0] > toned[1] && toned[1] > toned[2], info: String(toned) },
          { name: 'darkroom style is warm too', ok: toned2[0] > toned2[2] + 20, info: String(toned2) },
          { name: 'fade lifts pure black', ok: faded[0] > 40, info: String(faded) },
          { name: 'vignette darkens corners, not the centre', ok: px(vig, 0, 0)[0] < px(vig, 30, 30)[0] - 60, info: px(vig, 0, 0)[0] + ' vs ' + px(vig, 30, 30)[0] },
          { name: 'warmth lowers blue', ok: warmer[2] < toned[2] - 20 },
        ];
      })();
    },
  }));
})(window.PW);
