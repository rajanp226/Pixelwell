/* Batch Rotate: rotate or flip a stack of images the same way.
 * 90, 180 and 270 degrees, any custom angle (grow the canvas, keep the size, or crop the empty corners),
 * fill colour or transparent corners, flip horizontal and vertical, auto-orient from EXIF,
 * output format and quality, file names, per-file sizes and a ZIP. Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';

  const DEFAULTS = { turn: 90, angle: 15, fit: 'expand', transparent: true, fill: '#ffffff', flipH: false, flipV: false, autoOrient: true, format: 'keep', quality: 92, suffix: '-rotated' };

  const degOf = (o) => (o.turn === 'custom' ? +o.angle || 0 : +o.turn || 0);
  /** Size of the upright (EXIF-corrected or not) image. */
  function baseSize(K, it, o) {
    const b = K.state(it), n = b.orient || 1;
    const changes = n >= 5 && ((o.autoOrient && !b.decodedOriented) || (!o.autoOrient && b.decodedOriented));
    return changes ? { w: it.height, h: it.width } : { w: it.width, h: it.height };
  }
  function describe(o) {
    const d = degOf(o), bits = [];
    if (d) bits.push('rotated ' + (d > 0 ? d : d + 360) + '°');
    if (o.flipH) bits.push('flipped across');
    if (o.flipV) bits.push('flipped upside down');
    return bits.length ? bits.join(', ') : 'unchanged';
  }

  function spec(K) {
    return {
      id: 'batch-rotate', title: 'Drop images to rotate or flip', icon: 'rotate-3d', zipName: 'rotated-images',
      hint: 'Turn a whole set the same way, or just fix photos that show up sideways.',
      defaults: DEFAULTS, compare: false,
      runLabel: (n) => 'Rotate ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'rotate-cw', runVerb: 'Rotating',
      output: { formats: ['keep', 'png', 'jpeg', 'webp', 'avif', 'bmp'] },
      controls: () => [
        { type: 'section', label: 'Rotate' },
        { type: 'seg', key: 'turn', label: 'Turn clockwise', options: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°'], ['custom', 'Custom']] },
        { type: 'row', items: [
          { type: 'button', label: 'Left', icon: 'rotate-ccw', onClick: (s, emit) => { s.turn = ((typeof s.turn === 'number' ? s.turn : 0) + 270) % 360; emit('turn'); } },
          { type: 'button', label: 'Right', icon: 'rotate-cw', onClick: (s, emit) => { s.turn = ((typeof s.turn === 'number' ? s.turn : 0) + 90) % 360; emit('turn'); } },
        ] },
        { type: 'slider', key: 'angle', label: 'Angle', min: -180, max: 180, step: 0.5, unit: '°', reset: 0, when: (s) => s.turn === 'custom', hint: 'Positive turns clockwise. Double-click to reset.' },
        { type: 'chips', key: 'angle', label: 'Quick angles', when: (s) => s.turn === 'custom', options: [-45, -15, -5, -1, 1, 5, 15, 45].map((v) => ({ label: (v > 0 ? '+' : '') + v + '°', value: v })) },
        { type: 'seg', key: 'fit', label: 'Corners', when: (s) => s.turn === 'custom' && degOf(s) % 90 !== 0,
          options: [['expand', 'Grow canvas'], ['keep', 'Keep size'], ['trim', 'Crop to fill']] },
        { type: 'note', when: (s) => s.turn === 'custom' && degOf(s) % 90 !== 0, text: (s) => ({
          expand: 'The canvas grows so nothing is cut off. The corners are filled.',
          keep: 'Same size as the original. The corners are cut off and the gaps filled.',
          trim: 'Zooms in just enough to hide the empty corners. Same shape as the original.' })[s.fit] },
        { type: 'toggle', key: 'transparent', label: 'Transparent corners', hint: 'JPG and BMP use the fill colour below.', when: (s) => s.turn === 'custom' && s.fit !== 'trim' && degOf(s) % 90 !== 0 },
        { type: 'color', key: 'fill', label: 'Corner colour', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e9e5de'],
          when: (s) => s.turn === 'custom' && s.fit !== 'trim' && !s.transparent && degOf(s) % 90 !== 0 },
        { type: 'section', label: 'Flip' },
        { type: 'row', items: [
          { type: 'toggle', key: 'flipH', label: 'Horizontal' },
          { type: 'toggle', key: 'flipV', label: 'Vertical' },
        ] },
        { type: 'note', text: 'Flips happen after the turn, so they act on the image as you see it.' },
        { type: 'section', label: 'Camera orientation' },
        { type: 'toggle', key: 'autoOrient', label: 'Auto-orient from EXIF', hint: 'Phones often store photos sideways with a note saying which way is up. On uses that note first. Off uses the pixels as stored.' },
        { type: 'note', text: (s) => orientNote(K, s) },
      ],
      async onLoad(api, items) { for (const it of items) await K.readOrientation(it); },
      size(it, o) {
        const b = baseSize(K, it, o), r = K.rotatedSize(b.w, b.h, degOf(o), o.fit);
        return { w: r.w, h: r.h };
      },
      process(src, it, o) {
        const base = K.orientedCanvas(it, src, o.autoOrient);
        return K.rotate(base, degOf(o), { mode: o.fit, fill: o.transparent ? null : o.fill, flipH: o.flipH, flipV: o.flipV });
      },
      async encode(c, it, o) {
        const e = await api0.encodeDefault(c, it);
        const n = K.state(it).orient || 1;
        e.note = describe(o) + (n !== 1 ? (o.autoOrient ? ', EXIF turn applied' : ', EXIF turn ignored') : '');
        return e;
      },
      setup(api) { api0 = api; },
    };
  }
  let api0 = null;
  function orientNote(K, s) {
    if (!api0) return '';
    const tagged = api0.items.filter((it) => (K.state(it).orient || 1) !== 1).length;
    return tagged ? tagged + ' of ' + api0.items.length + ' files carry an EXIF turn. Saving always removes that tag, so the result looks the same everywhere.'
      : 'None of these files carry an EXIF turn.';
  }

  PW.define('batch-rotate', {
    testFiles: ['photo.jpg', 'portrait.jpg'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, spec(PW.batchKit)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      const K = (await PW.loadScript('tools/_batch-kit.js'), PW.batchKit), W = t.window;
      // a 6 x 4 test card: red left half, blue right half, one green pixel at (0, 0)
      const card = PW.createCanvas(6, 4), cx = PW.ctx2d(card);
      cx.fillStyle = '#ff0000'; cx.fillRect(0, 0, 3, 4); cx.fillStyle = '#0000ff'; cx.fillRect(3, 0, 3, 4); cx.fillStyle = '#00ff00'; cx.fillRect(0, 0, 1, 1);
      const cardFile = new W.File([await PW.encode(card, 'png')], 'card.png', { type: 'image/png' });
      // a JPEG stored landscape with an EXIF note "turn 90° clockwise"
      const land = PW.createCanvas(40, 20), lx = PW.ctx2d(land); lx.fillStyle = '#336699'; lx.fillRect(0, 0, 40, 20);
      const jb = K.withOrientation(await t.blobBytes(await PW.encode(land, 'jpeg', { quality: 0.9 })), 6);
      const exifFile = new W.File([jb], 'sideways.jpg', { type: 'image/jpeg' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([cardFile, exifFile, t.files['photo.jpg']]);
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const px = async (blob) => { const s = await PW.readImage(blob); return { s, d: PW.getData(s.canvas).data, w: s.width }; };
      const at = (p, x, y) => Array.from(p.d.slice((y * p.w + x) * 4, (y * p.w + x) * 4 + 4)).join(',');

      const r90 = await run({ turn: 90, flipH: false, flipV: false, format: 'png', autoOrient: true });
      const p90 = await px(r90[0].blob);
      const fl = await run({ turn: 0, flipH: true });
      const pfl = await px(fl[0].blob);
      const flv = await run({ turn: 180, flipH: false, flipV: true });
      const pflv = await px(flv[0].blob);
      const c30 = await run({ turn: 'custom', angle: 30, fit: 'expand', transparent: true, flipH: false, flipV: false });
      const p30 = await px(c30[2].blob);
      const A = api.items[2], rr = (30 * Math.PI) / 180;
      const keep = await run({ fit: 'keep' });
      const trim = await run({ fit: 'trim' });
      const ptrim = await px(trim[2].blob);
      const autoOn = (await run({ turn: 0, autoOrient: true }))[1];
      const autoOff = (await run({ autoOrient: false }))[1];
      Object.assign(api.o, { turn: 270, autoOrient: true, format: 'jpeg', naming: 'numbered', prefix: 'turned-', start: 7, pad: 1 }); api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const names = Object.keys(fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob))).sort();
      host.remove();
      return [
        { name: '90° turns 6x4 into 4x6 and moves the top-left pixel to the top right', ok: r90[0].w === 4 && r90[0].h === 6 && at(p90, 3, 0) === '0,255,0,255' && at(p90, 0, 0) === '255,0,0,255' && at(p90, 0, 5) === '0,0,255,255', info: at(p90, 3, 0) },
        { name: 'horizontal flip mirrors the pixels', ok: at(pfl, 5, 0) === '0,255,0,255' && at(pfl, 0, 1) === '0,0,255,255' && at(pfl, 5, 1) === '255,0,0,255' },
        { name: '180° plus vertical flip equals a horizontal flip', ok: at(pflv, 5, 0) === '0,255,0,255' && at(pflv, 0, 3) === '0,0,255,255' },
        { name: 'custom 30° grows the canvas and leaves clear corners', ok: c30[2].w === Math.round(A.width * Math.cos(rr) + A.height * Math.sin(rr)) && c30[2].h === Math.round(A.width * Math.sin(rr) + A.height * Math.cos(rr)) && p30.d[3] === 0, info: c30[2].w + 'x' + c30[2].h },
        { name: 'keep size keeps the original size', ok: keep[2].w === A.width && keep[2].h === A.height },
        { name: 'crop to fill has no empty corners and the same shape', ok: t.stats(ptrim.s.canvas).transparent === 0 && trim[2].w < A.width && Math.abs(trim[2].w / trim[2].h - A.width / A.height) < 0.01, info: trim[2].w + 'x' + trim[2].h },
        { name: 'auto-orient follows the EXIF turn, off keeps the stored pixels', ok: autoOn.w === 20 && autoOn.h === 40 && autoOff.w === 40 && autoOff.h === 20, info: autoOn.w + 'x' + autoOn.h + ' / ' + autoOff.w + 'x' + autoOff.h },
        { name: 'ZIP has numbered JPG files', ok: names.join(',') === 'turned-7.jpg,turned-8.jpg,turned-9.jpg', info: names.join(',') },
      ];
    },
  });
})(window.PW);
