/* PDF to WebP: saves the pages you pick as WebP images (modern files that are smaller than JPG at the same look).
 * The work is shared with the other page-to-image tools in tools/_pdf-pages-out.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js', OUT = 'tools/_pdf-pages-out.js';
  const both = () => PW.loadScript(KIT).then(() => PW.loadScript(OUT));

  PW.define('pdf-to-webp', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = both().then(() => PW.pdfKit.tool(PW.pdfPagesOut.spec(PW.pdfKit, 'webp')).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) { await both(); return PW.pdfPagesOut.selfTest(t, this, 'webp'); },
  });
})(window.PW);
