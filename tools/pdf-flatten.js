/* Flatten PDF: turns filled-in form fields into ordinary page content, so the answers can no longer be
 * changed and look the same in every reader. It can also remove comments, highlights and other notes that
 * sit on top of the pages. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';

  /** Counts form fields and annotations by kind: { fields, links, widgets, notes } */
  async function census(K, doc) {
    const L = await K.lib();
    let fields = 0;
    try { fields = doc.getForm().getFields().length; } catch (e) { fields = 0; }
    let links = 0, widgets = 0, notes = 0;
    for (const page of doc.getPages()) {
      const annots = page.node.Annots();
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i++) {
        const a = annots.lookupMaybe(i, L.PDFDict), sub = a && a.get(L.PDFName.of('Subtype'));
        const kind = sub ? String(sub).replace('/', '') : '';
        if (kind === 'Link') links++; else if (kind === 'Widget') widgets++; else if (kind && kind !== 'Popup') notes++;
      }
    }
    return { fields, links, widgets, notes };
  }

  /** o: { fields, notes, keepLinks }. Returns { flattened, removed } */
  async function flatten(K, doc, o) {
    const L = await K.lib();
    let flattened = 0, removed = 0;
    if (o.fields !== false) {
      let form = null;
      try { form = doc.getForm(); } catch (e) { form = null; }
      const n = form ? form.getFields().length : 0;
      if (n) {
        try { form.flatten(); } catch (e) {
          // some writers leave fields without a font pdf-lib can use: flatten with the looks they already have
          form.flatten({ updateFieldAppearances: false });
        }
        flattened = n;
      }
    }
    if (o.notes) {
      for (const page of doc.getPages()) {
        const annots = page.node.Annots();
        if (!annots) continue;
        const keep = [];
        for (let i = 0; i < annots.size(); i++) {
          const ref = annots.get(i), a = annots.lookupMaybe(i, L.PDFDict), sub = a && a.get(L.PDFName.of('Subtype'));
          const kind = sub ? String(sub).replace('/', '') : '';
          if (!a) continue;                  // a leftover reference to an object that is gone
          if ((kind === 'Link' && o.keepLinks !== false) || kind === 'Widget') keep.push(ref); else removed++;
        }
        if (keep.length) page.node.set(L.PDFName.of('Annots'), doc.context.obj(keep));
        else page.node.delete(L.PDFName.of('Annots'));
      }
    }
    return { flattened, removed };
  }

  function spec(K) {
    const st = { info: null };
    return {
      id: 'pdf-flatten', title: 'Drop a PDF to flatten it', icon: 'layers',
      hint: 'Fixes filled-in form answers onto the page so they can no longer be changed.',
      grid: { select: false },
      defaults: { fields: true, notes: false, keepLinks: true },
      controls: [
        { type: 'section', label: 'Flatten' },
        { type: 'toggle', key: 'fields', label: 'Form fields', hint: 'Typed answers, ticks and choices become part of the page.' },
        { type: 'toggle', key: 'notes', label: 'Remove comments and notes', hint: 'Highlights, sticky notes, stamps and drawings added on top of the pages.' },
        { type: 'toggle', key: 'keepLinks', label: 'Keep links', when: (s) => s.notes },
      ],
      async onLoad(c) { st.info = await census(K, c.doc); c.refresh(); },
      summary: (c) => {
        const i = st.info;
        if (!i) return '';
        const parts = [i.fields ? K.plural(i.fields, 'form field') : 'No form fields'];
        if (i.notes) parts.push(K.plural(i.notes, 'comment or note'));
        if (i.links) parts.push(K.plural(i.links, 'link'));
        return parts.join(', ') + ' found.';
      },
      actions: [{
        label: () => 'Flatten and download', icon: 'download', primary: true,
        enabled: (c) => !!(c.o.fields || c.o.notes),
        async run(c) {
          const d = await K.load(c.src.bytes), r = await flatten(K, d, c.o);
          if (!r.flattened && !r.removed) throw new Error(st.info && !st.info.fields && !st.info.notes ? 'This PDF has no form fields or comments to flatten.' : 'Nothing was changed. Try turning on another option.');
          const note = [r.flattened ? K.plural(r.flattened, 'field') + ' flattened' : '', r.removed ? K.plural(r.removed, 'note') + ' removed' : ''].filter(Boolean).join(', ');
          return { blob: await K.save(d), name: K.fileName(c.src.base, '-flat'), note };
        },
      }],
    };
  }

  /** A small fillable form for the tests. */
  async function sampleForm(K) {
    const L = await K.lib(), d = await L.PDFDocument.create();
    const page = d.addPage([595.28, 841.89]), font = await d.embedFont(L.StandardFonts.Helvetica);
    page.drawText('Sample form', { x: 60, y: 770, size: 22, font });
    page.drawText('Name', { x: 60, y: 712, size: 12, font });
    const form = d.getForm();
    const name = form.createTextField('name'); name.setText('Ada Lovelace'); name.addToPage(page, { x: 120, y: 700, width: 260, height: 26 });
    const ok = form.createCheckBox('agree'); ok.check(); ok.addToPage(page, { x: 60, y: 650, width: 18, height: 18 });
    page.drawText('I would like the newsletter', { x: 86, y: 654, size: 12, font });
    const note = d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [400, 760, 420, 780], Contents: L.PDFHexString.fromText('A sticky note') });
    const link = d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 600, 200, 620], Border: [0, 0, 0], A: { S: 'URI', URI: L.PDFString.of('https://example.com/') } });
    const annots = page.node.Annots();
    annots.push(d.context.register(note)); annots.push(d.context.register(link));
    return new File([await d.save()], 'sample-form.pdf', { type: 'application/pdf' });
  }

  PW.define('pdf-flatten', {
    testFiles: ['pages-10.pdf'], mountWait: 1500,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => PW.pdfKit.tool(spec(PW.pdfKit)).mount(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    census, flatten, sampleForm,

    async selfTest(t) {
      await PW.loadScript(KIT);
      const K = PW.pdfKit, out = [];
      const formFile = await sampleForm(K), bytes = new Uint8Array(await formFile.arrayBuffer());

      const before = await census(K, await K.load(bytes));
      out.push({ name: 'sample form has 2 fields, a note and a link', ok: before.fields === 2 && before.notes === 1 && before.links === 1, info: JSON.stringify(before) });

      const d = await K.load(bytes), r = await flatten(K, d, { fields: true, notes: false });
      const ri = await K.inspect(await K.save(d)), after = await census(K, ri.doc);
      out.push({ name: 'fields flattened: none left, typed answer is now page text', ok: r.flattened === 2 && after.fields === 0 && after.widgets === 0 && /Ada Lovelace/.test(ri.texts[0]) && after.notes === 1, info: JSON.stringify(after) + ' ' + ri.texts[0].slice(0, 50) });

      const d2 = await K.load(bytes); await flatten(K, d2, { fields: false, notes: true, keepLinks: true });
      const a2 = await census(K, d2);
      out.push({ name: 'remove notes keeps the link and the fields', ok: a2.notes === 0 && a2.links === 1 && a2.fields === 2, info: JSON.stringify(a2) });
      const d3 = await K.load(bytes); const r3 = await flatten(K, d3, { fields: true, notes: true, keepLinks: false });
      const a3 = await census(K, d3);
      out.push({ name: 'everything off the page when links are not kept', ok: a3.notes === 0 && a3.links === 0 && a3.fields === 0 && r3.removed === 2, info: JSON.stringify(a3) });

      const m = await K.mountForTest(t, this, [formFile]);
      await t.sleep(80);
      m.api.set('fields', true); m.api.set('notes', false);
      const dl = await m.run(0);
      const ru = dl[0] ? await K.inspect(dl[0].blob) : null;
      out.push({ name: 'UI: download is flat and named -flat', ok: !!ru && (await census(K, ru.doc)).fields === 0 && dl[0].name === 'sample-form-flat.pdf', info: dl[0] ? dl[0].name : 'none' });
      m.done();
      return out;
    },
  });
})(window.PW);
