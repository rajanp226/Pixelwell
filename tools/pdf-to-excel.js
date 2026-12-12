/* PDF to Excel: find the rows and columns of text on each page of a PDF and save them as an Excel (.xlsx)
 * workbook, one sheet per page or all on one sheet. Numbers become real numbers. Works on PDFs that have
 * text (not scans). The .xlsx file is written here with fflate; no spreadsheet library is needed. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');

  /** One page -> rows of cells [[text...]] laid out in shared columns */
  async function pageTable(vdoc, n) {
    const page = await vdoc.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent(), items = [];
    for (const it of tc.items) {
      if (typeof it.str !== 'string' || !it.str.trim()) continue;
      const tr = it.transform, size = Math.hypot(tr[2], tr[3]) || 10;
      const a = vp.convertToViewportPoint(tr[4], tr[5]), b = vp.convertToViewportPoint(tr[4] + tr[0], tr[5] + tr[1]);
      const w = (it.width || 0) * (Math.hypot(b[0] - a[0], b[1] - a[1]) / (Math.hypot(tr[0], tr[1]) || 1));
      items.push({ str: it.str, x: a[0], y: a[1], w, size });
    }
    items.sort((p, q) => p.y - q.y || p.x - q.x);
    const rows = [];
    for (const it of items) { const r = rows.find((r) => Math.abs(r.y - it.y) < Math.max(r.size, it.size) * 0.45); if (r) { r.items.push(it); r.size = Math.max(r.size, it.size); } else rows.push({ y: it.y, size: it.size, items: [it] }); }
    rows.sort((p, q) => p.y - q.y);
    // cells: words closer than about a space and a half belong together
    rows.forEach((r) => {
      r.items.sort((p, q) => p.x - q.x);
      r.cells = [];
      let cur = null;
      for (const it of r.items) {
        if (cur && it.x - cur.end < r.size * 1.1) { cur.text += (it.x - cur.end > r.size * 0.15 && !/\s$/.test(cur.text) ? ' ' : '') + it.str; cur.end = Math.max(cur.end, it.x + it.w); }
        else { cur = { x: it.x, end: it.x + it.w, text: it.str }; r.cells.push(cur); }
      }
      r.cells.forEach((c) => { c.text = c.text.replace(/\s+/g, ' ').trim(); });
    });
    // shared columns: cluster cell left edges and right edges (numbers line up on the right)
    const starts = [];
    rows.forEach((r) => r.cells.forEach((c) => starts.push(c)));
    starts.sort((p, q) => p.x - q.x);
    const cols = [];
    for (const c of starts) { const col = cols.find((k) => Math.abs(k.x - c.x) < 10 || Math.abs(k.end - c.end) < 6 || (c.x < k.end && c.end > k.x)); if (col) { col.x = Math.min(col.x, c.x); col.end = Math.max(col.end, c.end); } else cols.push({ x: c.x, end: c.end }); }
    // merge columns that overlap after growing
    cols.sort((p, q) => p.x - q.x);
    const merged = [];
    for (const k of cols) { const last = merged[merged.length - 1]; if (last && k.x < last.end - 1) last.end = Math.max(last.end, k.end); else merged.push({ x: k.x, end: k.end }); }
    return rows.map((r) => {
      const out = new Array(merged.length).fill('');
      r.cells.forEach((c) => { let i = merged.findIndex((k) => c.x < k.end && c.end > k.x); if (i < 0) i = 0; out[i] = out[i] ? out[i] + ' ' + c.text : c.text; });
      return out;
    });
  }

  const NUM = /^[-+(]?[$€£¥]?\s?\d{1,3}(,\d{3})*(\.\d+)?\)?%?$|^[-+]?\d+(\.\d+)?%?$/;
  function cellValue(s) {
    if (!NUM.test(s)) return null;
    let neg = /^\(.*\)$/.test(s) || s[0] === '-', pct = /%$/.test(s);
    let v = parseFloat(s.replace(/[^\d.]/g, ''));
    if (isNaN(v)) return null;
    if (neg) v = -v; if (pct) v /= 100;
    return v;
  }
  const colName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  function sheetXml(rows) {
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const cols = Array.from({ length: width }, (_, i) => { const w = rows.reduce((m, r) => Math.max(m, (r[i] || '').length), 4); return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + Math.min(60, w + 2) + '" customWidth="1"/>'; }).join('');
    const body = rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((s, ci) => {
      if (!s) return '';
      const ref = colName(ci) + (ri + 1), v = cellValue(s);
      return v != null ? '<c r="' + ref + '"' + (/%$/.test(s) ? ' s="1"' : '') + '><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(s) + '</t></is></c>';
    }).join('') + '</row>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + (width ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + body + '</sheetData></worksheet>';
  }

  /** sheets: [{ name, rows }] -> xlsx bytes */
  async function xlsx(sheets) {
    const F = await PW.lib('fflate'), u = F.strToU8, x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const files = {
      '[Content_Types].xml': u(x + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'),
      '_rels/.rels': u(x + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      'xl/workbook.xml': u(x + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': u(x + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
      'xl/styles.xml': u(x + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="10" applyNumberFormat="1"/></cellXfs></styleSheet>'),
    };
    sheets.forEach((s, i) => { files['xl/worksheets/sheet' + (i + 1) + '.xml'] = u(sheetXml(s.rows)); });
    return F.zipSync(files, { level: 6 });
  }

  function spec(K) {
    return {
      id: 'pdf-to-excel', title: 'Drop a PDF to turn into a spreadsheet', icon: 'layout-dashboard',
      hint: 'Finds the rows and columns of text and saves an Excel .xlsx file. Works best on PDFs with tables of text, not scans.',
      grid: { select: 'keep', selectDefault: true, rangeLabel: 'Pages to include' }, selWord: 'included',
      defaults: { layout: 'sheets' },
      controls: [
        { type: 'seg', key: 'layout', label: 'Sheets', options: [['sheets', 'One per page'], ['one', 'All on one']] },
        { type: 'note', text: 'Numbers, money and percentages become real numbers you can add up. Scanned pages have no text to read.' },
      ],
      summary: (c) => K.plural(c.selected.length, 'page') + (c.o.layout === 'one' ? ' on one sheet.' : ', one sheet each.'),
      actions: [{
        label: 'Download Excel file', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          const nos = c.selected.slice().sort((a, b) => a - b).map((i) => i + 1), sheets = [];
          let all = [];
          for (let i = 0; i < nos.length; i++) {
            c.progress.set(0.05 + 0.85 * i / nos.length, 'Reading page ' + nos[i]);
            const rows = await pageTable(c.vdoc, nos[i]);
            if (c.o.layout === 'one') all = all.concat(all.length && rows.length ? [[]] : [], rows); else sheets.push({ name: 'Page ' + nos[i], rows });
          }
          if (c.o.layout === 'one') sheets.push({ name: 'Sheet1', rows: all });
          const cells = sheets.reduce((m, s) => m + s.rows.reduce((a, r) => a + r.filter(Boolean).length, 0), 0);
          if (!cells) PW.toast('No text was found. If this is a scan, it has no text to copy.', 'error');
          const bytes = await xlsx(sheets);
          return { blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name: K.fileName(c.src.base, '', 'xlsx'), note: K.plural(cells, 'cell') };
        },
      }],
    };
  }

  PW.define('pdf-to-excel', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    pageTable, xlsx,
    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), F = await PW.lib('fflate'), out = [];
      // a small invoice table: text on the left, numbers lined up on the right
      const doc = await L.PDFDocument.create(), page = doc.addPage([595, 842]), font = await K.font(doc, 'Helvetica');
      const rows = [['Item', 'Qty', 'Price'], ['Blue chair', '2', '$1,250.00'], ['Desk lamp', '10', '35.50'], ['Discount', '1', '(20.00)'], ['Tax', '', '13%']];
      rows.forEach((r, i) => { const y = 760 - i * 22; page.drawText(r[0], { x: 60, y, size: 11, font }); if (r[1]) page.drawText(r[1], { x: 300 - font.widthOfTextAtSize(r[1], 11), y, size: 11, font }); page.drawText(r[2], { x: 460 - font.widthOfTextAtSize(r[2], 11), y, size: 11, font }); });
      const file = new File([await doc.save()], 'invoice.pdf', { type: 'application/pdf' });
      const m = await K.mountForTest(t, this, [file]);
      const dl = await m.run(0), z = dl[0] ? F.unzipSync(new Uint8Array(await dl[0].blob.arrayBuffer())) : {}, s1 = z['xl/worksheets/sheet1.xml'] ? new TextDecoder().decode(z['xl/worksheets/sheet1.xml']) : '';
      const cell = (ref) => { const mm = s1.match(new RegExp('<c r="' + ref + '"[^>]*>(?:<v>([^<]*)</v>|<is><t[^>]*>([^<]*)</t></is>)')); return mm ? (mm[1] != null ? +mm[1] : mm[2]) : undefined; };
      out.push({ name: 'the table comes out in three columns with real numbers', ok: dl[0] && dl[0].name === 'invoice.xlsx' && cell('A1') === 'Item' && cell('C1') === 'Price' && cell('A2') === 'Blue chair' && cell('B2') === 2 && cell('C2') === 1250 && cell('B3') === 10 && cell('C4') === -20 && Math.abs(cell('C5') - 0.13) < 1e-9 && cell('B5') === undefined, info: [cell('A1'), cell('B1'), cell('C1'), cell('A2'), cell('B2'), cell('C2'), cell('C4'), cell('C5')].join(' | ') });
      out.push({ name: 'the file has the parts Excel needs', ok: !!(z['[Content_Types].xml'] && z['xl/workbook.xml'] && z['xl/_rels/workbook.xml.rels'] && z['xl/styles.xml'] && /<sheet name="Page 1"/.test(new TextDecoder().decode(z['xl/workbook.xml']))), info: Object.keys(z).join(' ') });
      m.done();
      // ten pages, two chosen, all on one sheet, turned page 4 included
      const m2 = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m2.api.grid.pages.forEach((pg, i) => { pg.sel = i === 2 || i === 3; });
      m2.api.set('layout', 'one');
      const dl2 = await m2.run(0), z2 = dl2[0] ? F.unzipSync(new Uint8Array(await dl2[0].blob.arrayBuffer())) : {}, s2 = z2['xl/worksheets/sheet1.xml'] ? new TextDecoder().decode(z2['xl/worksheets/sheet1.xml']) : '';
      out.push({ name: 'all on one sheet holds just the chosen pages, the turned page included', ok: /Marker P03/.test(s2) && /Marker P04/.test(s2) && !/Marker P01|Marker P05/.test(s2) && !z2['xl/worksheets/sheet2.xml'], info: (s2.match(/Marker P\d+/g) || []).join(',') });
      m2.done();
      return out;
    },
  });
})(window.PW);
