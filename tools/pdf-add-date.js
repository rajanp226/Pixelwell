/* Add Date to PDF: stamp a date on the pages you pick, in a corner or along an edge, as plain text or as a
 * boxed stamp like "RECEIVED 12 Dec 2026". Today's date or one you type, in the style you choose, with an
 * optional word before it and the time if you want it. Turned pages get it in the right place. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const POS = [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']];

  /** "2026-12-12" -> Date (local), or null. */
  function parseDay(s) {
    const m = String(s || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  /** The date as text. fmt: long | short | iso | us | eu | dots. time: add hours and minutes (24h or am/pm). */
  function dateText(d, fmt, time) {
    const p = (n) => String(n).padStart(2, '0'), y = d.getFullYear(), mo = d.getMonth(), da = d.getDate();
    let s;
    if (fmt === 'iso') s = y + '-' + p(mo + 1) + '-' + p(da);
    else if (fmt === 'us') s = p(mo + 1) + '/' + p(da) + '/' + y;
    else if (fmt === 'eu') s = p(da) + '/' + p(mo + 1) + '/' + y;
    else if (fmt === 'dots') s = p(da) + '.' + p(mo + 1) + '.' + y;
    else if (fmt === 'short') s = da + ' ' + MONTHS[mo].slice(0, 3) + ' ' + y;
    else s = MONTHS[mo] + ' ' + da + ', ' + y;
    if (time === '24') s += ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    else if (time === '12') { const hr = d.getHours() % 12 || 12; s += ' ' + hr + ':' + p(d.getMinutes()) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM'); }
    return s;
  }
  function textFor(o, now) {
    let d = now || new Date();
    if (o.which === 'pick') {
      const picked = parseDay(o.day);
      if (!picked) throw new Error('Type the date as year-month-day, like 2026-12-12.');
      picked.setHours(d.getHours(), d.getMinutes()); d = picked;
    }
    const pre = String(o.prefix || '').trim();
    return (pre ? pre + ' ' : '') + dateText(d, o.fmt, o.time);
  }

  /** Stamp text on pages (0-based indices) of a pdf-lib document. o: { pos, size, color, margin (mm), style: text|box, bold } */
  async function stamp(doc, indices, text, o) {
    const K = PW.pdfKit;
    const font = await K.font(doc, o.bold ? 'HelveticaBold' : 'Helvetica'), color = await K.rgb(o.color || '#c0392b');
    const size = PW.clamp(+o.size || 11, 5, 60), margin = PW.clamp(+o.margin || 12, 0, 80) * K.MM;
    const safe = K.safeText(font, text), tw = font.widthOfTextAtSize(safe, size), capH = font.heightAtSize(size, { descender: false }) * 0.72;
    const pad = o.style === 'box' ? size * 0.55 : 0;
    const pages = doc.getPages();
    for (const i of indices) {
      const page = pages[i], f = K.frame(page);
      const col = o.pos[1], row = o.pos[0];
      const align = col === 'l' ? 0 : col === 'r' ? 1 : 0.5;
      const cx = col === 'l' ? margin + pad : col === 'r' ? f.vw - margin - pad : f.vw / 2;
      const cy = row === 't' ? f.vh - margin - pad - capH / 2 : margin + pad + capH / 2;
      await K.drawText(page, safe, { font, size, color, cx, cy, align });
      if (o.style === 'box') {
        const left = cx - align * tw - pad, right = left + tw + pad * 2, bottom = cy - capH / 2 - pad, top = cy + capH / 2 + pad;
        const pts = [[left, bottom], [right, bottom], [right, top], [left, top]].map(([x, y]) => K.toPage(f, x, y));
        for (let k = 0; k < 4; k++) page.drawLine({ start: pts[k], end: pts[(k + 1) % 4], thickness: Math.max(0.8, size / 10), color });
      }
    }
  }

  function spec(K) {
    return {
      id: 'pdf-add-date', title: 'Drop a PDF to add a date', icon: 'calendar',
      hint: 'Puts a date on the pages you tick. Today\'s date, or one you type.',
      grid: { select: 'keep', rangeLabel: 'Pages' }, selWord: 'get the date',
      defaults: { which: 'today', day: '', fmt: 'long', time: 'none', prefix: '', pos: 'tr', style: 'text', bold: false, size: 11, color: '#c0392b', margin: 12 },
      controls: [
        { type: 'section', label: 'Date' },
        { type: 'seg', key: 'which', options: [['today', 'Today'], ['pick', 'Another day']] },
        { type: 'text', key: 'day', label: 'Date', placeholder: 'Year-month-day, like 2026-12-12', maxlength: 10, when: (o) => o.which === 'pick' },
        { type: 'select', key: 'fmt', label: 'Style', options: ['long', 'short', 'iso', 'us', 'eu', 'dots'].map((f) => [f, dateText(new Date(), f)]) },
        { type: 'seg', key: 'time', label: 'Time', options: [['none', 'No time'], ['24', '14:30'], ['12', '2:30 PM']] },
        { type: 'text', key: 'prefix', label: 'Word before the date', placeholder: 'For example Received, Signed or Date:', maxlength: 40 },
        { type: 'section', label: 'Place' },
        { type: 'select', key: 'pos', label: 'Where', options: POS },
        { type: 'slider', key: 'margin', label: 'Distance from the edge', min: 3, max: 40, unit: ' mm', reset: 12 },
        { type: 'section', label: 'Look' },
        { type: 'seg', key: 'style', options: [['text', 'Plain text'], ['box', 'Stamp with a box']] },
        { type: 'toggle', key: 'bold', label: 'Bold' },
        { type: 'slider', key: 'size', label: 'Size', min: 6, max: 36, unit: ' pt', reset: 11 },
        { type: 'color', key: 'color', label: 'Colour', swatches: ['#c0392b', '#1f5fa8', '#2f5d54', '#000000', '#555555'] },
      ],
      preview(c, index) {
        if (c.selected.indexOf(index) < 0) return K.previewPage(c.doc, index, null, 1000);
        let text; try { text = textFor(c.o); } catch (e) { return K.previewPage(c.doc, index, null, 1000); }
        return K.previewPage(c.doc, index, (d) => stamp(d, [0], text, c.o), 1000);
      },
      summary: (c) => { let t = ''; try { t = '"' + textFor(c.o) + '"'; } catch (e) { return e.message; } return c.selected.length ? t + ' on ' + K.plural(c.selected.length, 'page') + '.' : 'Tick at least one page.'; },
      actions: [{
        label: () => 'Add date and download', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          const text = textFor(c.o), d = await K.load(c.src.bytes);
          await stamp(d, c.selected, text, c.o);
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-dated'), note: K.plural(c.selected.length, 'page') + ' dated' };
        },
      }],
    };
  }

  PW.define('pdf-add-date', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    parseDay, dateText, textFor, stamp,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const when = new Date(2026, 11, 3, 14, 5);
      out.push({ name: 'date styles and times', ok: dateText(when, 'long') === 'December 3, 2026' && dateText(when, 'short') === '3 Dec 2026' && dateText(when, 'eu', '24') === '03/12/2026 14:05' && dateText(when, 'us', '12') === '12/03/2026 2:05 PM' && dateText(when, 'dots') === '03.12.2026', info: dateText(when, 'us', '12') });
      let bad = false; try { textFor({ which: 'pick', day: '2026-02-30', fmt: 'iso' }); } catch (e) { bad = true; }
      out.push({ name: 'a typed day is read, an impossible one refused, the word goes in front', ok: textFor({ which: 'pick', day: '2025-07-04', fmt: 'iso', prefix: 'Received' }, when) === 'Received 2025-07-04' && bad && !parseDay('July 4'), info: textFor({ which: 'pick', day: '2025-07-04', fmt: 'iso', prefix: 'Received' }, when) });

      const bytes = new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer());
      const d = await K.load(bytes);
      await stamp(d, [0, 3, 9], 'Signed 2026-12-03', { pos: 'br', style: 'box', size: 12, margin: 12 });
      const r = await K.inspect(await K.save(d));
      const v = await K.openView(r.bytes), pos = [];
      for (const n of [1, 4, 10]) {
        const pg = await v.getPage(n), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        const it = tc.items.find((x) => /Signed 2026-12-03/.test(x.str)), p = it && vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        pos.push(p ? [p[0] / vp.width, p[1] / vp.height] : [-1, -1]);
      }
      v.destroy();
      out.push({ name: 'bottom right on a normal, a turned and a landscape page, other pages left alone', ok: pos.every((p) => p[0] > 0.55 && p[0] < 0.98 && p[1] > 0.9) && !/Signed/.test(r.texts[1]), info: pos.map((p) => p.map((x) => x.toFixed(2))).join(' ') });

      const m = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      await m.api.bar.setRange('1');
      m.api.set('which', 'pick'); m.api.set('day', '2026-01-15'); m.api.set('fmt', 'iso'); m.api.set('prefix', 'Date:'); m.api.set('pos', 'tl');
      const dl = await m.run(0), ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: typed date on the first page only', ok: !!ru && /Date: 2026-01-15/.test(ru.texts[0]) && !/Date:/.test(ru.texts[1]) && dl[0].name === 'pages-10-dated.pdf', info: ru ? ru.texts[0].slice(-40) + ' | ' + ru.texts[1].slice(-30) + ' | ' + dl[0].name + ' ' + dl.length : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
