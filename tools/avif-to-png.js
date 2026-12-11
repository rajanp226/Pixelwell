/* AVIF to PNG: turn AVIF images into lossless PNGs, transparency kept.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'avif-to-png',
    from: 'avif',
    to: 'png',
    title: 'Drop AVIF images to turn into PNG',
    hint: 'Add one AVIF or a batch. Transparency is kept.',
    intro: 'PNG opens in every app and keeps every pixel of the decoded AVIF. Expect a larger file, since AVIF is very compact.',
    notes: ['Opening AVIF needs a current Chrome, Edge or Firefox, or Safari 16 or newer.'],
    testFiles: ['sample.avif', 'logo.png'],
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
