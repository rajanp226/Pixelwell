/* Unlock PDF: take the password and limits off a PDF you can open, so it opens and prints freely.
 * Uses tools/_pdf-kit.js and tools/_pdf-crypt.js. Nothing leaves your device. */
(function (PW) {
  'use strict';
  const load = () => PW.loadScript('tools/_pdf-kit.js').then(() => PW.loadScript('tools/_pdf-crypt.js'));

  function cfg(C) {
    return {
      id: 'pdf-unlock', title: 'Drop a locked PDF', icon: 'lock-open', label: 'Unlock and download', buttonIcon: 'lock-open',
      hint: 'You need the password to open it. Everything stays on your device.',
      note: 'Only unlock PDFs that are yours or that you are allowed to change.',
      sample: async (K, C2) => { const d = await K.load(await (await K.samplePdf(3)).arrayBuffer()); const b = await C2.lock(d, { userPassword: 'pocket' }); return new File([b], 'locked-sample.pdf', { type: 'application/pdf' }); },
      defaults: { pw: '' },
      controls: [
        C.pwField('pw', 'Password', { placeholder: 'The password to open it', hint: 'Not needed when the PDF opens without one and only has limits. The sample’s password is pocket.' }),
      ],
      ready(o, st) {
        if (!st) return 'This PDF has no password or limits, so there is nothing to unlock.';
        if (st.needsPassword && !o.pw) return 'Type the password to open this PDF.';
        return '';
      },
      summary: (o, st) => (st && st.needsPassword ? 'Takes the password off.' : 'Takes the limits off.') + ' The pages stay exactly the same.',
      async run(bytes, o, st, src) {
        const K = PW.pdfKit, r = await C.openWith(bytes, o.pw, st);
        return { blob: await K.save(r.doc), name: K.fileName(C.baseName(src), '-unlocked'), note: 'lock removed' };
      },
    };
  }

  PW.define('pdf-unlock', {
    testFiles: ['locked.pdf'], mountWait: 900,
    mount(root) {
      const ready = load().then(() => PW.pdfCrypt.mountTool(root, cfg(PW.pdfCrypt)));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },
    async selfTest(t) {
      await load();
      const K = PW.pdfKit, C = PW.pdfCrypt, out = [];
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = await this.mount(host).ready;
      const btn = () => api.shell.footer.querySelector('.btn-download');
      await api.load([t.files['locked.pdf']]);
      const offFirst = btn().disabled;
      api.set('pw', 'nope');
      let n0 = t.downloads.length; const bad = await api.run();
      api.set('pw', 'pixel');
      n0 = t.downloads.length; const res = await api.run(); const dl = t.downloads.slice(n0);
      const r = dl[0] ? await K.inspect(dl[0].blob) : null;
      const st = dl[0] ? await C.status(new Uint8Array(await dl[0].blob.arrayBuffer())) : 'x';
      out.push({ name: 'an RC4 PDF made by another app: wrong password refused, right one unlocks it', ok: offFirst && bad === null && !!res && st === null && !!r && /Locked sample/.test(r.texts[0]) && /-unlocked\.pdf$/.test(dl[0].name), info: r ? r.texts[0].slice(0, 40) : 'none' });

      // A PDF locked with AES-256 by Protect, with limits only (opens without a password)
      const src = await K.load(new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      src.setTitle('Kept title');
      const lockedBytes = await C.lock(src, { userPassword: '', ownerPassword: 'boss', allow: { print: false, copy: false } });
      await api.load([new File([lockedBytes], 'limits.pdf', { type: 'application/pdf' })]);
      api.set('pw', '');
      const ready2 = !btn().disabled;
      n0 = t.downloads.length; await api.run(); const dl2 = t.downloads.slice(n0);
      const r2 = dl2[0] ? await K.inspect(dl2[0].blob) : null;
      const st2 = dl2[0] ? await C.status(new Uint8Array(await dl2[0].blob.arrayBuffer())) : 'x';
      out.push({ name: 'limits-only AES-256 PDF unlocks without a password; text and title kept', ok: ready2 && st2 === null && !!r2 && r2.count === 10 && /line is here/.test(r2.texts[9]) && r2.doc.getTitle() === 'Kept title', info: r2 ? r2.count + ' pages, title ' + r2.doc.getTitle() : 'none' });

      await api.load([t.files['pages-10.pdf']]);
      out.push({ name: 'a PDF without a lock is explained, not processed', ok: btn().disabled && /nothing to unlock/.test(api.shell.footer.textContent), info: api.shell.footer.querySelector('.pk-result').textContent });
      host.remove();
      return out;
    },
  });
})(window.PW);
