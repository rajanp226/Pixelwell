/* Image to Base64: encode an image's exact bytes (or a re-encoded copy) as a data URI, raw base64,
 * an HTML img tag, CSS, Markdown or a JSON string, with copy, character counts and size overhead.
 * The Decode tab turns base64 or a data URI back into an image you can preview and download. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = { source: 'original', quality: 85, maxSide: 0, alt: '', selector: '.image', wrap: false };
  const SHOW_MAX = 400000; // characters shown in a box; copy and download always use everything
  const KIND = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/gif': 'GIF', 'image/webp': 'WebP', 'image/avif': 'AVIF', 'image/bmp': 'BMP',
    'image/x-icon': 'ICO', 'image/svg+xml': 'SVG', 'image/tiff': 'TIFF', 'image/heic': 'HEIC' };
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp',
    'image/x-icon': 'ico', 'image/svg+xml': 'svg', 'image/tiff': 'tif', 'image/heic': 'heic' };

  /* ---------- base64 ---------- */
  function b64encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64decode(str) {
    let s = String(str).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!s) throw new Error('Paste some base64 text first.');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('This is not valid base64. Only letters, digits, + and / are allowed, with = at the end.');
    if (s.length % 4 === 1) throw new Error('This base64 text looks cut short.');
    s = s.replace(/=+$/, ''); s += '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** Work out the real file type from its first bytes. */
  function sniff(b) {
    const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
    const str = (i, n) => String.fromCharCode(...b.slice(i, i + n));
    if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
    if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
    if (str(0, 4) === 'GIF8') return 'image/gif';
    if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return 'image/webp';
    if (str(4, 4) === 'ftyp') { const brand = str(8, 4); if (/avi[fs]/.test(brand)) return 'image/avif'; if (/hei[cx]|mif1|heim/.test(brand)) return 'image/heic'; }
    if (at(0, 0x42, 0x4d)) return 'image/bmp';
    if (at(0, 0, 0, 1, 0)) return 'image/x-icon';
    if (at(0, 0x49, 0x49, 0x2a, 0) || at(0, 0x4d, 0x4d, 0, 0x2a)) return 'image/tiff';
    const head = str(0, Math.min(b.length, 1024)).replace(/^﻿/, '').trim();
    if (/^(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
    return null;
  }

  /** Read pasted text: a data URI (base64 or URL-encoded), raw base64, or either inside HTML, CSS or Markdown. */
  function parseInput(text) {
    let s = String(text || '').trim();
    const inner = s.match(/data:[a-z0-9.+-]*\/?[a-z0-9.+-]*(?:;[a-z0-9=.+-]+)*,[^"')\s]+/i);
    if (inner && !/^data:/i.test(s)) s = inner[0];
    if (/^["']/.test(s)) { try { s = JSON.parse(s); } catch (e) { s = s.replace(/^["']|["']$/g, ''); } }
    let declared = null, bytes;
    const m = s.match(/^data:([^;,]*)((?:;[^;,]*)*),/i);
    if (m) {
      declared = (m[1] || '').toLowerCase() || null;
      const body = s.slice(m[0].length);
      if (/;base64/i.test(m[2] || '')) bytes = b64decode(body);
      else bytes = new TextEncoder().encode(decodeURIComponent(body));
    } else bytes = b64decode(s);
    if (!bytes.length) throw new Error('There is nothing to decode.');
    return { bytes, declared, mime: sniff(bytes) || declared };
  }

  function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function escMd(s) { return String(s).replace(/([\[\]\\])/g, '\\$1'); }

  /** All the text outputs for one encoded image. */
  function outputs(b64, mime, meta, o) {
    const uri = 'data:' + mime + ';base64,' + b64;
    const alt = o.alt != null && o.alt !== '' ? o.alt : meta.base || 'image';
    const sel = String(o.selector || '').trim();
    const css = 'background-image: url("' + uri + '");';
    return [
      { id: 'data-uri', label: 'Data URI', hint: 'Use it anywhere a URL goes.', text: uri },
      { id: 'base64', label: 'Raw base64', hint: 'Only the encoded bytes, without the data: prefix.', text: o.wrap ? b64.replace(/(.{76})/g, '$1\n').replace(/\n$/, '') : b64 },
      { id: 'html', label: 'HTML image tag', text: '<img src="' + uri + '" alt="' + escAttr(alt) + '"' + (meta.width ? ' width="' + meta.width + '" height="' + meta.height + '"' : '') + '>' },
      { id: 'css', label: 'CSS background', text: sel ? sel + ' {\n  ' + css + '\n}' : css },
      { id: 'markdown', label: 'Markdown image', text: '![' + escMd(alt) + '](' + uri + ')' },
      { id: 'json', label: 'JSON string', text: JSON.stringify(uri) },
    ];
  }

  async function sourceBytes(file, src, o) {
    if (o.source === 'original') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return { bytes, mime: sniff(bytes) || file.type || 'application/octet-stream', width: src ? src.width : 0, height: src ? src.height : 0 };
    }
    if (!src) throw new Error('This image could not be opened, so it can only be encoded as it is.');
    let c = src.canvas;
    const m = Math.round(+o.maxSide || 0);
    if (m > 0 && (src.width > m || src.height > m)) { const f = PW.fit(src.width, src.height, m, m); c = PW.cloneCanvas(src.canvas, f.width, f.height); }
    const blob = await PW.encode(c, o.source, { quality: o.quality / 100 });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: PW.MIME[o.source], width: c.width, height: c.height };
  }

  PW.addStyle('image-to-base64', `
    .b64-tabs { max-width: 360px; }
    .b64-file { display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 16px; align-items: start; }
    .b64-thumb { display: grid; place-items: center; min-height: 120px; border-radius: 12px; overflow: hidden; background: repeating-conic-gradient(#efe9df 0 25%, #fbf8f3 0 50%) 0 0 / 14px 14px; }
    .b64-thumb canvas { max-width: 100%; max-height: 220px; height: auto; display: block; }
    .b64-out { display: flex; flex-direction: column; gap: 8px; }
    .b64-out-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .b64-out-head h3 { margin: 0; }
    .b64-out-head .tiny { color: var(--muted); }
    .b64-out .code { min-height: 64px; max-height: 180px; white-space: pre-wrap; word-break: break-all; }
    .b64-out .code.short { min-height: 0; height: auto; }
    .b64-btns { display: flex; gap: 6px; flex-wrap: wrap; }
    .b64-in { min-height: 180px; font-family: var(--mono); font-size: 12.5px; word-break: break-all; }
    .b64-stack { display: flex; flex-direction: column; gap: 12px; }
    .b64-hint { margin: 0; font-size: 12.5px; color: var(--muted); }
    @media (max-width: 620px) { .b64-file { grid-template-columns: 1fr; } }
  `);

  PW.define('image-to-base64', {
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:image-to-base64', {}));
      const st = { tab: 'encode' };
      let file = null, src = null, enc = null, token = 0, canWebp = false;
      let encView, decView, fileCard, outWrap, encPanel, decPanel, stats, decIn, decOut, decInfo, decDl, decBlob = null;
      const save = PW.debounce(() => PW.store.set('opts:image-to-base64', o), 300);
      const ready = PW.canEncode('webp').then((v) => { canWebp = v; if (!v && o.source === 'webp') o.source = 'original'; });

      const sh = PW.shell(root, {
        mode: 'file', start: true, stage: false, accept: 'image/*', panelTitle: 'Settings',
        async onReady(sh) {
          await ready;
          const tabs = PW.ui.panel([{ type: 'seg', key: 'tab', options: [['encode', 'Image to Base64', 'binary'], ['decode', 'Base64 to image', 'image']] }], st, () => showTab());
          tabs.classList.add('b64-tabs');
          const dz = PW.ui.dropzone({ title: 'Drop an image to encode', hint: 'Any image file. Its exact bytes are encoded unless you choose to re-encode it.', icon: 'binary', onFiles: (f, sample) => sh.load(f, sample) });
          fileCard = h('div', { class: 'out-card b64-file', hidden: true });
          outWrap = h('div', { class: 'b64-stack' });
          encView = h('div', { class: 'b64-stack' }, dz, fileCard, outWrap);
          encView._dz = dz;

          decIn = h('textarea', { class: 'input b64-in', placeholder: 'Paste base64 or a data URI here, for example data:image/png;base64,iVBORw0…', spellcheck: false });
          decIn.addEventListener('input', PW.debounce(() => decode(), 250));
          const pasteBtn = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('clipboard-paste', 15), 'Paste');
          pasteBtn.addEventListener('click', async () => {
            try { decIn.value = await navigator.clipboard.readText(); decode(); } catch (e) { PW.toast('This browser blocked reading the clipboard. Paste into the box instead.', 'error'); }
          });
          const clearBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, PW.icon('x', 15), 'Clear');
          clearBtn.addEventListener('click', () => { decIn.value = ''; decode(); });
          decOut = h('div', { class: 'b64-stack' });
          decView = h('div', { class: 'b64-stack', hidden: true },
            h('div', { class: 'out-card b64-out' }, h('div', { class: 'b64-out-head' }, h('h3', null, 'Base64 text'), h('div', { class: 'b64-btns' }, pasteBtn, clearBtn)), decIn,
              h('p', { class: 'b64-hint' }, 'Whitespace, line breaks and URL-safe characters are fine. A data URI inside HTML, CSS or Markdown is found too.')),
            decOut);
          sh.main.append(tabs, encView, decView);

          const srcOpts = [['original', 'Original'], ['png', 'PNG'], ['jpeg', 'JPG']].concat(canWebp ? [['webp', 'WebP']] : []);
          encPanel = PW.ui.panel([
            { type: 'section', label: 'Bytes to encode' },
            { type: 'seg', key: 'source', label: 'Source', options: srcOpts },
            { type: 'note', when: (s) => s.source === 'original', text: 'The file is encoded exactly as it is, byte for byte.' },
            { type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%', reset: 85, when: (s) => s.source === 'jpeg' || s.source === 'webp' },
            { type: 'number', key: 'maxSide', label: 'Longest side at most', min: 0, unit: 'px', hint: '0 keeps the size. Smaller images give much shorter text.', when: (s) => s.source !== 'original' },
            { type: 'section', label: 'Snippets' },
            { type: 'text', key: 'alt', label: 'Alt text', placeholder: 'Describe the image', maxlength: 300 },
            { type: 'text', key: 'selector', label: 'CSS selector', placeholder: '.image', maxlength: 120 },
            { type: 'toggle', key: 'wrap', label: 'Wrap raw base64', hint: 'Line break every 76 characters, as in email (MIME).' },
          ], o, () => { save(); encode(); });
          stats = h('div', { class: 'compress-stats' });
          decInfo = h('div');
          decPanel = h('div', { hidden: true }, h('p', { class: 'panel-note' }, 'Paste base64 text on the left. The image shows up as soon as it is valid.'));
          sh.panelBody.append(encPanel, decPanel);
          decDl = h('button', { type: 'button', class: 'btn btn-primary btn-block', disabled: true }, PW.icon('download', 18), h('span', null, 'Download image'));
          decDl.addEventListener('click', () => { if (decBlob) PW.download(decBlob, 'decoded.' + (EXT[decBlob.type] || 'bin')); });
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Size')), stats, decInfo, decDl));
          showTab();
        },
        async onLoad(items) {
          await ready;
          file = items[0]; src = null;
          try { src = await PW.readImage(file); } catch (e) { src = null; }
          st.tab = 'encode'; showTab();
          await encode();
        },
      });

      function showTab() {
        const e = st.tab === 'encode';
        encView.hidden = !e; decView.hidden = e; encPanel.hidden = !e; decPanel.hidden = e;
        stats.hidden = !e; decInfo.hidden = e; decDl.hidden = e;
        encView._dz.hidden = !!file; fileCard.hidden = !file;
        sh.main.querySelector('.b64-tabs') && sh.main.querySelector('.b64-tabs').refresh();
      }

      async function encode() {
        if (!file) return null;
        const my = ++token;
        try {
          const r = await sourceBytes(file, src, o);
          if (my !== token) return null;
          const b64 = b64encode(r.bytes);
          const meta = { base: PW.baseName(file.name || 'image'), width: r.width, height: r.height };
          enc = { r, b64, outs: outputs(b64, r.mime, meta, o), meta };
          paintFile(); paintOutputs(); paintStats();
          return enc;
        } catch (e) {
          PW.clear(outWrap).appendChild(PW.ui.error(e.message || String(e)));
          return null;
        }
      }

      function paintFile() {
        const thumb = h('div', { class: 'b64-thumb' });
        if (src) { const f = PW.fit(src.width, src.height, 360, 360); thumb.appendChild(PW.cloneCanvas(src.canvas, f.width, f.height)); }
        else thumb.appendChild(h('span', { class: 'tiny' }, 'No preview'));
        const change = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('refresh-cw', 15), 'Choose another image');
        change.addEventListener('click', async () => { const f = await PW.ui.pickFiles({ accept: 'image/*' }); if (f.length) sh.load(f); });
        const r = enc.r;
        const rows = [['File', file.name], ['Encoded as', (KIND[r.mime] || r.mime) + (o.source === 'original' ? ' (original bytes)' : ' (re-encoded)')],
          ['Pixels', r.width ? r.width + ' × ' + r.height : 'unknown'], ['Bytes', PW.formatBytes(r.bytes.length) + ' (' + r.bytes.length.toLocaleString('en-US') + ')']];
        PW.clear(fileCard).append(thumb, h('div', { class: 'b64-stack' },
          h('table', { class: 'kv' }, h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v))))), h('div', null, change)));
      }

      function paintOutputs() {
        PW.clear(outWrap);
        const bytes = enc.r.bytes.length;
        enc.outs.forEach((out) => {
          const big = out.text.length > SHOW_MAX;
          const ta = h('textarea', { class: 'code' + (out.text.length < 300 ? ' short' : ''), readonly: true, spellcheck: false, rows: out.text.length < 300 ? 3 : 6 });
          ta.value = big ? out.text.slice(0, SHOW_MAX) + '\n… (shortened here; Copy and Save include all of it)' : out.text;
          ta.addEventListener('focus', () => ta.select());
          const copy = h('button', { type: 'button', class: 'btn btn-primary btn-sm' }, PW.icon('copy', 15), 'Copy');
          copy.addEventListener('click', () => PW.copyText(out.text));
          const txt = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('file-down', 15), 'Save .txt');
          txt.addEventListener('click', () => PW.download(new Blob([out.text], { type: 'text/plain;charset=utf-8' }), enc.meta.base + '-' + out.id + '.txt'));
          const over = Math.round((out.text.length / bytes - 1) * 100);
          outWrap.appendChild(h('div', { class: 'out-card b64-out', dataset: { out: out.id } },
            h('div', { class: 'b64-out-head' }, h('h3', null, out.label),
              h('span', { class: 'tiny mono' }, out.text.length.toLocaleString('en-US') + ' characters · ' + (over >= 0 ? '+' : '') + over + '% vs the file')),
            out.hint ? h('p', { class: 'b64-hint' }, out.hint) : null, ta, h('div', { class: 'b64-btns' }, copy, txt)));
        });
      }

      function paintStats() {
        const bytes = enc.r.bytes.length, len = enc.outs[0].text.length, over = Math.round((enc.b64.length / bytes - 1) * 100);
        PW.clear(stats).append(
          h('div', { class: 'stat' }, h('span', null, 'File'), h('b', { class: 'mono' }, PW.formatBytes(bytes))),
          h('div', { class: 'stat' }, h('span', null, 'Data URI'), h('b', { class: 'mono' }, PW.formatBytes(len))),
          h('div', { class: 'stat ' + (over > 40 ? 'warn' : '') }, h('span', null, 'Overhead'), h('b', { class: 'mono' }, '+' + over + '%')));
      }

      async function decode() {
        const text = decIn.value;
        PW.clear(decOut); PW.clear(decInfo); decBlob = null; decDl.disabled = true;
        if (!text.trim()) return null;
        let res;
        try { res = parseInput(text); } catch (e) { decOut.appendChild(PW.ui.error(e.message)); return null; }
        const mime = res.mime || 'application/octet-stream';
        const blob = new Blob([res.bytes], { type: mime });
        let img = null;
        try { img = await PW.loadImageElement(blob); } catch (e) { img = null; }
        const w = img ? img.naturalWidth || img.width : 0, hh = img ? img.naturalHeight || img.height : 0;
        const thumb = h('div', { class: 'b64-thumb' });
        if (img && w) { const f = PW.fit(w, hh, 520, 520); thumb.appendChild(PW.cloneCanvas(img, f.width, f.height)); }
        else thumb.appendChild(h('span', { class: 'tiny' }, 'This browser cannot show this image'));
        const rows = [['Type', (KIND[mime] || mime) + (res.declared && res.declared !== mime ? ' (the text said ' + res.declared + ')' : '')],
          ['Pixels', w ? w + ' × ' + hh : 'unknown'], ['Bytes', PW.formatBytes(res.bytes.length) + ' (' + res.bytes.length.toLocaleString('en-US') + ')']];
        decOut.appendChild(h('div', { class: 'out-card b64-file' }, thumb, h('table', { class: 'kv' }, h('tbody', null, rows.map(([k, v]) => h('tr', null, h('th', null, k), h('td', null, v)))))));
        if (!res.mime) decOut.appendChild(h('p', { class: 'panel-note warn' }, 'The bytes decoded fine, but they do not look like an image file.'));
        decInfo.appendChild(h('p', { class: 'panel-note' }, (KIND[mime] || 'File') + ' · ' + PW.formatBytes(res.bytes.length) + (w ? ' · ' + w + ' × ' + hh : '')));
        decBlob = blob; decDl.disabled = false;
        return { mime, bytes: res.bytes, width: w, height: hh };
      }

      return { load: sh.load, opts: o, shell: sh, encode, decode: async (text) => { st.tab = 'decode'; showTab(); decIn.value = text; return decode(); }, downloadDecoded: () => decDl.click() };
    },

    b64encode, b64decode, parseInput, sniff, outputs,

    async selfTest(t) {
      const PW = t.PW;
      const jpgBytes = new Uint8Array(await t.blobBytes(t.files['photo.jpg']));
      const pngBytes = new Uint8Array(await t.blobBytes(t.files['logo.png']));
      const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
      const b64 = b64encode(jpgBytes);
      const back = b64decode(b64);
      const outs = outputs(b64encode(pngBytes), 'image/png', { base: 'logo', width: 10, height: 20 }, Object.assign({}, DEFAULTS, { alt: 'A "quoted" logo', wrap: true }));
      const byId = (id) => outs.find((x) => x.id === id).text;
      const parsedUri = parseInput(byId('data-uri'));
      const parsedHtml = parseInput(byId('html'));
      const parsedJson = parseInput(byId('json'));
      const urlSafe = parseInput(b64encode(pngBytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').replace(/(.{60})/g, '$1\n'));
      const svg = parseInput('data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"></svg>'));
      let bad = false; try { b64decode('not base64 at all!'); } catch (e) { bad = true; }
      // UI: encode the original bytes, re-encode as PNG with a max size, then decode
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['photo.jpg']]);
      await t.sleep(20);
      const e1 = await api.encode();
      Object.assign(api.opts, { source: 'png', maxSide: 100 });
      const e2 = await api.encode();
      const d = await api.decode(e2.outs[0].text);
      const n0 = t.downloads.length;
      api.downloadDecoded();
      const dl = t.downloads[n0];
      const dlBytes = dl ? new Uint8Array(await t.blobBytes(dl.blob)) : new Uint8Array();
      host.remove();
      return [
        { name: 'base64 round-trips to the same bytes', ok: same(back, jpgBytes) && b64.length === Math.ceil(jpgBytes.length / 3) * 4 },
        { name: 'original mode keeps the exact file bytes', ok: !!e1 && same(b64decode(e1.b64), jpgBytes) && e1.outs[0].text.startsWith('data:image/jpeg;base64,/9j/') },
        { name: 'data URI, HTML and JSON decode back', ok: parsedUri.mime === 'image/png' && same(parsedUri.bytes, pngBytes) && same(parsedHtml.bytes, pngBytes) && same(parsedJson.bytes, pngBytes) },
        { name: 'HTML escapes the alt text and has the size', ok: /alt="A &quot;quoted&quot; logo" width="10" height="20">$/.test(byId('html')) && byId('markdown').startsWith('![A "quoted" logo](data:image/png;base64,') && /^\.image \{\n  background-image: url\("data:image\/png;base64,/.test(byId('css')) },
        { name: 'wrapped base64 has 76-character lines', ok: byId('base64').split('\n')[0].length === 76 && same(b64decode(byId('base64')), pngBytes) },
        { name: 'URL-safe base64 with line breaks is accepted', ok: same(urlSafe.bytes, pngBytes) && urlSafe.mime === 'image/png' },
        { name: 'URL-encoded SVG and bad input', ok: svg.mime === 'image/svg+xml' && bad },
        { name: 're-encode as PNG with a max size', ok: !!e2 && e2.r.mime === 'image/png' && e2.r.bytes[0] === 0x89 && e2.r.width === 100 && e2.r.height === Math.round(100 * 1067 / 1600), info: e2 && e2.r.width + 'x' + e2.r.height },
        { name: 'decode tab previews and downloads the bytes', ok: !!d && d.width === 100 && !!dl && dl.name === 'decoded.png' && same(dlBytes, e2.r.bytes), info: d && d.width + 'x' + d.height },
      ];
    },
  });
})(window.PW);
