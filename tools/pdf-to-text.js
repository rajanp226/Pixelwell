/* PDF to Text: pulls the text out of a PDF, page by page, as plain lines or joined paragraphs.
 * Copy it, download it as one .txt file, or as one file per page in a ZIP. Works with password-protected
 * PDFs if you know the password. Scanned pages have no text to read; the tool says which ones.
 * Uses pdf.js through the PDF to Images kit. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = PW.h;

  /** Text of one pdf.js page. layout: 'lines' keeps the line breaks, 'paragraphs' joins lines into paragraphs. */
  async function pageText(page, layout) {
    const tc = await page.getTextContent();
    const lines = []; let cur = null;
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform[5], hgt = Math.abs(it.height || it.transform[3] || 10);
      if (!cur || Math.abs(y - cur.y) > hgt * 0.5) { if (cur) lines.push(cur); cur = { y, h: hgt, parts: [] }; }
      cur.parts.push(it.str);
      if (it.hasEOL) { lines.push(cur); cur = null; }
    }
    if (cur) lines.push(cur);
    const clean = lines.map((l) => ({ y: l.y, h: l.h, text: l.parts.join('').replace(/[ \t]+/g, ' ').trim() })).filter((l, i, a) => l.text || (i > 0 && a[i - 1].text));
    if (layout !== 'paragraphs') return clean.map((l) => l.text).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    // paragraphs: a bigger gap than usual, or an empty line, starts a new one
    const gaps = []; for (let i = 1; i < clean.length; i++) if (clean[i].text && clean[i - 1].text) gaps.push(Math.abs(clean[i - 1].y - clean[i].y));
    const usual = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
    const paras = []; let p = '';
    clean.forEach((l, i) => {
      const gap = i > 0 ? Math.abs(clean[i - 1].y - l.y) : 0;
      if (!l.text || (p && usual && gap > usual * 1.45)) { if (p) paras.push(p); p = ''; if (!l.text) return; }
      if (!p) p = l.text;
      else if (/[A-Za-z]-$/.test(p) && /^[a-z]/.test(l.text)) p = p.slice(0, -1) + l.text;   // word broken over two lines
      else p += ' ' + l.text;
    });
    if (p) paras.push(p);
    return paras.join('\n\n');
  }

  /**
   * Extract text. vdoc: pdf.js document. pages: 1-based page numbers.
   * Returns [{ page, text }] in page order.
   */
  async function extract(vdoc, pages, o, onProgress) {
    const out = [];
    for (let k = 0; k < pages.length; k++) {
      const n = pages[k];
      out.push({ page: n, text: await pageText(await vdoc.getPage(n), o.layout) });
      if (onProgress) { onProgress((k + 1) / pages.length); if (k % 5 === 4) await PW.nextFrame(); }
    }
    return out;
  }

  /** All pages as one text. */
  function join(list, o, total) {
    return list.map((p) => (o.markers ? '--- Page ' + p.page + (total ? ' of ' + total : '') + ' ---\n' : '') + p.text).join(o.markers ? '\n\n' : '\n\n').replace(/\n{3,}/g, o.markers ? '\n\n' : '\n\n').trim() + '\n';
  }

  const count = (s) => ({ words: (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length, chars: s.replace(/\s/g, '').length });

  PW.addStyle('pdf-text', `
    .pt-area { width: 100%; min-height: 420px; resize: vertical; font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 12px; border-radius: 10px; border: 1px solid var(--line, #e6e0d6); background: var(--card, #fff); color: inherit; box-sizing: border-box; }
    .pt-stats { display: flex; gap: 14px; flex-wrap: wrap; font-size: .9em; opacity: .8; margin: 8px 0 0; }
    .pt-warn { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--soft, #f6f0e4); font-size: .92em; }
    .pt-pass { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .pt-pass input { max-width: 240px; }
  `);

  const DEFAULTS = { range: '', layout: 'paragraphs', markers: true };

  function mountText(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:pdf-to-text', {}));
    const save = PW.debounce(() => PW.store.set('opts:pdf-to-text', o), 300);
    let vdoc = null, name = 'document', list = [], gen = 0, area, stats, warn, info, progress, result, card, passBox, txtBtn, zipBtn, copyBtn;
    const api = { password: null };

    const sh = PW.shell(root, {
      mode: 'file', accept: '.pdf,application/pdf', stage: false, icon: 'text',
      title: 'Drop a PDF to get its text', hint: 'Plain text, page by page. Nothing leaves your device.',
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'New PDF';
        area = h('textarea', { class: 'pt-area', spellcheck: false, 'aria-label': 'Text from the PDF', placeholder: 'The text shows here.' });
        stats = h('div', { class: 'pt-stats' });
        warn = h('div', { class: 'pt-warn', hidden: true });
        passBox = h('div', { class: 'pt-warn', hidden: true });
        card = h('div', { class: 'out-card' }, h('h3', null, 'Text'), passBox, area, stats, warn);
        s.main.appendChild(card);
        const panel = PW.ui.panel([
          { type: 'section', label: 'Pages' },
          { type: 'text', key: 'range', label: 'Pages', placeholder: 'All pages, or for example 1-3, 5' },
          { type: 'section', label: 'Layout' },
          { type: 'seg', key: 'layout', label: 'Text as', options: [['paragraphs', 'Paragraphs'], ['lines', 'Lines as on the page']] },
          { type: 'note', text: (st) => (st.layout === 'paragraphs' ? 'Joins the lines of each paragraph, so the text flows when you paste it.' : 'Keeps every line break as it is on the page.') },
          { type: 'toggle', key: 'markers', label: 'Show where each page starts' },
        ], o, () => { save(); run(); });
        s.panelBody.appendChild(panel);
        info = h('div', { class: 'pk-result' });
        progress = PW.ui.progress();
        result = h('div', { class: 'pk-result' });
        const btn = (label, icon, primary, fn) => { const b = h('button', { type: 'button', class: 'btn btn-block ' + (primary ? 'btn-primary btn-download' : 'btn-soft') }, PW.icon(icon, primary ? 18 : 17), h('span', null, label)); b.addEventListener('click', fn); return b; };
        txtBtn = btn('Download .txt', 'download', true, () => downloadTxt());
        copyBtn = btn('Copy text', 'copy', false, async () => { await PW.copyText(area.value); PW.toast('Text copied.'); });
        zipBtn = btn('One .txt per page (ZIP)', 'file-archive', false, () => downloadZip());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, h('div', { class: 'pk-actions' }, txtBtn, copyBtn, zipBtn), progress, result));
      },
      async onLoad(items) { await open(items[0]); },
      onReset() { close(); },
    });

    const baseLoad = sh.load;
    sh.load = async (files, sample) => {
      if (sample) { try { files = [await K.samplePdf(3)]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };

    function close() { gen++; if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } } vdoc = null; list = []; }

    /** Ask for the password inside the page. Resolves with the text typed, or null to give up. */
    function askPassword(wrong) {
      if (api.password != null) { const p = api.password; api.password = wrong ? null : p; if (!wrong) return p; }
      return new Promise((resolve) => {
        const inp = h('input', { type: 'password', class: 'input', autocomplete: 'off', 'aria-label': 'Password' });
        const ok = h('button', { type: 'button', class: 'btn btn-primary btn-sm' }, 'Open');
        const no = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Cancel');
        const done = (v) => { passBox.hidden = true; PW.clear(passBox); resolve(v); };
        ok.addEventListener('click', () => done(inp.value));
        no.addEventListener('click', () => done(null));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value); });
        PW.clear(passBox).append(h('p', null, wrong ? 'That password did not work. Try again.' : 'This PDF is locked. Type its password to read the text. It stays on your device.'), h('div', { class: 'pt-pass' }, inp, ok, no));
        passBox.hidden = false; inp.focus();
      });
    }

    async function open(f) {
      close();
      const my = gen;
      name = String(f.name || 'document').replace(/\.pdf$/i, '');
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const v = await K.openView(bytes, askPassword);
        if (my !== gen) { v.destroy(); return; }
        vdoc = v;
      } catch (e) {
        if (my !== gen) return;
        PW.toast(e.cancelled ? 'The PDF stays locked without its password.' : (e.message || 'This PDF could not be opened.'), 'error');
        if (sh.ws) sh.ws.reset.click();
        return;
      }
      await run();
    }

    let running = null;
    async function run() {
      if (!vdoc) return;
      const my = ++gen, n = vdoc.numPages;
      let pages = Array.from({ length: n }, (_, i) => i + 1), bad = [];
      if (String(o.range || '').trim()) { const p = await K.parseRange(o.range, n); pages = p.pages; bad = p.bad || []; }
      running = (async () => {
        const res = await extract(vdoc, pages, o, (x) => { if (my === gen) progress.set(x, 'Reading pages ' + Math.round(x * 100) + '%'); });
        if (my !== gen) return;
        list = res; progress.done();
        const text = list.length ? join(list, o, n) : '';
        area.value = text;
        const c = count(text), empty = list.filter((p) => !p.text).map((p) => p.page);
        PW.clear(stats).append(h('span', null, K.plural(list.length, 'page')), h('span', null, c.words.toLocaleString() + ' words'), h('span', null, c.chars.toLocaleString() + ' characters'));
        warn.hidden = !(empty.length || bad.length);
        warn.textContent = (bad.length ? 'Not understood or not in this PDF: ' + bad.join(', ') + '. ' : '') +
          (empty.length ? (empty.length === list.length ? 'No text found. This looks like a scan or a picture of text, which has no letters to copy.' : 'No text on ' + (empty.length === 1 ? 'page ' : 'pages ') + K.formatRange(empty) + '. These look like scans or pictures.') : '');
        info.textContent = list.length ? K.plural(list.length, 'page') + ' of ' + n + ' from ' + name + '.pdf.' : 'No pages picked.';
        [txtBtn, copyBtn, zipBtn].forEach((b) => { b.disabled = !list.length; });
      })();
      return running;
    }

    function downloadTxt() {
      if (!list.length) return null;
      const blob = new Blob([area.value.replace(/\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' }), file = K.fileName(name, '', 'txt');
      PW.download(blob, file);
      PW.clear(result).append('Saved ', h('b', null, file), ' · ' + PW.formatBytes(blob.size));
      return { blob, name: file };
    }
    async function downloadZip() {
      if (!list.length) return null;
      const files = list.map((p) => ({ name: name + '-page-' + K.pad(p.page, vdoc.numPages) + '.txt', blob: new Blob([p.text.replace(/\n/g, '\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' }) }));
      const zip = await PW.zip(files), file = name + '-text.zip';
      PW.download(zip, file);
      PW.clear(result).append('Saved ', h('b', null, file), ' · ' + K.plural(files.length, 'file') + ' · ' + PW.formatBytes(zip.size));
      return { blob: zip, name: file };
    }

    Object.assign(api, { load: sh.load, opts: o, shell: sh, run, downloadTxt, downloadZip });
    Object.defineProperties(api, {
      text: { get: () => (area ? area.value : '') }, pages: { get: () => list }, done: { get: () => running },
      warning: { get: () => (warn && !warn.hidden ? warn.textContent : '') },
    });
    return api;
  }

  PW.define('pdf-to-text', {
    testFiles: ['report.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountText(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    pageText, extract, join,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const b = async (n) => new Uint8Array(await t.files[n].arrayBuffer());

      const v = await K.openView(await b('pages-10.pdf'));
      const all = await extract(v, Array.from({ length: 10 }, (_, i) => i + 1), { layout: 'lines' });
      v.destroy();
      out.push({ name: 'text from every page, in order', ok: all.length === 10 && all.every((p, i) => p.text.includes('Marker P' + String(i + 1).padStart(2, '0'))), info: all[3].text.split('\n')[0] });
      const joined = join(all.slice(0, 2), { markers: true }, 10);
      out.push({ name: 'page markers', ok: /^--- Page 1 of 10 ---\n/.test(joined) && joined.includes('--- Page 2 of 10 ---'), info: joined.slice(0, 22) });

      const vr = await K.openView(await b('report.pdf'));
      const lines = await extract(vr, [1], { layout: 'lines' }), paras = await extract(vr, [1], { layout: 'paragraphs' });
      vr.destroy();
      const nl = (s) => s.split('\n').length;
      out.push({ name: 'paragraph mode joins lines into fewer, longer paragraphs', ok: nl(paras[0].text) < nl(lines[0].text) && paras[0].text.split('\n\n').length >= 2 && paras[0].text.replace(/\s+/g, ' ').length > 200, info: nl(lines[0].text) + ' lines -> ' + paras[0].text.split('\n\n').length + ' paragraphs' });

      const vs = await K.openView(await b('scan.pdf'));
      const scan = await extract(vs, [1, 2, 3], { layout: 'lines' });
      vs.destroy();
      out.push({ name: 'scanned pages come back empty (no letters to read)', ok: scan.every((p) => p.text === ''), info: JSON.stringify(scan.map((p) => p.text.length)) });

      // UI: locked PDF with its password, a range, txt and zip downloads
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      api.password = 'pixel';
      await api.load([t.files['locked.pdf']]);
      await api.done;
      out.push({ name: 'UI: opens a locked PDF with its password', ok: api.pages.length === 1 && api.text.length > 20, info: api.text.slice(0, 40).replace(/\n/g, ' ') });

      await api.load([t.files['pages-10.pdf']]);
      await api.done;
      api.opts.range = '2-3'; api.opts.layout = 'lines';
      await api.run();
      const n0 = t.downloads.length;
      const a = api.downloadTxt(), z = await api.downloadZip();
      const txt = a ? new TextDecoder().decode(await t.blobBytes(a.blob)) : '';
      const zipOk = !!z && z.name === 'pages-10-text.zip' && t.downloads.length === n0 + 2;
      out.push({ name: 'UI: range 2-3 gives just those pages, .txt and ZIP saved', ok: a && a.name === 'pages-10.txt' && /Marker P02/.test(txt) && /Marker P03/.test(txt) && !/Marker P04/.test(txt) && zipOk, info: a ? a.name + ', ' + txt.length + ' chars' : 'none' });

      await api.load([t.files['scan.pdf']]);
      await api.done;
      out.push({ name: 'UI: says when a PDF is a scan', ok: /scan/.test(api.warning), info: api.warning });
      host.remove();
      return out;
    },
  });
})(window.PW);
