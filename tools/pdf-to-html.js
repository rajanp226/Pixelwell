/* PDF to HTML: turn the text of a PDF into one simple web page. "Text as a web page" rebuilds headings,
 * paragraphs and lists so the text reflows on any screen; "Keep the layout" puts each line where it sits on the
 * page, optionally over a picture of the page so it looks like the original. One self-contained .html file;
 * nothing leaves the device. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Escape text, and turn bare web addresses into links. */
  function linkify(s) {
    let out = '', last = 0;
    const re = /\b(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
    let m;
    while ((m = re.exec(s))) { out += escHtml(s.slice(last, m.index)) + '<a href="' + escHtml(m[1]) + '">' + escHtml(m[1]) + '</a>'; last = m.index + m[0].length; }
    return out + escHtml(s.slice(last));
  }

  /** One page's lines, in reading order, in the page's shown orientation (scale 1). */
  async function pageLines(vdoc, n) {
    const page = await vdoc.getPage(n), vp = page.getViewport({ scale: 1 }), tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (typeof it.str !== 'string' || !it.str) continue;
      const tr = it.transform, size = Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || 10;
      const a = vp.convertToViewportPoint(tr[4], tr[5]), b = vp.convertToViewportPoint(tr[4] + tr[0], tr[5] + tr[1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const w = (it.width || 0) * (Math.hypot(b[0] - a[0], b[1] - a[1]) / (Math.hypot(tr[0], tr[1]) || 1));
      items.push({ str: it.str, x: a[0], y: a[1], size, w, flat: Math.abs(ang) < 0.2 });
    }
    // group into lines by baseline
    items.sort((p, q) => p.y - q.y || p.x - q.x);
    const lines = [];
    for (const it of items) {
      const l = lines.find((l) => l.flat === it.flat && Math.abs(l.y - it.y) < Math.max(l.size, it.size) * 0.45);
      if (l) { l.items.push(it); l.size = Math.max(l.size, it.size); } else lines.push({ y: it.y, size: it.size, flat: it.flat, items: [it] });
    }
    lines.forEach((l) => {
      l.items.sort((p, q) => p.x - q.x);
      let t = '', end = null;
      for (const it of l.items) {
        if (end != null && it.x - end > l.size * 0.22 && !/\s$/.test(t) && !/^\s/.test(it.str)) t += ' ';
        t += it.str; end = it.x + it.w;
      }
      l.text = t.replace(/\s+/g, ' ').trim(); l.x = l.items[0].x;
    });
    lines.sort((p, q) => p.y - q.y || p.x - q.x);
    return { w: vp.width, h: vp.height, lines: lines.filter((l) => l.text) };
  }

  const BULLET = /^([•·▪◦‣○●■□–\-*])\s+(.*)$/;
  const NUMBER = /^(\d{1,3}|[a-zA-Z])[.)]\s+(.*)$/;

  /** Lines of all pages -> HTML body for the reflowing layout */
  function flowHtml(pages, o) {
    const sizes = [];
    pages.forEach((p) => p.lines.forEach((l) => { for (let i = 0; i < Math.min(40, l.text.length); i++) sizes.push(Math.round(l.size * 2) / 2); }));
    sizes.sort((a, b) => a - b);
    const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 11;
    const level = (l) => (l.text.length > 160 ? 0 : l.size >= body * 1.55 ? 1 : l.size >= body * 1.22 ? 2 : l.size >= body * 1.1 && l.text.length < 90 ? 3 : 0);
    const out = [];
    pages.forEach((p, pi) => {
      if (pi > 0 && o.breaks) out.push('<hr class="page-break" aria-label="Page ' + p.n + '">');
      const gaps = [];
      for (let i = 1; i < p.lines.length; i++) if (!level(p.lines[i]) && !level(p.lines[i - 1])) gaps.push(p.lines[i].y - p.lines[i - 1].y);
      gaps.sort((a, b) => a - b);
      const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : body * 1.3;
      let para = null, list = null, prev = null;
      const endPara = () => { if (para) { out.push('<p>' + para.map(linkify).join('<br>').replace(/<br>/g, ' ') + '</p>'); para = null; } };
      const endList = () => { if (list) { out.push('<' + list.tag + '>' + list.items.map((t) => '<li>' + linkify(t) + '</li>').join('') + '</' + list.tag + '>'); list = null; } };
      for (const l of p.lines) {
        const lv = level(l), gap = prev ? l.y - prev.y : 0, big = prev && (gap > usual * 1.45 || Math.abs(l.size - prev.size) > body * 0.15);
        let m;
        if (lv) {
          endPara(); endList();
          const last = out[out.length - 1], tag = 'h' + lv;
          // a heading that runs over two lines stays one heading
          if (prev && level(prev) === lv && gap < l.size * 1.6 && last && last.startsWith('<' + tag + '>')) out[out.length - 1] = last.replace('</' + tag + '>', ' ' + escHtml(l.text) + '</' + tag + '>');
          else out.push('<' + tag + '>' + escHtml(l.text) + '</' + tag + '>');
        } else if ((m = l.text.match(BULLET)) || (m = l.text.match(NUMBER))) {
          endPara();
          const tag = BULLET.test(l.text) ? 'ul' : 'ol';
          if (!list || list.tag !== tag || big && gap > usual * 2.2) { endList(); list = { tag, items: [], x: l.x }; }
          list.items.push(m[2]); list.x = l.x;
        } else if (list && !big && l.x > list.x + body * 0.6) {
          const k = list.items.length - 1, t = list.items[k];
          list.items[k] = /[A-Za-z]-$/.test(t) && /^[a-z]/.test(l.text) ? t.slice(0, -1) + l.text : t + ' ' + l.text;
        } else {
          endList();
          if (para && big) endPara();
          if (!para) para = [l.text];
          else { const k = para.length - 1, t = para[k]; if (/[A-Za-z]-$/.test(t) && /^[a-z]/.test(l.text)) para[k] = t.slice(0, -1) + l.text; else para.push(l.text); }
        }
        prev = l;
      }
      endPara(); endList();
    });
    return out.join('\n');
  }

  /** Lines of all pages -> HTML body that keeps each line in place */
  function layoutHtml(pages, pics) {
    return pages.map((p, i) => {
      const spans = p.lines.filter((l) => l.flat).map((l) => '<span style="left:' + (l.x / p.w * 100).toFixed(2) + '%;top:' + ((l.y - l.size * 0.82) / p.h * 100).toFixed(2) + '%;font-size:' + (l.size / p.w * 100).toFixed(3) + 'cqw">' + linkify(l.text) + '</span>').join('');
      const bg = pics && pics[i] ? ' style="background-image:url(' + pics[i] + ')"' : '';
      return '<section class="page' + (bg ? ' pic' : '') + '" style="aspect-ratio:' + p.w.toFixed(1) + '/' + p.h.toFixed(1) + '" aria-label="Page ' + p.n + '"><div class="layer"' + bg + '>' + spans + '</div></section>';
    }).join('\n');
  }

  const CSS_FLOW = 'body{font:17px/1.6 Georgia,"Times New Roman",serif;color:#1d1d1d;background:#fff;max-width:44em;margin:0 auto;padding:2em 1.2em 4em}h1,h2,h3{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.25;margin:1.4em 0 .5em}h1{font-size:1.9em}h2{font-size:1.45em}h3{font-size:1.15em}p{margin:0 0 1em}ul,ol{margin:0 0 1em;padding-left:1.6em}a{color:#1a5fb4}hr.page-break{border:0;border-top:1px dashed #ccc;margin:2.4em 0}@media (prefers-color-scheme:dark){body{background:#161616;color:#e8e8e8}a{color:#8cb4ff}hr.page-break{border-color:#444}}';
  const CSS_LAYOUT = 'body{margin:0;background:#e9e9e9;padding:24px 12px;font-family:Helvetica,Arial,sans-serif}.page{position:relative;max-width:900px;margin:0 auto 24px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.18);container-type:inline-size;overflow:hidden}.layer{position:absolute;inset:0;background-size:100% 100%}.layer span{position:absolute;white-space:pre;line-height:1;color:#111}.pic .layer span{color:transparent}.pic .layer span::selection{background:rgba(26,95,180,.3)}a{color:inherit}.pic a{color:transparent}';

  function page(title, css, body) {
    return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="generator" content="Pocketnimbus">\n<title>' + escHtml(title) + '</title>\n<style>' + css + '</style>\n</head>\n<body>\n' + body + '\n</body>\n</html>\n';
  }

  const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });

  /** Build the page. pagesNos: 1-based. Returns { html, chars } */
  async function convert(K, vdoc, pageNos, o, title, onProgress) {
    const pages = [];
    for (let i = 0; i < pageNos.length; i++) {
      const p = await pageLines(vdoc, pageNos[i]); p.n = pageNos[i]; pages.push(p);
      if (onProgress) onProgress((i + 1) / pageNos.length * (o.mode === 'layout' && o.pics ? 0.5 : 0.95));
    }
    const chars = pages.reduce((s, p) => s + p.lines.reduce((t, l) => t + l.text.length, 0), 0);
    if (o.mode !== 'layout') {
      if (!chars) { const e = new Error('No text was found on ' + (pageNos.length === 1 ? 'that page' : 'those pages') + '. It may be a scan. Try "Keep the layout" with page pictures.'); e.code = 'empty'; throw e; }
      return { html: page(title, CSS_FLOW, flowHtml(pages, o)), chars };
    }
    let pics = null;
    if (o.pics) {
      pics = [];
      for (let i = 0; i < pageNos.length; i++) {
        const c = await K.thumb(vdoc, pageNos[i], Math.round(+o.picSize || 1400));
        pics.push(await blobToDataUrl(await PW.encode(c, 'jpeg', { quality: 0.82, background: '#ffffff' })));
        if (onProgress) onProgress(0.5 + (i + 1) / pageNos.length * 0.45);
      }
    }
    if (!chars && !pics) { const e = new Error('No text was found on ' + (pageNos.length === 1 ? 'that page' : 'those pages') + '. It may be a scan. Turn on page pictures to keep how it looks.'); e.code = 'empty'; throw e; }
    return { html: page(title, CSS_LAYOUT, layoutHtml(pages, pics)), chars };
  }

  function spec(K) {
    return {
      id: 'pdf-to-html', title: 'Drop a PDF to turn into a web page', icon: 'file-code-2',
      hint: 'Makes one .html file from the text of the PDF. Everything stays on your device.',
      grid: { select: 'keep', selectDefault: true, rangeLabel: 'Pages to include' }, selWord: 'included',
      defaults: { mode: 'flow', breaks: true, pics: true, picSize: 1400 },
      controls: [
        { type: 'seg', key: 'mode', label: 'Layout', options: [['flow', 'Text as a web page'], ['layout', 'Keep the layout']] },
        { type: 'note', text: 'Rebuilds headings, paragraphs and lists, so the text reads well on any screen. Pictures and colours are left out.', when: (o) => o.mode !== 'layout' },
        { type: 'toggle', key: 'breaks', label: 'Mark where pages end', when: (o) => o.mode !== 'layout' },
        { type: 'note', text: 'Puts each line where it sits on the page. Lines set at an angle are left out.', when: (o) => o.mode === 'layout' },
        { type: 'toggle', key: 'pics', label: 'Page pictures behind the text', when: (o) => o.mode === 'layout' },
        { type: 'seg', key: 'picSize', label: 'Picture sharpness', options: [[1000, 'Smaller file'], [1400, 'Balanced'], [2000, 'Sharp']], when: (o) => o.mode === 'layout' && o.pics },
      ],
      summary: (c) => K.plural(c.selected.length, 'page') + ' into one web page' + (c.o.mode === 'layout' ? (c.o.pics ? ', with page pictures.' : ', text in place.') : ', text that reflows.'),
      actions: [{
        label: 'Download web page', icon: 'download', primary: true,
        enabled: (c) => c.selected.length > 0,
        async run(c) {
          const nos = c.selected.slice().sort((a, b) => a - b).map((i) => i + 1);
          const title = (c.doc.getTitle() || '').trim() || c.src.base;
          c.progress.set(0.05, 'Reading the text');
          const r = await convert(K, c.vdoc, nos, c.o, title, (p) => c.progress.set(p, p > 0.5 && c.o.mode === 'layout' && c.o.pics ? 'Drawing page pictures' : 'Reading the text'));
          const blob = new Blob([r.html], { type: 'text/html;charset=utf-8' });
          return { blob, name: K.fileName(c.src.base, '', 'html'), note: K.plural(nos.length, 'page') };
        },
      }],
    };
  }

  PW.define('pdf-to-html', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    pageLines, flowHtml, convert,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      // The layout logic on a small report: a title, a paragraph over two lines, a heading, a list and a link
      const ln = (text, y, size, x) => ({ text, y, size, x: x || 60, flat: true });
      const rep = [{ n: 1, w: 595, h: 842, lines: [ln('Quarterly report', 82, 26), ln('Sales grew in every region this quarter, led by the', 122, 11), ln('north, and costs <stayed> flat.', 136, 11),
        ln('Next steps', 172, 16), ln('• Hire two people', 197, 11), ln('• Open the new office', 211, 11), ln('Details at https://example.com/report.', 242, 11)] }];
      const html = flowHtml(rep, { breaks: true });
      out.push({ name: 'text becomes headings, one joined paragraph, a list and a link', ok: /^<h1>Quarterly report<\/h1>$/m.test(html) && /<h2>Next steps<\/h2>/.test(html) && /<p>Sales grew in every region this quarter, led by the north, and costs &lt;stayed&gt; flat\.<\/p>/.test(html) && /<ul><li>Hire two people<\/li><li>Open the new office<\/li><\/ul>/.test(html) && /<a href="https:\/\/example\.com\/report">https:\/\/example\.com\/report<\/a>\./.test(html), info: html.slice(0, 150).replace(/\n/g, ' ') });

      // In the tool: ten pages, only some chosen, the turned page 4 reads in order
      const m2 = await K.mountForTest(t, this, [t.files['pages-10.pdf']]);
      m2.api.grid.pages.forEach((pg, i) => { pg.sel = i === 2 || i === 3; });
      m2.api.grid.changed && m2.api.grid.changed();
      const dl2 = await m2.run(0), h2 = dl2[0] ? await dl2[0].blob.text() : '';
      out.push({ name: 'only the chosen pages go in, with a mark between them, the turned page included', ok: /Marker P03/.test(h2) && /Marker P04\. This line is here so text tools can find page 4\./.test(h2) && !/Marker P05/.test(h2) && !/Marker P01/.test(h2) && (h2.match(/<hr class="page-break"/g) || []).length === 1 && dl2[0].name === 'pages-10.html', info: (h2.match(/Marker P\d+/g) || []).join(',') });

      m2.api.set('mode', 'layout'); m2.api.set('pics', false);
      m2.api.grid.pages.forEach((pg, i) => { pg.sel = i === 0; });
      const dl3 = await m2.run(0), h3 = dl3[0] ? await dl3[0].blob.text() : '';
      out.push({ name: 'keep the layout: each page is a box with lines placed on it', ok: (h3.match(/<section class="page"/g) || []).length === 1 && /<span style="left:[\d.]+%;top:[\d.]+%;font-size:[\d.]+cqw">Marker P01/.test(h3) && !/data:image/.test(h3), info: (h3.match(/<span[^>]*>[^<]{0,20}/) || [''])[0] });

      m2.api.set('pics', true); m2.api.set('picSize', 1000);
      const dl4 = await m2.run(0), h4 = dl4[0] ? await dl4[0].blob.text() : '';
      out.push({ name: 'with page pictures the picture is inside the file and the text stays selectable', ok: /class="page pic"/.test(h4) && /url\(data:image\/jpeg;base64,/.test(h4) && /Marker P01/.test(h4) && dl4[0].blob.size > 5000, info: PW.formatBytes(dl4[0] ? dl4[0].blob.size : 0) });
      m2.api.set('mode', 'flow'); m2.api.set('pics', true); m2.api.set('picSize', 1400);
      m2.done();
      return out;
    },
  });
})(window.PW);
