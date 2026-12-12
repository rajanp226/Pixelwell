/* Shared code for the PDF password tools (Protect, Unlock, Restrict, Change Password).
 * Reads PDFs locked with the standard password handler (RC4 40 to 128 bit, AES-128, AES-256), and locks PDFs
 * with AES-256 (PDF 2.0, revision 6). Hashing and AES use the browser's Web Crypto; MD5 and RC4 are here.
 * Everything runs on the device. Needs tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const C = {};
  const enc = new TextEncoder();
  const PAD = new Uint8Array([0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08, 0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A]);

  const cat = (...parts) => { let n = 0; parts.forEach((p) => { n += p.length; }); const out = new Uint8Array(n); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; }); return out; };
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const rand = (n) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; };
  C.cat = cat;

  /* ---------------- MD5 and RC4 ---------------- */
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const T = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  C.md5 = function (data) {
    const n = data.length, total = ((n + 8) >> 6) + 1, words = new Uint32Array(total * 16);
    for (let i = 0; i < n; i++) words[i >> 2] |= data[i] << ((i % 4) * 8);
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    words[total * 16 - 2] = (n * 8) >>> 0; words[total * 16 - 1] = Math.floor(n / 536870912) >>> 0;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let blk = 0; blk < total; blk++) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; } else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; } else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        const tmp = d; d = c; c = b;
        const x = (a + f + T[i] + words[blk * 16 + g]) >>> 0;
        b = (b + ((x << S[i]) | (x >>> (32 - S[i])))) >>> 0; a = tmp;
      }
      a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
    }
    const out = new Uint8Array(16);
    [a0, b0, c0, d0].forEach((v, i) => { for (let k = 0; k < 4; k++) out[i * 4 + k] = (v >>> (8 * k)) & 255; });
    return out;
  };
  C.rc4 = function (key, data) {
    const s = new Uint8Array(256); for (let i = 0; i < 256; i++) s[i] = i;
    for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; }
    const out = new Uint8Array(data.length);
    for (let k = 0, i = 0, j = 0; k < data.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; out[k] = data[k] ^ s[(s[i] + s[j]) & 255]; }
    return out;
  };

  /* ---------------- Web Crypto ---------------- */
  const subtle = () => { const s = crypto && crypto.subtle; if (!s) throw new Error('This browser cannot do the encryption needed. Try a current version of Chrome, Edge, Firefox or Safari.'); return s; };
  const aesKey = (k, use) => subtle().importKey('raw', k, { name: 'AES-CBC' }, false, [use]);
  C.sha = async (bits, data) => new Uint8Array(await subtle().digest('SHA-' + bits, data));
  C.aesEncrypt = async (key, iv, data) => new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'encrypt'), data));
  C.aesDecrypt = async (key, iv, data) => new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'decrypt'), data));
  /** AES-CBC with no padding (data a multiple of 16). */
  C.aesEncryptRaw = async (key, iv, data) => (await C.aesEncrypt(key, iv, data)).slice(0, data.length);
  C.aesDecryptRaw = async (key, iv, data) => {
    // Web Crypto always checks padding, so add one block that decrypts to a full padding block.
    const last = data.slice(data.length - 16), padBlock = last.map((v) => v ^ 16);
    const extra = (await C.aesEncrypt(key, new Uint8Array(16), padBlock)).slice(0, 16);
    return C.aesDecrypt(key, iv, cat(data, extra));
  };

  /* ---------------- Password checks ---------------- */
  const padPw = (pw) => { const b = latin1(pw).slice(0, 32); return cat(b, PAD.slice(0, 32 - b.length)); };
  function latin1(s) { const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255; return out; }
  const utf8pw = (pw) => enc.encode(String(pw || '').normalize('NFKC')).slice(0, 127);
  const int32le = (n) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);

  /** Algorithm 2.B (revision 6) or plain SHA-256 (revision 5). */
  async function hash2B(pw, salt, udata, rev) {
    let K = await C.sha(256, cat(pw, salt, udata));
    if (rev < 6) return K;
    for (let i = 0; ; i++) {
      const one = cat(pw, K, udata), K1 = new Uint8Array(one.length * 64);
      for (let r = 0; r < 64; r++) K1.set(one, r * one.length);
      const E = await C.aesEncryptRaw(K.slice(0, 16), K.slice(16, 32), K1);
      let sum = 0; for (let k = 0; k < 16; k++) sum += E[k];
      K = await C.sha([256, 384, 512][sum % 3], E);
      if (i >= 63 && E[E.length - 1] <= i - 31) break;
    }
    return K.slice(0, 32);
  }
  C.hash2B = hash2B;

  function keyR4(pwBytes, e) {
    let k = C.md5(cat(pwBytes, e.O.slice(0, 32), int32le(e.P), e.id0, e.R >= 4 && !e.encryptMetadata ? new Uint8Array([255, 255, 255, 255]) : new Uint8Array(0)));
    const n = e.R === 2 ? 5 : e.length;
    if (e.R >= 3) for (let i = 0; i < 50; i++) k = C.md5(k.slice(0, n));
    return k.slice(0, n);
  }
  function userCheckR4(key, e) {
    if (e.R === 2) return eq(C.rc4(key, PAD), e.U.slice(0, 32));
    let x = C.rc4(key, C.md5(cat(PAD, e.id0)));
    for (let i = 1; i <= 19; i++) x = C.rc4(key.map((v) => v ^ i), x);
    return eq(x.slice(0, 16), e.U.slice(0, 16));
  }

  /** Read the encryption dictionary of a PDF loaded with ignoreEncryption. Returns null if it isn't locked. */
  C.readEncrypt = function (L, doc) {
    const ref = doc.context.trailerInfo.Encrypt;
    if (!ref) return null;
    const d = doc.context.lookup(ref, L.PDFDict);
    const name = (k) => { const v = d.get(L.PDFName.of(k)); return v ? v.decodeText ? v.decodeText() : String(v).replace(/^\//, '') : ''; };
    const num = (k, def) => { const v = d.lookup(L.PDFName.of(k)); return v && v.asNumber ? v.asNumber() : def; };
    const bytes = (k) => { const v = d.lookup(L.PDFName.of(k)); return v ? (v.asBytes ? v.asBytes() : new Uint8Array(0)) : new Uint8Array(0); };
    if (name('Filter') !== 'Standard') throw new Error('This PDF is locked with a certificate or a company system, not a password, so it can’t be opened here.');
    const V = num('V', 0), R = num('R', 2);
    const idArr = doc.context.trailerInfo.ID;
    let id0 = new Uint8Array(0);
    if (idArr) { const a = doc.context.lookup(idArr); const f = a && a.lookup ? a.lookup(0) : null; if (f && f.asBytes) id0 = f.asBytes(); }
    const em = d.lookup(L.PDFName.of('EncryptMetadata'));
    const e = { ref, V, R, P: num('P', -4) | 0, O: bytes('O'), U: bytes('U'), OE: bytes('OE'), UE: bytes('UE'), id0, encryptMetadata: !(em && String(em) === 'false'), length: Math.round(num('Length', 40) / 8) };
    // crypt filters
    e.stm = e.str = V >= 4 ? 'aes' : 'rc4';
    if (V >= 4) {
      const cf = d.lookup(L.PDFName.of('CF'));
      const cfm = (fname) => {
        if (!fname || fname === 'Identity') return 'none';
        const f = cf && cf.lookup ? cf.lookup(L.PDFName.of(fname)) : null;
        const m = f && f.get(L.PDFName.of('CFM')); const ms = m ? String(m).replace(/^\//, '') : 'None';
        if (f) { const l = f.lookup(L.PDFName.of('Length')); if (l && l.asNumber && V === 4) e.length = l.asNumber() > 32 ? l.asNumber() / 8 : l.asNumber(); }
        return ms === 'V2' ? 'rc4' : ms === 'AESV2' ? 'aes' : ms === 'AESV3' ? 'aes256' : 'none';
      };
      e.stm = cfm(name('StmF') || 'Identity'); e.str = cfm(name('StrF') || 'Identity');
      if (V === 4 && e.length > 16) e.length = 16;
    }
    if (V === 1) e.length = 5;
    if (V === 2 && !e.length) e.length = 5;
    if (V === 5) { e.stm = e.stm === 'none' ? 'none' : 'aes256'; e.str = e.str === 'none' ? 'none' : 'aes256'; }
    if (V !== 1 && V !== 2 && V !== 4 && V !== 5) throw new Error('This PDF uses a kind of lock this tool doesn’t know (version ' + V + ').');
    return e;
  };

  /** Find the file key for a password. Returns { key, owner } or null if the password is wrong. */
  C.fileKey = async function (e, password) {
    const pw = String(password == null ? '' : password);
    if (e.R >= 5) {
      const p = utf8pw(pw);
      if (eq(await hash2B(p, e.O.slice(32, 40), e.U.slice(0, 48), e.R), e.O.slice(0, 32))) {
        return { key: await C.aesDecryptRaw(await hash2B(p, e.O.slice(40, 48), e.U.slice(0, 48), e.R), new Uint8Array(16), e.OE.slice(0, 32)), owner: true };
      }
      if (eq(await hash2B(p, e.U.slice(32, 40), new Uint8Array(0), e.R), e.U.slice(0, 32))) {
        return { key: await C.aesDecryptRaw(await hash2B(p, e.U.slice(40, 48), new Uint8Array(0), e.R), new Uint8Array(16), e.UE.slice(0, 32)), owner: false };
      }
      return null;
    }
    // owner password: recover the user password, then use it
    const n = e.R === 2 ? 5 : e.length;
    let ok = C.md5(padPw(pw));
    if (e.R >= 3) for (let i = 0; i < 50; i++) ok = C.md5(ok);
    ok = ok.slice(0, n);
    let upw = e.O.slice(0, 32);
    if (e.R === 2) upw = C.rc4(ok, upw); else for (let i = 19; i >= 0; i--) upw = C.rc4(ok.map((v) => v ^ i), upw);
    const k1 = keyR4(upw, e);
    if (userCheckR4(k1, e)) return { key: k1, owner: true };
    const k2 = keyR4(padPw(pw), e);
    if (userCheckR4(k2, e)) return { key: k2, owner: false };
    return null;
  };

  function objectKey(fileKey, ref, aes) {
    const n = ref.objectNumber, g = ref.generationNumber;
    const k = C.md5(cat(fileKey, new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255]), aes ? new Uint8Array([0x73, 0x41, 0x6C, 0x54]) : new Uint8Array(0)));
    return k.slice(0, Math.min(fileKey.length + 5, 16));
  }
  async function decryptBytes(kind, fileKey, ref, data) {
    if (kind === 'none' || !data.length) return data;
    if (kind === 'rc4') return C.rc4(objectKey(fileKey, ref, false), data);
    if (data.length < 32 || data.length % 16) { if (data.length < 16) return new Uint8Array(0); }
    const key = kind === 'aes256' ? fileKey : objectKey(fileKey, ref, true), iv = data.slice(0, 16), body = data.slice(16);
    if (!body.length) return new Uint8Array(0);
    try { return await C.aesDecrypt(key, iv, body); } catch (err) {
      if (body.length % 16 === 0) { try { return await C.aesDecryptRaw(key, iv, body); } catch (e2) { /* fall through */ } }
      return data;
    }
  }

  /** Walk an object and swap every string with fn(bytes) -> bytes. Returns the new object (strings) or the same one. */
  async function mapStrings(L, obj, fn) {
    if (obj instanceof L.PDFString || obj instanceof L.PDFHexString) return L.PDFHexString.of(hex(await fn(obj.asBytes())));
    if (obj instanceof L.PDFArray) { for (let i = 0; i < obj.size(); i++) { const v = obj.get(i), nv = await mapStrings(L, v, fn); if (nv !== v) obj.set(i, nv); } return obj; }
    if (obj instanceof L.PDFDict) { for (const [k, v] of obj.entries()) { const nv = await mapStrings(L, v, fn); if (nv !== v) obj.set(k, nv); } return obj; }
    return obj;
  }
  const hex = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; };
  const isType = (L, d, t) => { const v = d.get(L.PDFName.of('Type')); return v && String(v) === '/' + t; };

  /**
   * Open a locked PDF with a password and return a plain pdf-lib document with the lock taken off.
   * Throws { code: 'password' } when the password is wrong. Returns { doc, info: { owner, R, V, P, aes } } .
   */
  C.openLocked = async function (bytes, password) {
    const K = PW.pdfKit, L = await K.lib();
    // Object streams are themselves encrypted, so they are unlocked while pdf-lib reads the file.
    let e = null, key = null, lastRef = null;
    const fromObjStm = new Set();
    const proto = L.PDFParser.prototype, origHeader = proto.parseIndirectObjectHeader, origFor = L.PDFObjectStreamParser.forStream;
    e = await C.probe(bytes);
    if (!e) return { doc: await PW.pdfKit.load(bytes), info: { plain: true } };
    const found = await C.fileKey(e, password);
    if (!found) { const err = new Error('That password is not right for this PDF.'); err.code = 'password'; throw err; }
    key = found.key;
    let doc;
    try {
      proto.parseIndirectObjectHeader = function () { const r = origHeader.apply(this, arguments); lastRef = r; return r; };
      L.PDFObjectStreamParser.forStream = function (raw, tick) {
        const ref = lastRef;
        return {
          async parseIntoContext() {
            if (e.stm !== 'none' && ref) raw.contents = await decryptBytes(e.stm, key, ref, raw.contents);
            const ctx = raw.dict.context, before = new Set(ctx.enumerateIndirectObjects().map(([r]) => r.tag));
            await origFor(raw, tick).parseIntoContext();
            ctx.enumerateIndirectObjects().forEach(([r]) => { if (!before.has(r.tag)) fromObjStm.add(r.tag); });
          },
        };
      };
      doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    } finally { proto.parseIndirectObjectHeader = origHeader; L.PDFObjectStreamParser.forStream = origFor; }
    const ctx = doc.context, encTag = e.ref instanceof L.PDFRef ? e.ref.tag : null;
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (ref.tag === encTag) continue;
      if (obj instanceof L.PDFRawStream) {
        if (isType(L, obj.dict, 'XRef')) continue;
        const isMeta = isType(L, obj.dict, 'Metadata');
        const filt = obj.dict.get(L.PDFName.of('Filter'));
        const identity = filt && /Crypt/.test(String(filt));
        if (!(isMeta && !e.encryptMetadata) && !identity) obj.contents = await decryptBytes(e.stm, key, ref, obj.contents);
        if (!fromObjStm.has(ref.tag)) await mapStrings(L, obj.dict, (b) => decryptBytes(e.str, key, ref, b));
      } else if (!fromObjStm.has(ref.tag)) {
        const nv = await mapStrings(L, obj, (b) => decryptBytes(e.str, key, ref, b));
        if (nv !== obj) ctx.assign(ref, nv);
      }
    }
    if (encTag) ctx.delete(e.ref);
    delete ctx.trailerInfo.Encrypt;
    doc.isEncrypted = false;
    return { doc, info: { owner: found.owner, R: e.R, V: e.V, P: e.P, aes: e.stm !== 'rc4', bits: e.R >= 5 ? 256 : e.length * 8 } };
  };

  /** Read only the lock details (object streams are skipped, since they can't be read before unlocking). */
  C.probe = async function (bytes) {
    const L = await PW.pdfKit.lib(), origFor = L.PDFObjectStreamParser.forStream;
    let d;
    try {
      L.PDFObjectStreamParser.forStream = () => ({ async parseIntoContext() { /* skipped */ } });
      d = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    } catch (err) { throw new Error('This file could not be read as a PDF.'); } finally { L.PDFObjectStreamParser.forStream = origFor; }
    return C.readEncrypt(L, d);
  };

  /** Is this PDF locked? Returns null, or { needsPassword (true if it won't open without one), R, P } */
  C.status = async function (bytes) {
    const e = await C.probe(bytes);
    if (!e) return null;
    const blank = await C.fileKey(e, '');
    return { needsPassword: !blank, ownerBlank: !!(blank && blank.owner), R: e.R, P: e.P, perms: C.permsOf(e.P), bits: e.R >= 5 ? 256 : e.length * 8 };
  };

  /* ---------------- Permissions ---------------- */
  C.PERMS = [['print', 2, 'Print'], ['printHigh', 11, 'Print in full quality'], ['modify', 3, 'Change the pages'], ['copy', 4, 'Copy text and pictures'], ['annotate', 5, 'Add comments'], ['fill', 8, 'Fill in forms'], ['access', 9, 'Read aloud (accessibility)'], ['assemble', 10, 'Insert, turn or delete pages']];
  C.makeP = (allow) => { let p = 0xFFFFF0C0; C.PERMS.forEach(([k, bit]) => { if (allow[k]) p |= 1 << bit; }); return p | 0; };
  C.permsOf = (P) => { const o = {}; C.PERMS.forEach(([k, bit]) => { o[k] = !!(P & (1 << bit)); }); return o; };

  /**
   * Lock a pdf-lib document with AES-256 and return the bytes.
   * o: { userPassword (to open, may be ''), ownerPassword (to change permissions; '' means same as userPassword), allow: { print, copy, ... } }
   */
  C.lock = async function (doc, o) {
    const K = PW.pdfKit, L = await K.lib(), ctx = doc.context;
    if (doc.flush) await doc.flush();
    const up = utf8pw(o.userPassword || ''), op = utf8pw(o.ownerPassword ? o.ownerPassword : (o.userPassword || ''));
    if (!up.length && !op.length) throw new Error('Choose a password first.');
    const P = C.makeP(o.allow || {});
    const fileKey = rand(32);
    const uvs = rand(8), uks = rand(8), ovs = rand(8), oks = rand(8), z = new Uint8Array(16);
    const U = cat(await hash2B(up, uvs, new Uint8Array(0), 6), uvs, uks);
    const UE = await C.aesEncryptRaw(await hash2B(up, uks, new Uint8Array(0), 6), z, fileKey);
    const O = cat(await hash2B(op, ovs, U, 6), ovs, oks);
    const OE = await C.aesEncryptRaw(await hash2B(op, oks, U, 6), z, fileKey);
    const permsPlain = cat(int32le(P), new Uint8Array([255, 255, 255, 255, 0x54, 0x61, 0x64, 0x62]), rand(4));
    const Perms = await C.aesEncryptRaw(fileKey, z, permsPlain);

    // Make every stream raw (pdf-lib builds some only when saving) and lock strings and streams.
    const encStr = async (b) => { const iv = rand(16); return cat(iv, await C.aesEncrypt(fileKey, iv, b)); };
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (obj instanceof L.PDFStream) {
        if (isType(L, obj.dict, 'XRef') || isType(L, obj.dict, 'ObjStm')) continue;
        let contents = obj instanceof L.PDFRawStream ? obj.contents : obj.getContents();
        const dict = obj.dict;
        if (!(obj instanceof L.PDFRawStream) && obj.updateDict) obj.updateDict();
        await mapStrings(L, dict, encStr);
        const iv = rand(16);
        contents = cat(iv, await C.aesEncrypt(fileKey, iv, contents));
        ctx.assign(ref, L.PDFRawStream.of(dict, contents));
      } else {
        const nv = await mapStrings(L, obj, encStr);
        if (nv !== obj) ctx.assign(ref, nv);
      }
    }
    const H = (b) => L.PDFHexString.of(hex(b));
    const encDict = ctx.obj({
      Filter: 'Standard', V: 5, R: 6, Length: 256, P,
      CF: { StdCF: { Type: 'CryptFilter', AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF',
      O: H(O), U: H(U), OE: H(OE), UE: H(UE), Perms: H(Perms),
    });
    encDict.set(L.PDFName.of('EncryptMetadata'), ctx.obj(true));
    const encRef = ctx.register(encDict);
    ctx.trailerInfo.Encrypt = encRef;
    const id = H(rand(16));
    ctx.trailerInfo.ID = ctx.obj([id, id]);
    return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
  };

  /* ---------------- Shared tool frame for the password tools ---------------- */
  const h = (...a) => PW.h(...a);
  PW.addStyle('pdf-crypt', `
    .pc-pw { display: flex; gap: 6px; align-items: center; }
    .pc-pw .input { flex: 1; min-width: 0; }
    .pc-list { margin: 0; padding-left: 18px; }
  `);
  /** A password box for ui.panel (never saved between visits). */
  C.pwField = (key, label, o) => ({
    type: 'custom', when: o && o.when,
    render(state, set) {
      const inp = h('input', { type: 'password', class: 'input', autocomplete: 'new-password', spellcheck: false, placeholder: (o && o.placeholder) || '', 'aria-label': label, 'data-key': key });
      inp.value = state[key] || '';
      inp.addEventListener('input', () => set(key, inp.value));
      const eye = h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-sm', title: 'Show or hide', 'aria-label': 'Show or hide ' + label.toLowerCase() }, PW.icon('eye', 16));
      eye.addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; });
      const el = h('div', { class: 'field field-text' }, h('label', { class: 'field-label' }, h('span', null, label)), h('div', { class: 'pc-pw' }, inp, eye), o && o.hint ? h('p', { class: 'field-hint' }, o.hint) : null);
      el._sync = () => { if (document.activeElement !== inp && inp.value !== (state[key] || '')) inp.value = state[key] || ''; };
      return el;
    },
  });
  C.permToggles = (keys) => C.PERMS.filter(([k]) => !keys || keys.includes(k)).map(([k, , label]) => ({ type: 'toggle', key: k, label: 'Allow: ' + label.charAt(0).toLowerCase() + label.slice(1) }));
  C.allowFrom = (o) => ({ print: !!o.print, printHigh: !!o.print, modify: !!o.modify, copy: !!o.copy, annotate: !!o.annotate, fill: !!o.fill, access: true, assemble: !!o.assemble });
  const lockWords = (st) => {
    if (!st) return 'None';
    return (st.needsPassword ? 'Needs a password to open' : 'Opens without a password') + ' · ' + (st.bits >= 256 ? 'AES 256-bit' : st.R >= 4 ? 'AES or RC4 ' + st.bits + '-bit' : 'RC4 ' + st.bits + '-bit');
  };
  const limitWords = (st) => { if (!st) return ''; const no = C.PERMS.filter(([k]) => !st.perms[k]).map(([, , l]) => l.toLowerCase()); return no.length ? 'Not allowed: ' + no.join(', ') : 'No limits'; };
  C.lockWords = lockWords; C.limitWords = limitWords;

  /** cfg: { id, title, hint, icon, defaults, persist: [keys], controls, sample(K, C) -> File, ready(o, st, bytes) -> '' or reason, label, run(bytes, o, st) -> { blob, name, note } } */
  C.tool = function (cfg) {
    return {
      testFiles: cfg.testFiles || ['locked.pdf'], mountWait: 900,
      mount(root) {
        const ready = PW.loadScript('tools/_pdf-kit.js').then(() => C.mountTool(root, cfg));
        return { load: async (f, s) => (await ready).load(f, s), ready };
      },
    };
  };
  C.mountTool = function (root, cfg) {
    const K = PW.pdfKit, keep = cfg.persist || [];
    const stored = PW.store.get('opts:' + cfg.id, {}), o = Object.assign({}, cfg.defaults);
    keep.forEach((k) => { if (k in stored) o[k] = stored[k]; });
    const save = PW.debounce(() => { const out = {}; keep.forEach((k) => { out[k] = o[k]; }); PW.store.set('opts:' + cfg.id, out); }, 300);
    let src = null, st = null, busy = false, last = null, gen = 0, info, why, btn, progress, result, panel;
    const sh = PW.shell(root, {
      mode: 'file', accept: '.pdf,application/pdf', title: cfg.title, icon: cfg.icon, hint: cfg.hint, stage: false, sample: !!cfg.sample,
      onReady(s) {
        if (s.ws && s.ws.reset && s.ws.reset.lastChild) s.ws.reset.lastChild.textContent = 'New PDF';
        info = h('table', { class: 'kv' });
        s.main.appendChild(h('div', { class: 'out-card' }, h('h3', null, 'About this PDF'), info));
        if (cfg.note) s.main.appendChild(h('div', { class: 'out-card' }, h('p', { class: 'panel-note' }, cfg.note)));
        panel = PW.ui.panel(cfg.controls, o, () => { save(); paint(); });
        s.panelBody.appendChild(panel);
        why = h('div', { class: 'pk-result' });
        btn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon(cfg.buttonIcon || 'download', 18), h('span', null, cfg.label));
        btn.addEventListener('click', () => api.run());
        progress = PW.ui.progress(); result = h('div', { class: 'pk-result' });
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), why, btn, progress, result));
      },
      async onLoad(items) { await open(items[0]); },
      onReset() { gen++; src = st = null; last = null; ['pw', 'pw2', 'owner', 'owner2', 'current'].forEach((k) => { if (k in o) o[k] = ''; }); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, sample) => {
      if (sample && cfg.sample) { try { files = [await cfg.sample(K, C)]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };
    async function open(f) {
      const my = ++gen;
      try {
        const r = await K.readFile(f);
        const s2 = await C.status(r.bytes);
        if (my !== gen) return;
        src = r; st = s2;
      } catch (e) { if (my !== gen) return; PW.toast(e.message || 'This PDF could not be opened.', 'error'); src = st = null; if (sh.ws) sh.ws.reset.click(); return; }
      PW.clear(result);
      const rows = [['File', src.name], ['File size', PW.formatBytes(src.size)], ['Lock', lockWords(st)]];
      if (st) rows.push(['Limits', limitWords(st)]);
      PW.clear(info).appendChild(h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v)))));
      if (panel) panel.refresh();
      paint();
    }
    function paint() {
      if (!btn) return;
      const reason = !src ? 'Add a PDF first.' : cfg.ready(o, st, src);
      why.textContent = reason || (cfg.summary ? cfg.summary(o, st) : '');
      btn.disabled = busy || !!reason;
    }
    const api = {
      opts: o, shell: sh, get status() { return st; }, get last() { return last; },
      load: (files, sample) => sh.load(files, sample),
      set(k, v) { o[k] = v; if (panel) panel.refresh(); paint(); },
      async run() {
        if (!src || busy || cfg.ready(o, st, src)) return null;
        busy = true; paint(); PW.clear(result);
        try {
          progress.set(0.2, 'Working…');
          const out = await cfg.run(src.bytes, o, st, src);
          PW.download(out.blob, out.name); last = out;
          PW.clear(result).append('Saved ', h('b', null, out.name), ' · ' + PW.formatBytes(out.blob.size) + (out.note ? ' · ' + out.note : ''));
          progress.set(1, 'Done'); progress.done();
          return out;
        } catch (e) {
          progress.done();
          PW.toast(e.code === 'password' ? 'That password isn’t right for this PDF. Check capitals and try again.' : (e.message || String(e)), 'error');
          return null;
        } finally { busy = false; paint(); }
      },
    };
    return api;
  };
  C.baseName = (src) => String(src.name || 'document').replace(/\.pdf$/i, '');
  /** Open with the typed password, or with none when the PDF opens freely. */
  C.openWith = async (bytes, pw, st) => {
    try { return await C.openLocked(bytes, pw || ''); } catch (e) {
      if (e.code === 'password' && st && !st.needsPassword && pw) return C.openLocked(bytes, '');
      throw e;
    }
  };

  PW.pdfCrypt = C;
})(window.PW);
