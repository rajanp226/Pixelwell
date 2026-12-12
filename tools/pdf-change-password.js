/* Change PDF Password: open a locked PDF with its current password and lock it again with a new one
 * (AES-256). Uses tools/_pdf-kit.js and tools/_pdf-crypt.js. Nothing leaves your device. */
(function (PW) {
  'use strict';
  const load = () => PW.loadScript('tools/_pdf-kit.js').then(() => PW.loadScript('tools/_pdf-crypt.js'));

  function cfg(C) {
    return {
      id: 'pdf-change-password', title: 'Drop a locked PDF', icon: 'key-round', label: 'Change password and download', buttonIcon: 'key-round',
      hint: 'You need the current password. Everything stays on your device.',
      sample: async (K, C2) => { const d = await K.load(await (await K.samplePdf(3)).arrayBuffer()); const b = await C2.lock(d, { userPassword: 'pocket' }); return new File([b], 'locked-sample.pdf', { type: 'application/pdf' }); },
      defaults: { current: '', pw: '', pw2: '', owner: '', keepLimits: true },
      persist: ['keepLimits'],
      controls: [
        C.pwField('current', 'Current password', { hint: 'The sample’s password is pocket.' }),
        { type: 'section', label: 'New password' },
        C.pwField('pw', 'New password to open', { hint: 'Leave both empty to let it open without a password.' }),
        C.pwField('pw2', 'Type it again'),
        C.pwField('owner', 'New permissions password', { hint: 'Optional. Leave it empty to use the new open password.' }),
        { type: 'toggle', key: 'keepLimits', label: 'Keep the same limits on printing and copying' },
      ],
      ready(o, st) {
        if (!st) return 'This PDF has no password. Use Protect PDF to add one.';
        if (st.needsPassword && !o.current) return 'Type the current password.';
        if (o.pw !== o.pw2) return 'The two new passwords don’t match yet.';
        if (!o.pw && !o.owner) return 'Type a new password.';
        return '';
      },
      summary: (o) => (o.pw ? 'The new password will be needed to open it.' : 'It will open without a password, with limits.') + ' Locked with AES 256-bit.',
      async run(bytes, o, st, src) {
        const K = PW.pdfKit, r = await C.openWith(bytes, o.current, st);
        const allow = o.keepLimits ? C.permsOf(r.info.P) : { print: true, printHigh: true, modify: true, copy: true, annotate: true, fill: true, access: true, assemble: true };
        const out = await C.lock(r.doc, { userPassword: o.pw, ownerPassword: o.owner || o.pw, allow });
        return { blob: new Blob([out], { type: 'application/pdf' }), name: K.fileName(C.baseName(src), '-new-password'), note: 'password changed' };
      },
    };
  }

  PW.define('pdf-change-password', {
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
      await api.load([t.files['locked.pdf']]);
      api.set('current', 'pixel'); api.set('pw', 'Fresh 99'); api.set('pw2', 'Fresh 99');
      const n0 = t.downloads.length; const res = await api.run(); const dl = t.downloads.slice(n0);
      const bytes = dl[0] ? new Uint8Array(await dl[0].blob.arrayBuffer()) : null;
      const st = bytes ? await C.status(bytes) : null;
      let oldFails = false; try { await C.openLocked(bytes, 'pixel'); } catch (e) { oldFails = e.code === 'password'; }
      const opened = bytes ? await C.openLocked(bytes, 'Fresh 99') : null;
      const r = opened ? await K.inspect(await opened.doc.save()) : null;
      out.push({ name: 'the old password stops working and the new one opens it, AES-256', ok: !!res && !!st && st.needsPassword && st.bits === 256 && oldFails && !!r && /Locked sample/.test(r.texts[0]) && /-new-password\.pdf$/.test(dl[0].name), info: JSON.stringify(st && { b: st.bits }) + ' ' + (r ? r.texts[0].slice(0, 30) : '') });

      // limits are kept
      const src = await K.load(new Uint8Array(await t.files['pages-10.pdf'].arrayBuffer()));
      const limited = await C.lock(src, { userPassword: 'a1', ownerPassword: 'o1', allow: { print: true, copy: false } });
      await api.load([new File([limited], 'limited.pdf', { type: 'application/pdf' })]);
      Object.assign(api.opts, { current: 'o1', pw: 'b2', pw2: 'b2', owner: 'o2', keepLimits: true }); api.set('keepLimits', true);
      const n1 = t.downloads.length; await api.run(); const dl2 = t.downloads.slice(n1);
      const st2 = dl2[0] ? await C.status(new Uint8Array(await dl2[0].blob.arrayBuffer())) : null;
      out.push({ name: 'limits on copying are kept when asked', ok: !!st2 && st2.perms.copy === false && st2.perms.print === true, info: st2 ? C.limitWords(st2) : 'none' });
      api.set('current', 'wrong');
      const n2 = t.downloads.length; const bad = await api.run();
      out.push({ name: 'a wrong current password is refused', ok: bad === null && t.downloads.length === n2, info: String(bad) });
      host.remove();
      return out;
    },
  });
})(window.PW);
