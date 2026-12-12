/* PDF Studio: one place to start with a PDF. Drop it once to see its pages and the key facts (pages,
 * size, version, fonts, pictures, password), then open it straight in any PDF tool without choosing
 * the file again. Nothing is changed or uploaded. Uses tools/_pdf-scan.js. */
(function (PW) {
  'use strict';
  const SCAN = 'tools/_pdf-scan.js';
  const h = (...a) => PW.h(...a);
  const GROUPS = [
    ['Look and organise', ['pdf-viewer', 'pdf-organize', 'pdf-rotate', 'pdf-delete-pages', 'pdf-extract-pages', 'pdf-split', 'pdf-reorder']],
    ['Edit and mark up', ['pdf-editor', 'pdf-sign', 'pdf-annotate', 'pdf-watermark', 'pdf-page-numbers', 'pdf-header-footer', 'pdf-add-date', 'pdf-redact']],
    ['Convert', ['pdf-to-jpg', 'pdf-to-png', 'pdf-to-text', 'pdf-to-html', 'pdf-screenshot', 'pdf-presentation']],
    ['Shrink and protect', ['pdf-compress', 'pdf-protect', 'pdf-unlock', 'pdf-remove-metadata', 'pdf-flatten']],
    ['Check', ['pdf-info', 'pdf-version', 'pdf-fonts', 'pdf-size-analyzer', 'pdf-colour-space', 'pdf-structure', 'pdf-word-count']],
  ];
  PW.addStyle('pdf-studio', `
    .pst-thumbs { display: flex; gap: 10px; overflow-x: auto; padding: 4px 2px 8px; }
    .pst-thumbs figure { margin: 0; flex: none; display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); }
    .pst-thumbs canvas { max-height: 150px; width: auto; border-radius: 8px; box-shadow: var(--sh-2); background: #fff; }
    .pst-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
    .pst-fact { padding: 10px 12px; border-radius: 14px; background: var(--surface-2); border: 1px solid var(--line); }
    .pst-fact b { display: block; font-size: 18px; } .pst-fact span { font-size: 12px; color: var(--muted); }
    .pst-group h4 { margin: 4px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--faint); }
    .pst-acts { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; margin-bottom: 14px; }
    .pst-act { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; font: inherit; color: var(--ink); text-align: left; transition: transform .2s var(--ease), border-color .2s, box-shadow .2s; }
    .pst-act:hover { transform: translateY(-2px); border-color: var(--t); box-shadow: var(--sh-2); }
    .pst-act .ti { flex: none; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--t-soft); color: var(--t-ink); }
    .pst-act b { font-size: 13.5px; }
  `);

  function groups() { return GROUPS.map(([title, ids]) => ({ title, tools: ids.map(PW.toolMeta).filter(Boolean) })).filter((g) => g.tools.length); }

  function build(s, K, base) {
    const P = PW.pdfScan, file = new File([s.bytes], base + '.pdf', { type: 'application/pdf' });
    const thumbs = h('div', { class: 'pst-thumbs' });
    (async () => {
      try {
        const vdoc = await K.openView(s.bytes);
        for (let n = 1; n <= Math.min(12, s.pages.length); n++) { if (!thumbs.isConnected && n > 1) break; const c = await K.thumb(vdoc, n, 220); thumbs.appendChild(h('figure', null, c, h('figcaption', null, 'Page ' + n))); }
        if (s.pages.length > 12) thumbs.appendChild(h('figure', null, h('span', null, '+ ' + (s.pages.length - 12) + ' more')));
      } catch (e) { thumbs.appendChild(h('p', null, 'Page previews are not available here.')); }
    })();
    const fact = (v, l) => h('div', { class: 'pst-fact' }, h('b', null, String(v)), h('span', null, l));
    const facts = h('div', { class: 'pst-facts' }, fact(s.pages.length, s.pages.length === 1 ? 'page' : 'pages'), fact(P.size(s.fileSize), 'file size'),
      fact([s.header, s.catalogVersion].filter(Boolean).sort().pop() || '?', 'PDF version'), fact(s.fonts.size, 'fonts'), fact(s.images.size, 'pictures'),
      fact(s.fields, 'form fields'), fact(s.encrypted ? 'yes' : 'no', 'password'));
    const acts = h('div', null, groups().map((g) => h('div', { class: 'pst-group' }, h('h4', null, g.title), h('div', { class: 'pst-acts' }, g.tools.map((t) => {
      const b = h('button', { type: 'button', class: 'pst-act tint-' + PW.category(t.cat).tint, dataset: { tool: t.id } }, h('span', { class: 'ti' }, PW.icon(t.icon, 17)), h('b', null, t.name));
      b.addEventListener('click', () => { PW.handoff = [file]; location.hash = '#/t/' + t.id; });
      return b;
    })))));
    const lines = ['PDF Studio summary: ' + base, 'Pages: ' + s.pages.length, 'File size: ' + P.size(s.fileSize), 'PDF version: ' + (s.header || '?'), 'Fonts: ' + s.fonts.size, 'Pictures: ' + s.images.size, 'Form fields: ' + s.fields, 'Password: ' + (s.encrypted ? 'yes' : 'no'), 'Title: ' + (s.info.title || ''), 'Author: ' + (s.info.author || '')];
    return {
      verdict: { text: base + '.pdf is open. Pick what to do with it.', sub: 'Each tool opens with this file already loaded.' },
      cards: [{ title: 'Pages', body: thumbs }, { title: 'At a glance', body: facts }, { title: 'Open it in', body: acts }],
      report: { text: lines.join('\n') + '\n', name: base + '-summary.txt', label: 'Download summary' },
    };
  }

  PW.define('pdf-studio', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) { const r = PW.loadScript(SCAN).then(() => PW.pdfScan.inspector(root, { title: 'Drop a PDF to open it in the studio', hint: 'See its pages and key facts, then open it in any PDF tool without choosing it again.', icon: 'layout-dashboard', build })); return { load: async (f, s) => (await r).load(f, s), ready: r }; },
    groups, build,
    async selfTest(t) {
      await PW.loadScript(SCAN);
      const out = [], g = groups(), n = g.reduce((a, x) => a + x.tools.length, 0);
      out.push({ name: 'every listed tool exists', ok: g.length === 5 && n >= 30, info: n + ' tools in ' + g.length + ' groups' });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = this.mount(root); await api.ready; await api.load([t.files['pages-10.pdf']]);
      const facts = [...root.querySelectorAll('.pst-fact b')].map((b) => b.textContent);
      out.push({ name: 'UI: facts and tool buttons show', ok: facts[0] === '10' && root.querySelectorAll('.pst-act').length === n, info: facts.join(' / ') });
      const before = location.hash; root.querySelector('[data-tool="pdf-compress"]').click();
      const hf = PW.handoff;
      out.push({ name: 'a button hands the same PDF to the tool', ok: location.hash === '#/t/pdf-compress' && hf && hf[0].name === 'pages-10.pdf' && hf[0].size === t.files['pages-10.pdf'].size, info: location.hash + ' ' + (hf ? hf[0].name + ' ' + hf[0].size : 'none') });
      PW.handoff = null; location.hash = before; root.remove();
      return out;
    },
  });
})(window.PW);
