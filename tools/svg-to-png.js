/* SVG to PNG: render SVG files or pasted SVG code as crisp PNGs at any scale or exact size.
 * The page is built by the shared converter engine in tools/_format-convert.js; this file sets its formats, copy and defaults. */
(function (PW) {
  'use strict';
  const CFG = {
    id: 'svg-to-png',
    from: 'svg',
    to: 'png',
    svg: true,
    accept: '.svg,image/svg+xml,image/*',
    title: 'Drop SVG files to turn into PNG',
    hint: 'Pick a scale or an exact size and it stays sharp. You can also paste SVG code.',
    intro: 'SVG is drawn fresh at the size you pick, so edges stay crisp even at 4× or bigger.',
    notes: ['Fonts, pictures or styles an SVG loads from other files or the web are left out, as in any browser image. Turn text into outlines for exact results.'],
    testFiles: ['vector.svg'],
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
