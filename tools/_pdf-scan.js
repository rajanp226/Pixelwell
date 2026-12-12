/* Shared PDF reading for the inspector tools (PDF Version, PDF Fonts, PDF Structure, PDF Colour Space,
 * PDF Size Analyzer): one walk over the file that collects pages, fonts, pictures, colour use, object counts
 * and how many bytes each kind of content takes, plus a small page layout that shows the findings as
 * cards and tables with a download. Nothing in the PDF is changed. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const STD14 = ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique', 'Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique',
    'Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic', 'Symbol', 'ZapfDingbats'];
  const nm = (v) => (v == null ? '' : String(v).replace(/^\//, ''));

  PW.addStyle('pdf-scan', `
    .psc-cards { display: grid; gap: 14px; }
    .psc-verdict { display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; border-radius: 16px; background: var(--pine-soft); color: var(--pine-ink); font-weight: 600; }
    .psc-verdict.warn { background: var(--ochre-soft); color: var(--ochre-ink); }
    .psc-verdict.bad { background: var(--persimmon-soft); color: var(--persimmon-ink); }
    .psc-verdict small { display: block; font-weight: 400; color: var(--ink-2); margin-top: 2px; }
    .psc-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .psc-table th, .psc-table td { text-align: left; padding: 7px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
    .psc-table th { font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--faint); font-weight: 600; }
    .psc-table td.num { font-family: var(--mono); font-size: 12.5px; white-space: nowrap; }
    .psc-wrap { overflow-x: auto; }
    .psc-bar { display: flex; height: 14px; border-radius: 99px; overflow: hidden; background: var(--line); margin: 6px 0 10px; }
    .psc-bar span { display: block; height: 100%; }
    .psc-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13px; color: var(--ink-2); }
    .psc-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  `);

  const size = (n) => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';

  /** Read everything once. Returns a plain object; see the fields below. */
  async function scan(K, bytes) {
    const L = await K.lib(), doc = await K.load(bytes), ctx = doc.context, N = (s) => L.PDFName.of(s), cat = doc.catalog;
    const latin = (u8) => new TextDecoder('latin1').decode(u8);
    const head = latin(bytes.slice(0, 1024));
    const tail = latin(bytes.slice(Math.max(0, bytes.length - 2048)));
    const out = {
      L, doc, bytes, fileSize: bytes.length,
      header: (head.match(/%PDF-(\d\.\d)/) || [])[1] || '',
      catalogVersion: nm(cat.get(N('Version'))),
      linearized: /\/Linearized\s/.test(head),
      xrefStream: /\/Type\s*\/XRef\b/.test(latin(bytes)) , xrefTable: /(^|\s)xref\s/.test(tail) || /startxref/.test(tail) && /\nxref/.test(latin(bytes)),
      encrypted: !!doc.isEncrypted, updates: (latin(bytes).match(/%%EOF/g) || []).length,
      pages: [], fonts: new Map(), images: new Map(), objects: { total: 0, streams: 0, dicts: 0, arrays: 0, other: 0 },
      kinds: {}, bytesBy: { images: 0, fonts: 0, content: 0, metadata: 0, attachments: 0, other: 0 },
      colour: { rgb: 0, cmyk: 0, gray: 0, spot: 0, icc: 0, lab: 0 }, colourPages: { rgb: new Set(), cmyk: new Set(), gray: new Set(), spot: new Set() },
      outputIntent: '', transparency: false, xmp: '', annots: {}, fields: 0, outline: 0, labels: false, tagged: false, pdfa: '', pdfx: '',
    };
    const get = (fn) => { try { return doc[fn](); } catch (e) { return undefined; } };
    out.info = { title: get('getTitle') || '', author: get('getAuthor') || '', creator: get('getCreator') || '', producer: get('getProducer') || '',
      created: get('getCreationDate'), modified: get('getModificationDate') };
    try { out.fields = doc.getForm().getFields().length; } catch (e) { /* none */ }
    try { const mi = cat.lookupMaybe(N('MarkInfo'), L.PDFDict); out.tagged = !!(mi && String(mi.get(N('Marked'))) === 'true'); } catch (e) { /* ignore */ }
    out.labels = !!cat.get(N('PageLabels'));
    try {
      const md = cat.lookup(N('Metadata'));
      if (md && md.dict) { out.xmp = latin(md instanceof L.PDFRawStream ? (md.dict.get(N('Filter')) ? L.decodePDFRawStream(md).decode() : md.contents) : md.getContents()); }
    } catch (e) { /* ignore */ }
    const part = out.xmp.match(/pdfaid:part(?:>|=["'])\s*(\d)/), conf = out.xmp.match(/pdfaid:conformance(?:>|=["'])\s*([ABUabu])/);
    if (part) out.pdfa = 'PDF/A-' + part[1] + (conf ? conf[1].toLowerCase() : '');
    try { const infoRef = ctx.trailerInfo.Info, idict = infoRef && ctx.lookup(infoRef); const x = idict && idict.get && idict.get(N('GTS_PDFXVersion')); if (x) out.pdfx = x.decodeText ? x.decodeText() : String(x); } catch (e) { /* ignore */ }
    try {
      const oi = cat.lookupMaybe(N('OutputIntents'), L.PDFArray), first = oi && oi.lookupMaybe(0, L.PDFDict);
      if (first) { const id = first.lookupMaybe(N('OutputConditionIdentifier'), L.PDFString, L.PDFHexString); out.outputIntent = id ? id.decodeText() : nm(first.get(N('S'))); }
    } catch (e) { /* ignore */ }
    try {
      const ol = cat.lookupMaybe(N('Outlines'), L.PDFDict); let n = 0;
      const walk = (node, d) => { let it = node && node.lookupMaybe(N('First'), L.PDFDict), g = 0; while (it && g++ < 5000 && d < 20) { n++; walk(it, d + 1); it = it.lookupMaybe(N('Next'), L.PDFDict); } };
      walk(ol, 0); out.outline = n;
    } catch (e) { /* ignore */ }

    // every object: counts, kinds and stream bytes
    const fontFiles = new Set(), contentRefs = new Set();
    const pagesList = doc.getPages();
    pagesList.forEach((p) => { const c = p.node.get(N('Contents')); if (c instanceof L.PDFRef) contentRefs.add(String(c)); else if (c instanceof L.PDFArray) c.asArray().forEach((r) => contentRefs.add(String(r))); });
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      out.objects.total++;
      const dict = obj instanceof L.PDFDict ? obj : obj && obj.dict;
      if (obj && obj.dict) out.objects.streams++; else if (obj instanceof L.PDFDict) out.objects.dicts++; else if (obj instanceof L.PDFArray) out.objects.arrays++; else out.objects.other++;
      if (dict) {
        const t = nm(dict.get(N('Type'))), st = nm(dict.get(N('Subtype')));
        const kind = t ? (t + (st && t !== 'Page' ? ' · ' + st : '')) : st ? st : '';
        if (kind) out.kinds[kind] = (out.kinds[kind] || 0) + 1;
        for (const k of ['FontFile', 'FontFile2', 'FontFile3']) { const r = dict.get(N(k)); if (r) fontFiles.add(String(r)); }
        if (st === 'Transparency' || dict.get(N('SMask')) instanceof L.PDFRef) out.transparency = true;
        if (t === 'Annot' || dict.get(N('Rect')) && st && t !== 'XObject') out.annots[st || 'Other'] = (out.annots[st || 'Other'] || 0) + (t === 'Annot' || st ? 1 : 0);
      }
    }
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (!obj || !obj.dict) continue;
      const len = obj.contents ? obj.contents.length : (obj.getContentsSize ? obj.getContentsSize() : 0);
      const key = String(ref), t = nm(obj.dict.get(N('Type'))), st = nm(obj.dict.get(N('Subtype')));
      if (st === 'Image') out.bytesBy.images += len;
      else if (fontFiles.has(key)) out.bytesBy.fonts += len;
      else if (contentRefs.has(key) || st === 'Form') out.bytesBy.content += len;
      else if (t === 'Metadata') out.bytesBy.metadata += len;
      else if (t === 'EmbeddedFile') out.bytesBy.attachments += len;
      else out.bytesBy.other += len;
    }

    // pages: fonts, pictures and colour operators used on each
    const sizeOf = (s) => (s && (s.contents ? s.contents.length : s.getContentsSize ? s.getContentsSize() : 0)) || 0;
    const decode = (s) => { try { return latin(s instanceof L.PDFRawStream ? L.decodePDFRawStream(s).decode() : s.getContents()); } catch (e) { return ''; } };
    const csKind = (cs) => {
      let v = cs instanceof L.PDFRef ? ctx.lookup(cs) : cs;
      const n = v instanceof L.PDFArray ? nm(v.get(0)) : nm(v);
      if (n === 'DeviceRGB' || n === 'CalRGB' || n === 'RGB') return 'rgb';
      if (n === 'DeviceCMYK' || n === 'CMYK') return 'cmyk';
      if (n === 'DeviceGray' || n === 'CalGray' || n === 'G') return 'gray';
      if (n === 'Separation' || n === 'DeviceN') return 'spot';
      if (n === 'Lab') return 'lab';
      if (n === 'Indexed' && v instanceof L.PDFArray) return csKind(v.get(1));
      if (n === 'ICCBased' && v instanceof L.PDFArray) { const s = ctx.lookup(v.get(1)); const k = s && s.dict ? +String(s.dict.get(N('N')) || 3) : 3; return k === 4 ? 'cmyk' : k === 1 ? 'gray' : 'rgb'; }
      return '';
    };
    const seenX = new Set();
    pagesList.forEach((page, i) => {
      const f = K.frame(page), pg = { n: i + 1, w: f.vw, h: f.vh, rot: f.rot, content: 0, fonts: new Set(), images: new Set(), colour: new Set() };
      const mark = (kind) => { if (!kind) return; pg.colour.add(kind); if (out.colourPages[kind]) out.colourPages[kind].add(i + 1); out.colour[kind] = (out.colour[kind] || 0) + 1; };
      const ops = (text, res) => {
        if (/(^|[\s\]])-?[\d.]+\s+-?[\d.]+\s+-?[\d.]+\s+(rg|RG)(?=[\s\/]|$)/m.test(text)) mark('rgb');
        if (/(^|[\s\]])-?[\d.]+\s+-?[\d.]+\s+-?[\d.]+\s+-?[\d.]+\s+(k|K)(?=[\s\/]|$)/m.test(text)) mark('cmyk');
        if (/(^|[\s\]])-?[\d.]+\s+(g|G)(?=[\s\/]|$)/m.test(text)) mark('gray');
        const csd = res && res.lookupMaybe(N('ColorSpace'), L.PDFDict);
        for (const m of text.matchAll(/\/([^\s\/\[\]()<>]+)\s+(cs|CS)(?=\s|$)/g)) {
          const name = m[1]; let kind = csKind(N(name));
          if (!kind && csd) { const v = csd.get(N(name)); if (v) kind = csKind(v); }
          mark(kind);
        }
      };
      const scanRes = (res, depth) => {
        if (!res || depth > 6) return;
        const fd = res.lookupMaybe(N('Font'), L.PDFDict);
        if (fd) for (const [, ref] of fd.entries()) {
          const key = String(ref), fo = ctx.lookup(ref);
          if (!(fo instanceof L.PDFDict)) continue;
          if (!out.fonts.has(key)) {
            const base = nm(fo.get(N('BaseFont'))) || '(no name)', sub = nm(fo.get(N('Subtype')));
            let desc = fo.lookupMaybe(N('FontDescriptor'), L.PDFDict), cid = '';
            if (sub === 'Type0') { const df = fo.lookupMaybe(N('DescendantFonts'), L.PDFArray), d0 = df && df.lookupMaybe(0, L.PDFDict); if (d0) { desc = d0.lookupMaybe(N('FontDescriptor'), L.PDFDict); cid = nm(d0.get(N('Subtype'))); } }
            const ffKey = desc && (desc.get(N('FontFile')) || desc.get(N('FontFile2')) || desc.get(N('FontFile3')));
            const ff = ffKey && ctx.lookup(ffKey);
            const clean = base.replace(/^[A-Z]{6}\+/, '');
            out.fonts.set(key, { name: clean, type: sub + (cid ? ' (' + cid + ')' : ''), embedded: !!ffKey || sub === 'Type3', subset: /^[A-Z]{6}\+/.test(base), standard: STD14.includes(clean),
              encoding: nm(fo.get(N('Encoding'))) || (fo.get(N('Encoding')) ? 'custom' : ''), bytes: sizeOf(ff), pages: new Set() });
          }
          out.fonts.get(key).pages.add(i + 1); pg.fonts.add(key);
        }
        const xd = res.lookupMaybe(N('XObject'), L.PDFDict);
        if (xd) for (const [, ref] of xd.entries()) {
          const key = String(ref), x = ctx.lookup(ref);
          if (!x || !x.dict) continue;
          const st = nm(x.dict.get(N('Subtype')));
          if (st === 'Image') {
            if (!out.images.has(key)) {
              const filt = x.dict.get(N('Filter')), fl = filt instanceof L.PDFArray ? filt.asArray().map(nm).join(' + ') : nm(filt);
              const isMask = String(x.dict.get(N('ImageMask'))) === 'true';
              out.images.set(key, { w: +String(x.dict.get(N('Width')) || 0), h: +String(x.dict.get(N('Height')) || 0), filter: fl || 'none', bpc: +String(x.dict.get(N('BitsPerComponent')) || 0),
                colour: isMask ? 'mask' : (csKind(x.dict.get(N('ColorSpace'))) || (fl === 'JPXDecode' ? 'in file' : '?')), alpha: !!x.dict.get(N('SMask')), bytes: sizeOf(x), pages: new Set() });
            }
            const im = out.images.get(key); im.pages.add(i + 1); pg.images.add(key);
            if (['rgb', 'cmyk', 'gray', 'spot'].includes(im.colour)) mark(im.colour);
          } else if (st === 'Form') {
            if (!seenX.has(key + '@' + i)) { seenX.add(key + '@' + i); const r2 = x.dict.lookupMaybe(N('Resources'), L.PDFDict); ops(decode(x), r2 || res); scanRes(r2, depth + 1); }
          }
        }
      };
      let res; try { res = page.node.Resources(); } catch (e) { res = null; }
      const cs = page.node.Contents(), arr = cs instanceof L.PDFArray ? cs.asArray().map((x) => ctx.lookup(x)) : cs ? [cs] : [];
      arr.forEach((s) => { pg.content += sizeOf(s); ops(decode(s), res); });
      scanRes(res, 0);
      out.pages.push(pg);
    });
    return out;
  }

  /* ---------------- shared page layout ---------------- */

  /** Table element from a head row and body rows; cells that are numbers get the .num style. */
  function table(head, rows) {
    return h('div', { class: 'psc-wrap' }, h('table', { class: 'psc-table' },
      h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))),
      h('tbody', null, rows.map((r) => h('tr', null, r.map((v) => h('td', { class: typeof v === 'number' || /^[\d.,]+( ?(KB|MB|B|%|pt|mm))?$/.test(String(v)) ? 'num' : null }, v)))))));
  }
  const kv = (rows) => h('table', { class: 'kv' }, h('tbody', null, rows.filter((r) => r && r[1] !== '' && r[1] != null).map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, String(v))))));

  /** A whole inspector tool page. o = { title, hint, icon, build(scan, K) -> { verdict:{text, sub, tone}, cards:[{title, body: Node}], report:{text, name, type} } } */
  function inspector(root, o) {
    let last = null;
    const ready = PW.loadScript(KIT).then(() => {
      const K = PW.pdfKit;
      const sh = PW.shell(root, {
        mode: 'file', accept: 'application/pdf,.pdf', title: o.title, hint: o.hint, icon: o.icon || 'file-scan', stage: false, wide: false, panelTitle: 'Report',
        sample: { name: 'A sample PDF' },
        async onLoad(items) {
          PW.clear(sh.main); PW.clear(sh.panelBody);
          sh.main.appendChild(h('div', { class: 'tool-loading' }, h('span', { class: 'spinner' }), 'Reading the PDF…'));
          try {
            const f = items[0];
            const bytes = new Uint8Array(await f.arrayBuffer());
            if (!K.isPdf(bytes)) throw new Error('this file is not a PDF.');
            const s = await scan(K, bytes);
            const base = (f.name || 'document').replace(/\.[^.]+$/, '');
            const r = o.build(s, K, base);
            last = r;
            PW.clear(sh.main);
            const box = h('div', { class: 'psc-cards' });
            if (r.verdict) box.appendChild(h('div', { class: 'psc-verdict ' + (r.verdict.tone || '') }, PW.icon(r.verdict.tone === 'bad' ? 'circle-alert' : r.verdict.tone === 'warn' ? 'circle-alert' : 'circle-check', 20),
              h('div', null, r.verdict.text, r.verdict.sub ? h('small', null, r.verdict.sub) : null)));
            r.cards.forEach((c) => box.appendChild(h('section', { class: 'out-card' }, h('h3', null, c.title), c.body)));
            sh.main.appendChild(box);
            const dl = h('button', { type: 'button', class: 'btn btn-primary btn-download' }, PW.icon('download', 16), r.report.label || 'Download report');
            dl.addEventListener('click', () => PW.download(new Blob([r.report.text], { type: r.report.type || 'text/plain' }), r.report.name));
            const cp = h('button', { type: 'button', class: 'btn btn-soft' }, PW.icon('copy', 16), 'Copy');
            cp.addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.report.text); PW.toast('Copied'); } catch (e) { PW.toast('Copying is blocked here', 'error'); } });
            sh.panelBody.appendChild(h('div', { class: 'panel-section' }, h('p', { class: 'panel-note' }, f.name + ' · ' + size(s.fileSize) + ' · ' + K.plural(s.pages.length, 'page')), h('div', { class: 'export-actions' }, dl, cp)));
          } catch (e) {
            PW.clear(sh.main).appendChild(PW.ui.error('This PDF could not be read: ' + e.message));
          }
        },
      });
      const baseLoad = sh.load;
      sh.load = async (files, smp) => baseLoad(smp ? [await K.samplePdf(4, 'pocketnimbus-sample.pdf')] : files, null);
      return sh;
    });
    return { load: async (f, s) => (await ready).load(f, s), ready, get result() { return last; } };
  }

  PW.pdfScan = { scan, inspector, table, kv, size, STD14 };
})(window.PW);
