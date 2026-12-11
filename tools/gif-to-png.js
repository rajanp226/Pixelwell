/* GIF to PNG: save a GIF, any single frame of it, or every frame, as PNG.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'gif-to-png',
    from: 'gif',
    to: 'png',
    frames: true,
    icon: 'film',
    title: 'Drop GIFs to save as PNG',
    hint: 'Pick any frame of an animated GIF, or save every frame. Still GIFs work too.',
    intro: 'Choose the frame to save, or save every frame as its own PNG in a ZIP. Transparency is kept.',
    notes: [],
    testFiles: ['animation.gif', 'logo.png'],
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
