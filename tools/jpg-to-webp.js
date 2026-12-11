/* JPG to WebP: make lighter WebP files from JPG photos, in a batch if you like.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'jpg-to-webp',
    from: 'jpeg',
    to: 'webp',
    title: 'Drop JPG photos to turn into WebP',
    hint: 'Add one JPG or a batch. Other image types work too.',
    intro: 'WebP is usually noticeably smaller than JPG at the same look, and every current browser shows it.',
    notes: ['Converting a JPG to WebP re-compresses it. Keep quality around 80 or higher to avoid visible blocks.'],
    defaults: { quality: 80 },
    testFiles: ['photo.jpg', 'photo2.jpg'],
  };
  const kit = () => PW.loadScript('tools/_format-convert.js').then(() => PW.formatConvert);
  kit().catch(() => {}); // start loading the engine straight away

  PW.define(CFG.id, {
    testFiles: CFG.testFiles,
    mount(root) {
      const api = kit().then((k) => k.mount(root, CFG));
      api.catch(() => root.appendChild(PW.ui.error('This tool could not load. Reload the page to try again.')));
      return { load: (files, sample) => api.then((a) => a.load(files, sample)), api };
    },
    selfTest(t) { return kit().then((k) => k.selfTest(t, CFG)); },
  });
})(window.PW);
