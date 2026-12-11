/* Invert Colours: a full negative, chosen channels only, or brightness only (keeps hues, handy for
 * dark-mode screenshots and documents). Strength, optional alpha invert. Batch with ZIP export. */
(function (PW) {
  'use strict';

  /** HSL lightness flip that keeps hue and saturation. Writes into out[0..2]. */
  function flipLightness(r, g, b, out) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    // New lightness is 1 - l; in RGB terms every channel moves by (255 - mx - mn).
    const shift = 255 - mx - mn;
    out[0] = r + shift; out[1] = g + shift; out[2] = b + shift;
  }

  function render(canvas, o) {
    const id = PW.getData(canvas), d = id.data;
    const k = PW.clamp(o.amount, 0, 100) / 100;
    const cr = o.mode === 'rgb' || (o.mode === 'channels' && o.chR);
    const cg = o.mode === 'rgb' || (o.mode === 'channels' && o.chG);
    const cb = o.mode === 'rgb' || (o.mode === 'channels' && o.chB);
    const t = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      let nr = r, ng = g, nb = b;
      if (o.mode === 'luma') { flipLightness(r, g, b, t); nr = t[0]; ng = t[1]; nb = t[2]; }
      else { if (cr) nr = 255 - r; if (cg) ng = 255 - g; if (cb) nb = 255 - b; }
      d[i] = r + (nr - r) * k; d[i + 1] = g + (ng - g) * k; d[i + 2] = b + (nb - b) * k;
      if (o.alpha) d[i + 3] = d[i + 3] + ((255 - d[i + 3]) - d[i + 3]) * k;
    }
    return id;
  }

  PW.define('invert-image', PW.simpleTool({
    title: 'Drop images to invert their colours',
    hint: 'Add one image or a whole batch. Every image gets the same settings, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { mode: 'rgb', chR: true, chG: true, chB: false, amount: 100, alpha: false },
    presets: [
      { label: 'Negative', values: { mode: 'rgb', amount: 100, alpha: false } },
      { label: 'Dark mode', values: { mode: 'luma', amount: 100, alpha: false } },
      { label: 'Red only', values: { mode: 'channels', chR: true, chG: false, chB: false, amount: 100, alpha: false } },
      { label: 'Swap warm and cool', values: { mode: 'channels', chR: true, chG: false, chB: true, amount: 100, alpha: false } },
      { label: 'Ghost', values: { mode: 'rgb', amount: 40, alpha: false } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Invert', options: [['rgb', 'All colours'], ['luma', 'Brightness only'], ['channels', 'Pick channels']] },
      { type: 'note', text: 'Brightness only turns light into dark but keeps each hue, so a red stays red. Great for dark-mode screenshots.', when: (s) => s.mode === 'luma' },
      { type: 'row', when: (s) => s.mode === 'channels', items: [
        { type: 'toggle', key: 'chR', label: 'Red' },
        { type: 'toggle', key: 'chG', label: 'Green' },
        { type: 'toggle', key: 'chB', label: 'Blue' },
      ] },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100, hint: 'At 50% every colour meets in the middle and turns gray.' },
      { type: 'toggle', key: 'alpha', label: 'Invert transparency too', hint: 'Off keeps transparent areas transparent.' },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-inverted',
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · ' + (o.mode === 'luma' ? 'brightness inverted' : o.mode === 'channels' ? 'inverted ' + ['R', 'G', 'B'].filter((c, i) => [o.chR, o.chG, o.chB][i]).join('') : 'negative') + (o.amount < 100 ? ', ' + o.amount + '%' : ''),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      return (async () => {
        const s = t.small('photo.jpg', 200);
        const once = await run(s, {});
        const twice = await run(PW.makeSource(once, 'once.png'), {});
        const k = PW.createCanvas(4, 1), kd = PW.newImageData(4, 1);
        kd.data.set([255, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 10, 200, 40, 255]);
        PW.putData(kd, k);
        const ks = PW.makeSource(k, 'k.png');
        const neg = await run(ks, {});
        const luma = await run(ks, { mode: 'luma' });
        const onlyR = await run(ks, { mode: 'channels', chR: true, chG: false, chB: false });
        const logo = t.small('logo.png', 120);
        const lo = await run(logo, {});
        return [
          { name: 'invert of invert is the original', ok: t.diff(twice, s.canvas) < 0.001 },
          { name: 'black becomes white and red becomes cyan', ok: px(neg, 2, 0).join() === '255,255,255,255' && px(neg, 0, 0).join() === '0,255,255,255' },
          { name: 'brightness only keeps pure red red and turns white black', ok: px(luma, 0, 0).join() === '255,0,0,255' && px(luma, 1, 0).join() === '0,0,0,255' },
          { name: 'red channel only leaves green and blue alone', ok: px(onlyR, 3, 0).join() === '245,200,40,255' },
          { name: 'transparency is kept', ok: Math.abs(t.stats(lo).transparent - t.stats(logo.canvas).transparent) < 0.001 },
        ];
      })();
    },
  }));
})(window.PW);
