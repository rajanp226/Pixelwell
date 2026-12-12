/* PDF to Markdown: turn the text of a PDF into a Markdown (.md) file, with headings, paragraphs, lists and
 * links rebuilt. Reads the text with the same code as PDF to HTML (tools/pdf-to-html.js). */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const mdText = (s) => unesc(s.replace(/<a href="([^"]+)">([^<]*)<\/a>/g, (m, href, txt) => (unesc(href) === unesc(txt) ? '<' + href + '>' : '[' + txt + '](' + href + ')')))
    .replace(/^(\s*)([#>+-]|\d+\.)(\s)/, '$1\\$2$3');

  /** The HTML body from PDF to HTML's reflow -> Markdown */
  function toMarkdown(html) {
    const out = [];
    html.split('\n').forEach((line) => {
      let m;
      if ((m = line.match(/^<h([1-6])>(.*)<\/h\1>$/))) out.push('#'.repeat(+m[1]) + ' ' + mdText(m[2]));
      else if ((m = line.match(/^<(ul|ol)>(.*)<\/\1>$/))) out.push(m[2].split('</li>').filter(Boolean).map((li, i) => (m[1] === 'ul' ? '- ' : i + 1 + '. ') + mdText(li.replace('<li>', ''))).join('\n'));
      else if ((m = line.match(/^<p>(.*)<\/p>$/))) out.push(mdText(m[1]));
      else if (/^<hr/.test(line)) out.push('---');
    });
    return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  async function html() { if (!PW.tools['pdf-to-html']) await PW.loadScript('tools/pdf-to-html.js'); return PW.tools['pdf-to-html']; }

  function spec(K) {
    return {
      id: 'pdf-to-markdown', title: 'Drop a PDF to turn into Markdown', icon: 'file-text',
      hint: 'Makes one .md file from the text of the PDF, with headings, paragraphs and lists. Everything stays on your device.',
      grid: { select: 'keep', selectDefault: true, rangeLabel: 'Pages to include' }, selWord: 'included',
      defaults: { breaks: false, title: true },
      controls: [
        { type: 'note', text: 'Rebuilds headings, paragraphs, lists and links as Markdown. Pictures, tables and colours are left out.' },
        { type: 'toggle', key: 'breaks', label: 'Put a line where each page ends' },
        { type: 'toggle', key: 'title', label: 'Start with the PDF title, if it has one' },
      ],
      summary: (c) => K.plural(c.selected.length, 'page') + ' into one Markdown file.',
      actions: [{
        label: 'Download Markdown', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          const H = await html(), nos = c.selected.slice().sort((a, b) => a - b).map((i) => i + 1), pages = [];
          for (let i = 0; i < nos.length; i++) { c.progress.set(0.05 + 0.9 * i / nos.length, 'Reading page ' + nos[i]); const p = await H.pageLines(c.vdoc, nos[i]); p.n = nos[i]; pages.push(p); }
          let md = toMarkdown(H.flowHtml(pages, { breaks: c.o.breaks }));
          const title = (c.doc.getTitle() || '').trim();
          if (c.o.title && title && !md.startsWith('# ')) md = '# ' + title + '\n\n' + md;
          return { blob: new Blob([md], { type: 'text/markdown;charset=utf-8' }), name: K.fileName(c.src.base, '', 'md'), note: K.plural(nos.length, 'page') };
        },
      }],
    };
  }

  PW.define('pdf-to-markdown', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    toMarkdown,
    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, H = await html(), out = [];
      const ln = (text, y, size) => ({ text, y, size, x: 60, flat: true });
      const rep = [{ n: 1, w: 595, h: 842, lines: [ln('Quarterly report', 82, 26), ln('Sales grew in every region this quarter, led by the', 122, 11), ln('north, and costs <stayed> flat.', 136, 11),
        ln('Next steps', 172, 16), ln('• Hire two people', 197, 11), ln('• Open the new office', 211, 11), ln('Details at https://example.com/report.', 242, 11)] }];
      const md = toMarkdown(H.flowHtml(rep, { breaks: false }));
      out.push({ name: 'headings, one joined paragraph, a list and a link become Markdown', ok: /^# Quarterly report$/m.test(md) && /^## Next steps$/m.test(md) && /^Sales grew in every region this quarter, led by the north, and costs <stayed> flat\.$/m.test(md) && /^- Hire two people\n- Open the new office$/m.test(md) && /<https:\/\/example\.com\/report>\./.test(md), info: md.slice(0, 160).replace(/\n/g, ' | ') });
      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.grid.pages.forEach((pg, i) => { pg.sel = i === 2 || i === 3; });
      m.api.set('breaks', true);
      const dl = await m.run(0), txt = dl[0] ? await dl[0].blob.text() : '';
      out.push({ name: 'only the chosen pages go in, with a line between them, the turned page included', ok: !!dl[0] && dl[0].name === 'pages-10.md' && /Marker P03/.test(txt) && /Marker P04\. This line is here so text tools can find page 4\./.test(txt) && !/Marker P01|Marker P05/.test(txt) && (txt.match(/^---$/gm) || []).length === 1, info: (txt.match(/Marker P\d+/g) || []).join(',') });
      m.done();
      return out;
    },
  });
})(window.PW);
