/* PDF Fonts: every font a PDF uses, with its type, whether it is built into the file (embedded) or
 * only a subset, and which pages use it. Fonts that are not embedded may look different on another
 * computer or be refused by a print shop, so they are flagged. Nothing is changed. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  function list(s, K) {
    return [...s.fonts.values()].map((f) => ({ ...f, pageText: K.formatRange([...f.pages].sort((a, b) => a - b)), status: f.embedded ? (f.subset ? 'embedded subset' : 'fully embedded') : f.standard ? 'not embedded (standard font)' : 'not embedded' }))
      .sort((a, b) => a.embedded - b.embedded || a.name.localeCompare(b.name));
  }
  function build(s, K, base) {
    const P = PW.pdfScan, fonts = list(s, K), missing = fonts.filter((f) => !f.embedded && !f.standard), std = fonts.filter((f) => !f.embedded && f.standard);
    const verdict = !fonts.length ? { text: 'This PDF uses no fonts.', sub: 'It may be scanned pages or pictures only.', tone: 'warn' }
      : missing.length ? { text: K.plural(missing.length, 'font') + ' not built into the file.', sub: 'Text set in ' + missing.map((f) => f.name).join(', ') + ' may look different on another computer, and print shops often refuse this.', tone: 'bad' }
      : std.length ? { text: 'All fonts will show correctly.', sub: K.plural(std.length, 'standard font') + ' (' + std.map((f) => f.name).join(', ') + ') are not embedded, but every PDF reader has them. Some print shops still want them embedded.', tone: 'warn' }
      : { text: 'Every font is built into the file.', sub: 'The text will look the same everywhere.' };
    const rows = fonts.map((f) => [f.name, f.type, f.status, f.pageText, f.bytes ? P.size(f.bytes) : '']);
    const csv = ['Font,Type,Status,Pages,Size'].concat(rows.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))).join('\r\n') + '\r\n';
    return {
      verdict,
      cards: [{ title: K.plural(fonts.length, 'font'), body: fonts.length ? P.table(['Font', 'Type', 'Built in', 'Pages', 'Size'], rows) : PW.h('p', null, 'No fonts found.') }],
      report: { text: csv, name: base + '-fonts.csv', type: 'text/csv', label: 'Download font list (CSV)' },
    };
  }
  PW.define('pdf-fonts', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to list its fonts', hint: 'Shows every font, whether it is built into the file and which pages use it.', icon: 'type', build })); return { load: async (f, s) => (await r).load(f, s), ready: r }; },
    list, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const s = await PW.pdfScan.scan(K, new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      const fl = list(s, K);
      out.push({ name: 'finds the fonts and the pages they are on', ok: fl.length >= 1 && fl.every((f) => f.pageText) && fl.some((f) => f.pages.size >= 1), info: fl.map((f) => f.name + ':' + f.status + ':' + f.pageText).join(' | ') });
      const d = await L.PDFDocument.create(); const p = d.addPage(); p.drawText('Hi', { font: await d.embedFont(L.StandardFonts.Courier) }); d.addPage().drawText('Two', { font: await d.embedFont(L.StandardFonts.TimesRoman) });
      const s2 = await PW.pdfScan.scan(K, await d.save()), r = build(s2, K, 'x');
      const names = list(s2, K).map((f) => f.name).sort().join();
      out.push({ name: 'standard fonts are named, flagged as not embedded but safe', ok: names === 'Courier,Times-Roman' && r.verdict.tone === 'warn' && /standard/.test(r.report.text) && r.report.name === 'x-fonts.csv', info: names + ' / ' + r.verdict.text });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'UI: the font table shows', ok: !!root.querySelector('.psc-table tbody tr') && !!root.querySelector('.btn-download'), info: root.querySelectorAll('.psc-table tbody tr').length + ' rows' });
      root.remove();
      return out;
    },
  });
})(window.PW);
