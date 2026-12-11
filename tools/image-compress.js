/* Image Compressor: re-encode with a quality setting and an optional maximum size.
 * The "after" preview is the actual compressed file decoded again, so you see real artifacts. */
(function (PW) {
  'use strict';

  function resized(src, opts) {
    const max = +opts.maxDim;
    if (!max || (src.width <= max && src.height <= max)) return src.canvas;
    const f = PW.fit(src.width, src.height, max, max);
    return PW.cloneCanvas(src.canvas, f.width, f.height);
  }

  PW.define('image-compress', PW.simpleTool({
    title: 'Drop an image to compress',
    hint: 'JPG, PNG, WebP, AVIF and more. The preview shows the real compressed result.',
    defaults: { maxDim: 0 },
    formats: ['jpeg', 'webp', 'avif', 'png', 'source'],
    format: 'jpeg',
    quality: 75,
    renderOnExport: true,
    suffix: '-compressed',
    controls: [
      { type: 'select', key: 'maxDim', label: 'Maximum width or height', options: [[0, 'Keep original size'], [4096, '4096 px'], [2560, '2560 px'], [1920, '1920 px (Full HD)'], [1280, '1280 px'], [800, '800 px']] },
      { type: 'note', text: 'Lower quality and a smaller size give smaller files. Saving re-encodes the image, which also removes EXIF data such as GPS location.' },
      { type: 'custom', render: () => PW.h('div', { class: 'compress-stats', id: 'compress-stats' }) },
    ],
    async process(src, opts, ctx) {
      const base = src.full ? resized(src.full, opts) : resized(src, opts);
      if (ctx.final) return base; // the export bar encodes with the chosen format and quality
      // Preview: encode at the chosen settings, decode, show at preview size.
      const srcExt = PW.EXT[(src.full || src).type];
      const fmt = ctx.ex.format === 'source' ? (srcExt === 'jpg' ? 'jpeg' : ['png', 'webp', 'avif'].includes(srcExt) ? srcExt : 'png') : ctx.ex.format;
      let blob;
      try { blob = await PW.encode(base, fmt, { quality: ctx.ex.quality / 100 }); }
      catch (e) { return PW.cloneCanvas(base, src.width, src.height); }
      const img = await PW.loadImageElement(blob);
      const f = PW.fit(base.width, base.height, src.width, src.height, true);
      const out = PW.cloneCanvas(img, f.width, f.height);
      const orig = (src.full || src).size;
      const el = document.getElementById('compress-stats');
      if (el) {
        const saved = orig ? Math.round((1 - blob.size / orig) * 100) : null;
        PW.clear(el).append(
          PW.h('div', { class: 'stat' }, PW.h('span', null, 'Original'), PW.h('b', { class: 'mono' }, orig ? PW.formatBytes(orig) : 'n/a')),
          PW.h('div', { class: 'stat' }, PW.h('span', null, 'Compressed'), PW.h('b', { class: 'mono' }, PW.formatBytes(blob.size))),
          PW.h('div', { class: 'stat ' + (saved > 0 ? 'good' : 'warn') }, PW.h('span', null, saved == null ? 'Size' : saved >= 0 ? 'Saved' : 'Larger by'),
            PW.h('b', { class: 'mono' }, saved == null ? base.width + '×' + base.height : Math.abs(saved) + '%')));
      }
      return out;
    },
    selfTest(t) {
      const s = t.sources['photo.jpg'];
      return (async () => {
        const base = await PW.runProcess(this, s, Object.assign({}, this.defaults), { scale: 1, final: true });
        const small = await PW.runProcess(this, s, Object.assign({}, this.defaults, { maxDim: 800 }), { scale: 1, final: true });
        const hi = await PW.encode(base, 'jpeg', { quality: 0.9 }), lo = await PW.encode(base, 'jpeg', { quality: 0.4 });
        const bytes = await t.blobBytes(lo);
        return [
          { name: 'lower quality gives a smaller file', ok: lo.size < hi.size, info: PW.formatBytes(hi.size) + ' -> ' + PW.formatBytes(lo.size) },
          { name: 'max size 800 fits the long edge', ok: Math.max(small.width, small.height) === 800 },
          { name: 'keep original size keeps dimensions', ok: base.width === s.width && base.height === s.height },
          { name: 'output is a real JPEG', ok: bytes[0] === 0xff && bytes[1] === 0xd8 },
        ];
      })();
    },
    caption: (src, out, opts) => src.name + ' · ' + (opts.maxDim && Math.max(src.width, src.height) > opts.maxDim ? 'resized to fit ' + opts.maxDim + ' px' : src.width + ' × ' + src.height),
  }));
})(window.PW);
