/* Header and Footer: up to six short texts (left, centre and right, at the top and the bottom) on the pages
 * you pick. Each can hold {n} (page number), {total}, {date}, {file} and {title}. Text follows each page as it
 * is shown, so turned and landscape pages get it in the right place. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const SLOTS = [['hl', 'top', 0], ['hc', 'top', 0.5], ['hr', 'top', 1], ['fl', 'bottom', 0], ['fc', 'bottom', 0.5], ['fr', 'bottom', 1]];

  function dateText(fmt, d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    if (fmt === 'iso') return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    if (fmt === 'us') return p(d.getMonth() + 1) + '/' + p(d.getDate()) + '/' + d.getFullYear();
    if (fmt === 'eu') return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }
  /** Fill the {n}, {total}, {date}, {file} and {title} tokens. */
  function fill(text, v) {
    return String(text || '').replace(/\{n\}/g, v.n).replace(/\{total\}/g, v.total).replace(/\{date\}/g, v.date).replace(/\{file\}/g, v.file).replace(/\{title\}/g, v.title);
  }

  /**
   * Add the texts to pages of a pdf-lib document. indices: 0-based pages (in order).
   * o: { hl, hc, hr, fl, fc, fr, font, size, color, margin (mm), start, dateFmt, line }
   * info: { file, title, numPages, date }. map: number one copied page as page `map.index` (preview).
   */
  async function stamp(doc, indices, o, info, map) {
    const K = PW.pdfKit, L = await K.lib();
    const font = await K.font(doc, o.font || 'Helvetica'), color = await K.rgb(o.color || '#444444');
    const size = PW.clamp(+o.size || 9, 4, 48), margin = PW.clamp(+o.margin || 10, 0, 80) * K.MM;
    const start = Math.round(+o.start || 1), date = dateText(o.dateFmt, info.date);
    const total = indices.length + start - 1;
    const pages = doc.getPages();
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k], page = map ? pages[0] : pages[i], f = K.frame(page);
      const kk = map ? map.k : k;
      const v = { n: kk + start, total, date, file: info.file || '', title: info.title || '' };
      const capH = font.heightAtSize(size, { descender: false }) * 0.72;
      let used = { top: false, bottom: false };
      for (const [key, where, align] of SLOTS) {
        const raw = String(o[key] || '').trim();
        if (!raw) continue;
        const text = K.safeText(font, fill(raw, v));
        const cx = align === 0 ? margin : align === 1 ? f.vw - margin : f.vw / 2;
        const cy = where === 'top' ? f.vh - margin - capH / 2 : margin + capH / 2;
        await K.drawText(page, text, { font, size, color, cx, cy, align });
        used[where] = true;
      }
      if (o.line) {
        // a thin rule under the header and over the footer, across the page as shown
        for (const where of ['top', 'bottom']) {
          if (!used[where]) continue;
          const vy = where === 'top' ? f.vh - margin - capH - size * 0.45 : margin + capH + size * 0.45;
          const a = K.toPage(f, margin, vy), b = K.toPage(f, f.vw - margin, vy);
          page.drawLine({ start: a, end: b, thickness: 0.5, color, opacity: 0.6 });
        }
      }
    }
    return L;
  }

  function spec(K) {
    const slot = (key, label) => ({ type: 'text', key, label, placeholder: 'Empty', maxlength: 120 });
    return {
      id: 'pdf-header-footer', title: 'Drop a PDF to add a header and footer', icon: 'panel-top',
      hint: 'Type what goes at the top and the bottom. Untick pages, like a cover, to leave them clean.',
      grid: { select: 'keep', rangeLabel: 'Pages' },
      selWord: 'get them',
      defaults: { hl: '{title}', hc: '', hr: '{date}', fl: '{file}', fc: '', fr: 'Page {n} of {total}', font: 'Helvetica', size: 9, color: '#444444', margin: 10, start: 1, dateFmt: 'long', line: false, title: '' },
      controls: [
        { type: 'note', text: 'Use {n} for the page number, {total} for the count, {date}, {file} for the file name and {title}.' },
        { type: 'section', label: 'Header' },
        slot('hl', 'Left'), slot('hc', 'Centre'), slot('hr', 'Right'),
        { type: 'section', label: 'Footer' },
        slot('fl', 'Left'), slot('fc', 'Centre'), slot('fr', 'Right'),
        { type: 'section', label: 'Details' },
        { type: 'text', key: 'title', label: 'Title for {title}', placeholder: 'The PDF\'s own title, or type one', maxlength: 120 },
        { type: 'select', key: 'dateFmt', label: 'Date style', options: [['long', dateText('long')], ['iso', dateText('iso')], ['us', dateText('us')], ['eu', dateText('eu')]] },
        { type: 'number', key: 'start', label: 'First page number', min: -9999, max: 99999, step: 1 },
        { type: 'section', label: 'Look' },
        { type: 'select', key: 'font', label: 'Font', options: K.FONTS },
        { type: 'slider', key: 'size', label: 'Size', min: 6, max: 20, unit: ' pt', reset: 9 },
        { type: 'color', key: 'color', label: 'Colour', swatches: ['#444444', '#000000', '#888888', '#e0552e', '#2f6fa8', '#2f5d54'] },
        { type: 'slider', key: 'margin', label: 'Distance from the edge', min: 3, max: 30, unit: ' mm', reset: 10 },
        { type: 'toggle', key: 'line', label: 'Thin line under the header and over the footer' },
      ],
      preview(c, index) {
        const k = c.selected.indexOf(index);
        if (k < 0) return K.previewPage(c.doc, index, null, 1000);
        return K.previewPage(c.doc, index, (d) => stampAll(c, d, [index], { k }), 1000);
      },
      summary: (c) => c.selected.length ? 'Adds them to ' + K.plural(c.selected.length, 'page') + '.' : 'Tick at least one page.',
      actions: [{
        label: () => 'Add and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          if (!c.selected.length) throw new Error('Tick at least one page.');
          if (!SLOTS.some(([key]) => String(c.o[key] || '').trim())) throw new Error('Type something in at least one box.');
          const d = await K.load(c.src.bytes);
          await stampAll(c, d, c.selected);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-header-footer'), note: K.plural(c.selected.length, 'page') + ' done' };
        },
      }],
    };
  }
  function stampAll(c, d, indices, map) {
    let title = String(c.o.title || '').trim();
    if (!title) { try { title = c.doc.getTitle() || ''; } catch (e) { title = ''; } }
    if (!title) title = c.src.base;
    return stamp(d, map ? c.selected : indices, c.o, { file: c.src.name, title, numPages: c.numPages }, map);
  }

  PW.define('pdf-header-footer', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    stamp, fill, dateText,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const when = new Date(2026, 2, 7);

      const d = await K.load(bytes);
      await stamp(d, [...Array(10).keys()], { hl: 'Report {title}', hr: '{date}', fl: '{file}', fr: 'Page {n} of {total}', size: 9, margin: 10, dateFmt: 'iso', line: true }, { file: 'pages-10.pdf', title: 'Q1', date: when });
      const r = await K.inspect(await K.save(d));
      out.push({ name: 'every page gets header and footer texts', ok: r.texts.every((s, i) => s.includes('Report Q1') && s.includes('2026-03-07') && s.includes('pages-10.pdf') && s.includes('Page ' + (i + 1) + ' of 10')), info: r.texts[0].slice(-60) });

      // positions on a normal, a turned and a landscape page
      const v = await K.openView(r.bytes), pos = [];
      for (const n of [1, 4, 10]) {
        const pg = await v.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const at = (re) => { const it = tc.items.find((x) => re.test(x.str)); const p = it && vp.convertToViewportPoint(it.transform[4], it.transform[5]); return p ? [p[0] / vp.width, p[1] / vp.height] : [-1, -1]; };
        pos.push({ n, head: at(/^Report Q1$/), foot: at(/^Page \d+ of 10$/) });
      }
      v.destroy();
      out.push({ name: 'header top left, footer bottom right, also on turned and landscape pages', ok: pos.every((p) => p.head[0] < 0.1 && p.head[1] < 0.08 && p.foot[0] > 0.7 && p.foot[1] > 0.93), info: pos.map((p) => p.n + ':' + p.head.map((x) => x.toFixed(2)) + '/' + p.foot.map((x) => x.toFixed(2))).join(' ') });
      out.push({ name: 'tokens and date styles', ok: fill('{n}/{total} {file}', { n: 2, total: 5, file: 'a.pdf' }) === '2/5 a.pdf' && dateText('us', when) === '03/07/2026' && dateText('long', when) === 'March 7, 2026', info: dateText('long', when) });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m.api.bar.setRange('2-10');
      ['hl', 'hc', 'hr', 'fl', 'fc'].forEach((k) => m.api.set(k, ''));
      m.api.set('fr', '{n}');
      const c = await m.api.preview();
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      // page 2 is the first ticked page, so it is numbered 1
      const lastWord = (s) => s.split(' ').pop();
      out.push({ name: 'UI: cover left out, numbering starts on page 2', ok: !!ru && dl[0].name === 'pages-10-header-footer.pdf' && lastWord(ru.texts[1]) === '1' && lastWord(ru.texts[9]) === '9' && !/ 1$/.test(ru.texts[0]) && c.width > 100, info: ru ? ru.texts.map(lastWord).join(',') : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
