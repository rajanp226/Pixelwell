/* BMP to PNG: shrink old BMP bitmaps into PNGs with exactly the same pixels.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'bmp-to-png',
    from: 'bmp',
    to: 'png',
    title: 'Drop BMP files to turn into PNG',
    hint: 'Add one bitmap or a batch. Other image types work too.',
    intro: 'BMP stores every pixel without compression. PNG keeps exactly the same pixels in a far smaller file.',
    notes: [],
    testFiles: ['sample.bmp', 'logo.png'],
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
