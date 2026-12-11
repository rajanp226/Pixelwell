/* Flip Image: mirror left to right, top to bottom, or both, with an animated preview of the turn.
 * Also a symmetry mode that mirrors one half onto the other. Pixel-exact, batch with ZIP export. */
(function (PW) {
  'use strict';

  /** Pixel-exact flip or half-mirror. Returns ImageData of the same size. */
  function render(canvas, o) {
    const id = PW.getData(canvas), w = id.width, h = id.height, s = new Uint32Array(id.data.buffer.slice(0));
    const out = PW.newImageData(w, h), d = new Uint32Array(out.data.buffer);
    if (o.mode === 'mirror') {
      const half = o.half;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sx = x, sy = y;
        if (half === 'left' && x >= Math.ceil(w / 2)) sx = w - 1 - x;
        else if (half === 'right' && x < Math.floor(w / 2)) sx = w - 1 - x;
        else if (half === 'top' && y >= Math.ceil(h / 2)) sy = h - 1 - y;
        else if (half === 'bottom' && y < Math.floor(h / 2)) sy = h - 1 - y;
        d[y * w + x] = s[sy * w + sx];
      }
      return out;
    }
    const fh = o.dir === 'h' || o.dir === 'both', fv = o.dir === 'v' || o.dir === 'both';
    for (let y = 0; y < h; y++) {
      const sy = fv ? h - 1 - y : y;
      for (let x = 0; x < w; x++) d[y * w + x] = s[sy * w + (fh ? w - 1 - x : x)];
    }
    return out;
  }

  /** Animate the shown result turning from the original into the flipped image. */
  function play(api) {
    const el = api.last, o = api.opts;
    if (!el || typeof el.animate !== 'function' || PW.reducedMotion() || o.mode !== 'flip') return;
    const from = o.dir === 'h' ? 'perspective(1400px) rotateY(180deg)' : o.dir === 'v' ? 'perspective(1400px) rotateX(180deg)' : 'rotate(180deg)';
    try {
      el.animate([{ transform: from }, { transform: 'none' }], { duration: o.dir === 'both' ? 620 : 700, easing: 'cubic-bezier(.3,1.25,.5,1)' });
    } catch (e) { /* older browsers: no animation */ }
  }

  // The flip animates whenever the result's direction changes (including the first preview).
  let lastSig = null, apiRef = null;

  PW.define('image-flip', PW.simpleTool({
    title: 'Drop images to flip them',
    hint: 'Add one image or a whole batch. Every image gets the same flip, and you can save them all as a ZIP.',
    multiple: true,
    defaults: { mode: 'flip', dir: 'h', half: 'left', animate: true },
    presets: [
      { label: 'Mirror left to right', values: { mode: 'flip', dir: 'h' } },
      { label: 'Upside down', values: { mode: 'flip', dir: 'v' } },
      { label: 'Both ways', values: { mode: 'flip', dir: 'both' } },
      { label: 'Symmetric face', values: { mode: 'mirror', half: 'left' } },
      { label: 'Lake reflection', values: { mode: 'mirror', half: 'top' } },
    ],
    controls: [
      { type: 'seg', key: 'mode', label: 'Mode', options: [['flip', 'Flip whole image'], ['mirror', 'Mirror one half']] },
      { type: 'seg', key: 'dir', label: 'Direction', when: (s) => s.mode === 'flip', options: [['h', 'Horizontal', 'flip-horizontal-2'], ['v', 'Vertical', 'flip-vertical-2'], ['both', 'Both', 'refresh-cw']],
        hint: 'Horizontal swaps left and right, like a mirror. Vertical turns it upside down. Both is the same as turning it 180°.' },
      { type: 'select', key: 'half', label: 'Keep this half', when: (s) => s.mode === 'mirror', options: [['left', 'Left half, mirrored to the right'], ['right', 'Right half, mirrored to the left'], ['top', 'Top half, mirrored down'], ['bottom', 'Bottom half, mirrored up']] },
      { type: 'toggle', key: 'animate', label: 'Animate the preview', hint: 'Watch the image turn when you change the direction.', when: (s) => s.mode === 'flip' },
      { type: 'button', label: 'Play the flip', icon: 'play', when: (s) => s.mode === 'flip', onClick: () => { if (apiRef) play(apiRef); } },
      { type: 'note', text: 'Flipping is lossless: every pixel moves, none are changed. Text in the image will read backwards after a horizontal flip.' },
    ],
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'png',
    qualityControl: true,
    suffix: '-flipped',
    setup(api) { apiRef = api; lastSig = null; },
    afterRender(api) {
      const sig = api.opts.mode === 'flip' ? api.opts.dir : 'mirror';
      if (sig !== lastSig && api.opts.animate) play(api);
      lastSig = sig;
    },
    process: (src, o) => render(src.canvas, o),
    caption: (src, out, o) => src.name + ' · ' + (o.mode === 'mirror' ? o.half + ' half mirrored' : o.dir === 'h' ? 'flipped horizontally' : o.dir === 'v' ? 'flipped vertically' : 'flipped both ways'),
    selfTest(t) {
      const run = (s, o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const px = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      // 10 x 8 gray image with one red pixel at (2, 3)
      const mc = PW.createCanvas(10, 8), mx = PW.ctx2d(mc); mx.fillStyle = 'rgb(90,90,90)'; mx.fillRect(0, 0, 10, 8); mx.fillStyle = 'rgb(255,0,0)'; mx.fillRect(2, 3, 1, 1);
      const ms = PW.makeSource(mc, 'mark.png');
      const isRed = (c, x, y) => px(c, x, y).join() === '255,0,0,255';
      return (async () => {
        const hz = await run(ms, { dir: 'h' }), vt = await run(ms, { dir: 'v' }), both = await run(ms, { dir: 'both' });
        const s = t.small('photo.jpg', 161);
        const twice = await run(PW.makeSource(await run(s, { dir: 'h' }), 'x.png'), { dir: 'h' });
        const mir = await run(s, { mode: 'mirror', half: 'left' });
        const w = mir.width; let sym = true;
        const md = PW.getData(mir).data, sd = PW.getData(s.canvas).data;
        for (let y = 0; y < mir.height && sym; y += 7) for (let x = 0; x < w; x++) {
          const a = (y * w + x) * 4, b = (y * w + (w - 1 - x)) * 4;
          if (md[a] !== md[b] || md[a + 1] !== md[b + 1]) { sym = false; break; }
          if (x < w / 2 && md[a] !== sd[a]) { sym = false; break; }
        }
        return [
          { name: 'horizontal flip moves (2,3) to (7,3)', ok: isRed(hz, 7, 3) && !isRed(hz, 2, 3) },
          { name: 'vertical flip moves (2,3) to (2,4)', ok: isRed(vt, 2, 4) && !isRed(vt, 2, 3) },
          { name: 'both ways moves (2,3) to (7,4)', ok: isRed(both, 7, 4) },
          { name: 'flipping twice gives the original exactly', ok: t.diff(twice, s.canvas) === 0 },
          { name: 'mirror keeps the left half and makes it symmetric', ok: sym },
          { name: 'size is unchanged', ok: hz.width === 10 && hz.height === 8 },
        ];
      })();
    },
  }));

})(window.PW);
