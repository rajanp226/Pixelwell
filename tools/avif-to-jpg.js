/* AVIF to JPG: turn AVIF images into widely supported JPGs.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'avif-to-jpg',
    from: 'avif',
    to: 'jpeg',
    title: 'Drop AVIF images to turn into JPG',
    hint: 'Add one AVIF or a batch. Other image types work too.',
    intro: 'Turn AVIF into JPG for apps and sites that cannot open AVIF yet. Any see-through parts get the fill colour you pick.',
    notes: ['Opening AVIF needs a current Chrome, Edge or Firefox, or Safari 16 or newer.'],
    defaults: { quality: 92 },
    testFiles: ['sample.avif', 'photo.jpg'],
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
