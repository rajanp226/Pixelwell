/* JPG to PNG: turn JPG photos into lossless PNG files, one or many at once.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'jpg-to-png',
    from: 'jpeg',
    to: 'png',
    title: 'Drop JPG photos to turn into PNG',
    hint: 'Add one JPG or a whole batch. Other image types work too.',
    intro: 'PNG is lossless, so the picture stays exactly as it looks now. Expect a bigger file than the JPG, since PNG keeps every pixel.',
    notes: ['PNG cannot bring back detail the JPG already lost, but it stops more from being lost each time you edit and save.'],
    testFiles: ['photo.jpg', 'portrait.jpg'],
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
