/* Word to PDF: turn a Word document (.docx) into a PDF with real, selectable text, right in the browser.
 * The .docx is unzipped and read here: headings, paragraphs, bold and italic, bulleted and numbered lists
 * (nested too), tables, quotes, links and line breaks carry over, laid out by the same engine as HTML to PDF
 * and Markdown to PDF. Fonts, colours, columns, headers and footers are not copied, and pictures show as their
 * description. Older .doc files need saving as .docx first. Nothing is uploaded. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js', MDT = 'tools/markdown-to-pdf.js', HTP = 'tools/html-to-pdf.js';
  const h = (...a) => PW.h(...a);
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const kids = (el, name) => Array.from(el ? el.childNodes : []).filter((n) => n.nodeType === 1 && n.namespaceURI === W && (!name || n.localName === name));
  const kid = (el, name) => kids(el, name)[0] || null;
  const wv = (el, attr) => (el ? el.getAttributeNS(W, attr || 'val') || el.getAttribute('w:' + (attr || 'val')) : null);
  const on = (el) => !!el && !/^(0|false|off|none)$/i.test(wv(el) || '');

  function readXml(files, path) {
    const u = files[path];
    if (!u) return null;
    const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(u), 'application/xml');
    return doc.getElementsByTagName('parsererror').length ? null : doc;
  }

  /** Read a .docx (bytes) into simple HTML. Returns { html, title, stats: { paragraphs, tables, pictures } }. */
  async function docxToHtml(bytes) {
    const fflate = await PW.lib('fflate');
    let files;
    try { files = fflate.unzipSync(bytes, { filter: (f) => /^(word\/(document|numbering|styles)\.xml|word\/_rels\/document\.xml\.rels|docProps\/core\.xml)$/.test(f.name) }); }
    catch (e) { throw new Error('This file is not a Word .docx document. If it is an older .doc file, open it in Word and save it as .docx first.'); }
    const doc = readXml(files, 'word/document.xml');
    if (!doc) throw new Error('This file is not a Word .docx document, or it is damaged.');

    // styles: id -> name (Heading 1, Title, Quote…)
    const styleName = {};
    const st = readXml(files, 'word/styles.xml');
    if (st) for (const s of Array.from(st.getElementsByTagNameNS(W, 'style'))) { const id = wv(s, 'styleId'), nm = kid(s, 'name'); if (id) styleName[id] = (nm ? wv(nm) : id) || id; }
    // numbering: numId -> level -> 'bullet' | other
    const numFmt = {};
    const nb = readXml(files, 'word/numbering.xml');
    if (nb) {
      const abs = {};
      for (const a of Array.from(nb.getElementsByTagNameNS(W, 'abstractNum'))) { const m = {}; kids(a, 'lvl').forEach((l) => { m[wv(l, 'ilvl')] = wv(kid(l, 'numFmt')) || 'decimal'; }); abs[wv(a, 'abstractNumId')] = m; }
      for (const n of Array.from(nb.getElementsByTagNameNS(W, 'num'))) numFmt[wv(n, 'numId')] = abs[wv(kid(n, 'abstractNumId'))] || {};
    }
    // links: rId -> target
    const rels = {};
    const rx = readXml(files, 'word/_rels/document.xml.rels');
    if (rx) for (const r of Array.from(rx.getElementsByTagName('Relationship'))) rels[r.getAttribute('Id')] = r.getAttribute('Target') || '';
    let title = '';
    const core = readXml(files, 'docProps/core.xml');
    if (core) { const t = core.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', 'title')[0]; title = t ? t.textContent.trim() : ''; }

    const stats = { paragraphs: 0, tables: 0, pictures: 0 };
    function runsHtml(p) {
      let out = '';
      const walk = (el, link) => {
        for (const n of kids(el)) {
          const ln = n.localName;
          if (ln === 'r') {
            const pr = kid(n, 'rPr'), b = on(kid(pr, 'b')), i = on(kid(pr, 'i')), u = kid(pr, 'vertAlign');
            let t = '';
            for (const c of kids(n)) {
              if (c.localName === 't') t += escHtml(c.textContent);
              else if (c.localName === 'tab') t += ' ';
              else if (c.localName === 'br' || c.localName === 'cr') t += wv(c, 'type') === 'page' ? '' : '<br>';
              else if (c.localName === 'noBreakHyphen') t += '-';
              else if (c.localName === 'sym') t += '';
              else if (c.localName === 'drawing' || c.localName === 'pict' || c.localName === 'object') {
                const dp = c.getElementsByTagName('wp:docPr')[0] || Array.from(c.getElementsByTagName('*')).find((x) => x.localName === 'docPr');
                const alt = dp ? (dp.getAttribute('descr') || dp.getAttribute('title') || '').trim() : '';
                stats.pictures++; t += '<img alt="' + escHtml(alt || 'picture') + '">';
              }
            }
            if (!t) continue;
            if (u && wv(u) === 'superscript') t = '<sup>' + t + '</sup>';
            if (i) t = '<em>' + t + '</em>';
            if (b) t = '<strong>' + t + '</strong>';
            out += t;
          } else if (ln === 'hyperlink') {
            const id = n.getAttributeNS(R, 'id') || n.getAttribute('r:id'), href = id ? rels[id] : '';
            const before = out; out = '';
            walk(n, true);
            const inner = out; out = before;
            out += href && /^(https?:|mailto:)/i.test(href) && !link ? '<a href="' + escHtml(href) + '">' + inner + '</a>' : inner;
          } else if (ln === 'ins' || ln === 'smartTag' || ln === 'customXml' || ln === 'fldSimple' || ln === 'sdt' || ln === 'sdtContent') {
            walk(ln === 'sdt' ? (kid(n, 'sdtContent') || n) : n, link);
          }
        }
      };
      walk(p, false);
      return out;
    }

    const blocks = [];
    let listStack = []; // [{ tag, level }]
    const closeLists = (toLevel) => { while (listStack.length && listStack[listStack.length - 1].level > toLevel) blocks.push('</li></' + listStack.pop().tag + '>'); };
    function para(p) {
      const pr = kid(p, 'pPr'), sid = wv(kid(pr, 'pStyle')) || '', name = (styleName[sid] || sid).toLowerCase();
      const num = kid(pr, 'numPr'), html = runsHtml(p).trim();
      if (num && html) {
        const level = Math.min(8, +(wv(kid(num, 'ilvl')) || 0)), id = wv(kid(num, 'numId'));
        if (id !== '0') {
          const fmt = (numFmt[id] || {})[String(level)] || 'bullet', tag = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol';
          closeLists(level);
          const top = listStack[listStack.length - 1];
          if (top && top.level === level && top.tag !== tag) { blocks.push('</li></' + listStack.pop().tag + '>'); }
          const cur = listStack[listStack.length - 1];
          if (!cur || cur.level < level) { blocks.push('<' + tag + '><li>'); listStack.push({ tag, level }); }
          else blocks.push('</li><li>');
          blocks.push(html);
          stats.paragraphs++;
          return;
        }
      }
      closeLists(-1);
      if (!html) return;
      stats.paragraphs++;
      const hm = name.match(/^heading\s*(\d)/);
      if (name === 'title') blocks.push('<h1>' + html + '</h1>');
      else if (hm) blocks.push('<h' + Math.min(6, +hm[1]) + '>' + html + '</h' + Math.min(6, +hm[1]) + '>');
      else if (name === 'subtitle') blocks.push('<p><em>' + html + '</em></p>');
      else if (/quote/.test(name)) blocks.push('<blockquote>' + html + '</blockquote>');
      else blocks.push('<p>' + html + '</p>');
    }
    function table(tbl) {
      closeLists(-1);
      stats.tables++;
      const rows = kids(tbl, 'tr').map((tr) => '<tr>' + kids(tr, 'tc').map((tc) => '<td>' + kids(tc, 'p').map((p) => runsHtml(p).trim()).filter(Boolean).join('<br>') + '</td>').join('') + '</tr>');
      blocks.push('<table>' + rows.join('') + '</table>');
    }
    function body(el) {
      for (const n of kids(el)) {
        if (n.localName === 'p') para(n);
        else if (n.localName === 'tbl') table(n);
        else if (n.localName === 'sdt') body(kid(n, 'sdtContent') || n);
        else if (n.localName === 'customXml') body(n);
      }
    }
    body(doc.getElementsByTagNameNS(W, 'body')[0] || doc.documentElement);
    closeLists(-1);
    const html = '<!doctype html><html><head><title>' + escHtml(title) + '</title></head><body>' + blocks.join('\n') + '</body></html>';
    return { html, title, stats };
  }

  async function build(bytes, o) {
    const r = await docxToHtml(bytes);
    if (!r.stats.paragraphs && !r.stats.tables) throw new Error('This Word document has no text to put in a PDF.');
    const d = await PW.tools['html-to-pdf'].build(r.html, Object.assign({}, o, { title: String(o.title || '').trim() || r.title }));
    return { doc: d, info: r };
  }

  /* ---------------- Tool ---------------- */
  const DEFAULTS = { size: 'a4', orient: 'portrait', face: 'serif', fontSize: 11, margin: 20, numbers: true, title: '' };
  const ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  function mountTool(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:word-to-pdf', {}));
    const save = PW.debounce(() => PW.store.set('opts:word-to-pdf', o), 300);
    let sh = null, bytes = null, base = 'document', info, progress, result, dlBtn, navEl, pageNo = 1, pageCount = 0, busy = false, gen = 0, facts = null;

    function paint() {
      if (!info) return;
      info.textContent = bytes ? (pageCount ? K.plural(pageCount, 'page') : '') + (facts ? (pageCount ? ' · ' : '') + K.plural(facts.paragraphs, 'paragraph') + (facts.tables ? ', ' + K.plural(facts.tables, 'table') : '') + (facts.pictures ? ', ' + K.plural(facts.pictures, 'picture') + ' shown as their description' : '') : '') + '.' : '';
      if (dlBtn) dlBtn.disabled = busy || !bytes;
    }
    const redraw = PW.debounce(async () => {
      if (!sh || !sh.stage || !bytes || !root.isConnected) return;
      const my = ++gen;
      try {
        const r = await build(bytes, o);
        if (my !== gen) return;
        facts = r.info.stats; pageCount = r.doc.getPageCount(); pageNo = PW.clamp(pageNo, 1, pageCount);
        const v = await K.openView(await r.doc.save());
        try { const c = await K.thumb(v, pageNo, 1100); if (my === gen) sh.stage.show(c); } finally { v.destroy(); }
        paintNav(); paint();
      } catch (e) { if (my === gen) PW.toast(e.message || 'The preview could not be drawn.', 'error'); }
    }, 250);
    function paintNav() {
      PW.clear(navEl);
      if (pageCount < 2) return;
      const b = (icon, label, d, dis) => h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', 'aria-label': label, disabled: dis, onClick: () => { pageNo += d; redraw(); } }, PW.icon(icon, 16));
      navEl.append(b('chevron-left', 'Previous page', -1, pageNo <= 1), h('span', null, 'Page ' + pageNo + ' of ' + pageCount), b('chevron-right', 'Next page', 1, pageNo >= pageCount));
    }
    async function download() {
      if (busy || !bytes) return null;
      busy = true; paint(); result.textContent = '';
      try {
        progress.set(0.3, 'Laying out pages');
        const r = await build(bytes, o), blob = await K.save(r.doc), name = K.fileName(base);
        PW.download(blob, name); progress.done();
        PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(r.doc.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
        return { blob, name };
      } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
    }

    const api = { opts: o, download, get pages() { return pageCount; }, get facts() { return facts; }, load: (f, s) => sh.load(f, s), redraw: () => redraw() };

    sh = PW.shell(root, {
      mode: 'file', accept: ACCEPT, stage: true, icon: 'file-type',
      title: 'Drop a Word file (.docx) to turn into a PDF', hint: 'Read and converted here in your browser. Nothing is uploaded.',
      sample: { name: 'Sample Word file' },
      onReady(s) {
        navEl = h('div', { class: 'mp-nav' });
        s.main.appendChild(navEl);
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'section', label: 'Page' },
          { type: 'select', key: 'size', label: 'Paper', options: K.PAPER_OPTIONS },
          { type: 'seg', key: 'orient', label: 'Orientation', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
          { type: 'slider', key: 'margin', label: 'Margins', min: 5, max: 40, step: 1, unit: ' mm', reset: 20 },
          { type: 'section', label: 'Text' },
          { type: 'seg', key: 'face', label: 'Font', options: [['serif', 'Times'], ['sans', 'Helvetica']] },
          { type: 'slider', key: 'fontSize', label: 'Size', min: 8, max: 16, step: 0.5, unit: ' pt', reset: 11 },
          { type: 'toggle', key: 'numbers', label: 'Page numbers' },
          { type: 'note', text: 'Keeps headings, bold, italic, lists, tables, quotes and links in a clean layout. The document\'s own fonts, colours, columns, headers and footers are not copied, and pictures show as their description. For an exact copy of the layout, use Save as PDF in Word.' },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'title', label: 'PDF title', placeholder: 'The document\'s own title', maxlength: 200 },
        ], o, () => { save(); paint(); redraw(); }));
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download', onClick: () => download() }, PW.icon('download', 18), h('span', null, 'Make PDF and download'));
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, result));
        paint();
      },
      async onLoad(files) {
        const f = files[0];
        if (/\.doc$/i.test(f.name || '')) { PW.toast('This is an older .doc file. Open it in Word and save it as .docx, then try again.', 'error'); if (sh.ws) sh.ws.reset.click(); return; }
        if (f.size > 50 * 1024 * 1024) { PW.toast('That file is too large (over 50 MB).', 'error'); if (sh.ws) sh.ws.reset.click(); return; }
        bytes = new Uint8Array(await f.arrayBuffer()); base = String(f.name || 'document').replace(/\.[^.]+$/, '');
        facts = null; pageCount = 0; pageNo = 1;
        try { await docxToHtml(bytes); } catch (e) { PW.toast(e.message, 'error'); bytes = null; if (sh.ws) sh.ws.reset.click(); return; }
        paint(); redraw();
      },
      onReset() { bytes = null; facts = null; pageCount = 0; if (navEl) PW.clear(navEl); paint(); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, smp) => {
      if (smp) { try { files = [await sampleDocx()]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };
    return api;
  }

  /** A small .docx made here, so the tool can be tried (and tested) without a file. */
  async function sampleDocx() {
    const fflate = await PW.lib('fflate'), u = (s) => fflate.strToU8(s);
    const wns = 'xmlns:w="' + W + '" xmlns:r="' + R + '" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const run = (t, rpr) => '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + t + '</w:t></w:r>';
    const p = (inner, style, num) => '<w:p><w:pPr>' + (style ? '<w:pStyle w:val="' + style + '"/>' : '') + (num ? '<w:numPr><w:ilvl w:val="' + num[1] + '"/><w:numId w:val="' + num[0] + '"/></w:numPr>' : '') + '</w:pPr>' + inner + '</w:p>';
    const body = [
      p(run('Project update'), 'Title'),
      p(run('This is a ') + run('sample', '<w:b/>') + run(' Word file with ') + run('a few', '<w:i/>') + run(' things to show. Read the ') + '<w:hyperlink r:id="rIdL1">' + run('full plan') + '</w:hyperlink>' + run('.')),
      p(run('Done so far'), 'Heading1'),
      p(run('Picked the venue'), null, ['1', 0]), p(run('Sent the invites'), null, ['1', 0]), p(run('Forty people said yes'), null, ['1', 1]),
      p(run('Next steps'), 'Heading2'),
      p(run('Book the caterer'), null, ['2', 0]), p(run('Print the name badges'), null, ['2', 0]),
      p(run('Plans are nothing; planning is everything.'), 'Quote'),
      '<w:tbl><w:tr><w:tc>' + p(run('Day')) + '</w:tc><w:tc>' + p(run('Task')) + '</w:tc></w:tr><w:tr><w:tc>' + p(run('Mon')) + '</w:tc><w:tc>' + p(run('Order supplies')) + '</w:tc></w:tr></w:tbl>',
      p('<w:r><w:drawing><wp:inline><wp:docPr id="1" name="Picture 1" descr="Floor plan of the hall"/></wp:inline></w:drawing></w:r>'),
    ].join('');
    const files = {
      '[Content_Types].xml': u('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      '_rels/.rels': u('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
      'word/document.xml': u('<?xml version="1.0" encoding="UTF-8"?><w:document ' + wns + '><w:body>' + body + '</w:body></w:document>'),
      'word/_rels/document.xml.rels': u('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdL1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/plan" TargetMode="External"/></Relationships>'),
      'word/styles.xml': u('<?xml version="1.0" encoding="UTF-8"?><w:styles ' + wns + '><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style><w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/></w:style></w:styles>'),
      'word/numbering.xml': u('<?xml version="1.0" encoding="UTF-8"?><w:numbering ' + wns + '><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>'),
      'docProps/core.xml': u('<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Project update</dc:title></cp:coreProperties>'),
    };
    return new File([fflate.zipSync(files)], 'sample-update.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  const loadAll = () => PW.loadScript(KIT).then(() => PW.loadScript(MDT)).then(() => PW.loadScript(HTP));

  PW.define('word-to-pdf', {
    mountWait: 1200,
    mount(root) {
      const ready = loadAll().then(() => mountTool(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    docxToHtml, build, sampleDocx,

    async selfTest(t) {
      await loadAll();
      const K = PW.pdfKit, out = [];
      const f = await sampleDocx(), bytes = new Uint8Array(await f.arrayBuffer());
      const r = await docxToHtml(bytes), x = r.html;
      out.push({ name: 'Word becomes a title, headings, bold, italic, a link, nested bullets, numbers, a quote, a table and a picture note', ok: r.title === 'Project update' && /<h1>Project update<\/h1>/.test(x) && /<h1>Done so far<\/h1>/.test(x) && /<h2>Next steps<\/h2>/.test(x) && /<strong>sample<\/strong>/.test(x) && /<em>a few<\/em>/.test(x) && /<a href="https:\/\/example\.com\/plan">full plan<\/a>/.test(x) && /<ul><li>\nPicked the venue\n<\/li><li>\nSent the invites\n<ul><li>\nForty people said yes\n<\/li><\/ul>\n<\/li><\/ul>/.test(x) && /<ol><li>\nBook the caterer/.test(x) && /<blockquote>Plans are nothing/.test(x) && /<table><tr><td>Day<\/td>/.test(x) && /<img alt="Floor plan of the hall">/.test(x) && r.stats.pictures === 1, info: x.slice(80, 400).replace(/\n/g, '⏎') });
      const md = PW.tools['html-to-pdf'].toMarkdown(x).md;
      out.push({ name: 'the lists come through to the layout nested and numbered', ok: /^- Picked the venue$/m.test(md) && /^ {2}- Forty people said yes$/m.test(md) && /^1\. Book the caterer$/m.test(md) && /^2\. Print the name badges$/m.test(md), info: md.split('\n').filter((l) => /venue|Forty|caterer|badges/.test(l)).join(' / ') });

      let refused = '';
      try { await docxToHtml(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])); } catch (e) { refused = e.message; }
      out.push({ name: 'an old .doc or other file gets a clear message', ok: /save it as \.docx/.test(refused), info: refused });

      const root = h('div'); document.body.appendChild(root);
      const api = await this.mount(root).ready;
      await api.load([f]);
      for (let k = 0; k < 40 && !api.pages; k++) await t.sleep(100);
      const res = await api.download(), ins = res ? await K.inspect(res.blob) : null;
      const all = ins ? ins.texts.join(' ') : '';
      out.push({ name: 'UI: the sample becomes a PDF with the text, title and file name', ok: !!res && res.name === 'sample-update.pdf' && /Project update/.test(all) && /Forty people said yes/.test(all) && /Order supplies/.test(all) && ins.doc.getTitle() === 'Project update', info: res ? res.name + ' ' + all.slice(0, 80) : 'none' });
      root.remove();
      return out;
    },
  });
})(window.PW);
