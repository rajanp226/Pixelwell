/* PDF Version: which PDF version a file says it follows, and what that means for opening it: the
 * header and catalog version, the app that made it, PDF/A or PDF/X claims, how the file is stored
 * (cross-reference table or stream, fast web view, later edits saved on top) and the features that
 * need a newer reader. Nothing is changed. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  const NOTES = { '1.0': 'very old (1993)', '1.1': 'old (1994)', '1.2': 'old (1996)', '1.3': 'Acrobat 4 era (2000)', '1.4': 'Acrobat 5 (2001): adds see-through effects', '1.5': 'Acrobat 6 (2003): adds compressed object streams and layers',
    '1.6': 'Acrobat 7 (2005): adds AES encryption and 3D', '1.7': 'Acrobat 8 (2006), the ISO 32000-1 standard', '2.0': 'ISO 32000-2 (2017), the newest version' };
  const dateText = (d) => { try { return d ? d.toLocaleString() : ''; } catch (e) { return ''; } };

  function facts(s) {
    const effective = [s.header, s.catalogVersion].filter(Boolean).sort().pop() || '?';
    const needs = [];
    if (s.transparency) needs.push(['See-through effects', '1.4']);
    if (s.xrefStream) needs.push(['Compressed object streams', '1.5']);
    if (s.encrypted) needs.push(['Encryption', '1.1 or newer, by method']);
    if (s.fields) needs.push(['Form fields', '1.2']);
    if (s.tagged) needs.push(['Tagged for accessibility', '1.4']);
    return { effective, needs, note: NOTES[effective] || '' };
  }

  function build(s, K, base) {
    const P = PW.pdfScan, f = facts(s);
    const verdict = { text: 'This is a PDF ' + f.effective + ' file' + (s.pdfa ? ', marked as ' + s.pdfa : '') + '.', sub: f.note ? 'Version ' + f.effective + ' is ' + f.note + '. Any current reader opens it.' : '', tone: f.effective === '?' ? 'warn' : '' };
    const rows = [
      ['Header version', s.header || 'missing'], ['Catalog version', s.catalogVersion || 'not set (the header counts)'], ['Version that counts', f.effective],
      ['Archive standard', s.pdfa || 'not marked as PDF/A'], ['Print standard', s.pdfx || 'not marked as PDF/X'],
      ['Made with', s.info.creator], ['Saved by', s.info.producer], ['Created', dateText(s.info.created)], ['Changed', dateText(s.info.modified)],
    ];
    const store = [
      ['Cross-reference', s.xrefStream ? 'compressed stream (PDF 1.5 style)' : 'classic table'], ['Fast web view', s.linearized ? 'yes, pages can show while it downloads' : 'no'],
      ['Saved edits on top', s.updates > 1 ? (s.updates - 1) + ' later save' + (s.updates > 2 ? 's' : '') + ' added to the end' : 'none'], ['Password locked', s.encrypted ? 'yes' : 'no'],
      ['Pages', s.pages.length], ['Objects', s.objects.total], ['File size', P.size(s.fileSize)],
    ];
    const lines = ['PDF version report: ' + base, ''].concat(rows.concat(store).filter((r) => r[1] !== '' && r[1] != null).map((r) => r[0] + ': ' + r[1]));
    if (f.needs.length) lines.push('', 'Features that need a newer reader:', ...f.needs.map((n) => '- ' + n[0] + ': PDF ' + n[1]));
    return {
      verdict,
      cards: [{ title: 'Version', body: P.kv(rows) }, { title: 'How the file is stored', body: P.kv(store) },
        { title: 'Features and the version they need', body: f.needs.length ? P.table(['Feature', 'Needs PDF'], f.needs) : PW.h('p', null, 'Nothing here needs more than PDF 1.3.') }],
      report: { text: lines.join('\n') + '\n', name: base + '-version.txt' },
    };
  }

  PW.define('pdf-version', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to see its version', hint: 'Shows the PDF version, the app that made it and what that means. Nothing is changed.', icon: 'file-code-2', build })); return { load: async (f, s) => (await r).load(f, s), ready: r, get result() { return r.then((x) => x.result); } }; },
    facts, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const K = PW.pdfKit, out = [];
      const s = await PW.pdfScan.scan(K, new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      const f = facts(s);
      out.push({ name: 'reads the header version and pages', ok: /^\d\.\d$/.test(s.header) && f.effective === [s.header, s.catalogVersion].filter(Boolean).sort().pop() && s.pages.length === 10, info: s.header + ' / ' + s.catalogVersion + ' / ' + f.effective });
      const r = build(s, K, 'pages-10');
      out.push({ name: 'report names the version and file name', ok: r.report.name === 'pages-10-version.txt' && r.report.text.includes('Version that counts: ' + f.effective) && /PDF \d\.\d file/.test(r.verdict.text), info: r.verdict.text });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'UI: cards and a download button show', ok: root.querySelectorAll('.out-card').length === 3 && !!root.querySelector('.btn-download') && /PDF/.test(root.querySelector('.psc-verdict').textContent), info: root.querySelectorAll('.out-card').length + ' cards' });
      root.remove();
      return out;
    },
  });
})(window.PW);
