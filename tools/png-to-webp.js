/* PNG to WebP: smaller WebP files from PNGs, with transparency kept.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'png-to-webp',
    from: 'png',
    to: 'webp',
    title: 'Drop PNG images to turn into WebP',
    hint: 'Add one PNG or a batch. Transparency comes along.',
    intro: 'WebP keeps transparency like PNG and is usually much smaller. Use high quality for logos and text.',
    notes: ['At 100% quality some browsers save WebP without any loss, which suits sharp graphics.'],
    defaults: { quality: 90 },
    testFiles: ['logo.png', 'white-bg.png'],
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
