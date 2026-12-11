/* Border & Frame: borders (solid, double or a two-colour gradient), uneven sides, an inner mat,
 * rounded corners, a drop shadow with space around it, Polaroid captions, and padding to a square
 * or another ratio. Sizes in pixels or in percent of the short side, so presets suit any photo. */
(function (PW) {
  'use strict';

  const RATIOS = [['none', 'Keep shape'], ['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['16:9', 'Wide 16:9'], ['9:16', 'Story 9:16'], ['3:2', 'Photo 3:2'], ['2:3', 'Photo 2:3']];
  function rgba(hex, a) { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + PW.clamp(a, 0, 1) + ')'; }

  /** Border widths, mat and canvas geometry in output pixels. */
  function geometry(w, h, o, k) {
    const S = Math.min(w, h);
    const U = (v) => (o.unit === '%' ? (Math.max(0, +v || 0) * S) / 100 : Math.max(0, +v || 0) * k);
    let [bt, br, bb, bl] = o.uneven ? [o.top, o.right, o.bottom, o.left].map(U) : new Array(4).fill(U(o.unit === '%' ? o.sizePct : o.size));
    const m = Math.round(U(o.unit === '%' ? o.matPct : o.mat));
    [bt, br, bb, bl] = [bt, br, bb, bl].map(Math.round);
    let fw = w + 2 * m + bl + br, fh = h + 2 * m + bt + bb;
    if (o.ratio && o.ratio !== 'none') {
      const [a, b] = o.ratio.split(':').map(Number), R = a / b;
      if (fw / fh < R) { const extra = Math.round(fh * R) - fw; bl += Math.floor(extra / 2); br += Math.ceil(extra / 2); }
      else { const extra = Math.round(fw / R) - fh; bt += Math.floor(extra / 2); bb += Math.ceil(extra / 2); }
      fw = w + 2 * m + bl + br; fh = h + 2 * m + bt + bb;
    }
    const pad = Math.round(Math.max(0, +o.pad || 0) * k);
    return { bt, br, bb, bl, m, fw, fh, pad, W: fw + pad * 2, H: fh + pad * 2, R: Math.max(0, +o.radius || 0) * k, S };
  }

  async function process(src, o, ctx) {
    const k = (ctx && ctx.scale) || 1, w = src.width, h = src.height;
    const g = geometry(w, h, o, k);
    const c = PW.createCanvas(g.W, g.H), x = PW.ctx2d(c);
    x.imageSmoothingQuality = 'high';
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, g.W, g.H); }
    const X = g.pad, Y = g.pad;
    const inner = (t, r, b, l) => [Math.max(0, g.R - Math.max(t, l)), Math.max(0, g.R - Math.max(t, r)), Math.max(0, g.R - Math.max(b, r)), Math.max(0, g.R - Math.max(b, l))];
    const fillFor = () => {
      if (o.style !== 'gradient') return o.color;
      const a = ((+o.angle || 0) * Math.PI) / 180, cx = X + g.fw / 2, cy = Y + g.fh / 2;
      const len = (Math.abs(Math.cos(a)) * g.fw + Math.abs(Math.sin(a)) * g.fh) / 2;
      const gr = x.createLinearGradient(cx - Math.cos(a) * len, cy - Math.sin(a) * len, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      gr.addColorStop(0, o.color); gr.addColorStop(1, o.color2);
      return gr;
    };
    // 1. frame (with its shadow)
    x.save();
    if (o.shadow) {
      x.shadowColor = rgba(o.shadowColor, o.shadowOpacity / 100);
      x.shadowBlur = Math.max(0, o.shadowBlur * k); x.shadowOffsetX = o.shadowX * k; x.shadowOffsetY = o.shadowY * k;
    }
    x.fillStyle = fillFor();
    PW.roundRect(x, X, Y, g.fw, g.fh, g.R); x.fill();
    x.restore();
    // 2. double line: a gap in the middle third of each side
    if (o.style === 'double') {
      const t1 = [g.bt, g.br, g.bb, g.bl].map((v) => Math.round(v / 3)), t2 = [g.bt, g.br, g.bb, g.bl].map((v) => Math.round((v * 2) / 3));
      x.fillStyle = o.color2;
      PW.roundRect(x, X + t1[3], Y + t1[0], g.fw - t1[1] - t1[3], g.fh - t1[0] - t1[2], inner(...t1)); x.fill();
      x.fillStyle = o.color;
      PW.roundRect(x, X + t2[3], Y + t2[0], g.fw - t2[1] - t2[3], g.fh - t2[0] - t2[2], inner(...t2)); x.fill();
    }
    // 3. mat, then the photo
    const ix = X + g.bl, iy = Y + g.bt;
    if (g.m > 0) {
      x.fillStyle = o.matColor;
      PW.roundRect(x, ix, iy, w + 2 * g.m, h + 2 * g.m, inner(g.bt, g.br, g.bb, g.bl)); x.fill();
    }
    x.save();
    PW.roundRect(x, ix + g.m, iy + g.m, w, h, inner(g.bt + g.m, g.br + g.m, g.bb + g.m, g.bl + g.m));
    x.clip();
    x.clearRect(ix + g.m, iy + g.m, w, h);
    x.drawImage(src.canvas, ix + g.m, iy + g.m, w, h);
    x.restore();
    // 4. caption in the bottom border
    const text = String(o.caption || '').trim();
    if (text && g.bb > 4) {
      const size = Math.max(6, Math.min((o.captionSize / 100) * g.S, g.bb * 0.7));
      const font = (o.captionFont === 'Caveat' ? '600 ' : '500 ') + Math.round(size) + 'px "' + o.captionFont + '", cursive, sans-serif';
      await PW.fontsReady(font);
      x.font = font; x.fillStyle = o.captionColor; x.textAlign = 'center'; x.textBaseline = 'middle';
      const maxW = w + 2 * g.m;
      let fs = Math.round(size);
      while (fs > 6 && x.measureText(text).width > maxW) { fs -= 1; x.font = font.replace(/\d+px/, fs + 'px'); }
      x.fillText(text, ix + g.m + w / 2, Y + g.fh - g.bb / 2);
    }
    return c;
  }

  const base = { style: 'solid', uneven: false, radius: 0, ratio: 'none', shadow: false, pad: 0, mat: 0, matPct: 0 };
  const PRESETS = [
    { label: 'Polaroid', values: Object.assign({}, base, { unit: '%', color: '#fbfaf6', uneven: true, top: 5, right: 5, left: 5, bottom: 20, shadow: true, shadowBlur: 30, shadowY: 10, shadowOpacity: 30, pad: 50, captionFont: 'Caveat', captionSize: 8, captionColor: '#2b2b2b' }) },
    { label: 'Gallery mat', values: Object.assign({}, base, { unit: '%', sizePct: 2.5, color: '#1f1c18', matPct: 12, matColor: '#f7f4ee' }) },
    { label: 'Thin black', values: Object.assign({}, base, { unit: '%', sizePct: 1, color: '#000000' }) },
    { label: 'White border', values: Object.assign({}, base, { unit: '%', sizePct: 5, color: '#ffffff' }) },
    { label: 'Square for Instagram', values: Object.assign({}, base, { unit: '%', sizePct: 3, color: '#ffffff', ratio: '1:1' }) },
    { label: 'Pad to 4:5', values: Object.assign({}, base, { unit: '%', sizePct: 3, color: '#ffffff', ratio: '4:5' }) },
    { label: 'Pad to 16:9', values: Object.assign({}, base, { unit: '%', sizePct: 3, color: '#111111', ratio: '16:9' }) },
    { label: 'Soft card', values: Object.assign({}, base, { unit: 'px', size: 0, radius: 24, shadow: true, shadowBlur: 50, shadowY: 20, shadowOpacity: 28, pad: 70 }) },
  ];

  const tool = PW.simpleTool({
    title: 'Drop images to frame',
    hint: 'Add one or many. Every image gets the same frame.',
    multiple: true,
    compare: false,
    suffix: '-framed',
    formats: ['png', 'jpeg', 'webp', 'avif'],
    defaults: { style: 'solid', unit: 'px', size: 40, sizePct: 5, uneven: false, top: 40, right: 40, bottom: 40, left: 40, color: '#ffffff', color2: '#1f1c18', angle: 135,
      mat: 0, matPct: 0, matColor: '#f4efe6', radius: 0, ratio: 'none', shadow: false, shadowBlur: 40, shadowX: 0, shadowY: 16, shadowColor: '#000000', shadowOpacity: 35,
      pad: 0, bgMode: 'transparent', bg: '#f6f2eb', caption: '', captionFont: 'Caveat', captionSize: 7, captionColor: '#2b2b2b' },
    presets: PRESETS,
    onOption(api, key) {
      // A shadow needs room outside the frame; give it some the moment it is switched on.
      const o = api.opts;
      if (key === 'shadow' && o.shadow && !o.pad) {
        o.pad = Math.min(400, Math.round(o.shadowBlur + Math.max(Math.abs(o.shadowX), Math.abs(o.shadowY))));
        api.panel.refresh();
      }
    },
    controls: [
      { type: 'seg', key: 'style', label: 'Style', options: [['solid', 'Solid'], ['double', 'Double'], ['gradient', 'Gradient']] },
      { type: 'seg', key: 'unit', label: 'Sizes in', options: [['px', 'Pixels'], ['%', 'Percent of short side']] },
      { type: 'slider', key: 'size', label: 'Border width', min: 0, max: 400, unit: ' px', reset: 40, when: (s) => !s.uneven && s.unit === 'px' },
      { type: 'slider', key: 'sizePct', label: 'Border width', min: 0, max: 40, step: 0.5, unit: '%', reset: 5, when: (s) => !s.uneven && s.unit === '%' },
      { type: 'toggle', key: 'uneven', label: 'Set each side' },
      { type: 'row', when: (s) => s.uneven, items: [
        { type: 'number', key: 'top', label: 'Top', min: 0, step: 0.5 },
        { type: 'number', key: 'bottom', label: 'Bottom', min: 0, step: 0.5 },
      ] },
      { type: 'row', when: (s) => s.uneven, items: [
        { type: 'number', key: 'left', label: 'Left', min: 0, step: 0.5 },
        { type: 'number', key: 'right', label: 'Right', min: 0, step: 0.5 },
      ] },
      { type: 'color', key: 'color', label: 'Border colour', swatches: ['#ffffff', '#000000', '#fbfaf6', '#1f1c18', '#c9a227', '#7a5230', '#e0552e', '#2f6fa8'] },
      { type: 'color', key: 'color2', label: 'Second colour', when: (s) => s.style !== 'solid', hint: 'The end of the gradient, or the gap between the two lines.', swatches: ['#1f1c18', '#ffffff', '#c9a227', '#d13b6f', '#2f6fa8'] },
      { type: 'slider', key: 'angle', label: 'Gradient angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.style === 'gradient' },
      { type: 'section', label: 'Inner mat' },
      { type: 'slider', key: 'mat', label: 'Mat width', min: 0, max: 400, unit: ' px', reset: 0, when: (s) => s.unit === 'px' },
      { type: 'slider', key: 'matPct', label: 'Mat width', min: 0, max: 40, step: 0.5, unit: '%', reset: 0, when: (s) => s.unit === '%' },
      { type: 'color', key: 'matColor', label: 'Mat colour', when: (s) => (s.unit === 'px' ? s.mat : s.matPct) > 0, swatches: ['#f4efe6', '#ffffff', '#1f1c18', '#e8e2d5'] },
      { type: 'section', label: 'Shape' },
      { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 300, unit: ' px', reset: 0 },
      { type: 'select', key: 'ratio', label: 'Pad to a shape', options: RATIOS, hint: 'Widens the border on the short sides so the result has this shape.' },
      { type: 'section', label: 'Shadow and space around' },
      { type: 'toggle', key: 'shadow', label: 'Drop shadow' },
      { type: 'slider', key: 'shadowBlur', label: 'Blur', min: 0, max: 200, unit: ' px', reset: 40, when: (s) => s.shadow },
      { type: 'row', when: (s) => s.shadow, items: [
        { type: 'slider', key: 'shadowX', label: 'Offset X', min: -100, max: 100, unit: ' px', reset: 0 },
        { type: 'slider', key: 'shadowY', label: 'Offset Y', min: -100, max: 100, unit: ' px', reset: 16 },
      ] },
      { type: 'row', when: (s) => s.shadow, items: [
        { type: 'color', key: 'shadowColor', label: 'Shadow colour' },
        { type: 'slider', key: 'shadowOpacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 35 },
      ] },
      { type: 'slider', key: 'pad', label: 'Space around', min: 0, max: 400, unit: ' px', reset: 0, hint: 'Room outside the frame, for the shadow.' },
      { type: 'seg', key: 'bgMode', label: 'Outside the frame', options: [['transparent', 'Transparent'], ['color', 'Colour']] },
      { type: 'color', key: 'bg', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#f6f2eb', '#ffffff', '#1f1c18', '#e9eef5'] },
      { type: 'section', label: 'Caption' },
      { type: 'text', key: 'caption', label: 'Caption text', placeholder: 'Written in the bottom border', maxlength: 80 },
      { type: 'select', key: 'captionFont', label: 'Font', options: PW.FONTS },
      { type: 'row', items: [
        { type: 'slider', key: 'captionSize', label: 'Size', min: 2, max: 20, step: 0.5, unit: '%', reset: 7 },
        { type: 'color', key: 'captionColor', label: 'Colour' },
      ] },
      { type: 'note', text: 'The caption needs a bottom border. The Polaroid preset makes one.' },
    ],
    process,
    caption: (src, out, o) => src.name + ' · ' + out.width + ' × ' + out.height,
    selfTest(t) {
      const s = t.small('photo.jpg', 300);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      const P = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
      const W = s.width, H = s.height, mid = P(s.canvas, W >> 1, H >> 1);
      return (async () => {
        const solid = await run({ size: 20, color: '#ff0000' });
        const sq = await run({ unit: '%', sizePct: 3, ratio: '1:1' });
        const uneven = await run({ uneven: true, unit: 'px', top: 10, right: 10, left: 10, bottom: 60, color: '#ffffff', caption: 'Summer', captionColor: '#000000' });
        let dark = 0; const ud = PW.ctx2d(uneven).getImageData(0, H + 10, uneven.width, 60).data; for (let i = 0; i < ud.length; i += 4) if (ud[i] < 100) dark++;
        const round = await run({ size: 20, radius: 40, bgMode: 'transparent' });
        const shadow = await run({ size: 10, shadow: true, pad: 40, shadowBlur: 10, shadowY: 20, shadowOpacity: 90 });
        const dbl = await run({ style: 'double', size: 30, color: '#000000', color2: '#00ff00' });
        const grad = await run({ style: 'gradient', size: 30, color: '#ff0000', color2: '#0000ff', angle: 0 });
        const mat = await run({ size: 10, mat: 20, color: '#000000', matColor: '#00ff00' });
        const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= (tol || 2));
        return [
          { name: 'solid border adds 2 × width', ok: solid.width === W + 40 && solid.height === H + 40 && near(P(solid, 2, 2), [255, 0, 0, 255]) && near(P(solid, (W >> 1) + 20, (H >> 1) + 20), mid) },
          { name: 'pad to square makes 1:1', ok: sq.width === sq.height, info: sq.width + 'x' + sq.height },
          { name: 'uneven sides and caption in the bottom border', ok: uneven.width === W + 20 && uneven.height === H + 70 && dark > 20, info: dark + ' dark px' },
          { name: 'rounded frame has transparent corners', ok: P(round, 0, 0)[3] === 0 && P(round, round.width >> 1, 1)[3] === 255 },
          { name: 'shadow lands below the frame', ok: shadow.width === W + 20 + 80 && P(shadow, shadow.width >> 1, shadow.height - 30)[3] > 40 && P(shadow, 2, 2)[3] === 0 },
          { name: 'double line has the gap colour in the middle', ok: near(P(dbl, 15, dbl.height >> 1), [0, 255, 0, 255]) && near(P(dbl, 3, dbl.height >> 1), [0, 0, 0, 255]) },
          { name: 'gradient runs from one colour to the other', ok: P(grad, 3, grad.height >> 1)[0] > 200 && P(grad, grad.width - 3, grad.height >> 1)[2] > 200 },
          { name: 'mat sits between border and photo', ok: near(P(mat, 20, mat.height >> 1), [0, 255, 0, 255]) && near(P(mat, 4, mat.height >> 1), [0, 0, 0, 255]) && mat.width === W + 60 },
        ];
      })();
    },
  });

  PW.define('add-border', tool);
})(window.PW);
