/* Batch Convert: turn many images into one format in one go.
 * PNG, JPG, WebP, AVIF and BMP (only what this browser can save), quality for lossy formats,
 * a fill colour for transparency in JPG and BMP, copy files already in the target format,
 * optional size limit, file names, per-file sizes and a ZIP. Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';

  const ABOUT = {
    png: 'Lossless with transparency. Best for logos, screenshots and graphics. Photos get large.',
    jpeg: 'Small files for photos. No transparency, so see-through parts are filled.',
    webp: 'Smaller than JPG at the same look, with transparency. Works in every current browser.',
    avif: 'The smallest files for photos, with transparency. Slower to save, and some older apps cannot open it.',
    bmp: 'Uncompressed and very large. Only for old software that needs it.',
  };
  const DEFAULTS = { format: 'jpeg', quality: 90, bg: '#ffffff', same: 'resave', maxDim: 0, naming: 'original', suffix: '-converted' };
  const TARGETS = ['png', 'jpeg', 'webp', 'avif', 'bmp'];

  function spec(K) {
    return {
      id: 'batch-convert', title: 'Drop images to convert', icon: 'repeat', zipName: 'converted-images',
      hint: 'JPG, PNG, WebP, AVIF, GIF, BMP, SVG and more in. Pick one format out for the whole set.',
      defaults: DEFAULTS, previewMode: 'encoded',
      runLabel: (n) => 'Convert ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'repeat', runVerb: 'Converting',
      output: false,
      guessFormat: (it, o) => o.format,
      controls: () => [
        { type: 'section', label: 'Convert to' },
        { type: 'chips', key: 'format', label: 'Format', options: K.formats(TARGETS).map((f) => ({ label: K.LABEL[f], value: f })) },
        { type: 'note', text: (s) => ABOUT[s.format] || '' },
        { type: 'note', when: () => !K.canWebp || !K.canAvif, text: (K.canWebp ? '' : 'This browser cannot save WebP. ') + (K.canAvif ? '' : 'This browser cannot save AVIF, so it is hidden. Chrome and Firefox can.') },
        { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 90, when: (s) => K.lossy(s.format), hint: 'Lower gives smaller files with more visible artefacts.' },
        { type: 'chips', key: 'quality', label: 'Quick picks', when: (s) => K.lossy(s.format),
          options: [{ label: 'Best 95', value: 95 }, { label: 'High 90', value: 90 }, { label: 'Good 80', value: 80 }, { label: 'Small 65', value: 65 }] },
        { type: 'color', key: 'bg', label: 'Fill for transparent areas', when: (s) => s.format === 'jpeg' || s.format === 'bmp',
          hint: 'JPG and BMP cannot be see-through.', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18'] },
        { type: 'section', label: 'Options' },
        { type: 'seg', key: 'same', label: 'Files already in this format', options: [['resave', 'Save again'], ['copy', 'Copy as they are']] },
        { type: 'note', when: (s) => s.same === 'copy', text: 'Matching files go into the ZIP untouched, metadata and all.' },
        { type: 'select', key: 'maxDim', label: 'Largest side', options: [[0, 'Keep the size'], [4096, '4096 px'], [2560, '2560 px'], [1920, '1920 px'], [1280, '1280 px'], [800, '800 px']] },
        { type: 'note', text: 'Converting re-encodes each image, which also drops EXIF data such as GPS location.' },
      ],
      size: (it, o) => { const f = o.maxDim ? PW.fit(it.width, it.height, o.maxDim, o.maxDim) : { width: it.width, height: it.height }; return { w: f.width, h: f.height }; },
      process(src, it, o, ctx) {
        if (!o.maxDim || Math.max(it.width, it.height) <= o.maxDim) return src;
        const f = PW.fit(it.width, it.height, o.maxDim, o.maxDim);
        return K.resample(src, 0, 0, src.width, src.height, f.width * ctx.k, f.height * ctx.k);
      },
      async encode(c, it, o) {
        const fmt = o.format;
        if (o.same === 'copy' && K.srcFormat(it) === fmt && it.file && c.width === it.width && c.height === it.height) {
          return { blob: await K.originalBlob(it, false), fmt, kept: true, note: 'copied as it was' };
        }
        const blob = await K.encode(c, fmt, o.quality / 100, o.bg);
        const filled = (fmt === 'jpeg' || fmt === 'bmp') && K.hasAlpha(it);
        return { blob, fmt, note: filled ? 'transparency filled' : '' };
      },
    };
  }

  PW.define('batch-convert', {
    testFiles: ['photo.jpg', 'logo.png'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, spec(PW.batchKit)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready, K = PW.batchKit;
      await api.load([t.files['photo.jpg'], t.files['logo.png'], t.files['sample.bmp']]);
      const [A, L] = api.items;
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const jpg = await run({ format: 'jpeg', quality: 85, bg: '#ff0000', same: 'resave', maxDim: 0, naming: 'original' });
      const lj = await PW.readImage(jpg[1].blob);
      const d = PW.getData(lj.canvas).data;
      const lb = await t.blobBytes(jpg[1].blob);
      const bmp = await run({ format: 'bmp', bg: '#ffffff' });
      const bb = await t.blobBytes(bmp[0].blob);
      const png = await run({ format: 'png', maxDim: 500 });
      const pb = await t.blobBytes(png[0].blob);
      const copy = await run({ format: 'jpeg', same: 'copy', maxDim: 0 });
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const names = Object.keys(fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob))).sort();
      host.remove();
      return [
        { name: 'transparent PNG to JPG gets the fill colour', ok: lb[0] === 0xff && lb[1] === 0xd8 && d[0] > 220 && d[1] < 40 && d[2] < 40 && jpg[1].note === 'transparency filled', info: d[0] + ',' + d[1] + ',' + d[2] },
        { name: 'BMP output is a real bitmap at full size', ok: bb[0] === 0x42 && bb[1] === 0x4d && bmp[0].w === A.width && bmp[0].h === A.height },
        { name: 'PNG output with a size limit', ok: pb[0] === 0x89 && pb[1] === 0x50 && Math.max(png[0].w, png[0].h) === 500 && png[1].w === Math.min(L.width, 500) },
        { name: 'copy keeps matching files byte for byte', ok: copy[0].kept && copy[0].blob.size === t.files['photo.jpg'].size && !copy[1].kept },
        { name: 'formats this browser cannot save are hidden', ok: K.formats(TARGETS).includes('webp') === K.canWebp && K.formats(TARGETS).includes('avif') === K.canAvif && K.formats(TARGETS).includes('bmp') },
        { name: 'ZIP holds every file with the new extension', ok: names.join(',') === 'logo.jpg,photo.jpg,sample.jpg', info: names.join(',') },
      ];
    },
  });
})(window.PW);
