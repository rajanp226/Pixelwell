/* PowerPoint to PDF: turns a .pptx file into a PDF with one page per slide, at the slide's own size.
 * Reads the slides in the browser: background colours, coloured boxes and circles, text with its size,
 * bold, italic, colour and alignment (shrunk to fit its box), bullet points, simple tables and JPG or
 * PNG pictures. Charts, SmartArt and animations are not drawn. Nothing is uploaded. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const EMU = 12700; // EMU per point
  const NS = { a: 'http://schemas.openxmlformats.org/drawingml/2006/main', p: 'http://schemas.openxmlformats.org/presentationml/2006/main', r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships' };

  const xml = (u8) => new DOMParser().parseFromString(new TextDecoder('utf-8').decode(u8), 'application/xml');
  const kids = (el, ns, name) => el ? Array.from(el.childNodes).filter((n) => n.nodeType === 1 && n.namespaceURI === NS[ns] && n.localName === name) : [];
  const kid = (el, ns, name) => kids(el, ns, name)[0] || null;
  const deep = (el, ns, name) => (el ? Array.from(el.getElementsByTagNameNS(NS[ns], name)) : []);
  const path = (dir, target) => { const parts = (dir + '/' + target).split('/'), out = []; parts.forEach((p) => { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }); return out.join('/'); };
  function rels(files, partPath) {
    const i = partPath.lastIndexOf('/'), dir = partPath.slice(0, i), rp = dir + '/_rels/' + partPath.slice(i + 1) + '.rels', map = {};
    if (!files[rp]) return map;
    Array.from(xml(files[rp]).getElementsByTagName('Relationship')).forEach((r) => { map[r.getAttribute('Id')] = { target: r.getAttribute('TargetMode') === 'External' ? null : path(dir, r.getAttribute('Target')), type: r.getAttribute('Type') || '' }; });
    return map;
  }
  const colourOf = (el) => { const c = el && (deep(el, 'a', 'srgbClr')[0]); return c ? '#' + c.getAttribute('val') : null; };
  function xfrm(sp) {
    const x = deep(sp, 'a', 'xfrm')[0], off = x && kid(x, 'a', 'off'), ext = x && kid(x, 'a', 'ext');
    if (!off || !ext) return null;
    return { x: +off.getAttribute('x') / EMU, y: +off.getAttribute('y') / EMU, w: +ext.getAttribute('cx') / EMU, h: +ext.getAttribute('cy') / EMU };
  }
  const phOf = (sp) => { const ph = deep(sp, 'p', 'ph')[0]; return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') || '' } : null; };

  /** Read a .pptx into { w, h, slides: [{ bg, items: [...] }], skipped } with sizes in points. */
  async function readPptx(bytes) {
    const fflate = await PW.lib('fflate');
    let files;
    try { files = fflate.unzipSync(bytes); } catch (e) { throw new Error('This is not a .pptx file. Old .ppt files need to be saved as .pptx first.'); }
    if (!files['ppt/presentation.xml']) throw new Error('This file has no slides. Is it a PowerPoint .pptx file?');
    const pres = xml(files['ppt/presentation.xml']), sz = deep(pres, 'p', 'sldSz')[0];
    const W = sz ? +sz.getAttribute('cx') / EMU : 720, H = sz ? +sz.getAttribute('cy') / EMU : 405;
    const prel = rels(files, 'ppt/presentation.xml');
    const order = deep(pres, 'p', 'sldId').map((s) => prel[s.getAttributeNS(NS.r, 'id')]).filter((r) => r && r.target && files[r.target]).map((r) => r.target);
    const out = { w: W, h: H, slides: [], skipped: 0 };
    for (const sp of order) {
      const doc = xml(files[sp]), srel = rels(files, sp);
      const layoutPath = Object.values(srel).find((r) => /slideLayout/.test(r.type));
      const layout = layoutPath && files[layoutPath.target] ? xml(files[layoutPath.target]) : null;
      const lrel = layoutPath ? rels(files, layoutPath.target) : {};
      const masterPath = Object.values(lrel).find((r) => /slideMaster/.test(r.type));
      const master = masterPath && files[masterPath.target] ? xml(files[masterPath.target]) : null;
      const findPh = (ph) => {
        for (const d of [layout, master]) {
          if (!d) continue;
          const hit = deep(d, 'p', 'sp').find((s) => { const p = phOf(s); return p && ((ph.idx && p.idx === ph.idx) || p.type === ph.type || (ph.type === 'ctrTitle' && p.type === 'title')); });
          if (hit && xfrm(hit)) return xfrm(hit);
        }
        return null;
      };
      const bgOf = (d) => { const bg = d && deep(d, 'p', 'bg')[0]; return bg ? colourOf(kid(deep(bg, 'p', 'bgPr')[0], 'a', 'solidFill') || bg) : null; };
      const slide = { bg: bgOf(doc) || bgOf(layout) || bgOf(master) || '#ffffff', items: [] };
      const walk = (tree) => {
        for (const n of Array.from(tree.childNodes)) {
          if (n.nodeType !== 1) continue;
          if (n.localName === 'grpSp') { walk(n); continue; }
          if (n.localName === 'sp') {
            const ph = phOf(n), box = xfrm(n) || (ph && findPh(ph)) || (ph ? (/title/i.test(ph.type) ? { x: W * 0.07, y: H * 0.05, w: W * 0.86, h: H * 0.18 } : { x: W * 0.07, y: H * 0.26, w: W * 0.86, h: H * 0.66 }) : null);
            if (!box) continue;
            const spPr = kid(n, 'p', 'spPr'), fillEl = spPr && kid(spPr, 'a', 'solidFill'), geom = spPr && kid(spPr, 'a', 'prstGeom');
            const ln = spPr && kid(spPr, 'a', 'ln'), lineCol = ln && kid(ln, 'a', 'solidFill') ? colourOf(kid(ln, 'a', 'solidFill')) : null;
            const isTitle = ph && /title/i.test(ph.type), isBody = ph && (ph.type === 'body' || (!/title|sldNum|dt|ftr/.test(ph.type)));
            const paras = deep(n, 'a', 'p').map((p) => {
              const pPr = kid(p, 'a', 'pPr'), lvl = pPr ? +(pPr.getAttribute('lvl') || 0) : 0;
              const runs = Array.from(p.childNodes).filter((r) => r.nodeType === 1 && (r.localName === 'r' || r.localName === 'fld' || r.localName === 'br')).map((r) => {
                if (r.localName === 'br') return { text: '\n' };
                const rPr = kid(r, 'a', 'rPr'), t = kid(r, 'a', 't');
                return { text: t ? t.textContent : '', size: rPr && rPr.getAttribute('sz') ? +rPr.getAttribute('sz') / 100 : 0, bold: rPr && rPr.getAttribute('b') === '1', italic: rPr && rPr.getAttribute('i') === '1', colour: rPr ? colourOf(kid(rPr, 'a', 'solidFill')) : null };
              });
              const bullet = pPr && kid(pPr, 'a', 'buChar') ? kid(pPr, 'a', 'buChar').getAttribute('char') : (isBody && !(pPr && kid(pPr, 'a', 'buNone')) ? '•' : '');
              return { runs, lvl, align: pPr ? pPr.getAttribute('algn') || '' : '', bullet };
            }).filter((p) => p.runs.some((r) => r.text.trim()));
            slide.items.push({ kind: 'shape', box, fill: fillEl ? colourOf(fillEl) : null, line: lineCol, geom: geom ? geom.getAttribute('prst') : 'rect', paras, title: !!isTitle,
              anchor: (deep(n, 'a', 'bodyPr')[0] || { getAttribute: () => '' }).getAttribute('anchor') || (isTitle ? 'ctr' : 't') });
          } else if (n.localName === 'pic') {
            const blip = deep(n, 'a', 'blip')[0], r = blip && srel[blip.getAttributeNS(NS.r, 'embed')], box = xfrm(n);
            if (r && r.target && files[r.target] && box) {
              const ext = r.target.split('.').pop().toLowerCase();
              if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') slide.items.push({ kind: 'image', box, data: files[r.target], type: ext === 'png' ? 'png' : 'jpg' });
              else out.skipped++;
            }
          } else if (n.localName === 'graphicFrame') {
            const box = xfrm(n), rows = deep(n, 'a', 'tr');
            if (box && rows.length) slide.items.push({ kind: 'table', box, rows: rows.map((tr) => deep(tr, 'a', 'tc').map((tc) => deep(tc, 'a', 't').map((t) => t.textContent).join(''))) });
            else out.skipped++;
          }
        }
      };
      const tree = deep(doc, 'p', 'spTree')[0];
      if (tree) walk(tree);
      out.slides.push(slide);
    }
    if (!out.slides.length) throw new Error('No slides were found in this file.');
    return out;
  }

  /** Lay text into lines that fit a width. */
  function wrap(words, width) {
    const lines = []; let cur = [], w = 0;
    for (const t of words) {
      if (t.text === '\n') { lines.push(cur); cur = []; w = 0; continue; }
      if (cur.length && w + t.w > width && t.text.trim()) { while (cur.length && !cur[cur.length - 1].text.trim()) { w -= cur.pop().w; } lines.push(cur); cur = []; w = 0; if (!t.text.trim()) continue; }
      cur.push(t); w += t.w;
    }
    if (cur.length) lines.push(cur);
    return lines;
  }

  async function toPdf(deck, o) {
    o = o || {};
    const K = PW.pdfKit, L = await K.lib(), doc = await L.PDFDocument.create();
    const F = { r: await doc.embedFont(L.StandardFonts.Helvetica), b: await doc.embedFont(L.StandardFonts.HelveticaBold), i: await doc.embedFont(L.StandardFonts.HelveticaOblique), bi: await doc.embedFont(L.StandardFonts.HelveticaBoldOblique) };
    const col = (hex, dflt) => { const c = PW.hexToRgb(hex || dflt || '#000000'); return L.rgb(c.r / 255, c.g / 255, c.b / 255); };
    const lum = (hex) => { const c = PW.hexToRgb(hex || '#ffffff'); return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255; };
    const W = deck.w, H = deck.h;
    for (let si = 0; si < deck.slides.length; si++) {
      const s = deck.slides[si], page = doc.addPage([W, H]);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: col(s.bg) });
      const dfltText = lum(s.bg) < 0.45 ? '#ffffff' : '#1f1c18';
      for (const it of s.items) {
        const b = it.box, y0 = H - b.y - b.h;
        if (it.kind === 'image') {
          try { const img = it.type === 'png' ? await doc.embedPng(it.data) : await doc.embedJpg(it.data); page.drawImage(img, { x: b.x, y: y0, width: b.w, height: b.h }); } catch (e) { deck.skipped = (deck.skipped || 0) + 1; }
          continue;
        }
        if (it.kind === 'table') {
          const rows = it.rows, cols = Math.max(...rows.map((r) => r.length)), cw = b.w / cols, rh = Math.min(b.h / rows.length, 40), fs = Math.max(7, Math.min(14, rh * 0.45));
          rows.forEach((r, ri) => r.forEach((cell, ci) => {
            const x = b.x + ci * cw, y = H - b.y - (ri + 1) * rh;
            page.drawRectangle({ x, y, width: cw, height: rh, borderColor: col('#9a9184'), borderWidth: 0.6, color: ri === 0 ? col('#efe8dc') : undefined });
            let t = K.safeText(F.r, cell); while (t.length > 1 && F.r.widthOfTextAtSize(t, fs) > cw - 8) t = t.slice(0, -2) + '…';
            page.drawText(t, { x: x + 4, y: y + (rh - fs) / 2 + 1, size: fs, font: ri === 0 ? F.b : F.r, color: col(dfltText === '#ffffff' && ri ? '#ffffff' : '#1f1c18') });
          }));
          continue;
        }
        if (it.fill || it.line) {
          const opts = { color: it.fill ? col(it.fill) : undefined, borderColor: it.line ? col(it.line) : undefined, borderWidth: it.line ? 1 : 0 };
          if (it.geom === 'ellipse') page.drawEllipse({ x: b.x + b.w / 2, y: y0 + b.h / 2, xScale: b.w / 2, yScale: b.h / 2, ...opts });
          else page.drawRectangle({ x: b.x, y: y0, width: b.w, height: b.h, ...opts });
        }
        if (!it.paras.length) continue;
        const textDefault = it.fill ? (lum(it.fill) < 0.45 ? '#ffffff' : '#1f1c18') : dfltText;
        const pad = 7.2, inner = b.w - pad * 2;
        let scale = 1, layout;
        const lay = (k) => {
          const blocks = []; let total = 0;
          for (const p of it.paras) {
            const base = (it.title ? 40 : 18) * k, indent = p.lvl * 22 * k + (p.bullet ? 16 * k : 0);
            const words = [];
            p.runs.forEach((r) => {
              const font = r.bold && r.italic ? F.bi : r.bold || (it.title && !r.size) ? F.b : r.italic ? F.i : F.r, size = (r.size || (it.title ? 40 : 18)) * k;
              if (r.text === '\n') { words.push({ text: '\n', w: 0 }); return; }
              K.safeText(font, r.text).split(/(\s+)/).forEach((part) => { if (part) words.push({ text: part, w: font.widthOfTextAtSize(part, size), font, size, colour: r.colour }); });
            });
            const lines = wrap(words, Math.max(10, inner - indent));
            const lh = Math.max(base, ...words.map((w) => w.size || 0)) * 1.2;
            blocks.push({ p, lines, lh, indent, base });
            total += lines.length * lh + 6 * k;
          }
          return { blocks, total };
        };
        layout = lay(1);
        while (layout.total > b.h - pad && scale > 0.3) { scale -= 0.07; layout = lay(scale); }
        let y = it.anchor === 'ctr' ? y0 + b.h / 2 + layout.total / 2 : it.anchor === 'b' ? y0 + layout.total + pad : y0 + b.h - pad;
        for (const blk of layout.blocks) {
          blk.lines.forEach((line, li) => {
            y -= blk.lh;
            const lw = line.reduce((a, w) => a + w.w, 0);
            let x = b.x + pad + blk.indent;
            if (blk.p.align === 'ctr') x = b.x + (b.w - lw) / 2; else if (blk.p.align === 'r') x = b.x + b.w - pad - lw;
            if (li === 0 && blk.p.bullet) { const bs = blk.base * 0.9; page.drawText(K.safeText(F.r, blk.p.bullet) || '-', { x: x - 14 * scale, y: y + blk.lh * 0.2, size: bs, font: F.r, color: col(textDefault) }); }
            // draw runs of words in the same style together, so the text keeps its spaces when copied
            const groups = [];
            line.forEach((w) => { const g = groups[groups.length - 1]; if (g && g.font === w.font && g.size === w.size && g.colour === w.colour) { g.text += w.text; g.w += w.w; } else groups.push({ ...w }); });
            groups.forEach((g) => { const t = g.text.replace(/\s+$/, ''); if (t.trim()) page.drawText(t, { x, y: y + blk.lh * 0.2, size: g.size, font: g.font, color: col(g.colour || textDefault) }); x += g.w; });
          });
          y -= 6 * scale;
        }
      }
      if (o.numbers) page.drawText(String(si + 1), { x: W - 28, y: 12, size: 10, font: F.r, color: col(lum(s.bg) < 0.45 ? '#ffffff' : '#7b7369') });
    }
    doc.setTitle(o.title || 'Slides'); doc.setProducer('Pocketnimbus');
    return doc.save();
  }

  async function samplePptx() {
    const fflate = await PW.lib('fflate'), u = (s) => fflate.strToU8(s);
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const ns = 'xmlns:a="' + NS.a + '" xmlns:p="' + NS.p + '" xmlns:r="' + NS.r + '"';
    const sp = (id, x, y, w, hh, body, fill) => '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="s' + id + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + w + '" cy="' + hh + '"/></a:xfrm><a:prstGeom prst="rect"/>' + (fill ? '<a:solidFill><a:srgbClr val="' + fill + '"/></a:solidFill>' : '') + '</p:spPr><p:txBody><a:bodyPr/>' + body + '</p:txBody></p:sp>';
    const para = (t, o) => '<a:p>' + (o && o.bullet ? '<a:pPr><a:buChar char="•"/></a:pPr>' : o && o.center ? '<a:pPr algn="ctr"/>' : '') + '<a:r><a:rPr lang="en-US"' + (o && o.sz ? ' sz="' + o.sz + '"' : '') + (o && o.b ? ' b="1"' : '') + '>' + (o && o.col ? '<a:solidFill><a:srgbClr val="' + o.col + '"/></a:solidFill>' : '') + '</a:rPr><a:t>' + t + '</a:t></a:r></a:p>';
    const c = document.createElement('canvas'); c.width = 160; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#e0552e'; g.fillRect(0, 0, 160, 100); g.fillStyle = '#fff'; g.fillRect(20, 20, 50, 60);
    const png = new Uint8Array(await (await PW.encode(c, 'png')).arrayBuffer());
    const slide = (bg, shapes, extra) => head + '<p:sld ' + ns + '><p:cSld>' + (bg ? '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + bg + '"/></a:solidFill></p:bgPr></p:bg>' : '') + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' + shapes + (extra || '') + '</p:spTree></p:cSld></p:sld>';
    const pic = '<p:pic><p:nvPicPr><p:cNvPr id="9" name="pic"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill><p:spPr><a:xfrm><a:off x="6000000" y="1600000"/><a:ext cx="2400000" cy="1500000"/></a:xfrm></p:spPr></p:pic>';
    const files = {
      'ppt/presentation.xml': u(head + '<p:presentation ' + ns + '><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>'),
      'ppt/_rels/presentation.xml.rels': u(head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>'),
      'ppt/slides/slide1.xml': u(slide('1F1C18', sp(2, 600000, 1500000, 7900000, 1200000, para('Quarterly update', { sz: 4400, b: 1, center: 1 })) + sp(3, 600000, 2900000, 7900000, 600000, para('Made with Pocketnimbus', { sz: 2000, col: 'E0552E', center: 1 })))),
      'ppt/slides/slide2.xml': u(slide('FFFDF9', sp(2, 500000, 300000, 8100000, 800000, para('What changed', { sz: 3200, b: 1 })) + sp(3, 500000, 1300000, 5200000, 3000000, para('Sales grew 12%', { bullet: 1 }) + para('Two new shops opened', { bullet: 1 }) + para('Next: launch in March', { bullet: 1 })) + sp(4, 500000, 4400000, 2000000, 400000, para('Box', { sz: 1400, col: 'FFFFFF' }), '2F6FA8'), pic)),
      'ppt/slides/_rels/slide2.xml.rels': u(head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>'),
      'ppt/media/image1.png': png,
    };
    return new File([fflate.zipSync(files)], 'sample-slides.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }

  function mount(root) {
    let deck = null, src = null, pdfBytes = null;
    const state = { numbers: false };
    const api = {};
    const ready = PW.loadScript(KIT).then(() => {
      const K = PW.pdfKit;
      let thumbs, info, dl;
      const render = async () => {
        if (!deck) return;
        info.textContent = 'Building the PDF…';
        pdfBytes = await toPdf(deck, { numbers: state.numbers, title: src.base });
        PW.clear(thumbs);
        info.textContent = K.plural(deck.slides.length, 'slide') + ' · ' + Math.round(deck.w) + ' × ' + Math.round(deck.h) + ' pt' + (deck.skipped ? ' · ' + K.plural(deck.skipped, 'item') + ' (charts or other picture types) left out' : '');
        try { const v = await K.openView(pdfBytes); for (let n = 1; n <= Math.min(30, deck.slides.length); n++) thumbs.appendChild(h('figure', null, await K.thumb(v, n, 320), h('figcaption', null, 'Slide ' + n))); } catch (e) { thumbs.appendChild(h('p', null, 'Previews are not available here, but the PDF is ready.')); }
      };
      const sh = PW.shell(root, {
        mode: 'file', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', stage: false, icon: 'presentation',
        title: 'Drop a PowerPoint file (.pptx)', hint: 'Each slide becomes a PDF page. The file is read here and never uploaded.', sample: { name: 'Sample slides' },
        onReady(s) {
          thumbs = h('div', { class: 'grid-out' }); info = h('p', { class: 'panel-note' });
          s.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'Slides'), thumbs));
          s.panelBody.appendChild(PW.ui.panel([{ type: 'toggle', key: 'numbers', label: 'Slide numbers', hint: 'Print the slide number in the corner' }, { type: 'note', text: 'Text uses Helvetica, sized to fit each box. Charts and SmartArt are left out.' }], state, () => render()));
          dl = h('button', { type: 'button', class: 'btn btn-block btn-primary btn-download', onClick: () => { if (pdfBytes) PW.download(new Blob([pdfBytes], { type: 'application/pdf' }), K.fileName(src.base, '', 'pdf')); } }, PW.icon('download', 18), h('span', null, 'Download PDF'));
          s.footer.appendChild(h('div', { class: 'export' }, info, dl));
        },
        async onLoad(files) {
          const f = files[0]; src = { name: f.name, base: f.name.replace(/\.[^.]+$/, '') };
          if (/\.ppt$/i.test(f.name)) { info.textContent = ''; PW.clear(thumbs).appendChild(PW.ui.error('This is an old .ppt file. Open it in PowerPoint, Keynote or Google Slides, save it as .pptx, then drop it here.')); deck = null; return; }
          try { deck = await readPptx(new Uint8Array(await f.arrayBuffer())); await render(); }
          catch (e) { deck = null; PW.clear(thumbs).appendChild(PW.ui.error(e.message)); info.textContent = ''; }
        },
      });
      const baseLoad = sh.load;
      sh.load = async (files, smp) => baseLoad(smp ? [await samplePptx()] : files, null);
      Object.assign(api, { _load: (f, s) => sh.load(f, s), state, render });
      Object.defineProperty(api, 'deck', { get: () => deck }); Object.defineProperty(api, 'pdf', { get: () => pdfBytes });
      return api;
    });
    api.ready = ready;
    api.load = async (f, s) => (await ready)._load(f, s);
    return api;
  }

  PW.define('powerpoint-to-pdf', {
    mountWait: 1500,
    mount, readPptx, toPdf, samplePptx,
    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      const f = await samplePptx(), deck = await readPptx(new Uint8Array(await f.arrayBuffer()));
      const s2 = deck.slides[1];
      out.push({ name: 'reads slide size, order, text, bullets, boxes and the picture', ok: Math.round(deck.w) === 720 && Math.round(deck.h) === 405 && deck.slides.length === 2 && deck.slides[0].bg === '#1F1C18'
        && s2.items.some((i) => i.kind === 'image') && s2.items.find((i) => i.paras && i.paras.length === 3).paras[0].bullet === '•' && s2.items.some((i) => i.fill === '#2F6FA8'),
      info: deck.slides.map((s) => s.items.map((i) => i.kind).join('+')).join(' | ') });
      const bytes = await toPdf(deck, { numbers: true }), pdf = await L.PDFDocument.load(bytes), p = pdf.getPage(0);
      out.push({ name: 'one PDF page per slide at the slide size', ok: pdf.getPageCount() === 2 && Math.round(p.getWidth()) === 720 && Math.round(p.getHeight()) === 405, info: pdf.getPageCount() + ' pages ' + Math.round(p.getWidth()) + 'x' + Math.round(p.getHeight()) });
      const vk = await K.view(), vdoc = await K.openView(bytes), tx = await (await vdoc.getPage(2)).getTextContent(), text = tx.items.map((i) => i.str).join(' ');
      out.push({ name: 'slide text is real, selectable text', ok: /What changed/.test(text) && /Sales grew 12%/.test(text) && /Next: launch in March/.test(text), info: text.slice(0, 120) });
      let bad = ''; try { await readPptx(new Uint8Array([1, 2, 3])); } catch (e) { bad = e.message; }
      out.push({ name: 'a file that is not a .pptx gets a plain message', ok: /not a \.pptx/.test(bad), info: bad });
      const root = document.createElement('div'); document.body.appendChild(root);
      const api = mount(root); await api.ready; await api.load(null, true); await new Promise((r) => setTimeout(r, 200));
      out.push({ name: 'UI: the sample turns into a 2-page PDF', ok: !!api.pdf && api.deck.slides.length === 2 && !!root.querySelector('.btn-download'), info: api.pdf ? api.pdf.length + ' bytes' : 'no pdf: ' + root.textContent.slice(0, 200) });
      root.remove();
      return out;
    },
  });
})(window.PW);
