/* Batch Compress: shrink many images with one quality setting.
 * Quality slider and presets, keep or change the format, max width and height, PNG colour reduction
 * (palette PNG), keep the original when it is already smaller, per-file savings, total, ZIP.
 * Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';

  const DEFAULTS = { format: 'keep', quality: 70, bg: '#ffffff', maxW: 0, maxH: 0, pngColors: 256, noBigger: true, suffix: '-compressed' };
  const LEVELS = [{ label: 'Light', value: 85 }, { label: 'Balanced', value: 70 }, { label: 'Strong', value: 50 }, { label: 'Tiny', value: 30 }];

  function box(it, o) {
    const mw = +o.maxW > 0 ? +o.maxW : Infinity, mh = +o.maxH > 0 ? +o.maxH : Infinity;
    const s = Math.min(1, mw / it.width, mh / it.height);
    return { w: Math.max(1, Math.round(it.width * s)), h: Math.max(1, Math.round(it.height * s)) };
  }

  function spec(K) {
    const fmtOf = (it, o) => (o.format === 'keep' ? K.keepFormat(it) : o.format);
    const pngish = (s) => s.format === 'png' || s.format === 'keep';
    return {
      id: 'batch-compress', title: 'Drop images to compress', icon: 'file-archive', zipName: 'compressed-images',
      hint: 'Add a whole folder of photos. They all get the same quality, and you see the saving for each.',
      defaults: DEFAULTS, previewMode: 'encoded', output: false, guessFormat: fmtOf,
      runLabel: (n) => 'Compress ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'file-archive', runVerb: 'Compressing',
      controls: () => [
        { type: 'section', label: 'Compression' },
        { type: 'chips', key: 'quality', label: 'Level', options: LEVELS },
        { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 70, hint: 'Applies to JPG, WebP and AVIF. 60 to 80 is a good range for photos.' },
        { type: 'seg', key: 'format', label: 'Format', options: K.formats(['keep', 'jpeg', 'webp', 'avif', 'png']).map((f) => [f, K.LABEL[f]]) },
        { type: 'note', when: (s) => s.format === 'keep', text: 'Each file keeps its format. PNG files use colour reduction below, since PNG has no quality setting.' },
        { type: 'select', key: 'pngColors', label: 'PNG colours', when: pngish,
          options: [[0, 'All colours (lossless)'], [256, '256 colours'], [128, '128 colours'], [64, '64 colours'], [32, '32 colours'], [16, '16 colours']] },
        { type: 'note', when: (s) => pngish(s) && s.pngColors > 0, text: 'Fewer colours make much smaller PNGs. Great for logos and screenshots, less so for photos.' },
        { type: 'color', key: 'bg', label: 'Fill for transparent areas', when: (s) => s.format === 'jpeg', hint: 'JPG cannot be see-through.', swatches: ['#ffffff', '#000000', '#f6f2eb'] },
        { type: 'section', label: 'Size' },
        { type: 'row', items: [
          { type: 'number', key: 'maxW', label: 'Max width', min: 0, unit: 'px' },
          { type: 'number', key: 'maxH', label: 'Max height', min: 0, unit: 'px' },
        ] },
        { type: 'chips', key: '__w', label: 'Quick widths', options: [0, 3840, 2560, 1920, 1280, 800].map((v) => ({ label: v ? v + '' : 'Any', value: v })),
          apply: (opt, s) => { s.maxW = opt.value; s.__w = opt.value; } },
        { type: 'note', text: 'Leave at 0 for no limit. Images are only ever made smaller, never larger.' },
        { type: 'section', label: 'Safety' },
        { type: 'toggle', key: 'noBigger', label: 'Never make a file bigger', hint: 'If compressing would grow a file, its original is used instead, with metadata removed where possible.' },
      ],
      size: box,
      process(src, it, o, ctx) {
        const b = box(it, o);
        if (b.w === it.width && b.h === it.height) return src;
        return K.resample(src, 0, 0, src.width, src.height, b.w * ctx.k, b.h * ctx.k);
      },
      async encode(c, it, o) {
        const fmt = fmtOf(it, o);
        let blob = fmt === 'png' && o.pngColors > 0 ? await K.pngIndexed(c, o.pngColors) : await K.encode(c, fmt, o.quality / 100, o.bg);
        let note = fmt === 'png' && o.pngColors > 0 ? o.pngColors + ' colours' : '';
        if (o.noBigger && it.size && blob.size >= it.size && c.width === it.width && c.height === it.height && K.srcFormat(it) === fmt) {
          const orig = (await K.originalBlob(it, true)) || (await K.originalBlob(it, false));
          if (orig && orig.size <= blob.size) return { blob: orig, fmt, kept: true, note: 'original kept, it was already smaller' };
        }
        return { blob, fmt, note };
      },
    };
  }

  PW.define('batch-compress', {
    testFiles: ['photo.jpg', 'screenshot.png'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, spec(PW.batchKit)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([t.files['photo.jpg'], t.files['screenshot.png'], t.files['photo2.jpg']]);
      const [A, S] = api.items;
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const q40 = await run({ format: 'keep', quality: 40, maxW: 0, maxH: 0, pngColors: 64, noBigger: true });
      const q90 = await run({ quality: 90, pngColors: 0, noBigger: false });
      const sb = await t.blobBytes(q40[1].blob);
      const small = await run({ quality: 70, maxW: 800, maxH: 0 });
      const keep = await run({ quality: 100, maxW: 0, noBigger: true, pngColors: 0 });
      const kb = keep[0].kept ? await t.blobBytes(keep[0].blob) : new Uint8Array(4);
      const hasExif = (u) => { for (let i = 0; i < Math.min(u.length - 4, 4000); i++) if (u[i] === 0x45 && u[i + 1] === 0x78 && u[i + 2] === 0x69 && u[i + 3] === 0x66) return true; return false; };
      Object.assign(api.o, { quality: 60, naming: 'suffix', suffix: '-small' }); api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const names = Object.keys(fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob))).sort();
      host.remove();
      return [
        { name: 'quality 40 is smaller than the original and than quality 90', ok: q40[0].blob.size < t.files['photo.jpg'].size && q40[0].blob.size < q90[0].blob.size, info: PW.formatBytes(q40[0].blob.size) + ' vs ' + PW.formatBytes(q90[0].blob.size) },
        { name: '64-colour PNG is a palette PNG and smaller than lossless', ok: sb[25] === 3 && q40[1].fmt === 'png' && q40[1].blob.size < q90[1].blob.size, info: PW.formatBytes(q40[1].blob.size) + ' vs ' + PW.formatBytes(q90[1].blob.size) },
        { name: 'max width 800 scales down and keeps the shape', ok: small[0].w === 800 && small[0].h === Math.round(800 * A.height / A.width) && small[1].w === Math.min(800, S.width) },
        { name: 'never bigger keeps the original without EXIF', ok: keep[0].kept && keep[0].blob.size <= t.files['photo.jpg'].size && !hasExif(kb) && kb[0] === 0xff, info: keep[0].note },
        { name: 'ZIP names use the suffix', ok: names.join(',') === 'photo-small.jpg,photo2-small.jpg,screenshot-small.png', info: names.join(',') },
      ];
    },
  });
})(window.PW);
