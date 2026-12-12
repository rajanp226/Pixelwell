/* Restrict PDF: anyone can still open the PDF, but printing, copying or changes are turned off unless the
 * permissions password is given. Uses tools/_pdf-kit.js and tools/_pdf-crypt.js. Nothing leaves your device. */
(function (PW) {
  'use strict';
  const load = () => PW.loadScript('tools/_pdf-kit.js').then(() => PW.loadScript('tools/_pdf-crypt.js'));

  function cfg(C) {
    return {
      id: 'pdf-restrict', title: 'Drop a PDF to restrict', icon: 'shield', label: 'Restrict and download', buttonIcon: 'shield',
      hint: 'It still opens for everyone, with printing or copying turned off. Everything stays on your device.',
      sample: (K) => K.samplePdf(3),
      defaults: { owner: '', owner2: '', print: false, copy: false, modify: false, annotate: false, fill: true, assemble: false },
      persist: ['print', 'copy', 'modify', 'annotate', 'fill', 'assemble'],
      controls: [
        { type: 'section', label: 'What people can do' },
        ...C.permToggles(['print', 'copy', 'modify', 'annotate', 'fill', 'assemble']),
        { type: 'section', label: 'Permissions password' },
        C.pwField('owner', 'Permissions password', { placeholder: 'Choose a password', hint: 'You need it to lift the limits later.' }),
        C.pwField('owner2', 'Type it again'),
        { type: 'note', text: 'Most PDF apps honour these limits, but some ignore them, so don’t rely on them for secrets. Use Protect PDF to require a password to open.' },
      ],
      ready(o, st) {
        if (st) return 'This PDF already has a lock. Use Change PDF Password or Unlock PDF instead.';
        if (!C.PERMS.some(([k]) => k in o && !o[k])) return 'Turn off at least one thing people can do.';
        if (!o.owner) return 'Choose a permissions password.';
        if (o.owner !== o.owner2) return 'The two passwords don’t match yet.';
        return '';
      },
      summary(o) {
        const off = C.PERMS.filter(([k]) => k in o && !o[k]).map(([, , l]) => l.toLowerCase());
        return 'Turns off: ' + off.join(', ') + '. It still opens without a password.';
      },
      async run(bytes, o, st, src) {
        const K = PW.pdfKit, doc = await K.load(bytes);
        const out = await C.lock(doc, { userPassword: '', ownerPassword: o.owner, allow: C.allowFrom(o) });
        return { blob: new Blob([out], { type: 'application/pdf' }), name: K.fileName(C.baseName(src), '-restricted'), note: 'limits added' };
      },
    };
  }

  PW.define('pdf-restrict', {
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
      Object.assign(api.opts, { print: false, copy: false, modify: false, annotate: false, fill: true, assemble: false });
      api.set('owner', 'boss'); api.set('owner2', 'bos');
      const offMismatch = btn().disabled;
      api.set('owner2', 'boss');
      const n0 = t.downloads.length; const res = await api.run(); const dl = t.downloads.slice(n0);
      const bytes = dl[0] ? new Uint8Array(await dl[0].blob.arrayBuffer()) : null;
      const st = bytes ? await C.status(bytes) : null;
      out.push({ name: 'restricted PDF opens without a password and stores the limits', ok: offMismatch && !!res && !!st && !st.needsPassword && !st.perms.print && !st.perms.copy && st.perms.fill && /-restricted\.pdf$/.test(dl[0].name), info: st ? C.limitWords(st) : 'none' });
      let text = '', asked = 0;
      try { const v = await (await K.view()).openPdf(bytes.slice(), { askPassword: () => { asked++; return null; } }); text = (await (await v.getPage(2)).getTextContent()).items.map((i) => i.str).join(' '); v.destroy(); } catch (e) { text = 'ERR ' + e.message; }
      out.push({ name: 'pdf.js opens it without asking for a password', ok: asked === 0 && /line is here/.test(text), info: asked + ' asks, ' + text.slice(0, 40) });
      const own = await C.openLocked(bytes, 'boss');
      out.push({ name: 'the permissions password is recognised', ok: own.info.owner === true, info: JSON.stringify(own.info) });
      Object.assign(api.opts, { print: true, copy: true, modify: true, annotate: true, fill: true, assemble: true }); api.set('owner', 'boss');
      out.push({ name: 'with nothing turned off the button explains why it waits', ok: btn().disabled && /at least one/.test(api.shell.footer.textContent), info: api.shell.footer.querySelector('.pk-result').textContent });
      host.remove();
      return out;
    },
  });
})(window.PW);
