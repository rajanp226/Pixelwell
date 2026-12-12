/* PDF Attachments: see the files tucked inside a PDF, save them, remove them, or tuck new files in.
 * Reads both kinds: the PDF's own file list and files pinned to a page as a note. Everything stays on the device.
 * Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);
  const MAX_ADD = 100 * 1024 * 1024;

  PW.addStyle('pdf-attachments', `
    .pat-list { display: grid; gap: 8px; }
    .pat-row { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); }
    .pat-row.gone { opacity: .5; }
    .pat-row.gone .pat-name { text-decoration: line-through; }
    .pat-row.new { border-color: var(--sky); }
    .pat-name { font-weight: 600; word-break: break-all; }
    .pat-meta { font-size: 12.5px; color: var(--muted); }
    .pat-acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
    .pat-empty { color: var(--muted); padding: 14px 4px; }
  `);

  const text = (L, v) => { try { return v instanceof L.PDFString || v instanceof L.PDFHexString ? v.decodeText() : ''; } catch (e) { return ''; } };
  const look = (doc, v) => { try { return doc.context.lookup(v); } catch (e) { return null; } };
  /** A safe file name to save under: no folders, no odd characters. */
  const safeName = (n) => String(n || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '').trim().slice(0, 180) || 'attachment';
  function pdfDate(s) {
    const m = String(s || '').match(/^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], (+m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0, +m[6] || 0));
    return isNaN(d) ? null : d;
  }

  /** Read one file specification -> { name, desc, mime, date, bytes } or null */
  function readSpec(L, doc, spec) {
    spec = look(doc, spec);
    if (!(spec instanceof L.PDFDict)) return null;
    const name = text(L, spec.get(L.PDFName.of('UF'))) || text(L, spec.get(L.PDFName.of('F'))) || text(L, spec.get(L.PDFName.of('DOS'))) || 'attachment';
    const ef = look(doc, spec.get(L.PDFName.of('EF')));
    if (!(ef instanceof L.PDFDict)) return { name, desc: text(L, spec.get(L.PDFName.of('Desc'))), missing: true };
    const stream = look(doc, ef.get(L.PDFName.of('UF')) || ef.get(L.PDFName.of('F')));
    let bytes = null;
    try { if (stream instanceof L.PDFRawStream) bytes = L.decodePDFRawStream(stream).decode(); else if (stream && stream.getContents) bytes = stream.getContents(); } catch (e) { bytes = null; }
    const dict = stream && stream.dict, sub = dict && dict.get(L.PDFName.of('Subtype'));
    const params = dict && look(doc, dict.get(L.PDFName.of('Params')));
    const date = params instanceof L.PDFDict ? pdfDate(text(L, params.get(L.PDFName.of('ModDate'))) || text(L, params.get(L.PDFName.of('CreationDate')))) : null;
    return { name, desc: text(L, spec.get(L.PDFName.of('Desc'))), mime: sub instanceof L.PDFName ? sub.decodeText() : '', date, bytes, missing: !bytes };
  }

  /** Walk a name tree -> [{ key, value }] */
  function walkNames(L, doc, node, out, depth) {
    node = look(doc, node); out = out || [];
    if (!(node instanceof L.PDFDict) || (depth || 0) > 20) return out;
    const names = look(doc, node.get(L.PDFName.of('Names')));
    if (names instanceof L.PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) out.push({ key: names.get(i), value: names.get(i + 1) });
    const kids = look(doc, node.get(L.PDFName.of('Kids')));
    if (kids instanceof L.PDFArray) for (let i = 0; i < kids.size(); i++) walkNames(L, doc, kids.get(i), out, (depth || 0) + 1);
    return out;
  }

  /** Everything attached: [{ id, kind: 'list'|'page', page, name, desc, mime, date, bytes, size, ref }] */
  async function list(K, doc) {
    const L = await K.lib(), out = [];
    const namesDict = look(doc, doc.catalog.get(L.PDFName.of('Names')));
    const tree = namesDict instanceof L.PDFDict ? namesDict.get(L.PDFName.of('EmbeddedFiles')) : null;
    walkNames(L, doc, tree).forEach((e, i) => {
      const r = readSpec(L, doc, e.value);
      if (r) out.push(Object.assign(r, { id: 'l' + i, kind: 'list', key: text(L, look(doc, e.key)), value: e.value, size: r.bytes ? r.bytes.length : 0 }));
    });
    doc.getPages().forEach((p, pi) => {
      const annots = look(doc, p.node.get(L.PDFName.of('Annots')));
      if (!(annots instanceof L.PDFArray)) return;
      for (let i = 0; i < annots.size(); i++) {
        const a = look(doc, annots.get(i));
        if (!(a instanceof L.PDFDict)) continue;
        const st = a.get(L.PDFName.of('Subtype'));
        if (!(st instanceof L.PDFName) || st.decodeText() !== 'FileAttachment') continue;
        const r = readSpec(L, doc, a.get(L.PDFName.of('FS')));
        if (r) out.push(Object.assign(r, { id: 'p' + pi + '-' + i, kind: 'page', page: pi, annot: annots.get(i), desc: r.desc || text(L, a.get(L.PDFName.of('Contents'))), size: r.bytes ? r.bytes.length : 0 }));
      }
    });
    return out;
  }

  const pdfDateOf = (d) => { const p = (n) => String(n).padStart(2, '0'); return 'D:' + d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z'; };

  /** Apply removals and additions to a fresh copy. remove: Set of ids; add: [{ name, bytes, mime, date, desc }] */
  async function apply(K, bytes, items, remove, add, o) {
    const L = await K.lib(), doc = await K.load(bytes), ctx = doc.context;
    const current = await list(K, doc), gone = current.filter((it) => remove.has(it.id));
    // files pinned to pages: take the note off the page
    for (const it of gone.filter((x) => x.kind === 'page')) {
      const page = doc.getPage(it.page), annots = look(doc, page.node.get(L.PDFName.of('Annots')));
      if (!(annots instanceof L.PDFArray)) continue;
      const keep = annots.asArray().filter((r) => r !== it.annot && !(r instanceof L.PDFRef && it.annot instanceof L.PDFRef && r.toString() === it.annot.toString()));
      page.node.set(L.PDFName.of('Annots'), ctx.obj(keep));
    }
    // the file list: rebuild it, sorted, from what stays plus what is new
    const goneVals = new Set(gone.filter((x) => x.kind === 'list').map((x) => String(x.value)));
    const entries = current.filter((x) => x.kind === 'list' && !goneVals.has(String(x.value))).map((x) => ({ key: x.key || x.name, value: x.value }));
    const taken = new Set(entries.map((e) => e.key.toLowerCase()));
    for (const f of add) {
      let name = safeName(f.name), n = 2;
      const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
      while (taken.has(name.toLowerCase())) name = stem + ' (' + (n++) + ')' + ext;
      taken.add(name.toLowerCase());
      const when = f.date instanceof Date && !isNaN(f.date) ? f.date : new Date();
      const params = { Size: f.bytes.length, ModDate: L.PDFString.of(pdfDateOf(when)) };
      const streamDict = { Type: 'EmbeddedFile', Params: params };
      if (f.mime && /^[\w.+-]+\/[\w.+-]+$/.test(f.mime)) streamDict.Subtype = f.mime;
      const sref = ctx.register(ctx.flateStream(f.bytes, streamDict));
      const spec = ctx.obj({ Type: 'Filespec', F: L.PDFString.of(name.replace(/[^\x20-\x7e]/g, '_')), UF: L.PDFHexString.fromText(name), EF: { F: sref, UF: sref }, AFRelationship: 'Unspecified' });
      if (f.desc) spec.set(L.PDFName.of('Desc'), L.PDFHexString.fromText(String(f.desc)));
      const fref = ctx.register(spec);
      entries.push({ key: name, value: fref, isNew: true });
    }
    entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    let namesDict = look(doc, doc.catalog.get(L.PDFName.of('Names')));
    if (entries.length) {
      if (!(namesDict instanceof L.PDFDict)) { namesDict = ctx.obj({}); doc.catalog.set(L.PDFName.of('Names'), namesDict); }
      const arr = [];
      entries.forEach((e) => { arr.push(L.PDFHexString.fromText(e.key)); arr.push(e.value); });
      namesDict.set(L.PDFName.of('EmbeddedFiles'), ctx.obj({ Names: arr }));
    } else if (namesDict instanceof L.PDFDict) {
      namesDict.delete(L.PDFName.of('EmbeddedFiles'));
      if (!namesDict.keys().length) doc.catalog.delete(L.PDFName.of('Names'));
    }
    // the "associated files" list must not point at removed files, and should list new ones
    const af = look(doc, doc.catalog.get(L.PDFName.of('AF')));
    if (af instanceof L.PDFArray || entries.some((e) => e.isNew)) {
      const keep = af instanceof L.PDFArray ? af.asArray().filter((r) => !goneVals.has(String(r))) : [];
      entries.filter((e) => e.isNew).forEach((e) => keep.push(e.value));
      if (keep.length) doc.catalog.set(L.PDFName.of('AF'), ctx.obj(keep)); else doc.catalog.delete(L.PDFName.of('AF'));
    }
    if (o && o.openPanel) doc.catalog.set(L.PDFName.of('PageMode'), L.PDFName.of(entries.length || current.some((x) => x.kind === 'page' && !remove.has(x.id)) ? 'UseAttachments' : 'UseNone'));
    return doc;
  }

  const mimeFor = (f) => f.type || ({ txt: 'text/plain', csv: 'text/csv', json: 'application/json', xml: 'application/xml', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', zip: 'application/zip', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }[String(f.name || '').split('.').pop().toLowerCase()] || '');

  async function sample(K) {
    const L = await K.lib(), doc = await K.load(await K.bytesOf(await K.samplePdf(3)));
    const enc = new TextEncoder();
    await doc.attach(enc.encode('Item,Qty,Price\nTent,1,120\nLamp,2,18\n'), 'packing-list.csv', { mimeType: 'text/csv', description: 'What to bring', modificationDate: new Date(Date.UTC(2026, 2, 3)) });
    await doc.attach(enc.encode('Meet at the north gate at 9.\n'), 'notes.txt', { mimeType: 'text/plain', modificationDate: new Date(Date.UTC(2026, 2, 4)) });
    return new File([await doc.save()], 'trip-with-attachments.pdf', { type: 'application/pdf' });
  }

  function mountTool(root) {
    const K = PW.pdfKit;
    const o = Object.assign({ openPanel: false }, PW.store.get('opts:pdf-attachments', {}));
    let src = null, items = [], remove = new Set(), add = [], listEl, info, progress, resultEl, zipBtn, dlBtn, busy = false, last = null, lastSample = 0;
    const changed = () => remove.size > 0 || add.length > 0;

    function saveOne(it) {
      if (!it.bytes) { PW.toast((it.name || 'This file') + ' has no data inside the PDF to save.', 'error'); return; }
      PW.download(new Blob([it.bytes], { type: it.mime || 'application/octet-stream' }), safeName(it.name));
    }
    function paint() {
      if (!listEl) return;
      PW.clear(listEl);
      const all = items.concat(add.map((f, i) => Object.assign({ id: 'n' + i, isNew: true, size: f.bytes.length }, f)));
      if (!all.length) listEl.appendChild(h('div', { class: 'pat-empty' }, src ? 'This PDF has no attached files. Add some below.' : 'Drop a PDF to see its attachments.'));
      all.forEach((it) => {
        const off = remove.has(it.id), where = it.isNew ? 'New, added now' : it.kind === 'page' ? 'Pinned to page ' + (it.page + 1) : 'In the file list';
        const meta = [where, it.missing ? 'no data inside' : PW.formatBytes(it.size), it.date ? it.date.toISOString().slice(0, 10) : '', it.desc || ''].filter(Boolean).join(' · ');
        listEl.appendChild(h('div', { class: 'pat-row' + (off ? ' gone' : '') + (it.isNew ? ' new' : '') },
          PW.icon('paperclip', 18),
          h('div', null, h('div', { class: 'pat-name' }, safeName(it.name)), h('div', { class: 'pat-meta' }, meta)),
          h('div', { class: 'pat-acts' },
            it.isNew ? null : h('button', { type: 'button', class: 'btn btn-soft btn-sm', disabled: !it.bytes, onClick: () => saveOne(it) }, PW.icon('download', 15), 'Save'),
            it.isNew ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { add.splice(+it.id.slice(1), 1); paint(); } }, 'Take out')
              : h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { if (off) remove.delete(it.id); else remove.add(it.id); paint(); } }, off ? 'Keep' : 'Remove'))));
      });
      const kept = items.filter((x) => !remove.has(x.id)).length + add.length;
      if (info) info.textContent = !src ? '' : changed() ? (remove.size ? K.plural(remove.size, 'file') + ' to remove' : '') + (remove.size && add.length ? ', ' : '') + (add.length ? K.plural(add.length, 'file') + ' to add' : '') + '. The PDF will have ' + K.plural(kept, 'attachment') + '.' : items.length ? K.plural(items.length, 'attached file') + ' found.' : '';
      if (zipBtn) zipBtn.disabled = busy || !items.some((x) => x.bytes);
      if (dlBtn) dlBtn.disabled = busy || !src || !(changed() || o.openPanel);
    }
    async function addFiles(files) {
      let total = add.reduce((s, f) => s + f.bytes.length, 0);
      for (const f of files) {
        if (total + f.size > MAX_ADD) { PW.toast((f.name || 'A file') + ' was left out: new attachments are limited to 100 MB in all.', 'error'); continue; }
        const bytes = new Uint8Array(await f.arrayBuffer());
        add.push({ name: f.name || 'attachment', bytes, mime: mimeFor(f), date: f.lastModified ? new Date(f.lastModified) : new Date() });
        total += bytes.length;
      }
      paint();
    }

    const api = {
      opts: o,
      get items() { return items; }, get remove() { return remove; }, get adding() { return add; }, get last() { return last; },
      addFiles, saveOne,
      async load(files, smp) { return sh.load(files, smp); },
      async saveAll() {
        const files = items.filter((x) => x.bytes).map((x) => ({ name: safeName(x.name), blob: new Blob([x.bytes], { type: x.mime || 'application/octet-stream' }) }));
        if (!files.length) return null;
        if (files.length === 1) { PW.download(files[0].blob, files[0].name); last = files[0]; return last; }
        const z = await PW.zip(files), name = K.fileName(src.base, '-attachments', 'zip');
        PW.download(z, name); last = { blob: z, name };
        PW.clear(resultEl).append('Saved ', h('b', null, name), ' · ' + K.plural(files.length, 'file') + ' · ' + PW.formatBytes(z.size));
        return last;
      },
      async download() {
        if (busy || !src) return null;
        busy = true; paint();
        try {
          progress.set(0.4, 'Updating attachments');
          const d = await apply(K, src.bytes, items, remove, add, o), blob = await K.save(d), name = K.fileName(src.base, '-attachments');
          PW.download(blob, name); last = { blob, name }; progress.done();
          PW.clear(resultEl).append('Saved ', h('b', null, name), ' · ' + PW.formatBytes(blob.size));
          return last;
        } catch (e) { progress.done(); PW.toast(e.message || String(e), 'error'); return null; } finally { busy = false; paint(); }
      },
    };

    const sh = PW.shell(root, {
      mode: 'file', accept: '.pdf,application/pdf', stage: false, icon: 'paperclip',
      title: 'Drop a PDF to see its attachments', hint: 'See, save, remove or add the files inside a PDF. Everything stays on your device.',
      sample: { name: 'A sample PDF with two files inside' },
      onReady(s) {
        const picker = h('input', { type: 'file', multiple: true, hidden: true });
        picker.addEventListener('change', () => { if (picker.files.length) addFiles(Array.from(picker.files)); picker.value = ''; });
        listEl = h('div', { class: 'pat-list' });
        s.main.appendChild(h('div', { class: 'out-card' }, h('div', { class: 'pk-head' }, h('h3', null, 'Attachments'), h('div', { class: 'pk-tools' },
          h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => picker.click() }, PW.icon('plus', 15), 'Add files'), picker)), listEl));
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'toggle', key: 'openPanel', label: 'Open the attachments panel when the PDF opens' },
          { type: 'note', text: 'Files can sit in the PDF\'s file list or be pinned to a page as a note. Both kinds show here. Save never changes the PDF; only the download below does.' },
          { type: 'note', text: 'Attachments can hold anything, so only open files from people you trust.' },
        ], o, () => { PW.store.set('opts:pdf-attachments', o); paint(); }));
        info = h('div', { class: 'pk-result' }); progress = PW.ui.progress(); resultEl = h('div', { class: 'pk-result' });
        zipBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('download', 18), h('span', null, 'Save all attachments'));
        zipBtn.addEventListener('click', () => api.saveAll());
        dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Download updated PDF'));
        dlBtn.addEventListener('click', () => api.download());
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), info, zipBtn, dlBtn, progress, resultEl));
        paint();
      },
      async onLoad(files) {
        const f = files[0];
        try {
          const r = await K.readFile(f), doc = await K.load(r.bytes);
          src = r; items = await list(K, doc); remove = new Set(); add = []; last = null;
          if (resultEl) PW.clear(resultEl);
        } catch (e) { PW.toast(e.message || String(e), 'error'); src = null; items = []; if (sh.ws) sh.ws.reset.click(); }
        paint();
      },
      onReset() { src = null; items = []; remove = new Set(); add = []; last = null; paint(); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, smp) => {
      if (smp) {
        if (Date.now() - lastSample < 3000) return;
        lastSample = Date.now();
        try { files = [await sample(K)]; } catch (e) { PW.toast(e.message, 'error'); return; }
      }
      return baseLoad(files, null);
    };
    return api;
  }

  PW.define('pdf-attachments', {
    testFiles: ['pages-10.pdf'], mountWait: 900,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountTool(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    list, apply, safeName,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, L = await K.lib(), out = [];
      // A PDF with one file in the list and one pinned to page 2
      const base = await K.load(await K.bytesOf(await K.samplePdf(3)));
      await base.attach(new TextEncoder().encode('a,b\n1,2\n'), 'data.csv', { mimeType: 'text/csv', description: 'Numbers', modificationDate: new Date(Date.UTC(2026, 0, 5)) });
      const ctx = base.context, pinned = ctx.register(ctx.flateStream(new TextEncoder().encode('pinned note body'), { Type: 'EmbeddedFile', Params: { Size: 16 } }));
      const fs = ctx.obj({ Type: 'Filespec', F: L.PDFString.of('memo.txt'), EF: { F: pinned } });
      const annot = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [50, 50, 70, 70], FS: fs, Contents: L.PDFHexString.fromText('See memo') }));
      base.getPage(1).node.set(L.PDFName.of('Annots'), ctx.obj([annot]));
      const file = new File([await base.save()], 'pack.pdf', { type: 'application/pdf' });

      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      await api.load([file]); await t.sleep(200);
      const its = api.items, csv = its.find((x) => x.name === 'data.csv'), memo = its.find((x) => x.name === 'memo.txt');
      out.push({ name: 'finds the file in the list and the one pinned to page 2, with their contents', ok: its.length === 2 && !!csv && csv.kind === 'list' && new TextDecoder().decode(csv.bytes) === 'a,b\n1,2\n' && csv.desc === 'Numbers' && csv.mime === 'text/csv' && !!memo && memo.page === 1 && new TextDecoder().decode(memo.bytes) === 'pinned note body' && memo.desc === 'See memo', info: its.map((x) => x.name + ' ' + x.size + 'B').join(', ') });

      let n0 = t.downloads.length;
      await api.saveAll();
      const z = t.downloads.slice(n0)[0];
      const fflate = await PW.lib('fflate'), unz = z ? fflate.unzipSync(new Uint8Array(await z.blob.arrayBuffer())) : {};
      out.push({ name: 'save all gives a ZIP with both files as they were', ok: !!z && z.name === 'pack-attachments.zip' && new TextDecoder().decode(unz['data.csv'] || new Uint8Array()) === 'a,b\n1,2\n' && !!unz['memo.txt'], info: Object.keys(unz).join(', ') });

      // remove the pinned one, add two new files (one with a clashing name)
      api.remove.add(memo.id);
      await api.addFiles([new File(['hello'], 'readme.txt', { type: 'text/plain' }), new File(['x,y'], 'data.csv', { type: 'text/csv' })]);
      n0 = t.downloads.length;
      const res = await api.download(), dl = t.downloads.slice(n0)[0];
      const back = dl ? await K.load(await K.bytesOf(dl.blob)) : null, again = back ? await list(K, back) : [];
      const names = again.map((x) => x.name).join(',');
      const annots2 = back ? back.getPage(1).node.get(L.PDFName.of('Annots')) : null;
      out.push({ name: 'download removes the pinned file and adds the new ones, renaming a clash', ok: !!res && dl.name === 'pack-attachments.pdf' && names === 'data (2).csv,data.csv,readme.txt' && again.every((x) => x.kind === 'list') && new TextDecoder().decode(again.find((x) => x.name === 'readme.txt').bytes) === 'hello' && (!annots2 || back.context.lookup(annots2).size() === 0) && back.getPageCount() === 3, info: names });

      // what pdf.js (the reader in browsers) sees
      const v = await K.openView(new Uint8Array(await dl.blob.arrayBuffer()));
      const att = await v.getAttachments(); v.destroy();
      out.push({ name: 'a PDF reader lists the three attachments', ok: !!att && Object.keys(att).length === 3 && new TextDecoder().decode(att['readme.txt'].content) === 'hello', info: att ? Object.keys(att).join(', ') : 'none' });

      // remove everything: the file list goes away cleanly
      const all = new Set(again.map((x) => x.id));
      const d2 = await apply(K, new Uint8Array(await dl.blob.arrayBuffer()), again, all, [], {});
      const l2 = await list(K, d2), names2 = d2.catalog.get(L.PDFName.of('Names'));
      out.push({ name: 'removing all leaves no attachment list behind', ok: l2.length === 0 && !names2 && !d2.catalog.get(L.PDFName.of('AF')), info: l2.length + ' left' });
      host.remove();
      return out;
    },
  });
})(window.PW);
