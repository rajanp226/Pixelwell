/* Markdown to PDF: turns Markdown (typed, pasted or from a .md file) into a clean PDF with real text:
 * headings, paragraphs, bold and italic, inline code and code blocks, bullet and numbered lists (nested),
 * quotes, rules, simple tables and clickable links. Pictures are shown as their description.
 * Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const FACES = {
    sans: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'],
    serif: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'],
  };
  const SAMPLE = '# Trip plan\n\nA short **Markdown** example with *italic* text, `inline code` and a [link](https://example.com/).\n\n## Packing list\n\n- Passport\n- Charger\n  - Phone\n  - Laptop\n- Snacks\n\n## Days\n\n1. Arrive and check in\n2. Walk the old town\n3. Fly home\n\n> Remember to book the airport train.\n\n| Day | City | Night |\n| --- | --- | --- |\n| 1 | Lisbon | Hotel |\n| 2 | Sintra | Hotel |\n\n```\nflight TP 1234 at 08:15\n```\n\n---\n\nHave a good trip!';

  PW.addStyle('markdown-to-pdf', `
    .mp-area { width: 100%; min-height: 340px; resize: vertical; font-family: var(--mono); font-size: 13px; line-height: 1.5; }
    .mp-bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 10px; font-size: 12.5px; color: var(--muted); }
    .mp-nav { display: flex; gap: 6px; align-items: center; justify-content: center; margin-top: 8px; font-size: 13px; }
  `);

  /* ---------------- Markdown reading ---------------- */

  /** Inline Markdown -> runs [{ text, b, i, code, href }] */
  function inline(src, st) {
    st = st || {};
    const out = [], push = (text, extra) => { if (text) out.push(Object.assign({ text, b: !!st.b, i: !!st.i, code: false, href: st.href || null }, extra || {})); };
    let s = String(src), buf = '';
    const flush = () => { push(buf); buf = ''; };
    while (s.length) {
      let m;
      if (s[0] === '\\' && s.length > 1 && /[\\`*_\[\]()#+\-.!|>~]/.test(s[1])) { buf += s[1]; s = s.slice(2); continue; }
      if ((m = s.match(/^(`+)([\s\S]*?[^`])\1(?!`)/))) { flush(); push(m[2].trim() || m[2], { code: true }); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^!\[([^\]]*)\]\(([^)\s]*)(?:\s+"[^"]*")?\)/))) { flush(); push('[' + (m[1] || 'picture') + ']', { i: true }); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/))) { flush(); out.push(...inline(m[1], Object.assign({}, st, { href: m[2] }))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^<(https?:\/\/[^>\s]+)>/))) { flush(); push(m[1], { href: m[1] }); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/))) { flush(); out.push(...inline(m[2], Object.assign({}, st, { b: true, i: true }))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1(?![*_])/))) { flush(); out.push(...inline(m[2], Object.assign({}, st, { b: true }))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1(?![\w*])/)) && !(m[1] === '_' && /\w$/.test(buf))) { flush(); out.push(...inline(m[2], Object.assign({}, st, { i: true }))); s = s.slice(m[0].length); continue; }
      if ((m = s.match(/^~~(?=\S)([\s\S]*?\S)~~/))) { flush(); out.push(...inline(m[1], st)); s = s.slice(m[0].length); continue; }
      buf += s[0]; s = s.slice(1);
    }
    flush();
    return out;
  }

  /** Markdown text -> blocks [{ type, ... }] */
  function parse(md) {
    const lines = String(md || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), blocks = [];
    let i = 0;
    const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^\s*(```|~~~)(.*)$/))) {
        const fence = m[1], body = []; i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
        i++; blocks.push({ type: 'code', text: body.join('\n') }); continue;
      }
      if ((m = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) { blocks.push({ type: 'heading', level: m[1].length, runs: inline(m[2]) }); i++; continue; }
      if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push({ type: 'rule' }); i++; continue; }
      if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(line), rows = []; i += 2;
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        blocks.push({ type: 'table', head: head.map((c) => inline(c)), rows: rows.map((r) => head.map((_, k) => inline(r[k] || ''))) }); continue;
      }
      if (/^\s*>/.test(line)) {
        const body = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
        blocks.push({ type: 'quote', blocks: parse(body.join('\n')) }); continue;
      }
      if (/^ {4,}\S/.test(line) && (!blocks.length || blocks[blocks.length - 1].type !== 'para')) {
        const body = [];
        while (i < lines.length && (/^ {4}/.test(lines[i]) || !lines[i].trim())) body.push(lines[i++].slice(4));
        while (body.length && !body[body.length - 1].trim()) body.pop();
        blocks.push({ type: 'code', text: body.join('\n') }); continue;
      }
      if ((m = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/))) {
        const items = [];
        while (i < lines.length) {
          const l = lines[i], mm = l.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
          if (mm) {
            const level = Math.min(5, Math.floor(mm[1].length / 2)), ordered = /\d/.test(mm[2]);
            let text = mm[3], task = null;
            const tm = text.match(/^\[([ xX])\]\s+(.*)$/); if (tm) { task = tm[1] !== ' '; text = tm[2]; }
            items.push({ level, ordered, num: ordered ? parseInt(mm[2], 10) : 0, task, text });
            i++;
          } else if (l.trim() && /^\s{2,}\S/.test(l) && items.length) { items[items.length - 1].text += ' ' + l.trim(); i++; }
          else break;
        }
        // number each ordered run by its own start
        const counters = [];
        items.forEach((it) => { counters.length = it.level + 1; if (it.ordered) { counters[it.level] = counters[it.level] == null ? it.num : counters[it.level] + 1; it.label = counters[it.level] + '.'; } else { counters[it.level] = null; it.label = it.task == null ? '•' : (it.task ? '[x]' : '[ ]'); } it.runs = inline(it.text); });
        blocks.push({ type: 'list', items }); continue;
      }
      const body = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(```|~~~|#{1,6}\s|>|([-*+]|\d{1,9}[.)])\s)/.test(lines[i]) && !/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(lines[i])) {
        // two spaces at the end of a line keep the line break
        body.push(lines[i].replace(/\s+$/, '') + (/ {2,}$/.test(lines[i]) ? '\n' : ''));
        i++;
      }
      const text = body.join(' ').replace(/\n /g, '\n');
      blocks.push({ type: 'para', runs: inline(text) });
    }
    return blocks;
  }

  /* ---------------- Layout ---------------- */

  async function build(K, md, o) {
    const L = await K.lib(), doc = await L.PDFDocument.create();
    const face = FACES[o.face] || FACES.sans;
    const F = { r: await doc.embedFont(L.StandardFonts[face[0]]), b: await doc.embedFont(L.StandardFonts[face[1]]), i: await doc.embedFont(L.StandardFonts[face[2]]), bi: await doc.embedFont(L.StandardFonts[face[3]]), code: await doc.embedFont(L.StandardFonts.Courier), codeB: await doc.embedFont(L.StandardFonts.CourierBold) };
    let [pw, ph] = (K.PAPER[o.size] || K.PAPER.a4).map((v) => v * K.MM);
    if (o.orient === 'landscape') [pw, ph] = [ph, pw];
    const M = Math.max(5, +o.margin || 20) * K.MM, base = Math.max(7, Math.min(20, +o.fontSize || 11)), LH = 1.4;
    const ink = L.rgb(0.1, 0.1, 0.1), soft = L.rgb(0.4, 0.4, 0.4), linkC = L.rgb(0.1, 0.3, 0.7), rule = L.rgb(0.8, 0.8, 0.8), codeBg = L.rgb(0.95, 0.95, 0.94);
    const bottom = M + (o.numbers ? base * 1.8 : 0);
    let page, y, firstTitle = null;
    const newPage = () => { page = doc.addPage([pw, ph]); y = ph - M; };
    newPage();
    const ensure = (need) => { if (y - need < bottom) newPage(); };
    const fontOf = (r, bold) => (r.code ? (r.b || bold ? F.codeB : F.code) : (r.b || bold) ? (r.i ? F.bi : F.b) : (r.i ? F.i : F.r));
    const safe = (font, t) => K.safeText(font, t);

    /** Break runs into lines that fit width. Returns [[{ text, font, size, href, code, w }]] */
    function lineUp(runs, size, width, bold) {
      const lines = [[]]; let lw = 0;
      const tokens = [];
      for (const r of runs) {
        const font = fontOf(r, bold), sz = r.code ? size * 0.92 : size;
        for (const part of r.text.split(/(\n| +)/)) {
          if (!part) continue;
          tokens.push(part === '\n' ? { br: true } : { text: safe(font, part), font, size: sz, href: r.href, code: r.code, space: /^ +$/.test(part) });
        }
      }
      for (const tk of tokens) {
        if (tk.br) { lines.push([]); lw = 0; continue; }
        let w = tk.font.widthOfTextAtSize(tk.text, tk.size);
        const cur = lines[lines.length - 1];
        if (tk.space) { if (cur.length) { tk.text = ' '; w = tk.font.widthOfTextAtSize(' ', tk.size); cur.push(Object.assign(tk, { w })); lw += w; } continue; }
        if (lw + w > width && cur.length) {
          while (cur.length && cur[cur.length - 1].space) lw -= cur.pop().w;
          lines.push([]); lw = 0;
        }
        // a word wider than the line is broken into pieces
        let t = tk.text;
        while (tk.font.widthOfTextAtSize(t, tk.size) > width) {
          let n = t.length - 1; while (n > 1 && tk.font.widthOfTextAtSize(t.slice(0, n), tk.size) > width - lw) n--;
          lines[lines.length - 1].push(Object.assign({}, tk, { text: t.slice(0, n), w: tk.font.widthOfTextAtSize(t.slice(0, n), tk.size) }));
          lines.push([]); lw = 0; t = t.slice(n);
        }
        const seg = Object.assign({}, tk, { text: t, w: tk.font.widthOfTextAtSize(t, tk.size) });
        lines[lines.length - 1].push(seg); lw += seg.w;
      }
      return lines.map((l) => { while (l.length && l[l.length - 1].space) l.pop(); return l; });
    }

    function drawLine(segs, x, size, color) {
      for (const s of segs) {
        if (s.code && !s.space) page.drawRectangle({ x: x - 1, y: y - size * 0.25, width: s.w + 2, height: size * 1.05, color: codeBg });
        page.drawText(s.text, { x, y, size: s.size, font: s.font, color: s.href ? linkC : color });
        if (s.href && !s.space && /^(https?:|mailto:)/i.test(s.href)) {
          page.drawLine({ start: { x, y: y - 1.2 }, end: { x: x + s.w, y: y - 1.2 }, thickness: 0.5, color: linkC });
          const annot = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y - size * 0.25, x + s.w, y + size * 0.85], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: L.PDFString.of(s.href) } }));
          const annots = page.node.Annots(); if (annots) annots.push(annot); else page.node.set(L.PDFName.of('Annots'), doc.context.obj([annot]));
        }
        x += s.w;
      }
    }

    /** Flow runs as a paragraph at x with width; returns nothing, moves y. */
    function flow(runs, x, width, size, opts) {
      opts = opts || {};
      const lines = lineUp(runs, size, width, opts.bold), lh = size * (opts.lh || LH);
      lines.forEach((segs, k) => {
        ensure(lh);
        y -= lh * (k === 0 ? 0.8 : 1);
        if (k === 0 && opts.label) {
          const lf = opts.labelFont || F.r, lt = safe(lf, opts.label), lw = lf.widthOfTextAtSize(lt, size);
          page.drawText(lt, { x: x - lw - size * 0.5, y, size, font: lf, color: ink });
        }
        if (opts.bar) page.drawRectangle({ x: opts.bar, y: y - lh * 0.3, width: 2, height: lh, color: rule });
        drawLine(segs, x, size, opts.color || ink);
      });
      y -= lh * 0.2;
    }

    function blocksAt(blocks, x, width, depth) {
      for (const b of blocks) {
        if (b.type === 'heading') {
          const sz = base * [0, 2, 1.6, 1.3, 1.12, 1, 0.95][b.level];
          if (!firstTitle && b.level === 1) firstTitle = b.runs.map((r) => r.text).join('');
          y -= sz * (b.level <= 2 ? 0.9 : 0.6);
          ensure(sz * 2.4);
          flow(b.runs, x, width, sz, { bold: true, lh: 1.2 });
          if (b.level <= 2) { page.drawLine({ start: { x, y: y - 1 }, end: { x: x + width, y: y - 1 }, thickness: b.level === 1 ? 0.9 : 0.5, color: rule }); y -= sz * 0.25; }
          y -= sz * 0.2;
        } else if (b.type === 'para') {
          flow(b.runs, x, width, base); y -= base * 0.45;
        } else if (b.type === 'list') {
          for (const it of b.items) {
            const ind = x + base * 1.6 * (it.level + 1);
            flow(it.runs, ind, width - (ind - x), base, { label: it.label, lh: LH });
          }
          y -= base * 0.45;
        } else if (b.type === 'quote') {
          const start = y;
          const bx = x + base * 0.2;
          y -= base * 0.2;
          blocksAt(b.blocks.map((q) => (q.runs ? Object.assign({}, q, { runs: q.runs.map((r) => Object.assign({}, r, { i: true })) }) : q)), x + base * 1.2, width - base * 1.2, depth + 1);
          // a grey bar along the quote on the page where it ends (quotes split over pages get a bar per page part)
          const top = Math.min(start, ph - M), bar = Math.max(y + base * 0.2, bottom);
          if (top > bar) page.drawRectangle({ x: bx, y: bar, width: 2.2, height: top - bar, color: rule });
        } else if (b.type === 'code') {
          const sz = base * 0.88, lh = sz * 1.35, cw = width - base;
          const lines = [];
          for (const raw of b.text.split('\n')) {
            let t = safe(F.code, raw || ' ');
            while (F.code.widthOfTextAtSize(t, sz) > cw) { let n = Math.floor(cw / F.code.widthOfTextAtSize('M', sz)); lines.push(t.slice(0, n)); t = t.slice(n); }
            lines.push(t);
          }
          y -= base * 0.3;
          for (const t of lines) {
            ensure(lh);
            y -= lh;
            page.drawRectangle({ x, y: y - lh * 0.3, width, height: lh, color: codeBg });
            page.drawText(t, { x: x + base * 0.5, y, size: sz, font: F.code, color: ink });
          }
          y -= base * 0.8;
        } else if (b.type === 'rule') {
          ensure(base); y -= base * 0.6;
          page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.8, color: rule });
          y -= base * 0.6;
        } else if (b.type === 'table') {
          const n = Math.max(1, b.head.length), cw = width / n, pad = base * 0.35, sz = base * 0.92, lh = sz * 1.3;
          const rowOut = (cellsRuns, bold) => {
            const wrapped = cellsRuns.map((r) => lineUp(r, sz, cw - 2 * pad, bold));
            const hgt = Math.max(1, ...wrapped.map((w) => w.length)) * lh + 2 * pad;
            ensure(hgt);
            const top = y;
            if (bold) page.drawRectangle({ x, y: top - hgt, width, height: hgt, color: codeBg });
            wrapped.forEach((w, k) => {
              let yy = top - pad - lh * 0.8;
              w.forEach((segs) => { const keep = y; y = yy; drawLine(segs, x + k * cw + pad, sz, ink); y = keep; yy -= lh; });
            });
            for (let k = 0; k <= n; k++) page.drawLine({ start: { x: x + k * cw, y: top }, end: { x: x + k * cw, y: top - hgt }, thickness: 0.5, color: rule });
            page.drawLine({ start: { x, y: top }, end: { x: x + width, y: top }, thickness: 0.5, color: rule });
            page.drawLine({ start: { x, y: top - hgt }, end: { x: x + width, y: top - hgt }, thickness: 0.5, color: rule });
            y = top - hgt;
          };
          y -= base * 0.3;
          rowOut(b.head, true);
          b.rows.forEach((r) => rowOut(r, false));
          y -= base * 0.8;
        }
      }
    }

    blocksAt(parse(md), M, pw - 2 * M, 0);
    if (o.numbers) {
      const pages = doc.getPages(), ns = Math.max(7, base * 0.8);
      pages.forEach((p, i) => { const s = (i + 1) + ' / ' + pages.length, w = F.r.widthOfTextAtSize(s, ns); p.drawText(s, { x: (pw - w) / 2, y: M * 0.6, size: ns, font: F.r, color: soft }); });
    }
    const title = String(o.title || firstTitle || '').trim();
    if (title) doc.setTitle(K.safeText(F.r, title));
    doc.setCreator('Pocketnimbus');
    return doc;
  }

  /* ---------------- Tool ---------------- */

  const DEFAULTS = { size: 'a4', orient: 'portrait', face: 'sans', fontSize: 11, margin: 20, numbers: true, title: '', filename: 'document' };

  function mountMd(root) {
    const K = PW.pdfKit;
    const o = Object.assign({}, DEFAULTS, PW.store.get('opts:markdown-to-pdf', {}));
    const save = PW.debounce(() => PW.store.set('opts:markdown-to-pdf', o), 300);
    let sh = null, area, stats, info, progress, result, dlBtn, navEl, pageNo = 1, pageCount = 0, busy = false, gen = 0;
    const fileName = () => K.fileName(String(o.filename || '').trim().replace(/\.pdf$/i, '') || 'document');

    function paint() {
      if (!area) return;
      const t = area.value;
      stats.textContent = t ? (t.match(/\S+/g) || []).length.toLocaleString() + ' words' : 'No text yet.';
      info.textContent = t.trim() ? (pageCount ? K.plural(pageCount, 'page') + ' in ' + fileName() + '.' : '') : 'Type or paste some Markdown first.';
      dlBtn.disabled = busy || !t.trim();
    }
    const redraw = PW.debounce(async () => {
      if (!sh || !sh.stage || !root.isConnected) return;
      const my = ++gen;
      if (!area.value.trim()) { pageCount = 0; PW.clear(navEl); paint(); return; }
      try {
        const d = await build(K, area.value, o);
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
        if (/\u0000/.test(t.slice(0, 2000))) { PW.toast((f.name || 'This file') + ' does not look like a text file.', 'error'); return; }
        area.value = t;
        if (!String(o.filename || '').trim() || o.filename === DEFAULTS.filename) o.filename = String(f.name || 'document').replace(/\.[^.]+$/, '');
        PW.store.set('text:markdown-to-pdf', t.slice(0, 200000));
        paint(); redraw();
      },
      async download() {
        if (busy || !area.value.trim()) return null;
        busy = true; dlBtn.disabled = true; result.textContent = '';
        try {
          progress.set(0.3, 'Laying out pages');
          const d = await build(K, area.value, o), blob = await K.save(d), name = fileName();
          PW.download(blob, name); progress.done();
          PW.clear(result).append('Saved ', h('b', null, name), ' · ' + K.plural(d.getPageCount(), 'page') + ' · ' + PW.formatBytes(blob.size));
          return { blob, name };
        } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
      },
    };

    sh = PW.shell(root, {
      mode: 'file', start: true, stage: true, accept: '.md,.markdown,.txt,text/markdown,text/plain',
      onReady(s) {
        const picker = h('input', { type: 'file', accept: '.md,.markdown,.txt,text/markdown,text/plain', hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) api.load(Array.from(picker.files)); picker.value = ''; });
        area = h('textarea', { class: 'input mp-area', placeholder: '# Title\n\nType or paste Markdown here, or open a .md file.', spellcheck: false, 'aria-label': 'Markdown' });
        area.value = PW.store.get('text:markdown-to-pdf', '');
        const keep = PW.debounce(() => PW.store.set('text:markdown-to-pdf', area.value.slice(0, 200000)), 500);
        area.addEventListener('input', () => { keep(); paint(); redraw(); });
        stats = h('span');
        s.main.appendChild(h('div', { class: 'out-card' },
          h('div', { class: 'pk-head' }, h('h3', null, 'Markdown'), h('div', { class: 'pk-tools' },
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => api.setText(SAMPLE) }, 'Sample'),
            h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('file-text', 15), 'Open a .md file'), picker)),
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
          { type: 'note', text: 'Supports headings, bold, italic, code, lists, quotes, rules, tables and links. Pictures show as their description. Letters outside Western European languages show as a question mark.' },
          { type: 'section', label: 'Document' },
          { type: 'text', key: 'title', label: 'PDF title', placeholder: 'The first heading', maxlength: 200 },
          { type: 'text', key: 'filename', label: 'File name', placeholder: 'document', maxlength: 120 },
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

  PW.define('markdown-to-pdf', {
    mountWait: 800,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountMd(root));
      return { load: async (f) => (await ready).load(f), ready };
    },
    inline, parse, build,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const runs = inline('Plain **bold *both*** `code` [link](https://example.com/) \\*not\\*');
      const flags = runs.map((r) => (r.b ? 'B' : '') + (r.i ? 'I' : '') + (r.code ? 'C' : '') + (r.href ? 'L' : '') + ':' + r.text).join('|');
      out.push({ name: 'inline: bold, nested italic, code, link, escapes', ok: runs.some((r) => r.b && r.i && r.text === 'both') && runs.some((r) => r.code && r.text === 'code') && runs.some((r) => r.href === 'https://example.com/' && r.text === 'link') && runs.some((r) => /\*not\*/.test(r.text)), info: flags });

      const bl = parse(SAMPLE), types = bl.map((b) => b.type).join(',');
      const list = bl.find((b) => b.type === 'list'), ol = bl.filter((b) => b.type === 'list')[1], tb = bl.find((b) => b.type === 'table');
      out.push({ name: 'blocks: headings, lists (nested and numbered), quote, table, code, rule', ok: types === 'heading,para,heading,list,heading,list,quote,table,code,rule,para' && list.items.map((i) => i.level).join() === '0,0,1,1,0' && ol.items.map((i) => i.label).join() === '1.,2.,3.' && tb.rows.length === 2 && tb.head.length === 3, info: types });

      const d = await build(K, SAMPLE, Object.assign({}, DEFAULTS, { numbers: false }));
      const r = await K.inspect(await K.save(d));
      const all = r.texts.join(' ');
      let links = 0; d.getPages().forEach((p) => { const a = p.node.Annots(); if (a) links += a.size(); });
      out.push({ name: 'PDF has the text in order, a bullet, the table cells, the link and the title', ok: /Trip plan/.test(all) && all.indexOf('Packing list') < all.indexOf('Arrive and check in') && /•/.test(all) && /Lisbon/.test(all) && /flight TP 1234/.test(all) && links === 1 && r.doc.getTitle() === 'Trip plan', info: r.count + ' pages, links ' + links + ', title ' + r.doc.getTitle() });

      const long = Array.from({ length: 60 }, (_, i) => '## Part ' + (i + 1) + '\n\nSome text for part ' + (i + 1) + '.').join('\n\n');
      const d2 = await build(K, long, Object.assign({}, DEFAULTS, { numbers: false, size: 'a5' }));
      const r2 = await K.inspect(await K.save(d2));
      out.push({ name: 'long text flows over several pages and keeps everything', ok: r2.count >= 4 && /Part 1\b/.test(r2.texts[0]) && /Part 60/.test(r2.texts[r2.count - 1]) && r2.texts.join(' ').split('Some text for part').length === 61, info: r2.count + ' pages' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([new File(['# Notes\n\n- one\n- two'], 'notes.md', { type: 'text/markdown' })]);
      Object.assign(api.opts, { numbers: false });
      const n0 = t.downloads.length, res = await api.download(), dl = t.downloads.slice(n0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: a .md file becomes notes.pdf', ok: !!res && !!ru && /Notes/.test(ru.texts[0]) && /two/.test(ru.texts[0]) && dl[0].name === 'notes.pdf', info: ru ? ru.texts[0] : 'none' });
      api.opts.filename = DEFAULTS.filename;
      host.remove();
      return out;
    },
  });
})(window.PW);
