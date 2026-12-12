/* HTML to PDF: turn HTML into a paged PDF with real, selectable text. The HTML is read with the browser's own
 * parser (scripts never run, nothing is fetched), turned into simple blocks, and laid out by the same engine as
 * Markdown to PDF, so headings, lists, tables, quotes, code and links all carry over. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js', MDT = 'tools/markdown-to-pdf.js';
  const h = (...a) => PW.h(...a);

  const SAMPLE = '<!doctype html>\n<html>\n<head><title>Team newsletter</title></head>\n<body>\n  <h1>Team newsletter</h1>\n  <p>Welcome to the <strong>March</strong> issue. There is <em>a lot</em> to cover, so here are the <a href="https://example.com/">highlights</a>.</p>\n  <h2>What shipped</h2>\n  <ul>\n    <li>New sign-up page</li>\n    <li>Faster search\n      <ul><li>Results in under a second</li></ul>\n    </li>\n  </ul>\n  <h2>Coming up</h2>\n  <ol>\n    <li>Spring offsite</li>\n    <li>Quarterly review</li>\n  </ol>\n  <blockquote>Small steps every week add up.</blockquote>\n  <table>\n    <tr><th>Day</th><th>Event</th></tr>\n    <tr><td>Mon</td><td>Planning</td></tr>\n    <tr><td>Fri</td><td>Demo day</td></tr>\n  </table>\n  <pre>npm run build</pre>\n  <hr>\n  <p>See you next month!</p>\n</body>\n</html>';

  const SKIP = new Set(['script', 'style', 'head', 'noscript', 'template', 'svg', 'math', 'iframe', 'object', 'embed', 'canvas', 'video', 'audio', 'select', 'button', 'input', 'textarea', 'link', 'meta', 'title', 'base', 'map', 'source', 'track']);
  const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'address', 'figure', 'figcaption', 'form', 'fieldset', 'legend', 'details', 'summary', 'center', 'body', 'html', 'dl', 'dt', 'dd', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th']);

  /** Escape text so the Markdown reader shows it as is. */
  const esc = (t) => t.replace(/[\\`*_\[\]()#+\-.!|>~]/g, '\\$&');

  /** Inline content of a node -> Markdown inline text (one line, br as "  \n") */
  function inlineOf(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += esc(n.nodeValue.replace(/[\s ]+/g, ' ')); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (SKIP.has(tag)) continue;
      if (tag === 'br') { out += '  \n'; continue; }
      if (tag === 'img') { const alt = (n.getAttribute('alt') || '').trim(); out += '![' + esc(alt || 'picture') + '](x)'; continue; }
      if (tag === 'ul' || tag === 'ol' || tag === 'table' || tag === 'pre') { out += ' ' + inlineOf(n) + ' '; continue; }
      const inner = inlineOf(n);
      if (tag === 'strong' || tag === 'b') out += wrap(inner, '**');
      else if (tag === 'em' || tag === 'i' || tag === 'cite' || tag === 'dfn' || tag === 'var') out += wrap(inner, '*');
      else if (tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt') out += code(n.textContent.replace(/\s+/g, ' '));
      else if (tag === 'a') {
        const href = (n.getAttribute('href') || '').trim();
        if (/^(https?:|mailto:)/i.test(href) && inner.trim()) out += '[' + inner.trim() + '](' + href.replace(/[\s()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + ')';
        else out += inner;
      } else if (tag === 'sup') out += '^' + inner;
      else if (BLOCK.has(tag)) out += ' ' + inner + ' ';
      else out += inner;
    }
    return out;
  }
  function wrap(t, m) {
    const lead = t.match(/^\s*/)[0], tail = t.match(/\s*$/)[0], core = t.trim();
    return core ? lead + m + core + m + tail : t;
  }
  function code(t) {
    t = t.trim(); if (!t) return '';
    const run = Math.max(0, ...(t.match(/`+/g) || []).map((s) => s.length)), f = '`'.repeat(run + 1);
    return f + (t[0] === '`' || t.slice(-1) === '`' ? ' ' + t + ' ' : t) + f;
  }
  /** Tidy an inline string into lines: no stray spaces, no empty lines. */
  const tidy = (s) => s.split('\n').map((l) => l.replace(/ {2,}$/, '\u0001').trim().replace(/ {2,}/g, ' ').replace(/\u0001$/, '  ')).filter((l) => l.trim()).join('\n').replace(/ +$/, '');

  /** Element -> Markdown block strings */
  function blocksOf(node, out) {
    out = out || [];
    let buf = '';
    const flush = () => { const t = tidy(buf); if (t) out.push(t); buf = ''; };
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { buf += esc(n.nodeValue.replace(/[\s ]+/g, ' ')); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (SKIP.has(tag)) continue;
      if (!BLOCK.has(tag)) { const tmp = n.ownerDocument.createElement('span'); tmp.appendChild(n.cloneNode(true)); buf += inlineOf(tmp); continue; }
      flush();
      if (/^h[1-6]$/.test(tag)) { const t = tidy(inlineOf(n)).replace(/ {2}\n/g, ' ').replace(/\n/g, ' '); if (t) out.push('#'.repeat(+tag[1]) + ' ' + t); }
      else if (tag === 'hr') out.push('---');
      else if (tag === 'pre') { const t = n.textContent.replace(/\r\n?/g, '\n').replace(/^\n/, '').replace(/\s+$/, ''); if (t) out.push('```\n' + t.replace(/^(```|~~~)/gm, ' $1') + '\n```'); }
      else if (tag === 'ul' || tag === 'ol') { const t = list(n, 0); if (t) out.push(t); }
      else if (tag === 'blockquote') { const inner = blocksOf(n, []); if (inner.length) out.push(inner.join('\n\n').split('\n').map((l) => '> ' + l).join('\n')); }
      else if (tag === 'table') { const t = table(n); if (t) out.push(t); }
      else if (tag === 'dt') { const t = tidy(inlineOf(n)); if (t) out.push(wrap(t.replace(/ {2}\n/g, ' ').replace(/\n/g, ' '), '**')); }
      else if (tag === 'figcaption' || tag === 'caption') { const t = tidy(inlineOf(n)); if (t) out.push(wrap(t, '*')); }
      else blocksOf(n, out);
    }
    flush();
    return out;
  }

  function list(el, level) {
    const lines = [], ordered = el.localName === 'ol';
    let num = ordered ? (parseInt(el.getAttribute('start'), 10) || 1) : 0;
    const pad = '  '.repeat(Math.min(5, level));
    for (const li of el.children) {
      if (li.localName !== 'li') { if (li.localName === 'ul' || li.localName === 'ol') { const t = list(li, level + 1); if (t) lines.push(t); } continue; }
      const own = li.ownerDocument.createElement('div'), nested = [];
      for (const c of li.childNodes) { if (c.nodeType === 1 && (c.localName === 'ul' || c.localName === 'ol')) nested.push(c); else own.appendChild(c.cloneNode(true)); }
      let text = tidy(inlineOf(own)).replace(/ {2}\n/g, ' ').replace(/\n/g, ' ');
      const box = li.querySelector(':scope > input[type=checkbox]');
      if (box) text = '[' + (box.checked || box.hasAttribute('checked') ? 'x' : ' ') + '] ' + text;
      lines.push(pad + (ordered ? (num++) + '.' : '-') + ' ' + (text || ' '));
      nested.forEach((nl) => { const t = list(nl, level + 1); if (t) lines.push(t); });
    }
    return lines.join('\n');
  }

  function table(el) {
    const rows = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
    if (!rows.length) return '';
    const cellsOf = (tr) => Array.from(tr.children).filter((c) => c.localName === 'td' || c.localName === 'th').map((c) => tidy(inlineOf(c)).replace(/ {2}\n/g, ' ').replace(/\n/g, ' ') || ' ');
    const all = rows.map(cellsOf).filter((r) => r.length), width = Math.max(...all.map((r) => r.length));
    if (!width) return '';
    const fill = (r) => r.concat(Array(width - r.length).fill(' '));
    const line = (r) => '| ' + fill(r).join(' | ') + ' |';
    const caption = el.querySelector(':scope > caption');
    return (caption && caption.textContent.trim() ? wrap(tidy(inlineOf(caption)), '*') + '\n\n' : '') + [line(all[0]), '| ' + Array(width).fill('---').join(' | ') + ' |', ...all.slice(1).map(line)].join('\n');
  }

  /** HTML text -> { md, title } */
  function toMarkdown(html) {
    const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const title = (d.querySelector('title') && d.querySelector('title').textContent.trim()) || '';
    const md = blocksOf(d.body || d.documentElement).join('\n\n');
    return { md, title };
  }

  async function build(html, o) {
    const K = PW.pdfKit, M = PW.tools['markdown-to-pdf'];
    const r = toMarkdown(html);
    return M.build(K, r.md || ' ', Object.assign({}, o, { title: String(o.title || '').trim() || r.title }));
  }

  /* ---------------- Tool ---------------- */

  const DEFAULTS = { size: 'a4', orient: 'portrait', face: 'sans', fontSize: 11, margin: 20, numbers: true, title: '', filename: 'page' };
  const ACCEPT = '.html,.htm,.xhtml,text/html';

  function mountHtml(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:html-to-pdf', {}));
    const save = PW.debounce(() => PW.store.set('opts:html-to-pdf', o), 300);
    let sh = null, area, stats, info, progress, result, dlBtn, navEl, pageNo = 1, pageCount = 0, busy = false, gen = 0;
    const fileName = () => K.fileName(String(o.filename || '').trim().replace(/\.pdf$/i, '') || 'page');
    const words = () => { const t = toMarkdown(area.value).md.replace(/\\(.)/g, '$1'); return (t.match(/[A-Za-z0-9À-￿]+/g) || []).length; };

    function paint() {
      if (!area) return;
      const t = area.value;
      stats.textContent = t.trim() ? words().toLocaleString() + ' words of text' : 'No HTML yet.';
      info.textContent = t.trim() ? (pageCount ? K.plural(pageCount, 'page') + ' in ' + fileName() + '.' : '') : 'Paste some HTML or open an .html file first.';
      dlBtn.disabled = busy || !t.trim();
    }
    const redraw = PW.debounce(async () => {
      if (!sh || !sh.stage || !root.isConnected) return;
      const my = ++gen;
      if (!area.value.trim()) { pageCount = 0; PW.clear(navEl); paint(); return; }
      try {
        const d = await build(area.value, o);
        if (my !== gen || !root.isConnected) return;
        pageCount = d.getPageCount(); pageNo = Math.min(Math.max(1, pageNo), pageCount);
        const v = await K.openView(await d.save());
        try { const c = await K.thumb(v, pageNo, 1100); if (my === gen) sh.stage.show(c); } finally { v.destroy(); }
        paintNav(); paint();
      } catch (e) { if (my === gen) PW.toast(e.message || 'The preview could not be drawn.', 'error'); }
    }, 300);
    function paintNav() {
      PW.clear(navEl);
      if (pageCount < 2) return;
      const b = (icon, label, d, dis) => h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', 'aria-label': label, disabled: dis, onClick: () => { pageNo += d; redraw(); } }, PW.icon(icon, 16));
      navEl.append(b('chevron-left', 'Previous page', -1, pageNo <= 1), h('span', null, 'Page ' + pageNo + ' of ' + pageCount), b('chevron-right', 'Next page', 1, pageNo >= pageCount));
    }

    const api = {
      opts: o,
      get text() { return area ? area.value : ''; },
      setText(t) { area.value = t; paint(); redraw(); },
      async load(files) {
        if (!files || !files.length) return;
        const f = files[0];
        if (f.size > 10 * 1024 * 1024) { PW.toast('That file is too large (over 10 MB).', 'error'); return; }
        const t = await f.text();
        if (/\u0000/.test(t.slice(0, 2000))) { PW.toast((f.name || 'This file') + ' does not look like an HTML file.', 'error'); return; }
        area.value = t;
        if (!String(o.filename || '').trim() || o.filename === DEFAULTS.filename) o.filename = String(f.name || 'page').replace(/\.[^.]+$/, '');
        PW.store.set('text:html-to-pdf', t.slice(0, 300000));
        paint(); redraw();
      },
      async download() {
        if (busy || !area.value.trim()) return null;
        busy = true; dlBtn.disabled = true; result.textContent = '';
        try {
          progress.set(0.3, 'Laying out pages');
          const d = await build(area.value, o), blob = await K.save(d), name = fileName();
          PW.download(blob, name); progress.done();
          PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(d.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
          return { blob, name };
        } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
      },
    };

    sh = PW.shell(root, {
      mode: 'file', start: true, stage: true, accept: ACCEPT,
      onReady(s) {
        const picker = h('input', { type: 'file', accept: ACCEPT, hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) api.load(Array.from(picker.files)); picker.value = ''; });
        area = h('textarea', { class: 'input mp-area', placeholder: '<h1>Title</h1>\n<p>Paste HTML here, or open an .html file.</p>', spellcheck: false, 'aria-label': 'HTML' });
        area.value = PW.store.get('text:html-to-pdf', '');
        const keep = PW.debounce(() => PW.store.set('text:html-to-pdf', area.value.slice(0, 300000)), 500);
        area.addEventListener('input', () => { keep(); paint(); redraw(); });
        stats = h('span');
        s.main.appendChild(h('div', { class: 'out-card' },
          h('div', { class: 'pk-head' }, h('h3', null, 'HTML'), h('div', { class: 'pk-tools' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => api.setText(SAMPLE) }, 'Sample'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('file-code-2', 15), 'Open an .html file'), picker)),
          area, h('div', { class: 'mp-bar' }, stats)));
        if (s.stage) s.main.appendChild(s.stage);
        navEl = h('div', { class: 'mp-nav' });
        s.main.appendChild(navEl);
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'section', label: 'Page' },
          { type: 'select', key: 'size', label: 'Paper', options: K.PAPER_OPTIONS },
          { type: 'seg', key: 'orient', label: 'Orientation', options: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
          { type: 'slider', key: 'margin', label: 'Margins', min: 5, max: 40, step: 1, unit: ' mm', reset: 20 },
          { type: 'section', label: 'Text' },
          { type: 'seg', key: 'face', label: 'Font', options: [['sans', 'Helvetica'], ['serif', 'Times']] },
          { type: 'slider', key: 'fontSize', label: 'Size', min: 8, max: 16, step: 0.5, unit: ' pt', reset: 11 },
          { type: 'toggle', key: 'numbers', label: 'Page numbers' },
          { type: 'note', text: 'Keeps headings, bold, italic, lists, tables, quotes, code and links, in a clean layout of its own. Colours, columns and the page\'s own styling are left out, pictures show as their description, and nothing is fetched from the web. Scripts never run.' },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'title', label: 'PDF title', placeholder: 'The page title', maxlength: 200 },
          { type: 'text', key: 'filename', label: 'File name', placeholder: 'page', maxlength: 120 },
        ], o, () => { save(); paint(); redraw(); }));
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Make PDF and download'));
        dlBtn.addEventListener('click', () => api.download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, result));
        paint(); redraw();
      },
    });
    return api;
  }

  const loadAll = () => PW.loadScript(KIT).then(() => PW.loadScript(MDT));

  PW.define('html-to-pdf', {
    mountWait: 900,
    mount(root) {
      const ready = loadAll().then(() => mountHtml(root));
      return { load: async (f) => (await ready).load(f), ready };
    },
    toMarkdown, build,

    async selfTest(t) {
      await loadAll();
      const K = PW.pdfKit, out = [];
      const r = toMarkdown(SAMPLE);
      const lines = r.md.split('\n');
      out.push({ name: 'HTML becomes headings, nested list, numbered list, quote, table and code', ok: r.title === 'Team newsletter' && lines[0] === '# Team newsletter' && lines.includes('  - Results in under a second') && lines.includes('2. Quarterly review') && /^> Small steps/m.test(r.md) && /^\| Day \| Event \|$/m.test(r.md) && /```\nnpm run build\n```/.test(r.md) && /\*\*March\*\*/.test(r.md) && /\[highlights\]\(https:\/\/example\.com\/\)/.test(r.md), info: r.md.slice(0, 120).replace(/\n/g, ' / ') });

      const tricky = toMarkdown('<p>Price: 5 * 3 = 15. #1 [draft] <script>alert(1)</script>1. not a list</p><style>p{}</style><p><b> spaced </b>end<br>next line</p><a href="javascript:alert(1)">bad link</a>');
      const M = PW.tools['markdown-to-pdf'], bl = M.parse(tricky.md);
      const plain = (b) => b.runs.map((x) => x.text).join('');
      out.push({ name: 'text keeps its symbols, scripts and styles are dropped, unsafe links become plain text', ok: bl.length === 3 && bl.every((b) => b.type === 'para') && plain(bl[0]) === 'Price: 5 * 3 = 15. #1 [draft] 1. not a list' && /spaced/.test(plain(bl[1])) && bl[1].runs.some((x) => x.b && x.text === 'spaced') && /\n/.test(plain(bl[1])) && plain(bl[2]) === 'bad link' && !bl[2].runs.some((x) => x.href) && !/alert/.test(plain(bl[0])), info: bl.map(plain).join(' | ').slice(0, 120) });

      const d = await build(SAMPLE, Object.assign({}, DEFAULTS, { numbers: false }));
      const ins = await K.inspect(await K.save(d)), all = ins.texts.join(' ');
      let links = 0; d.getPages().forEach((p) => { const a = p.node.Annots(); if (a) links += a.size(); });
      out.push({ name: 'the PDF has the text in order, the table, a working link and the page title', ok: all.indexOf('What shipped') < all.indexOf('Spring offsite') && /Demo day/.test(all) && /npm run build/.test(all) && links === 1 && ins.doc.getTitle() === 'Team newsletter', info: ins.count + ' pages, links ' + links });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([new File(['<html><body><h1>Invoice 12</h1><p>Total due: <b>$40</b></p></body></html>'], 'invoice.html', { type: 'text/html' })]);
      Object.assign(api.opts, { numbers: false });
      const n0 = t.downloads.length, res = await api.download(), dl = t.downloads.slice(n0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: an .html file becomes invoice.pdf', ok: !!res && !!ru && /Invoice 12/.test(ru.texts[0]) && /\$40/.test(ru.texts[0]) && dl[0].name === 'invoice.pdf', info: ru ? ru.texts[0] : 'none' });
      api.opts.filename = DEFAULTS.filename;
      host.remove();
      return out;
    },
  });
})(window.PW);
