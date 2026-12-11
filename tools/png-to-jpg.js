/* PNG to JPG: shrink PNGs into JPGs, with a fill colour for transparent areas.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'png-to-jpg',
    from: 'png',
    to: 'jpeg',
    title: 'Drop PNG images to turn into JPG',
    hint: 'Add one PNG or many. Handy for photos and screenshots saved as big PNGs.',
    intro: 'JPG makes photos much smaller. Pick a quality and a colour for any see-through parts.',
    notes: ['For logos, text and flat graphics, PNG often stays sharper. JPG suits photos best.'],
    defaults: { quality: 90 },
    testFiles: ['logo.png', 'screenshot.png'],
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
