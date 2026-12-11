/* WebP to JPG: open WebP images anywhere by turning them into JPGs.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'webp-to-jpg',
    from: 'webp',
    to: 'jpeg',
    title: 'Drop WebP images to turn into JPG',
    hint: 'Add one WebP or a batch. Other image types work too.',
    intro: 'JPG opens in almost every app, email and print shop. Any see-through parts get the fill colour you pick.',
    notes: ['WebP and JPG both lose a little detail when saved. A quality of 90 or more keeps the copy close to the original.'],
    defaults: { quality: 92 },
    testFiles: ['sample.webp', 'logo.png'],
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
