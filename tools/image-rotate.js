/* Rotate & Flip: quarter turns, any angle with fine steps, straighten with auto-crop or an expanded canvas,
 * mirror flips, and a level line you draw on the image. Works on several images at once (ZIP export). */
(function (PW) {
  'use strict';
  const h = PW.h;

  /** Wrap any angle into -180..180. */
  function norm(a) {
    a = +a || 0;
    let r = (((a + 180) % 360) + 360) % 360 - 180;
    if (Math.abs(r) < 1e-9) r = 0;
    return Math.round(r * 1000) / 1000;
  }
  const isQuarter = (a) => Math.abs(a / 90 - Math.round(a / 90)) < 1e-9;

  /** Largest axis-aligned rectangle (any shape) inside a w x h rectangle rotated by rad. */
  function maxRect(w, hh, rad) {
    const s = Math.abs(Math.sin(rad)), c = Math.abs(Math.cos(rad));
    const wide = w >= hh, long = wide ? w : hh, short = wide ? hh : w;
    if (short <= 2 * s * c * long || Math.abs(s - c) < 1e-10) {
      const x = 0.5 * short;
      return wide ? { w: x / s, h: x / c } : { w: x / c, h: x / s };
    }
    const c2 = c * c - s * s;
    return { w: (w * c - hh * s) / c2, h: (hh * c - w * s) / c2 };
  }
  /** Largest centred rectangle with aspect `r` (w/h) inside a w x h rectangle rotated by rad. */
  function aspectRect(w, hh, rad, r) {
    const s = Math.abs(Math.sin(rad)), c = Math.abs(Math.cos(rad));
    // For a quarter-turn-ish angle the rotated frame swaps sides, which the inequalities below handle.
    const b = Math.min((w / 2) / (r * c + s), (hh / 2) / (r * s + c));
    return { w: 2 * b * r, h: 2 * b };
  }

  /** Output size for a w x h image with the given options. */
  function outSize(w, hh, o) {
    const a = norm(o.angle), rad = (a * Math.PI) / 180;
    const s = Math.abs(Math.sin(rad)), c = Math.abs(Math.cos(rad));
    const bw = w * c + hh * s, bh = w * s + hh * c;
    if (isQuarter(a)) return { w: Math.round(bw), h: Math.round(bh), exact: true };
    if (o.fill === 'keep') return { w, h: hh };
    if (o.fill === 'crop') {
      // Fit inside the rotated frame, as seen from the output; the frame is rotated by `rad`.
      const r = o.keepAspect ? aspectRect(w, hh, rad, (c >= s ? w / hh : hh / w)) : maxRect(w, hh, rad);
      // Leave one pixel on each side so anti-aliased edges never show.
      return { w: Math.max(1, Math.floor(r.w) - 2), h: Math.max(1, Math.floor(r.h) - 2) };
    }
    return { w: Math.ceil(bw - 1e-6), h: Math.ceil(bh - 1e-6) };
  }

  function draw(canvas, w, hh, o) {
    const a = norm(o.angle), size = outSize(w, hh, o);
    const out = PW.createCanvas(size.w, size.h), x = PW.ctx2d(out);
    if (o.fill !== 'crop' && o.bg === 'color') { x.fillStyle = o.bgColor; x.fillRect(0, 0, size.w, size.h); }
    if (size.exact) x.imageSmoothingEnabled = false;
    else { x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; }
    x.translate(size.w / 2, size.h / 2);
    x.rotate((a * Math.PI) / 180);
    x.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    x.drawImage(canvas, -w / 2, -hh / 2, w, hh);
    return out;
  }

  /** New angle after levelling a line drawn from (x0,y0) to (x1,y1) on the output. */
  function levelAngle(angle, x0, y0, x1, y1, axis) {
    let t = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
    if (axis === 'vertical') t -= 90;
    while (t > 90) t -= 180;
    while (t <= -90) t += 180;
    return norm(angle - t);
  }

  const fmtAngle = (a) => (Math.round(a * 100) / 100) + '°';

  const tool = PW.simpleTool({
    title: 'Drop photos to rotate or straighten',
    hint: 'Add one image or a whole batch. Every image gets the same turn, flip and fill.',
    multiple: true,
    compare: false,
    suffix: '-rotated',
    previewMax: 1400,
    defaults: { angle: 0, fill: 'expand', keepAspect: false, bg: 'transparent', bgColor: '#ffffff', flipH: false, flipV: false, axis: 'horizontal' },
    controls: [
      { type: 'custom', render: (s, set) => {
        const b = (icon, label, fn) => h('button', { type: 'button', class: 'btn btn-soft btn-sm rot-btn', title: label, onClick: fn }, PW.icon(icon, 16), h('span', null, label));
        return h('div', { class: 'rot-quick' },
          b('rotate-ccw', 'Left 90°', () => set('angle', norm(s.angle - 90))),
          b('rotate-cw', 'Right 90°', () => set('angle', norm(s.angle + 90))),
          b('repeat-2', 'Turn 180°', () => set('angle', norm(s.angle + 180))),
          b('flip-horizontal-2', 'Mirror', () => set('flipH', !s.flipH)),
          b('flip-vertical-2', 'Upside down', () => set('flipV', !s.flipV)),
          b('undo-2', 'Reset', () => { s.flipH = false; s.flipV = false; set('angle', 0); }));
      } },
      { type: 'section', label: 'Angle', aside: 'clockwise' },
      { type: 'slider', key: 'angle', label: 'Rotate by', min: -180, max: 180, step: 0.1, reset: 0, fmt: fmtAngle },
      { type: 'row', items: [
        { type: 'number', key: 'angle', label: 'Exact angle', min: -180, max: 180, step: 0.05, unit: '°' },
        { type: 'custom', render: (s, set) => h('div', { class: 'field rot-nudge' },
          h('span', { class: 'field-label' }, h('span', null, 'Nudge')),
          h('div', { class: 'rot-nudge-btns' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Rotate 0.1° anticlockwise', onClick: () => set('angle', norm(s.angle - 0.1)) }, '−0.1°'),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Rotate 0.1° clockwise', onClick: () => set('angle', norm(s.angle + 0.1)) }, '+0.1°'))) },
      ] },
      { type: 'section', label: 'Corners' },
      { type: 'seg', key: 'fill', label: 'When the angle is not a quarter turn', options: [['expand', 'Expand canvas'], ['crop', 'Crop to fill'], ['keep', 'Keep size']] },
      { type: 'toggle', key: 'keepAspect', label: 'Keep the original shape', hint: 'Crop to the same aspect ratio as the photo.', when: (s) => s.fill === 'crop' },
      { type: 'seg', key: 'bg', label: 'Empty corners', when: (s) => s.fill !== 'crop', options: [['transparent', 'Transparent'], ['color', 'Colour']] },
      { type: 'color', key: 'bgColor', label: 'Corner colour', when: (s) => s.fill !== 'crop' && s.bg === 'color', swatches: ['#ffffff', '#000000', '#f4efe6', '#1f2933', '#d9d4cb'] },
      { type: 'note', text: 'Crops to the biggest rectangle with no empty corners.', when: (s) => s.fill === 'crop' },
      { type: 'note', text: 'JPG has no transparency, so transparent corners turn white there.', when: (s) => s.fill !== 'crop' && s.bg === 'transparent' },
      { type: 'section', label: 'Flip' },
      { type: 'row', items: [
        { type: 'toggle', key: 'flipH', label: 'Mirror' },
        { type: 'toggle', key: 'flipV', label: 'Upside down' },
      ] },
      { type: 'section', label: 'Level line' },
      { type: 'seg', key: 'axis', label: 'The line I draw should be', options: [['horizontal', 'Horizontal'], ['vertical', 'Vertical']] },
      { type: 'note', text: 'Drag across the image along a horizon, a shelf or a wall edge. The angle is worked out for you.' },
    ],
    process(src, o) {
      return draw(src.canvas, src.width, src.height, o);
    },
    caption(src, out, o) {
      const s = outSize(src.width, src.height, o), a = norm(o.angle);
      const bits = [];
      if (a) bits.push('rotated ' + fmtAngle(a));
      if (o.flipH) bits.push('mirrored');
      if (o.flipV) bits.push('flipped');
      return src.name + ' · ' + (bits.length ? bits.join(', ') : 'unchanged') + ' · ' + s.w + ' × ' + s.h;
    },
    setup(api) {
      const st = api.stage;
      st.inner.style.cursor = 'crosshair';
      let start = null, svg = null, line = null;
      const NS = 'http://www.w3.org/2000/svg';
      st.view.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.stage-tools,.compare-handle')) return;
        const c = st.current(); if (!c || !st.inner.contains(e.target)) return;
        e.preventDefault();
        try { st.view.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        start = { p: st.toImage(e), cx: e.clientX, cy: e.clientY };
        svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'rot-level');
        svg.setAttribute('viewBox', '0 0 ' + c.width + ' ' + c.height);
        svg.setAttribute('preserveAspectRatio', 'none');
        line = document.createElementNS(NS, 'line');
        line.setAttribute('vector-effect', 'non-scaling-stroke');
        ['x1', 'x2'].forEach((k) => line.setAttribute(k, start.p.x));
        ['y1', 'y2'].forEach((k) => line.setAttribute(k, start.p.y));
        svg.appendChild(line);
        st.overlay.appendChild(h('div', { class: 'rot-grid' }));
        st.overlay.appendChild(svg);
      });
      st.view.addEventListener('pointermove', (e) => {
        if (!start) return;
        const p = st.toImage(e);
        line.setAttribute('x2', p.x); line.setAttribute('y2', p.y);
      });
      const end = (e) => {
        if (!start) return;
        const p = st.toImage(e), far = Math.hypot(e.clientX - start.cx, e.clientY - start.cy);
        PW.$$('.rot-level,.rot-grid', st.overlay).forEach((el) => el.remove());
        const s0 = start.p; start = null; svg = null;
        if (far < 12) return;
        api.opts.angle = levelAngle(api.opts.angle, s0.x, s0.y, p.x, p.y, api.opts.axis);
        api.panel.refresh(); api.render();
        PW.toast('Straightened to ' + fmtAngle(api.opts.angle));
      };
      st.view.addEventListener('pointerup', end);
      st.view.addEventListener('pointercancel', () => { start = null; PW.$$('.rot-level,.rot-grid', st.overlay).forEach((el) => el.remove()); });
    },
    selfTest(t) {
      const run = (src, o) => PW.runProcess(tool, src, Object.assign({}, tool.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c, true).getImageData(x, y, 1, 1).data);
      // A small test card: grey, with one red pixel in the top-left corner.
      const card = PW.createCanvas(40, 20), cx = PW.ctx2d(card);
      cx.fillStyle = '#808080'; cx.fillRect(0, 0, 40, 20); cx.fillStyle = '#ff0000'; cx.fillRect(0, 0, 1, 1);
      const cardSrc = PW.makeSource(card, 'card.png');
      const photo = t.small('photo.jpg', 400);
      return (async () => {
        const r90 = await run(cardSrc, { angle: 90 });
        const l90 = await run(cardSrc, { angle: -90 });
        const mir = await run(cardSrc, { flipH: true });
        const twice = await run(PW.makeSource(await run(photo, { angle: 180 }), 'x.png'), { angle: 180 });
        const exp = await run(photo, { angle: 30, fill: 'expand' });
        const rad = Math.PI / 6, ew = Math.ceil(photo.width * Math.cos(rad) + photo.height * Math.sin(rad) - 1e-6), eh = Math.ceil(photo.width * Math.sin(rad) + photo.height * Math.cos(rad) - 1e-6);
        const expCol = await run(photo, { angle: 30, fill: 'expand', bg: 'color', bgColor: '#00ff00' });
        const crop = await run(photo, { angle: 7, fill: 'crop' });
        const cropA = await run(photo, { angle: -12, fill: 'crop', keepAspect: true });
        const corners = (c) => [px(c, 0, 0), px(c, c.width - 1, 0), px(c, 0, c.height - 1), px(c, c.width - 1, c.height - 1)];
        const keep = await run(photo, { angle: 15, fill: 'keep' });
        const lv = levelAngle(0, 0, 0, 100, 10, 'horizontal');
        const lvV = levelAngle(2, 50, 0, 45, 100, 'vertical');
        return [
          { name: 'right 90° swaps width and height', ok: r90.width === 20 && r90.height === 40, info: r90.width + 'x' + r90.height },
          { name: 'right 90° moves the top-left pixel to the top-right', ok: px(r90, 19, 0)[0] === 255 && px(r90, 19, 0)[1] === 0 && px(r90, 0, 0)[0] === 128 },
          { name: 'left 90° moves the top-left pixel to the bottom-left', ok: px(l90, 0, 39)[0] === 255 && px(l90, 0, 39)[1] === 0 },
          { name: 'mirror moves the top-left pixel to the top-right', ok: px(mir, 39, 0)[0] === 255 && mir.width === 40 },
          { name: 'two half turns give the original back', ok: t.diff(twice, photo.canvas) === 0 },
          { name: 'expand at 30° fits the whole rotated photo', ok: exp.width === ew && exp.height === eh, info: exp.width + 'x' + exp.height + ' vs ' + ew + 'x' + eh },
          { name: 'expanded corners are transparent, or the chosen colour', ok: px(exp, 0, 0)[3] === 0 && px(expCol, 0, 0)[1] === 255 && px(expCol, 0, 0)[3] === 255 },
          { name: 'crop to fill has no empty corners', ok: corners(crop).every((p) => p[3] === 255) && crop.width < photo.width, info: crop.width + 'x' + crop.height },
          { name: 'crop keeping the shape keeps the aspect ratio', ok: Math.abs(cropA.width / cropA.height - photo.width / photo.height) < 0.02 && corners(cropA).every((p) => p[3] === 255), info: cropA.width + 'x' + cropA.height },
          { name: 'keep size keeps the size', ok: keep.width === photo.width && keep.height === photo.height },
          { name: 'a drawn line sets the level angle', ok: Math.abs(lv - -5.711) < 0.01 && Math.abs(lvV - (2 - 2.862)) < 0.01, info: lv + ', ' + lvV },
        ];
      })();
    },
  });

  PW.addStyle('image-rotate', `
    .rot-quick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .rot-quick .rot-btn { flex-direction: column; gap: 3px; padding: 8px 4px; font-size: 12px; height: auto; }
    .rot-nudge-btns { display: flex; gap: 6px; }
    .rot-nudge-btns .btn { flex: 1; font-family: var(--mono); }
    .stage-overlay > .rot-level, .stage-overlay > .rot-grid { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .rot-level line { stroke: var(--persimmon); stroke-width: 2.5; stroke-linecap: round; filter: drop-shadow(0 0 1px rgba(0,0,0,.6)); }
    .rot-grid { background-image: linear-gradient(to right, rgba(255,255,255,.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,.35) 1px, transparent 1px); background-size: 10% 10%; }
  `);
  tool.levelAngle = levelAngle;
  tool.outSize = outSize;
  PW.define('image-rotate', tool);
})(window.PW);
