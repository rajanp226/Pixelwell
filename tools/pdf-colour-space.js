/* PDF Colour Space: a print-readiness check. Finds which colour models the pages use (RGB screen
 * colour, CMYK print colour, greyscale, spot colours), the colour of every picture, low-resolution
 * pictures, see-through effects and the output intent a printer looks for, then gives a plain verdict.
 * Nothing is changed. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  const NAMES = { rgb: 'RGB (screen colour)', cmyk: 'CMYK (print colour)', gray: 'Greyscale', spot: 'Spot colours', lab: 'Lab', mask: 'Mask', 'in file': 'Set inside the picture', '?': 'Unknown' };
  function check(s, K) {
    const pages = (k) => [...s.colourPages[k]].sort((a, b) => a - b);
    const used = ['cmyk', 'rgb', 'gray', 'spot'].filter((k) => s.colourPages[k].size);
    const issues = [];
    if (s.colourPages.rgb.size) issues.push('RGB colour on ' + (pages('rgb').length === 1 ? 'page ' : 'pages ') + K.formatRange(pages('rgb')) + '. A printer will convert it to CMYK, so bright colours can come out duller.');
    if (!s.outputIntent) issues.push('No output intent, so the printer has to guess which printing conditions the colours were made for.');
    if (s.transparency) issues.push('Uses see-through effects. Most modern print shops handle them, but older workflows may need them flattened.');
    const imgs = [...s.images.values()].filter((im) => im.colour === 'rgb').length;
    if (imgs) issues.push(K.plural(imgs, 'picture') + ' in RGB.');
    return { used, issues, pages, ok: !s.colourPages.rgb.size && !imgs };
  }
  function build(s, K, base) {
    const P = PW.pdfScan, c = check(s, K);
    const verdict = c.ok && s.outputIntent ? { text: 'Ready for print colour.', sub: 'Everything is CMYK, greyscale or spot colour, with an output intent of ' + s.outputIntent + '.' }
      : c.ok ? { text: 'Colours are print-safe.', sub: 'No RGB colour found. ' + (s.outputIntent ? '' : 'Adding an output intent would help a printer.'), tone: 'warn' }
      : { text: 'Uses screen colour (RGB).', sub: 'Fine for screens and home printers. For a print shop, export it again as CMYK or ask them if RGB is fine.', tone: 'bad' };
    const models = c.used.map((k) => [NAMES[k], c.pages(k).length ? K.formatRange(c.pages(k)) : '']);
    const imgs = [...s.images.values()].map((im) => [im.w + ' × ' + im.h, NAMES[im.colour] || im.colour, im.bpc || '', im.alpha ? 'yes' : 'no', K.formatRange([...im.pages].sort((a, b) => a - b))]);
    const lines = ['Print colour check: ' + base, '', verdict.text, verdict.sub, '', 'Colour models:'].concat(models.map((m) => '- ' + m[0] + ': pages ' + m[1]), ['', 'Output intent: ' + (s.outputIntent || 'none'), 'See-through effects: ' + (s.transparency ? 'yes' : 'no'), '', 'Things to check:'], c.issues.length ? c.issues.map((x) => '- ' + x) : ['- none']);
    return {
      verdict,
      cards: [{ title: 'Colour models used', body: models.length ? P.table(['Model', 'Pages'], models) : PW.h('p', null, 'No colour settings found (black text only).') },
        { title: 'Print settings', body: P.kv([['Output intent', s.outputIntent || 'none'], ['See-through effects', s.transparency ? 'yes' : 'no'], ['Print standard', s.pdfx || 'not marked as PDF/X']]) },
        { title: 'Pictures', body: imgs.length ? P.table(['Pixels', 'Colour', 'Bits', 'See-through', 'Pages'], imgs) : PW.h('p', null, 'No pictures.') },
        { title: 'Things to check', body: c.issues.length ? PW.h('ul', { class: 'pin-list' }, c.issues.map((x) => PW.h('li', null, x))) : PW.h('p', null, 'Nothing to fix.') }],
      report: { text: lines.join('\n') + '\n', name: base + '-colour-check.txt' },
    };
  }
  PW.define('pdf-colour-space', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to check its colours for print', hint: 'Finds RGB, CMYK, greyscale and spot colour, and gives a plain verdict for printing.', icon: 'droplets', build })); return { load: async (f, s) => (await r).load(f, s), ready: r }; },
    check, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const d = await L.PDFDocument.create();
      d.addPage().drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: L.cmyk(0, 0.5, 1, 0) });
      d.addPage().drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: L.rgb(1, 0, 0) });
      d.addPage().drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: L.grayscale(0.4) });
      const s = await PW.pdfScan.scan(K, await d.save()), c = check(s, K);
      out.push({ name: 'tells CMYK, RGB and grey pages apart', ok: c.pages('cmyk').join() === '1' && c.pages('rgb').join() === '2' && c.pages('gray').join() === '3' && !c.ok, info: ['cmyk', 'rgb', 'gray'].map((k) => k + ':' + c.pages(k)).join(' ') });
      const d2 = await L.PDFDocument.create(); d2.addPage().drawRectangle({ x: 1, y: 1, width: 9, height: 9, color: L.cmyk(1, 0, 0, 0) });
      const r2 = build(await PW.pdfScan.scan(K, await d2.save()), K, 'print');
      out.push({ name: 'a CMYK-only file is print-safe', ok: /print-safe/.test(r2.verdict.text) && r2.report.name === 'print-colour-check.txt', info: r2.verdict.text });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'UI: verdict and four cards show', ok: root.querySelectorAll('.out-card').length === 4 && !!root.querySelector('.psc-verdict'), info: root.querySelector('.psc-verdict') ? root.querySelector('.psc-verdict').textContent.slice(0, 80) : 'none' });
      root.remove();
      return out;
    },
  });
})(window.PW);
