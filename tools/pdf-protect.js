/* Protect PDF: add a password that is needed to open the PDF (AES-256), with optional limits on printing,
 * copying and changes. Uses tools/_pdf-kit.js and tools/_pdf-crypt.js. Nothing leaves your device. */
(function (PW) {
  'use strict';
  const load = () => PW.loadScript('tools/_pdf-kit.js').then(() => PW.loadScript('tools/_pdf-crypt.js'));

  function cfg(C) {
    return {
      id: 'pdf-protect', title: 'Drop a PDF to protect', icon: 'lock', label: 'Protect and download', buttonIcon: 'lock',
      hint: 'Add a password that is needed to open it. Everything stays on your device.',
      sample: (K) => K.samplePdf(3),
      defaults: { pw: '', pw2: '', owner: '', print: true, copy: true, modify: true, annotate: true, fill: true, assemble: true },
      persist: ['print', 'copy', 'modify', 'annotate', 'fill', 'assemble'],
      controls: [
        C.pwField('pw', 'Password to open', { placeholder: 'Choose a password' }),
        C.pwField('pw2', 'Type it again'),
        { type: 'note', text: 'Keep the password somewhere safe. Nobody, including us, can open the PDF without it.' },
        { type: 'section', label: 'Limits (optional)' },
        C.pwField('owner', 'Permissions password', { hint: 'Needed to lift the limits below. Leave it empty to use the open password, which means no limits for anyone who can open it.' }),
        ...C.permToggles(['print', 'copy', 'modify', 'annotate', 'fill', 'assemble']),
        { type: 'note', text: 'Limits are honoured by most PDF apps, but some ignore them. The open password is the real protection.' },
      ],
      ready(o, st) {
        if (st) return 'This PDF already has a lock. Use Change PDF Password or Unlock PDF instead.';
        if (!o.pw) return 'Type a password to open the PDF.';
        if (o.pw !== o.pw2) return 'The two passwords don’t match yet.';
        return '';
      },
      summary(o) {
        const lim = o.owner && o.owner !== o.pw && C.PERMS.some(([k]) => k in o && !o[k]);
        return 'Locks the PDF with AES 256-bit' + (lim ? ' and adds limits.' : '.') + (o.pw.length < 6 ? ' A short password is easy to guess.' : '');
      },
      async run(bytes, o, st, src) {
        const K = PW.pdfKit, doc = await K.load(bytes);
        const out = await C.lock(doc, { userPassword: o.pw, ownerPassword: o.owner || o.pw, allow: C.allowFrom(o) });
        return { blob: new Blob([out], { type: 'application/pdf' }), name: K.fileName(C.baseName(src), '-protected'), note: 'password added' };
      },
    };
  }

  PW.define('pdf-protect', {
    testFiles: ['pages-10.pdf'], mountWait: 900,
    mount(root) {
      const ready = load().then(() => PW.pdfCrypt.mountTool(root, cfg(PW.pdfCrypt)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      await load();
      const K = PW.pdfKit, C = PW.pdfCrypt, out = [];
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      await api.load([t.files['pages-10.pdf']]);
      const btn = () => api.shell.footer.querySelector('.btn-download');
      api.set('pw', 'Tulip 42'); api.set('pw2', 'Tulip 4');
      const offWhenDiffer = btn().disabled;
      api.set('pw2', 'Tulip 42'); api.set('owner', 'Boss 7'); api.set('copy', false);
      const n0 = t.downloads.length, res = await api.run(), dl = t.downloads.slice(n0);
      const bytes = dl[0] ? new Uint8Array(await dl[0].blob.arrayBuffer()) : null;
      const st = bytes ? await C.status(bytes) : null;
      out.push({ name: 'button waits for matching passwords, then the PDF needs a password with AES-256', ok: offWhenDiffer && !!res && !!st && st.needsPassword && st.bits === 256 && /-protected\.pdf$/.test(dl[0].name), info: JSON.stringify(st && { n: st.needsPassword, b: st.bits }) });
      out.push({ name: 'the limit on copying is stored and printing stays allowed', ok: !!st && st.perms.copy === false && st.perms.print === true && st.perms.modify === true, info: st ? C.limitWords(st) : 'none' });
      // An independent reader (pdf.js) opens it with the password and reads the text
      const asked = [];
      let text = '';
      try {
        const v = await (await K.view()).openPdf(bytes.slice(), { askPassword: (wrong) => { asked.push(wrong); return asked.length === 1 ? 'wrong' : 'Tulip 42'; } });
        const tc = await (await v.getPage(3)).getTextContent(); text = tc.items.map((i) => i.str).join(' '); v.destroy();
      } catch (e) { text = 'ERR ' + e.message; }
      out.push({ name: 'pdf.js refuses a wrong password and opens with the right one', ok: asked.length === 2 && /line is here/.test(text), info: asked.length + ' asks, ' + text.slice(0, 40) });
      const back = await C.openLocked(bytes, 'Boss 7');
      out.push({ name: 'the permissions password opens it too', ok: back.info.owner === true && back.doc.getPageCount() === 10, info: JSON.stringify(back.info) });
      // already locked
      await api.load([new File([bytes], 'locked.pdf', { type: 'application/pdf' })]);
      out.push({ name: 'a PDF that is already locked is turned away with a pointer to the right tool', ok: btn().disabled && /Change PDF Password/.test(api.shell.footer.textContent), info: api.shell.footer.querySelector('.pk-result').textContent });
      host.remove();
      return out;
    },
  });
})(window.PW);
