/* Vignette: darken (or lighten, or tint) the edges of a photo.
 * Shape (ellipse fitted to the image, or a circle), size, softness, roundness, centre point and blend. */
(function (PW) {
  'use strict';

  function hexA(hex, a) { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; }

  PW.define('vignette', PW.simpleTool({
    title: 'Drop a photo to add a vignette',
    defaults: { mode: 'darken', amount: 55, size: 62, feather: 55, shape: 'ellipse', cx: 50, cy: 50, color: '#000000', blend: 'normal' },
    presets: [
      { label: 'Subtle', values: { mode: 'darken', amount: 30, size: 70, feather: 70, shape: 'ellipse' } },
      { label: 'Classic', values: { mode: 'darken', amount: 55, size: 62, feather: 55, shape: 'ellipse' } },
      { label: 'Dramatic', values: { mode: 'darken', amount: 85, size: 45, feather: 45, shape: 'ellipse' } },
      { label: 'Spotlight', values: { mode: 'darken', amount: 95, size: 32, feather: 35, shape: 'circle' } },
      { label: 'Dreamy white', values: { mode: 'lighten', amount: 70, size: 60, feather: 70, shape: 'ellipse' } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Edges', options: [['darken', 'Darken'], ['lighten', 'Lighten'], ['color', 'Colour']] },
      { type: 'color', key: 'color', label: 'Edge colour', when: (s) => s.mode === 'color', swatches: ['#000000', '#2b1d12', '#1d2b45', '#6b1f2a', '#ffffff', '#f4e3c3'] },
      { type: 'slider', key: 'amount', label: 'Strength', min: 0, max: 100, unit: '%', reset: 55 },
      { type: 'slider', key: 'size', label: 'Clear area', min: 5, max: 100, unit: '%', reset: 62 },
      { type: 'slider', key: 'feather', label: 'Softness', min: 0, max: 100, unit: '%', reset: 55 },
      { type: 'seg', key: 'shape', label: 'Shape', options: [['ellipse', 'Fit to image'], ['circle', 'Circle']] },
      { type: 'section', label: 'Centre' },
      { type: 'row', items: [
        { type: 'slider', key: 'cx', label: 'Left to right', min: 0, max: 100, unit: '%', reset: 50 },
        { type: 'slider', key: 'cy', label: 'Top to bottom', min: 0, max: 100, unit: '%', reset: 50 },
      ] },
      { type: 'select', key: 'blend', label: 'Blend', options: [['normal', 'Normal'], ['multiply', 'Multiply'], ['overlay', 'Overlay'], ['soft-light', 'Soft light']] },
      { type: 'note', text: 'Tip: drag on the image to move the centre.' },
    ],
    process(src, o) {
      const w = src.width, h = src.height;
      const c = PW.cloneCanvas(src.canvas), x = PW.ctx2d(c);
      const col = o.mode === 'darken' ? '#000000' : o.mode === 'lighten' ? '#ffffff' : o.color;
      const cx = (o.cx / 100) * w, cy = (o.cy / 100) * h;
      // Radius reaching the farthest corner, so 100% clear area means no vignette at all.
      const far = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
      const outer = far * (0.35 + (o.size / 100) * 0.9);
      const inner = outer * (1 - Math.max(0.02, o.feather / 100));
      const sx = o.shape === 'ellipse' ? w / Math.max(w, h) : 1, sy = o.shape === 'ellipse' ? h / Math.max(w, h) : 1;
      x.save();
      x.globalCompositeOperation = o.blend === 'normal' ? 'source-over' : o.blend;
      x.translate(cx, cy); x.scale(sx / Math.max(sx, sy), sy / Math.max(sx, sy));
      const g = x.createRadialGradient(0, 0, inner, 0, 0, Math.max(inner + 1, outer));
      const a = o.amount / 100;
      g.addColorStop(0, hexA(col, 0));
      g.addColorStop(0.5, hexA(col, a * 0.35));
      g.addColorStop(1, hexA(col, a));
      x.fillStyle = g;
      const big = far * 4;
      x.fillRect(-big, -big, big * 2, big * 2);
      x.restore();
      return c;
    },
    setup(api) {
      // Drag on the stage to place the centre.
      const st = api.stage;
      let down = false;
      const place = (e) => {
        const c = st.current(); if (!c) return;
        const p = st.toImage(e);
        api.opts.cx = Math.round(PW.clamp(p.x / c.width, 0, 1) * 100);
        api.opts.cy = Math.round(PW.clamp(p.y / c.height, 0, 1) * 100);
        api.panel.refresh(); api.render();
      };
      st.view.addEventListener('pointerdown', (e) => { if (e.target.closest('.compare-handle,.stage-tools')) return; down = true; place(e); });
      st.view.addEventListener('pointermove', (e) => { if (down) place(e); });
      window.addEventListener('pointerup', () => { down = false; });
    },
    caption: (src, out, o) => src.name + ' · ' + o.mode + ' vignette, ' + o.amount + '%',
    selfTest(t) {
      const s = t.small('photo.jpg');
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      return (async () => {
        const base = t.stats(s.canvas);
        const dark = t.stats(await run({ amount: 100, size: 20 }));
        const light = t.stats(await run({ mode: 'lighten', amount: 100, size: 20 }));
        const none = await run({ amount: 0 });
        return [
          { name: 'darken lowers brightness', ok: dark.mean < base.mean - 10, info: base.mean.toFixed(1) + ' -> ' + dark.mean.toFixed(1) },
          { name: 'lighten raises brightness', ok: light.mean > base.mean + 10 },
          { name: 'strength 0 leaves the image unchanged', ok: t.diff(none, s.canvas) < 0.002 },
        ];
      })();
    },
  }));
})(window.PW);
