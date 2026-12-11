/* Image Optimizer: one click to make images lighter for the web.
 * Modes (balanced, smallest, best quality, custom), automatic format per image (the smaller of JPG and WebP
 * for photos, PNG for graphics with transparency, exact palette PNG when a graphic has 256 colours or fewer),
 * optional AVIF, max dimension, metadata removal (or keep EXIF in JPGs), an optional target file size
 * (binary search on quality, then a gentle downscale), never bigger than the original, savings per file,
 * total, ZIP. Uses tools/_batch-kit.js. */
(function (PW) {
  'use strict';

  const MODES = { balanced: 0.8, smallest: 0.62, quality: 0.92 };
  const DEFAULTS = { mode: 'balanced', quality: 80, format: 'auto', tryAvif: false, maxDim: 2560, strip: true, noBigger: true,
    target: false, targetKB: 200, bg: '#ffffff', naming: 'original', suffix: '-optimized' };

  const qOf = (o) => (o.mode === 'custom' ? PW.clamp(o.quality / 100, 0.01, 1) : MODES[o.mode] || 0.8);
  function box(it, o) {
    const m = +o.maxDim;
    if (!m || Math.max(it.width, it.height) <= m) return { w: it.width, h: it.height };
    const f = PW.fit(it.width, it.height, m, m); return { w: f.width, h: f.height };
  }

  function spec(K) {
    /** Formats to try for one image. */
    function candidates(it, o) {
      if (o.format === 'keep') return [K.keepFormat(it)];
      if (o.format !== 'auto') return [o.format];
      const alpha = K.hasAlpha(it), graphic = K.isGraphic(it), list = [];
      if (alpha) { list.push('png'); if (K.canWebp && o.mode !== 'quality') list.push('webp'); }
      else if (graphic) { list.push('png'); if (K.canWebp) list.push('webp'); }
      else { list.push('jpeg'); if (K.canWebp) list.push('webp'); }
      if (o.tryAvif && K.canAvif) list.push('avif');
      return list;
    }
    /** The one format used for a target size search. */
    function targetFormat(it, o) {
      if (o.format === 'keep') return K.keepFormat(it);
      if (o.format !== 'auto') return o.format;
      if (o.tryAvif && K.canAvif) return 'avif';
      if (K.canWebp) return 'webp';
      return K.hasAlpha(it) ? 'png' : 'jpeg';
    }
    async function encodePng(c, it, o) {
      const plain = await K.encode(c, 'png', 1);
      let best = { blob: plain, note: '' };
      const exact = await K.pngIndexed(c, 256, true); // lossless when 256 colours or fewer
      if (exact && exact.size < best.blob.size) best = { blob: exact, note: 'palette PNG, lossless' };
      if (!exact && o.mode === 'smallest') {
        const q = await K.pngIndexed(c, 256);
        if (q.size < best.blob.size) best = { blob: q, note: '256 colours' };
      }
      return best;
    }
    const why = (fmt, it, o) => {
      if (o.format !== 'auto') return '';
      if (K.hasAlpha(it)) return fmt === 'png' ? 'PNG keeps the transparency' : fmt.toUpperCase() + ' with transparency was smaller';
      if (K.isGraphic(it)) return fmt === 'png' ? 'graphic, PNG' : K.LABEL[fmt] + ' beat PNG';
      return K.LABEL[fmt] + ' was smallest';
    };
    return {
      id: 'image-optimizer', title: 'Drop images to optimize', icon: 'gauge', zipName: 'optimized-images',
      hint: 'Photos, screenshots and logos. Each one gets the format and quality that make it smallest without looking worse.',
      defaults: DEFAULTS, previewMode: 'encoded', output: false,
      runLabel: (n) => 'Optimize ' + n + (n === 1 ? ' image' : ' images'), runIcon: 'gauge', runVerb: 'Optimizing',
      guessFormat: (it, o) => candidates(it, o)[0],
      controls: () => [
        { type: 'section', label: 'Optimize for' },
        { type: 'seg', key: 'mode', label: 'Mode', options: [['balanced', 'Balanced'], ['smallest', 'Smallest'], ['quality', 'Best quality'], ['custom', 'Custom']] },
        { type: 'note', text: (s) => ({
          balanced: 'Good looks and small files. The right choice for most websites.',
          smallest: 'Pushes harder. Fine for thumbnails and previews. Graphics may drop to 256 colours.',
          quality: 'Barely touches the look. Files shrink less.',
          custom: 'Set the quality yourself.' })[s.mode] },
        { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 80, when: (s) => s.mode === 'custom' },
        { type: 'section', label: 'Format' },
        { type: 'seg', key: 'format', label: 'Save as', options: K.formats(['auto', 'keep', 'webp', 'jpeg', 'png', 'avif']).map((f) => [f, K.LABEL[f]]) },
        { type: 'note', when: (s) => s.format === 'auto', text: 'Auto picks per image: ' + (K.canWebp ? 'the smaller of JPG and WebP' : 'JPG') + ' for photos, PNG for graphics and anything with transparency.' },
        { type: 'toggle', key: 'tryAvif', label: 'Try AVIF as well', hint: 'Often the smallest, but slower to save and not every app opens it.', when: (s) => s.format === 'auto' && K.canAvif },
        { type: 'color', key: 'bg', label: 'Fill for transparent areas', when: (s) => s.format === 'jpeg', hint: 'JPG cannot be see-through.', swatches: ['#ffffff', '#000000', '#f6f2eb'] },
        { type: 'section', label: 'Size' },
        { type: 'select', key: 'maxDim', label: 'Largest side', options: [[0, 'Keep the size'], [3840, '3840 px (4K)'], [2560, '2560 px'], [1920, '1920 px'], [1600, '1600 px'], [1280, '1280 px'], [1024, '1024 px'], [800, '800 px']] },
        { type: 'toggle', key: 'target', label: 'Aim for a file size', hint: 'Finds the best quality that fits. If even the lowest is too big, the image is made a little smaller.' },
        { type: 'number', key: 'targetKB', label: 'Target size', min: 5, unit: 'KB', when: (s) => s.target },
        { type: 'chips', key: 'targetKB', label: 'Quick targets', when: (s) => s.target, options: [50, 100, 200, 500, 1000].map((v) => ({ label: v < 1000 ? v + ' KB' : '1 MB', value: v })) },
        { type: 'section', label: 'Clean up' },
        { type: 'toggle', key: 'strip', label: 'Remove metadata', hint: 'Drops EXIF, GPS location, camera details and comments. Off keeps the EXIF block in JPG files.' },
        { type: 'toggle', key: 'noBigger', label: 'Never make a file bigger', hint: 'If a file is already as small as it gets, the original is kept (with metadata removed if that is on).' },
      ],
      size: box,
      process(src, it, o, ctx) {
        const b = box(it, o);
        if (b.w === it.width && b.h === it.height) return src;
        return K.resample(src, 0, 0, src.width, src.height, b.w * ctx.k, b.h * ctx.k);
      },
      async encode(c, it, o) {
        const q = qOf(o);
        let best = null;
        if (o.target) {
          const fmt = targetFormat(it, o), goal = Math.max(1, +o.targetKB || 200) * 1024;
          const r = await K.fitTarget(c, fmt, goal, q, o.bg);
          best = { blob: r.blob, fmt, w: r.canvas.width, h: r.canvas.height,
            note: (r.reached ? 'fits ' + PW.formatBytes(goal) : 'could not reach ' + PW.formatBytes(goal)) + (K.lossy(fmt) ? ' at quality ' + Math.round(r.q * 100) : '') + (r.scale < 1 ? ', scaled to fit' : '') };
        } else {
          for (const fmt of candidates(it, o)) {
            let blob, note = '';
            try {
              if (fmt === 'png') { const p = await encodePng(c, it, o); blob = p.blob; note = p.note; }
              else blob = await K.encode(c, fmt, q, o.bg);
            } catch (e) { continue; }
            if (!best || blob.size < best.blob.size) best = { blob, fmt, note };
          }
          if (!best) throw new Error('This browser could not save the image.');
          best.note = [why(best.fmt, it, o), best.note].filter(Boolean).join(', ');
        }
        // keep EXIF in JPG when asked
        if (!o.strip && best.fmt === 'jpeg' && K.srcFormat(it) === 'jpeg' && it.file) {
          const orig = new Uint8Array(await it.file.arrayBuffer());
          const merged = K.copyJpegMeta(orig, new Uint8Array(await best.blob.arrayBuffer()));
          best.blob = new Blob([merged], { type: 'image/jpeg' });
        }
        // never bigger: fall back to the original file
        const sameSize = (best.w || c.width) === it.width && (best.h || c.height) === it.height;
        const sameFmt = o.format === 'auto' || K.srcFormat(it) === best.fmt;
        if (o.noBigger && it.size && sameSize && sameFmt && best.blob.size >= it.size && (!o.target || it.size <= +o.targetKB * 1024)) {
          const orig = await K.originalBlob(it, o.strip);
          const f = K.srcFormat(it);
          if (orig && orig.size <= best.blob.size && K.LABEL[f]) return { blob: orig, fmt: f, kept: true, note: 'already optimal, original kept' + (o.strip ? ' without metadata' : '') };
        }
        return best;
      },
    };
  }

  PW.define('image-optimizer', {
    testFiles: ['photo.jpg', 'logo.png'],
    mount(root) {
      const ready = PW.loadScript('tools/_batch-kit.js').then(() => PW.batchKit.create(root, spec(PW.batchKit)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([t.files['photo.jpg'], t.files['logo.png'], t.files['screenshot.png']]);
      const exifr = await PW.lib('exifr');
      const run = async (x) => { Object.assign(api.o, x); api.changed(); return api.processAll(); };
      const sizes = ['photo.jpg', 'logo.png', 'screenshot.png'].map((n) => t.files[n].size);
      const bal = await run({ mode: 'balanced', format: 'auto', maxDim: 0, strip: true, noBigger: true, target: false });
      const logo = await PW.readImage(bal[1].blob);
      const exifGone = await exifr.parse(bal[0].blob).catch(() => null);
      const keepMeta = await run({ strip: false });
      const exifKept = await exifr.parse(keepMeta[0].blob).catch(() => null);
      const small = await run({ mode: 'smallest', strip: true, maxDim: 800 });
      const goal = 60 * 1024;
      const tgt = await run({ mode: 'quality', maxDim: 0, target: true, targetKB: 60 });
      Object.assign(api.o, { target: false, mode: 'balanced', naming: 'suffix', suffix: '-web' }); api.changed();
      const n0 = t.downloads.length;
      await api.zipAll(true);
      const fflate = await PW.lib('fflate');
      const names = Object.keys(fflate.unzipSync(await t.blobBytes(t.downloads[n0].blob))).sort();
      host.remove();
      const total = bal.reduce((a, r) => a + r.blob.size, 0), before = sizes.reduce((a, b) => a + b, 0);
      return [
        { name: 'photo comes out smaller than it went in', ok: bal[0].blob.size < sizes[0] && bal[0].fmt === (PW.batchKit.canWebp ? bal[0].fmt : 'jpeg'), info: PW.formatBytes(sizes[0]) + ' -> ' + PW.formatBytes(bal[0].blob.size) + ' ' + bal[0].fmt },
        { name: 'transparent logo stays PNG and keeps its transparency', ok: bal[1].fmt === 'png' && t.stats(logo.canvas).transparent > 0.05, info: bal[1].note },
        { name: 'no file gets bigger and the batch shrinks', ok: bal.every((r, i) => r.blob.size <= sizes[i]) && total < before, info: PW.formatBytes(before) + ' -> ' + PW.formatBytes(total) },
        { name: 'metadata removed, or kept in JPG when asked', ok: !(exifGone && exifGone.Make) && !!(exifKept && exifKept.Make === 'Pixelwell Test Cam'), info: (exifKept && exifKept.Make) || 'none' },
        { name: 'largest side 800 and smaller again in Smallest mode', ok: Math.max(small[0].w, small[0].h) === 800 && small[0].blob.size < bal[0].blob.size },
        { name: 'target 60 KB reached within 15%', ok: tgt[0].blob.size <= goal && tgt[0].blob.size >= goal * 0.85 && tgt[0].w === 1600, info: PW.formatBytes(tgt[0].blob.size) + ' ' + tgt[0].note },
        { name: 'ZIP holds all three with the suffix', ok: names.length === 3 && names.every((n) => /-web\.(jpg|png|webp|avif)$/.test(n)), info: names.join(',') },
      ];
    },
  });
})(window.PW);
