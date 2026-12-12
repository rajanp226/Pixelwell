/* PDF Info: everything about a PDF in one place: version, who made it and when, page count and sizes,
 * fonts (and whether they are embedded), pictures, attachments, links, form fields, bookmarks, layers and
 * scripts. Nothing is changed. The report can be copied or saved as a text file. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-info', `
    .pin-card table.kv td { word-break: break-word; }
    .pin-list { margin: 0; padding-left: 18px; font-size: 13px; }
    .pin-list li { margin: 2px 0; }
    .pin-warn { color: var(--persimmon-ink); }
  `);

  const name = (v) => (v == null ? '' : String(v).replace(/^\//, ''));
  const PAPERS = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8]];
  function paperName(wmm, hmm) {
    const a = Math.min(wmm, hmm), b = Math.max(wmm, hmm);
    const hit = PAPERS.find(([, x, y]) => Math.abs(a - x) < 2.5 && Math.abs(b - y) < 2.5);
    return hit ? hit[0] + (wmm > hmm ? ' landscape' : '') : '';
  }
  const dateOf = (d) => { try { return d ? d.toLocaleString() : ''; } catch (e) { return ''; } };

  /** Collect the facts. bytes: Uint8Array of the file. */
  async function analyse(K, bytes) {
    const L = await K.lib(), doc = await K.load(bytes), ctx = doc.context, N = (s) => L.PDFName.of(s);
    const head = new TextDecoder('latin1').decode(bytes.slice(0, 16)), ver = (head.match(/%PDF-(\d\.\d)/) || [])[1] || '?';
    const cat = doc.catalog, get = (fn) => { try { return doc[fn](); } catch (e) { return undefined; } };
    const info = {
      version: ver, size: bytes.length, pages: doc.getPageCount(),
      title: get('getTitle') || '', author: get('getAuthor') || '', subject: get('getSubject') || '', keywords: get('getKeywords') || '',
      creator: get('getCreator') || '', producer: get('getProducer') || '', created: dateOf(get('getCreationDate')), modified: dateOf(get('getModificationDate')),
      tagged: false, bookmarks: !!cat.get(N('Outlines')), layers: !!cat.get(N('OCProperties')), scripts: false, fields: 0,
      links: 0, notes: 0, sizes: [], fonts: [], images: [], attachments: [],
    };
    try { const mi = cat.lookupMaybe(N('MarkInfo'), L.PDFDict); info.tagged = !!(mi && String(mi.get(N('Marked'))) === 'true'); } catch (e) { /* ignore */ }
    try { info.fields = doc.getForm().getFields().length; } catch (e) { info.fields = 0; }

    // scripts: a document-level JavaScript name tree or an open action that runs one
    try {
      const names = cat.lookupMaybe(N('Names'), L.PDFDict);
      info.scripts = !!(names && names.get(N('JavaScript'))) || /JavaScript/.test(String(cat.get(N('OpenAction')) && ctx.lookup(cat.get(N('OpenAction')))));
      const ef = names && names.lookupMaybe(N('EmbeddedFiles'), L.PDFDict);
      // embedded files: walk the name tree
      const walk = (node, depth) => {
        if (!node || depth > 8) return;
        const arr = node.lookupMaybe(N('Names'), L.PDFArray);
        if (arr) for (let i = 0; i + 1 < arr.size(); i += 2) {
          const spec = arr.lookupMaybe(i + 1, L.PDFDict);
          const fname = spec && (spec.lookupMaybe(N('UF'), L.PDFString, L.PDFHexString) || spec.lookupMaybe(N('F'), L.PDFString, L.PDFHexString));
          info.attachments.push({ name: fname ? fname.decodeText() : 'unnamed', where: 'file' });
        }
        const kids = node.lookupMaybe(N('Kids'), L.PDFArray);
        if (kids) for (let i = 0; i < kids.size(); i++) walk(kids.lookupMaybe(i, L.PDFDict), depth + 1);
      };
      walk(ef, 0);
    } catch (e) { /* ignore */ }

    const fonts = new Map(), images = new Map(), seen = new Set();
    const scanRes = (res, depth) => {
      if (!res || depth > 6) return;
      const fd = res.lookupMaybe(N('Font'), L.PDFDict);
      if (fd) for (const [, ref] of fd.entries()) {
        const key = String(ref); if (fonts.has(key)) continue;
        const f = ctx.lookup(ref); if (!(f instanceof L.PDFDict)) continue;
        let base = name(f.get(N('BaseFont'))) || '(no name)', sub = name(f.get(N('Subtype')));
        let desc = f.lookupMaybe(N('FontDescriptor'), L.PDFDict);
        if (!desc && sub === 'Type0') { const df = f.lookupMaybe(N('DescendantFonts'), L.PDFArray); const d0 = df && df.lookupMaybe(0, L.PDFDict); desc = d0 && d0.lookupMaybe(N('FontDescriptor'), L.PDFDict); }
        const embedded = !!(desc && (desc.get(N('FontFile')) || desc.get(N('FontFile2')) || desc.get(N('FontFile3'))));
        const subset = /^[A-Z]{6}\+/.test(base);
        fonts.set(key, { name: base.replace(/^[A-Z]{6}\+/, ''), type: sub, embedded, subset });
      }
      const xd = res.lookupMaybe(N('XObject'), L.PDFDict);
      if (xd) for (const [, ref] of xd.entries()) {
        const key = String(ref); if (seen.has(key)) continue; seen.add(key);
        const x = ctx.lookup(ref); if (!x || !x.dict) continue;
        const st = name(x.dict.get(N('Subtype')));
        if (st === 'Image') {
          const filt = x.dict.get(N('Filter')), fl = filt instanceof L.PDFArray ? filt.asArray().map(name).join(' + ') : name(filt);
          images.set(key, { w: +String(x.dict.get(N('Width')) || 0), h: +String(x.dict.get(N('Height')) || 0), filter: fl || 'none', bytes: x.contents ? x.contents.length : 0 });
        } else if (st === 'Form') scanRes(x.dict.lookupMaybe(N('Resources'), L.PDFDict), depth + 1);
      }
    };

    const sizeGroups = new Map();
    doc.getPages().forEach((page, i) => {
      const f = K.frame(page), wmm = f.vw / K.MM, hmm = f.vh / K.MM;
      const label = Math.round(wmm) + ' × ' + Math.round(hmm) + ' mm', g = sizeGroups.get(label) || { label, paper: paperName(wmm, hmm), pages: [] };
      g.pages.push(i + 1); sizeGroups.set(label, g);
      let res; try { res = page.node.Resources(); } catch (e) { res = null; }
      scanRes(res, 0);
      const annots = page.node.Annots();
      if (annots) for (let k = 0; k < annots.size(); k++) {
        const a = annots.lookupMaybe(k, L.PDFDict); if (!a) continue;
        const sub = name(a.get(N('Subtype')));
        if (sub === 'Link') info.links++;
        else if (sub === 'FileAttachment') {
          const fs = a.lookupMaybe(N('FS'), L.PDFDict), fn = fs && (fs.lookupMaybe(N('UF'), L.PDFString, L.PDFHexString) || fs.lookupMaybe(N('F'), L.PDFString, L.PDFHexString));
          info.attachments.push({ name: fn ? fn.decodeText() : 'unnamed', where: 'page ' + (i + 1) });
        } else if (sub && sub !== 'Widget' && sub !== 'Popup') info.notes++;
      }
    });
    info.sizes = [...sizeGroups.values()];
    info.fonts = [...fonts.values()].sort((a, b) => a.name.localeCompare(b.name));
    info.images = [...images.values()];
    return info;
  }

  /** A plain-text report. */
  function report(info, fileName) {
    const lines = ['PDF info for ' + fileName, ''];
    const row = (k, v) => { if (v !== '' && v != null) lines.push(k + ': ' + v); };
    row('PDF version', info.version); row('File size', PW.formatBytes(info.size)); row('Pages', info.pages);
    info.sizes.forEach((g) => row('Page size', g.label + (g.paper ? ' (' + g.paper + ')' : '') + ', ' + (g.pages.length === info.pages ? 'all pages' : 'pages ' + compact(g.pages))));
    row('Title', info.title); row('Author', info.author); row('Subject', info.subject); row('Keywords', info.keywords);
    row('Made with', [info.creator, info.producer].filter(Boolean).join(' / ')); row('Created', info.created); row('Changed', info.modified);
    lines.push('');
    row('Fonts', info.fonts.length ? info.fonts.map((f) => f.name + (f.embedded ? '' : ' (not embedded)')).join(', ') : 'none');
    row('Pictures', info.images.length);
    row('Attachments', info.attachments.length ? info.attachments.map((a) => a.name).join(', ') : 'none');
    row('Links', info.links); row('Comments and notes', info.notes); row('Form fields', info.fields);
    row('Bookmarks', info.bookmarks ? 'yes' : 'no'); row('Layers', info.layers ? 'yes' : 'no'); row('Tagged for accessibility', info.tagged ? 'yes' : 'no'); row('Scripts', info.scripts ? 'yes' : 'no');
    return lines.join('\n') + '\n';
  }
  function compact(list) {
    const out = []; let s = list[0], p = list[0];
    for (let i = 1; i <= list.length; i++) { if (list[i] === p + 1) { p = list[i]; continue; } out.push(s === p ? String(s) : s + '-' + p); s = p = list[i]; }
    return out.join(', ');
  }

  function render(info, K) {
    const kv = (rows) => h('table', { class: 'kv' }, h('tbody', null, rows.filter(([, v]) => v !== '' && v != null).map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v)))));
    const yes = (b) => (b ? 'Yes' : 'No');
    const cards = [];
    cards.push(h('div', { class: 'out-card pin-card' }, h('h3', null, 'Document'), kv([
      ['PDF version', info.version], ['File size', PW.formatBytes(info.size)], ['Pages', String(info.pages)],
      ['Page size', info.sizes.length === 1 ? info.sizes[0].label + (info.sizes[0].paper ? ' (' + info.sizes[0].paper + ')' : '') : 'Mixed, see below'],
      ['Title', info.title], ['Author', info.author], ['Subject', info.subject], ['Keywords', info.keywords],
      ['Made with', [info.creator, info.producer].filter(Boolean).join(' / ')], ['Created', info.created], ['Changed', info.modified],
    ])));
    if (info.sizes.length > 1) cards.push(h('div', { class: 'out-card pin-card' }, h('h3', null, 'Page sizes'), kv(info.sizes.map((g) => [g.label + (g.paper ? ' (' + g.paper + ')' : ''), 'Pages ' + compact(g.pages)]))));
    const missing = info.fonts.filter((f) => !f.embedded).length;
    cards.push(h('div', { class: 'out-card pin-card' }, h('h3', null, 'Fonts · ' + info.fonts.length),
      info.fonts.length ? h('ul', { class: 'pin-list' }, info.fonts.map((f) => h('li', null, f.name + ' · ' + (f.type || 'font') + ' · ', f.embedded ? (f.subset ? 'embedded (only the letters used)' : 'embedded') : h('span', { class: 'pin-warn' }, 'not embedded')))) : h('p', { class: 'panel-note' }, 'No fonts. The pages may be pictures, such as a scan.'),
      missing ? h('p', { class: 'panel-note' }, K.plural(missing, 'font') + ' not embedded. Other computers will swap in a similar font, so the text may look slightly different.') : null));
    const imgBytes = info.images.reduce((s, x) => s + x.bytes, 0);
    cards.push(h('div', { class: 'out-card pin-card' }, h('h3', null, 'Contents'), kv([
      ['Pictures', info.images.length ? info.images.length + ' (' + PW.formatBytes(imgBytes) + ', the largest ' + Math.max(...info.images.map((x) => x.w)) + ' px wide)' : 'None'],
      ['Attachments', info.attachments.length ? info.attachments.map((a) => a.name + (a.where === 'file' ? '' : ' (on ' + a.where + ')')).join(', ') : 'None'],
      ['Links', String(info.links)], ['Comments and notes', String(info.notes)], ['Form fields', String(info.fields)],
      ['Bookmarks', yes(info.bookmarks)], ['Layers', yes(info.layers)], ['Tagged for accessibility', yes(info.tagged)], ['Scripts', yes(info.scripts)],
    ])));
    return cards;
  }

  function spec(K) {
    const st = { info: null, p: null };
    return {
      id: 'pdf-info', title: 'Drop a PDF to see what is inside', icon: 'info',
      hint: 'Version, sizes, fonts, pictures, attachments and more. Nothing is changed.',
      grid: { select: false },
      panelNote: 'This tool only reads the PDF. Use the buttons below to copy or save the report.',
      onLoad(c) {
        st.info = null;
        const host = c.grid.el.closest('.out-card').parentNode;
        host.querySelectorAll('.pin-card').forEach((x) => x.remove());
        st.p = analyse(K, c.src.bytes).then((info) => {
          st.info = info;
          render(info, K).reverse().forEach((card) => host.insertBefore(card, host.firstChild));
          c.refresh();
          return info;
        }, (e) => { PW.toast('This PDF could not be read fully: ' + (e.message || e), 'error'); });
      },
      summary: () => (st.info ? K.plural(st.info.pages, 'page') + ', ' + K.plural(st.info.fonts.length, 'font') + ', ' + K.plural(st.info.images.length, 'picture') + '.' : 'Reading…'),
      actions: [
        { label: () => 'Save the report (.txt)', icon: 'download', primary: true, enabled: () => !!st.info,
          async run(c) { return { blob: new Blob([report(st.info, c.src.name)], { type: 'text/plain' }), name: K.fileName(c.src.base, '-info', 'txt') }; } },
        { label: () => 'Copy the report', icon: 'copy', enabled: () => !!st.info,
          async run(c) { await PW.copyText(report(st.info, c.src.name)); return null; } },
      ],
      _st: st,
    };
  }

  PW.define('pdf-info', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      let sp;
      const ready = PW.loadScript(KIT).then(() => { sp = spec(PW.pdfKit); const api = PW.pdfKit.tool(sp).mount(root); api.analysed = () => sp._st.p; return api; });
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    analyse, report,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const a = await analyse(K, bytes);
      out.push({ name: 'pages-10: 10 pages, A4 and Letter landscape groups, title, a picture, fonts found', ok: a.pages === 10 && a.title === 'Ten page test' && a.sizes.length === 2 && a.sizes.some((g) => g.paper === 'A4' && g.pages.length === 9) && a.sizes.some((g) => g.paper === 'Letter landscape' && g.pages.join() === '10') && a.images.length >= 1 && a.fonts.length >= 1 && /^1\.\d$/.test(a.version), info: JSON.stringify({ v: a.version, sizes: a.sizes.map((g) => g.label + ' ' + g.paper), fonts: a.fonts.map((f) => f.name + (f.embedded ? '+' : '-')), images: a.images.length }) });

      // a file with an attachment, a link, a form field and a missing font
      const d = await L.PDFDocument.create(), page = d.addPage([595.28, 841.89]);
      const font = await d.embedFont(L.StandardFonts.Courier); page.drawText('Hello', { x: 50, y: 700, size: 12, font });
      await d.attach(new TextEncoder().encode('a,b\n1,2\n'), 'data.csv', { mimeType: 'text/csv' });
      const link = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [50, 600, 150, 620], A: { S: 'URI', URI: L.PDFString.of('https://example.com/') } }));
      page.node.Annots() ? page.node.Annots().push(link) : page.node.set(L.PDFName.of('Annots'), d.context.obj([link]));
      d.getForm().createTextField('who').addToPage(page, { x: 50, y: 500, width: 100, height: 20 });
      const b = await d.save(), a2 = await analyse(K, b);
      out.push({ name: 'attachment, link, field and a not-embedded font are reported', ok: a2.attachments.some((x) => x.name === 'data.csv') && a2.links === 1 && a2.fields === 1 && a2.fonts.some((f) => f.name === 'Courier' && !f.embedded), info: JSON.stringify({ att: a2.attachments, links: a2.links, fields: a2.fields, fonts: a2.fonts }) });
      out.push({ name: 'text report names the key facts', ok: /PDF version: 1\.\d/.test(report(a2, 'x.pdf')) && /Attachments: data\.csv/.test(report(a2, 'x.pdf')), info: report(a2, 'x.pdf').split('\n').slice(0, 3).join(' | ') });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      await m.api.analysed(); await t.sleep(20);
      const shown = m.host.textContent;
      const dl = await m.run(0);
      const txt = dl[0] ? new TextDecoder().decode(await t.blobBytes(dl[0].blob)) : '';
      out.push({ name: 'UI: cards show the facts, report downloads', ok: /Ten page test/.test(shown) && /Letter landscape/.test(shown) && /Pages: 10/.test(txt) && dl[0].name === 'pages-10-info.txt', info: dl[0] ? dl[0].name : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
