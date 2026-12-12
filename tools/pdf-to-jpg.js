/* PDF to JPG: saves the pages you pick as JPG images (photo-friendly files that are small and open anywhere).
 * The work is shared with the other page-to-image tools in tools/_pdf-pages-out.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js', OUT = 'tools/_pdf-pages-out.js';
  const both = () => PW.loadScript(KIT).then(() => PW.loadScript(OUT));

  PW.define('pdf-to-jpg', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = both().then(() => PW.pdfKit.tool(PW.pdfPagesOut.spec(PW.pdfKit, 'jpeg')).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) { await both(); return PW.pdfPagesOut.selfTest(t, this, 'jpeg'); },
  });
})(window.PW);
