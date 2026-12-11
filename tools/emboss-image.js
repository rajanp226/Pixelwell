/* Emboss: a raised (or carved) relief lit from any direction. Strength, light angle, depth, softening,
 * gray, colour or metal-tinted result, and a mix with the original. Batch with ZIP export. */
(function (PW) {
  'use strict';

  function lumaPlane(id) {
    const d = id.data, n = id.width * id.height, g = new Float32Array(n);
    for (let p = 0; p < n; p++) { const i = p * 4; g[p] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }
    return g;
  }

  function render(canvas, o, scale) {
    const id = PW.getData(canvas), w = id.width, h = id.height, sd = id.data;
    const soft = (o.soften || 0) * scale;
    const g = lumaPlane(soft >= 0.5 ? PW.px.blur(id, soft) : id);
    const dist = Math.max(0.5, o.depth * scale);
    const a = (o.angle * Math.PI) / 180, ux = Math.cos(a) * dist, uy = -Math.sin(a) * dist;
    const k = (o.strength / 100) * (o.carve ? -1 : 1);
    const mix = PW.clamp(o.mix, 0, 100) / 100;
    const tint = o.result === 'tint' ? PW.hexToRgb(o.tint) : null;
    const W1 = w - 1, H1 = h - 1;
    const sample = (x, y) => {
      x = x < 0 ? 0 : x > W1 ? W1 : x; y = y < 0 ? 0 : y > H1 ? H1 : y;
      const x0 = x | 0, y0 = y | 0, x1 = x0 < W1 ? x0 + 1 : x0, y1 = y0 < H1 ? y0 + 1 : y0, fx = x - x0, fy = y - y0;
      const t = g[y0 * w + x0] + (g[y0 * w + x1] - g[y0 * w + x0]) * fx;
      const b = g[y1 * w + x0] + (g[y1 * w + x1] - g[y1 * w + x0]) * fx;
      return t + (b - t) * fy;
    };
    const out = PW.newImageData(w, h), od = out.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // Surfaces facing the light (bright on the light side, dark on the far side) catch a highlight.
      const e = (sample(x - ux, y - uy) - sample(x + ux, y + uy)) * k;
      const i = (y * w + x) * 4;
      let r, gg, b;
      if (o.result === 'color') { r = sd[i] + e; gg = sd[i + 1] + e; b = sd[i + 2] + e; }
      else {
        const v = PW.clamp(128 + e, 0, 255);
        if (tint) {
          const t = v / 255;
          if (t < 0.5) { const q = t * 2; r = tint.r * q; gg = tint.g * q; b = tint.b * q; }
          else { const q = (t - 0.5) * 2; r = tint.r + (255 - tint.r) * q; gg = tint.g + (255 - tint.g) * q; b = tint.b + (255 - tint.b) * q; }
        } else r = gg = b = v;
      }
      od[i] = r + (sd[i] - r) * mix; od[i + 1] = gg + (sd[i + 1] - gg) * mix; od[i + 2] = b + (sd[i + 2] - b) * mix;
      od[i + 3] = sd[i + 3];
    }
    return out;
  }

  PW.define('emboss-image', PW.simpleTool({
    title: 'Drop images to emboss them',
    hint: 'Add one image or a whole batch. Every image gets the same relief, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { strength: 150, angle: 135, depth: 2, soften: 0, result: 'gray', tint: '#c9a14a', carve: false, mix: 0 },
    presets: [
      { label: 'Classic', values: { strength: 150, angle: 135, depth: 2, soften: 0, result: 'gray', carve: false, mix: 0 } },
      { label: 'Soft relief', values: { strength: 90, angle: 135, depth: 3, soften: 1.5, result: 'gray', carve: false, mix: 0 } },
      { label: 'Colour relief', values: { strength: 120, angle: 135, depth: 2, soften: 0, result: 'color', carve: false, mix: 0 } },
      { label: 'Gold stamp', values: { strength: 200, angle: 120, depth: 2.5, soften: 0.5, result: 'tint', tint: '#c9a14a', carve: false, mix: 0 } },
      { label: 'Deep carve', values: { strength: 220, angle: 135, depth: 5, soften: 1, result: 'gray', carve: true, mix: 0 } },
      { label: 'Hint of texture', values: { strength: 120, angle: 135, depth: 1.5, soften: 0, result: 'color', carve: false, mix: 50 } },
    ],
    controls: [
      { type: 'seg', key: 'result', label: 'Result', options: [['gray', 'Gray'], ['color', 'Colour'], ['tint', 'Metal tint']] },
      { type: 'color', key: 'tint', label: 'Tint colour', when: (s) => s.result === 'tint', swatches: ['#c9a14a', '#b87333', '#a8a9ad', '#5b7d8a', '#7a4b9c', '#3d6b45'] },
      { type: 'slider', key: 'strength', label: 'Strength', min: 0, max: 500, step: 5, unit: '%', reset: 150 },
      { type: 'slider', key: 'angle', label: 'Light direction', min: 0, max: 360, unit: '°', reset: 135, hint: '0° is light from the right, 90° from the top, 135° from the top left.' },
      { type: 'slider', key: 'depth', label: 'Depth', min: 0.5, max: 20, step: 0.5, unit: ' px', reset: 2, hint: 'How far apart the raised edges are sampled. Larger gives thicker, bolder edges.' },
      { type: 'slider', key: 'soften', label: 'Soften', min: 0, max: 10, step: 0.5, unit: ' px', reset: 0, hint: 'Smooths fine texture for a cleaner, rounded relief.' },
      { type: 'toggle', key: 'carve', label: 'Carve in', hint: 'Bright areas sink instead of rising.' },
      { type: 'slider', key: 'mix', label: 'Mix with original', min: 0, max: 100, unit: '%', reset: 0 },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-embossed',
    process: (src, o, ctx) => render(src.canvas, o, (ctx && ctx.scale) || 1),
    caption: (src, out, o) => src.name + ' · ' + (o.carve ? 'carved' : 'embossed') + ', light from ' + o.angle + '°',
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      return (async () => {
        const fc = PW.createCanvas(30, 30), fx = PW.ctx2d(fc); fx.fillStyle = 'rgb(90,140,200)'; fx.fillRect(0, 0, 30, 30);
        const flat = PW.makeSource(fc, 'flat.png');
        const flatGray = await run(flat, {});
        const flatColour = await run(flat, { result: 'color' });
        // A bright square on black: lit from the top left, its top-left edge glows and its bottom-right edge is shadowed
        const sc = PW.createCanvas(40, 40), sx = PW.ctx2d(sc); sx.fillStyle = '#000'; sx.fillRect(0, 0, 40, 40); sx.fillStyle = '#fff'; sx.fillRect(10, 10, 20, 20);
        const sq = PW.makeSource(sc, 'sq.png');
        const raised = await run(sq, { angle: 135, depth: 2 });
        const carved = await run(sq, { angle: 135, depth: 2, carve: true });
        const s = t.small('photo.jpg', 160);
        const mixed = await run(s, { mix: 100 });
        const fg = PW.getData(flatGray).data; let allMid = true;
        for (let i = 0; i < fg.length; i += 4) if (fg[i] !== 128 || fg[i + 1] !== 128) { allMid = false; break; }
        return [
          { name: 'a flat image becomes even mid gray', ok: allMid },
          { name: 'colour result keeps a flat image as it was', ok: t.diff(flatColour, fc) < 0.002 },
          { name: 'top-left edge is lit, bottom-right edge is shadowed', ok: px(raised, 11, 11)[0] > 200 && px(raised, 28, 28)[0] < 60, info: px(raised, 11, 11)[0] + ' / ' + px(raised, 28, 28)[0] },
          { name: 'carve flips the lighting', ok: px(carved, 11, 11)[0] < 60 && px(carved, 28, 28)[0] > 200 },
          { name: 'mix 100% gives back the original', ok: t.diff(mixed, s.canvas) < 0.002 },
        ];
      })();
    },
  }));
})(window.PW);
