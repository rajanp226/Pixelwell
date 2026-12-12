/* Compare PDFs: shows what changed between two versions of a PDF. Text is compared word by word on each page,
 * pages that were added or removed are listed, details like the title and page sizes are compared, and any
 * page can be shown with its visual changes marked in red. A plain-text report can be saved.
 * Uses tools/_pdf-kit.js. Nothing leaves your device. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-compare', `
    .pcm-files { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .pcm-file { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; min-width: 0; }
    .pcm-file b { display: block; word-break: break-all; }
    .pcm-file span { font-size: 12.5px; color: var(--muted); }
    .pcm-tag { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
    .pcm-sum { font-size: 15px; font-weight: 600; margin: 4px 0 2px; }
    .pcm-page { border-top: 1px solid var(--line); padding: 12px 0; }
    .pcm-page h4 { margin: 0 0 6px; font-size: 14px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .pcm-badge { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 99px; background: var(--surface-2); }
    .pcm-badge.add { background: rgba(22,163,74,.14); color: #15803d; }
    .pcm-badge.del { background: rgba(220,38,38,.12); color: #b91c1c; }
    .pcm-text { font-size: 13.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
    .pcm-text del { background: rgba(220,38,38,.14); color: #991b1b; text-decoration: line-through; border-radius: 3px; }
    .pcm-text ins { background: rgba(22,163,74,.16); color: #166534; text-decoration: none; border-radius: 3px; }
    .pcm-text .gap { color: var(--muted); }
    .pcm-visual { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 8px; }
    .pcm-visual canvas { width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
    .pcm-visual figcaption { font-size: 12px; color: var(--muted); }
    @media (max-width: 640px) { .pcm-files, .pcm-visual { grid-template-columns: 1fr; } }
  `);

  /* ---------------- Text diff (Myers) ---------------- */
  /** Returns [[op, token]] with op '=', '-' or '+'. */
  function diff(a, b) {
    const n = a.length, m = b.length, max = n + m, off = max + 1;
    if (!n) return b.map((x) => ['+', x]);
    if (!m) return a.map((x) => ['-', x]);
    const v = new Int32Array(2 * max + 3), trace = [];
    let found = false;
    for (let d = 0; d <= max && !found; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        v[off + k] = x;
        if (x >= n && y >= m) { found = true; break; }
      }
      if ((d + 2) * v.length > 2e7) break; // very different pages: give up on detail rather than use lots of memory
    }
    if (!found) return a.map((x) => ['-', x]).concat(b.map((x) => ['+', x]));
    const out = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d], k = x - y;
      const prevK = (k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1])) ? k + 1 : k - 1;
      const px = vv[off + prevK], py = px - prevK;
      while (x > px && y > py) { out.push(['=', a[x - 1]]); x--; y--; }
      if (d > 0) { if (x === px) out.push(['+', b[y - 1]]); else out.push(['-', a[x - 1]]); }
      x = px; y = py;
    }
    return out.reverse();
  }
  const words = (s) => String(s || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);

  /* ---------------- Reading both files ---------------- */
  async function readOne(K, file) {
    const src = await K.readFile(file), doc = await K.load(src.bytes), v = await K.openView(src.bytes);
    const texts = [];
    for (let n = 1; n <= v.numPages; n++) {
      const tc = await (await v.getPage(n)).getTextContent();
      let s = ''; tc.items.forEach((it) => { s += (it.str || '') + (it.hasEOL ? '\n' : ' '); });
      texts.push(s);
    }
    const get = (fn) => { try { return doc[fn]() || ''; } catch (e) { return ''; } };
    const sizes = doc.getPages().map((p) => { const f = K.frame(p); return Math.round(f.vw / K.MM) + ' × ' + Math.round(f.vh / K.MM) + ' mm'; });
    return { name: src.name, size: src.size, bytes: src.bytes, v, count: doc.getPageCount(), texts, sizes,
      meta: { Title: get('getTitle'), Author: get('getAuthor'), Subject: get('getSubject'), Keywords: get('getKeywords'), 'Made with': get('getProducer') || get('getCreator') } };
  }

  /** Compare two read files. */
  function compare(A, B) {
    const pages = [], n = Math.max(A.count, B.count);
    for (let i = 0; i < n; i++) {
      if (i >= B.count) { pages.push({ i, kind: 'removed', words: words(A.texts[i]).length }); continue; }
      if (i >= A.count) { pages.push({ i, kind: 'added', words: words(B.texts[i]).length }); continue; }
      const ops = diff(words(A.texts[i]), words(B.texts[i]));
      const del = ops.filter((o) => o[0] === '-').length, ins = ops.filter((o) => o[0] === '+').length;
      const sized = A.sizes[i] !== B.sizes[i];
      pages.push({ i, kind: del || ins || sized ? 'changed' : 'same', ops, del, ins, sized, sizeA: A.sizes[i], sizeB: B.sizes[i] });
    }
    const meta = Object.keys(A.meta).filter((k) => A.meta[k] !== B.meta[k]).map((k) => ({ key: k, a: A.meta[k], b: B.meta[k] }));
    const changed = pages.filter((p) => p.kind !== 'same');
    return { pages, meta, changed, same: !changed.length && !meta.length };
  }

  function summaryLine(K, r) {
    if (r.same) return 'No differences found in the text, pages or details.';
    const c = r.pages.filter((p) => p.kind === 'changed').length, add = r.pages.filter((p) => p.kind === 'added').length, rem = r.pages.filter((p) => p.kind === 'removed').length;
    const parts = [];
    if (c) parts.push(K.plural(c, 'page') + ' changed');
    if (add) parts.push(K.plural(add, 'page') + ' added');
    if (rem) parts.push(K.plural(rem, 'page') + ' removed');
    if (r.meta.length) parts.push(K.plural(r.meta.length, 'detail') + ' changed');
    return parts.join(', ').replace(/^./, (m) => m.toUpperCase()) + '.';
  }

  /** Plain-text report. */
  function report(K, A, B, r) {
    const L = ['Comparison of two PDFs', '', 'Old: ' + A.name + ' (' + K.plural(A.count, 'page') + ', ' + PW.formatBytes(A.size) + ')', 'New: ' + B.name + ' (' + K.plural(B.count, 'page') + ', ' + PW.formatBytes(B.size) + ')', '', summaryLine(K, r), ''];
    if (r.meta.length) { L.push('Details'); r.meta.forEach((m) => L.push('  ' + m.key + ': "' + m.a + '" -> "' + m.b + '"')); L.push(''); }
    r.changed.forEach((p) => {
      if (p.kind === 'added') { L.push('Page ' + (p.i + 1) + ': added in the new file'); return; }
      if (p.kind === 'removed') { L.push('Page ' + (p.i + 1) + ': only in the old file'); return; }
      L.push('Page ' + (p.i + 1) + ': ' + p.del + ' words removed, ' + p.ins + ' words added' + (p.sized ? ', size ' + p.sizeA + ' -> ' + p.sizeB : ''));
      let run = null;
      const flush = () => { if (run) { L.push('  ' + (run.op === '-' ? '- ' : '+ ') + run.w.join(' ')); run = null; } };
      p.ops.forEach(([op, w]) => { if (op === '=') { flush(); return; } if (!run || run.op !== op) { flush(); run = { op, w: [] }; } run.w.push(w); });
      flush();
    });
    return L.join('\n') + '\n';
  }

  /** Draw page i of both files and mark the pixels that differ. Returns [canvasA, canvasB, share of page changed]. */
  async function visual(K, A, B, i, max) {
    const ca = await K.thumb(A.v, i + 1, max || 900), cb = await K.thumb(B.v, i + 1, max || 900);
    const W = Math.min(ca.width, cb.width), H = Math.min(ca.height, cb.height);
    const da = PW.ctx2d(ca).getImageData(0, 0, W, H), db = PW.ctx2d(cb).getImageData(0, 0, W, H);
    const xb = PW.ctx2d(cb), mark = xb.getImageData(0, 0, W, H);
    let diffPx = 0;
    for (let k = 0; k < da.data.length; k += 4) {
      const d = Math.abs(da.data[k] - db.data[k]) + Math.abs(da.data[k + 1] - db.data[k + 1]) + Math.abs(da.data[k + 2] - db.data[k + 2]);
      if (d > 60) { diffPx++; mark.data[k] = 230; mark.data[k + 1] = Math.round(db.data[k + 1] * 0.25); mark.data[k + 2] = Math.round(db.data[k + 2] * 0.25); }
    }
    xb.putImageData(mark, 0, 0);
    return [ca, cb, diffPx / (W * H)];
  }

  function mountCompare(root) {
    const K = PW.pdfKit;
    let files = [], result = null, filesEl, outEl, info, progress, resultEl, dlBtn, lastSample = 0, gen = 0;
    const st = { report: '' };
    const sh = PW.shell(root, {
      mode: 'file', multiple: true, accept: '.pdf,application/pdf', stage: false, icon: 'file-diff',
      title: 'Drop two versions of a PDF', hint: 'The old one first, then the new one. Everything stays on your device.',
      sample: { name: 'Two sample versions' },
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'Start over';
        const picker = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) s.load(Array.from(picker.files)); picker.value = ''; });
        filesEl = h('div', { class: 'pcm-files' });
        s.main.appendChild(h('div', { class: 'out-card' }, h('div', { class: 'pk-head' }, h('h3', null, 'Files'), h('div', { class: 'pk-tools' },
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { if (files.length === 2) { files.reverse(); run(); } } }, PW.icon('arrow-down-up', 15), 'Swap old and new'),
          h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('plus', 15), 'Add a PDF'), picker)), filesEl));
        outEl = h('div', { class: 'out-card' });
        s.main.appendChild(outEl);
        s.panelBody.appendChild(h('p', { class: 'panel-note' }, 'Text is compared word by word on each page. Open “Show changes on the page” to see what moved or changed in pictures and layout, marked in red.'));
        s.panelBody.appendChild(h('p', { class: 'panel-note' }, 'Scanned pages have no text, so for those only the picture view shows changes.'));
        info = h('div', { class: 'pk-result' }); progress = PW.ui.progress(); resultEl = h('div', { class: 'pk-result' });
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Download report'));
        dlBtn.addEventListener('click', () => api.download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, dlBtn, progress, resultEl));
        paint();
      },
      async onLoad(added) { await add(added); },
      onReset() { files.forEach((f) => { try { f.v.destroy(); } catch (e) { /* ignore */ } }); files = []; result = null; },
    });
    const baseLoad = sh.load;
    sh.load = async (list, sample) => {
      if (sample) {
        if (Date.now() - lastSample < 3000) return;
        lastSample = Date.now();
        try { list = await samples(K); } catch (e) { PW.toast(e.message, 'error'); return; }
      }
      return baseLoad(list, null);
    };

    async function add(list) {
      for (const f of list) {
        if (files.length >= 2) { PW.toast('Compare takes two PDFs. ' + (f.name || 'A file') + ' was left out.', 'info'); continue; }
        try { files.push(await readOne(K, f)); } catch (e) { PW.toast((f.name || 'File') + ': ' + (e.message || 'could not be opened.'), 'error'); }
      }
      if (!files.length && sh.ws) { sh.ws.reset.click(); return; }
      await run();
    }
    async function run() {
      result = files.length === 2 ? compare(files[0], files[1]) : null;
      st.report = result ? report(K, files[0], files[1], result) : '';
      paint();
    }
    function paint() {
      if (!filesEl) return;
      const my = ++gen;
      PW.clear(filesEl);
      ['Old', 'New'].forEach((tag, i) => {
        const f = files[i];
        filesEl.appendChild(h('div', { class: 'pcm-file' }, h('div', { class: 'pcm-tag' }, tag), f ? [h('b', null, f.name), h('span', null, K.plural(f.count, 'page') + ' · ' + PW.formatBytes(f.size))] : h('span', null, i ? 'Add the new version.' : 'Add the old version.')));
      });
      PW.clear(outEl);
      dlBtn.disabled = !result;
      info.textContent = result ? summaryLine(K, result) : 'Add two PDFs to compare.';
      if (!result) { outEl.appendChild(h('h3', null, 'Changes')); outEl.appendChild(h('p', { class: 'panel-note' }, 'Add two PDFs to see what changed.')); return; }
      outEl.appendChild(h('h3', null, 'Changes'));
      outEl.appendChild(h('p', { class: 'pcm-sum' }, summaryLine(K, result)));
      if (result.meta.length) {
        outEl.appendChild(h('table', { class: 'kv' }, h('tbody', null, result.meta.map((m) => h('tr', null, h('th', null, m.key), h('td', null, h('span', { class: 'pcm-text' }, h('del', null, m.a || '(empty)'), ' → ', h('ins', null, m.b || '(empty)'))))))));
      }
      const shown = result.changed.slice(0, 60);
      shown.forEach((p) => {
        const head = h('h4', null, 'Page ' + (p.i + 1));
        const box = h('div', { class: 'pcm-page' }, head);
        if (p.kind === 'added') { head.appendChild(h('span', { class: 'pcm-badge add' }, 'Added')); box.appendChild(h('div', { class: 'pcm-text' }, h('ins', null, words(files[1].texts[p.i]).slice(0, 80).join(' ') || '(no text)'))); }
        else if (p.kind === 'removed') { head.appendChild(h('span', { class: 'pcm-badge del' }, 'Removed')); box.appendChild(h('div', { class: 'pcm-text' }, h('del', null, words(files[0].texts[p.i]).slice(0, 80).join(' ') || '(no text)'))); }
        else {
          if (p.ins) head.appendChild(h('span', { class: 'pcm-badge add' }, '+' + p.ins));
          if (p.del) head.appendChild(h('span', { class: 'pcm-badge del' }, '−' + p.del));
          if (p.sized) head.appendChild(h('span', { class: 'pcm-badge' }, p.sizeA + ' → ' + p.sizeB));
          box.appendChild(renderOps(p.ops));
          const vis = h('div');
          const vb = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, PW.icon('eye', 15), 'Show changes on the page');
          vb.addEventListener('click', async () => {
            vb.disabled = true;
            try {
              const [ca, cb, share] = await visual(K, files[0], files[1], p.i);
              if (my !== gen) return;
              PW.clear(vis).appendChild(h('div', { class: 'pcm-visual' }, h('figure', null, ca, h('figcaption', null, 'Old')), h('figure', null, cb, h('figcaption', null, 'New, changes in red · ' + (share * 100).toFixed(1) + '% of the page'))));
              vb.remove();
            } catch (e) { vb.disabled = false; PW.toast(e.message || 'The page could not be drawn.', 'error'); }
          });
          box.appendChild(h('div', { style: { marginTop: '6px' } }, vb)); box.appendChild(vis);
        }
        outEl.appendChild(box);
      });
      if (result.changed.length > shown.length) outEl.appendChild(h('p', { class: 'panel-note' }, (result.changed.length - shown.length) + ' more changed pages are in the report.'));
      const sameCount = result.pages.filter((p) => p.kind === 'same').length;
      if (sameCount && !result.same) outEl.appendChild(h('p', { class: 'panel-note' }, K.plural(sameCount, 'page') + ' had no text changes. Use the report or the page view to double-check pictures.'));
    }
    function renderOps(ops) {
      const el = h('div', { class: 'pcm-text' });
      // show changes with a few words around them
      const keep = new Array(ops.length).fill(false);
      ops.forEach((o, i) => { if (o[0] !== '=') for (let k = Math.max(0, i - 6); k <= Math.min(ops.length - 1, i + 6); k++) keep[k] = true; });
      let gap = false, run = null;
      const flush = () => { if (run) { el.appendChild(h(run.op === '-' ? 'del' : run.op === '+' ? 'ins' : 'span', null, run.w.join(' '))); el.appendChild(document.createTextNode(' ')); run = null; } };
      ops.forEach((o, i) => {
        if (!keep[i]) { if (!gap) { flush(); el.appendChild(h('span', { class: 'gap' }, '… ')); gap = true; } return; }
        gap = false;
        if (!run || run.op !== o[0]) { flush(); run = { op: o[0], w: [] }; }
        run.w.push(o[1]);
      });
      flush();
      return el;
    }
    const api = {
      shell: sh, get result() { return result; }, get files() { return files; }, get report() { return st.report; },
      load: (list, sample) => sh.load(list, sample),
      visual: (i) => visual(K, files[0], files[1], i),
      async download() {
        if (!result) return null;
        const blob = new Blob([st.report], { type: 'text/plain;charset=utf-8' }), name = K.fileName(files[0].name.replace(/\.pdf$/i, ''), '-comparison', 'txt');
        PW.download(blob, name);
        PW.clear(resultEl).append('Saved ', h('b', null, name), ' · ' + PW.formatBytes(blob.size));
        return { blob, name };
      },
    };
    return api;
  }

  /** Two sample versions: the second has a changed page, a new title and one page fewer. */
  async function samples(K) {
    const a = await K.samplePdf(4, 'report-v1.pdf');
    const L = await K.lib(), d = await L.PDFDocument.load(await a.arrayBuffer());
    d.setTitle('Report, second draft');
    const font = await d.embedFont(L.StandardFonts.HelveticaBold);
    d.getPage(1).drawText('Updated: new figures added', { x: 60, y: 120, size: 18, font, color: L.rgb(0.8, 0.1, 0.1) });
    d.removePage(3);
    return [a, new File([await d.save()], 'report-v2.pdf', { type: 'application/pdf' })];
  }

  PW.define('pdf-compare', {
    testFiles: ['pages-10.pdf'], mountWait: 900,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountCompare(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    diff, compare,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const d = diff('the quick brown fox jumps'.split(' '), 'the slow brown fox leaps high'.split(' '));
      out.push({ name: 'word diff finds swaps and additions', ok: d.filter((x) => x[0] === '=').map((x) => x[1]).join(' ') === 'the brown fox' && d.filter((x) => x[0] === '+').map((x) => x[1]).join(' ') === 'slow leaps high', info: JSON.stringify(d) });

      const aFile = t.files['pages-10.pdf'];
      const bDoc = await L.PDFDocument.load(await aFile.arrayBuffer());
      bDoc.setTitle('Second version');
      const font = await bDoc.embedFont(L.StandardFonts.Helvetica);
      bDoc.getPage(2).drawText('Brand new sentence here', { x: 60, y: 300, size: 14, font });
      bDoc.removePage(9);
      const bFile = new File([await bDoc.save()], 'v2.pdf', { type: 'application/pdf' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([aFile, bFile]);
      const r = api.result;
      const p3 = r && r.pages[2], p10 = r && r.pages[9];
      const insWords = p3 && p3.ops.filter((o) => o[0] === '+').map((o) => o[1]).join(' ');
      out.push({ name: 'finds the added words on page 3 and the removed page 10, nothing else', ok: !!r && p3.kind === 'changed' && /Brand new sentence here/.test(insWords) && p3.del === 0 && p10.kind === 'removed' && r.changed.length === 2, info: r ? r.changed.map((p) => (p.i + 1) + ':' + p.kind).join(',') + ' ins=' + insWords : 'none' });
      out.push({ name: 'the title change is listed', ok: !!r && r.meta.some((m) => m.key === 'Title' && m.b === 'Second version'), info: r ? JSON.stringify(r.meta) : '' });
      const n0 = t.downloads.length; await api.download(); const dl = t.downloads.slice(n0);
      const txt = dl[0] ? await dl[0].blob.text() : '';
      out.push({ name: 'the report names the changes', ok: /Page 3: 0 words removed, 4 words added/.test(txt) && /Page 10: only in the old file/.test(txt) && /Title: ".*" -> "Second version"/.test(txt) && /\.txt$/.test(dl[0].name), info: txt.split('\n').slice(6, 10).join(' | ') });
      const same = compare({ count: 1, texts: ['a b c'], sizes: ['1'], meta: { Title: 'x' } }, { count: 1, texts: ['a  b\nc'], sizes: ['1'], meta: { Title: 'x' } });
      out.push({ name: 'spacing and line breaks alone are not changes', ok: same.same, info: JSON.stringify(same.changed) });
      host.remove();
      return out;
    },
  });
})(window.PW);
