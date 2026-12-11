/* Favicon Generator: from an image or from a letter or emoji, make favicon.ico, PNG favicons, the Apple touch icon,
 * Android/PWA icons (including maskable), an SVG favicon (text mode), site.webmanifest and the HTML to paste.
 * Uses the icon kit in image-to-ico.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let K = null;
  async function kit() {
    if (K) return K;
    if (!PW.tools['image-to-ico']) await PW.loadScript('tools/image-to-ico.js');
    K = PW.tools['image-to-ico'].kit; return K;
  }

  const DEFAULTS = {
    mode: 'text', text: 'P', font: 'Instrument Sans', weight: '700', textColor: '#ffffff',
    bgMode: 'color', bgColor: '#e4572e', shape: 'rounded', radius: 22, padding: 12, fit: 'contain',
    fillColor: '#ffffff', name: 'My Website', shortName: 'Website', themeColor: '#e4572e', manifestBg: '#ffffff', display: 'standalone', path: '/',
  };
  const PNGS = [16, 32, 48, 96];

  function graphemes(s) {
    s = String(s || '').trim();
    if (typeof Intl !== 'undefined' && Intl.Segmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment);
    return Array.from(s);
  }
  const clipText = (s) => graphemes(s).slice(0, 3).join('');
  const fontStr = (o, px) => o.weight + ' ' + px + 'px "' + o.font + '", system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Measure text and return { size, dx, dy } so it fits a box of side `box`, centred on the origin. */
  function fitText(ctx, text, o, box) {
    const base = 100; ctx.font = fontStr(o, base); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(text);
    const asc = m.actualBoundingBoxAscent != null ? m.actualBoundingBoxAscent : base * 0.72, desc = m.actualBoundingBoxDescent != null ? m.actualBoundingBoxDescent : 0;
    const left = m.actualBoundingBoxLeft != null ? m.actualBoundingBoxLeft : m.width / 2, right = m.actualBoundingBoxRight != null ? m.actualBoundingBoxRight : m.width / 2;
    const tw = Math.max(1, left + right), th = Math.max(1, asc + desc);
    const s = Math.min(box / tw, box / th);
    // with textAlign center the box is [-left, right]; shift so the ink is centred
    return { size: base * s, dx: ((left - right) / 2) * s, dy: ((asc - desc) / 2) * s };
  }

  /**
   * Draw one icon. o = state. v = { size, square (force square shape), fill (force an opaque background colour), box (art box fraction) }
   */
  function drawIcon(o, src, v) {
    const size = v.size, c = PW.createCanvas(size, size), x = PW.ctx2d(c);
    const shape = v.square ? 'square' : o.shape;
    const bg = v.fill ? (o.bgMode === 'color' ? o.bgColor : o.fillColor) : (o.bgMode === 'color' ? o.bgColor : null);
    const box = v.box != null ? v.box : 1 - 2 * (o.padding / 100);
    if (o.mode === 'image' && src) {
      return K.render(src.canvas, size, { fit: o.fit, box, bg, crisp: true, shape, radius: o.radius / 100 });
    }
    x.save(); K.shapePath(x, size, shape, o.radius / 100); x.clip();
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, size, size); }
    const t = clipText(o.text) || '?';
    const f = fitText(x, t, o, size * box);
    x.font = fontStr(o, f.size); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = o.textColor;
    x.fillText(t, size / 2 + f.dx, size / 2 + f.dy);
    x.restore();
    return c;
  }

  function svgFavicon(o) {
    const t = clipText(o.text) || '?';
    const m = PW.ctx2d(PW.createCanvas(4, 4)), f = fitText(m, t, o, 100 * (1 - 2 * o.padding / 100));
    let shape = '';
    if (o.bgMode === 'color') {
      shape = o.shape === 'circle' ? '<circle cx="50" cy="50" r="50" fill="' + o.bgColor + '"/>'
        : '<rect width="100" height="100"' + (o.shape === 'rounded' ? ' rx="' + o.radius + '"' : '') + ' fill="' + o.bgColor + '"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' + shape +
      '<text x="' + (50 + f.dx).toFixed(2) + '" y="' + (50 + f.dy).toFixed(2) + '" text-anchor="middle" font-family="' + esc(o.font) + ', system-ui, sans-serif" font-weight="' + o.weight +
      '" font-size="' + f.size.toFixed(2) + '" fill="' + o.textColor + '">' + esc(t) + '</text></svg>';
  }

  function manifest(o) {
    const p = o.path || '/';
    return JSON.stringify({
      name: o.name, short_name: o.shortName,
      icons: [
        { src: p + 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: p + 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
        { src: p + 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      theme_color: o.themeColor, background_color: o.manifestBg, display: o.display, start_url: p,
    }, null, 2);
  }
  function snippet(o) {
    const p = o.path || '/', L = [];
    L.push('<link rel="icon" href="' + p + 'favicon.ico" sizes="48x48">');
    if (o.mode === 'text') L.push('<link rel="icon" href="' + p + 'favicon.svg" type="image/svg+xml">');
    L.push('<link rel="icon" type="image/png" sizes="96x96" href="' + p + 'favicon-96x96.png">');
    L.push('<link rel="icon" type="image/png" sizes="32x32" href="' + p + 'favicon-32x32.png">');
    L.push('<link rel="icon" type="image/png" sizes="16x16" href="' + p + 'favicon-16x16.png">');
    L.push('<link rel="apple-touch-icon" sizes="180x180" href="' + p + 'apple-touch-icon.png">');
    L.push('<link rel="manifest" href="' + p + 'site.webmanifest">');
    L.push('<meta name="theme-color" content="' + o.themeColor + '">');
    return L.join('\n');
  }

  /** All canvases (cheap). */
  async function renderAll(o, src) {
    await kit();
    if (o.mode === 'text') await PW.fontsReady(fontStr(o, 64));
    const c = {};
    PNGS.forEach((s) => { c['favicon-' + s + 'x' + s + '.png'] = drawIcon(o, src, { size: s }); });
    c['apple-touch-icon.png'] = drawIcon(o, src, { size: 180, square: true, fill: true });
    c['android-chrome-192x192.png'] = drawIcon(o, src, { size: 192 });
    c['android-chrome-512x512.png'] = drawIcon(o, src, { size: 512 });
    c['maskable-icon-512x512.png'] = drawIcon(o, src, { size: 512, square: true, fill: true, box: 0.6 * (1 - o.padding / 100) });
    return c;
  }
  /** Encode the whole package: [{ name, data: Uint8Array|string }]. */
  async function buildFiles(o, src, canvases) {
    const c = canvases || (await renderAll(o, src));
    const files = [];
    const ico = K.ico(await Promise.all([16, 32, 48].map(async (s) => ({ w: s, h: s, data: await K.pngBytes(c['favicon-' + s + 'x' + s + '.png']) }))));
    files.push({ name: 'favicon.ico', data: ico });
    for (const name of Object.keys(c)) {
      const fill = o.bgMode === 'color' ? o.bgColor : o.fillColor;
      const data = name === 'apple-touch-icon.png' ? await K.pngRGB(c[name], fill) : await K.pngBytes(c[name]);
      files.push({ name, data });
    }
    if (o.mode === 'text') files.push({ name: 'favicon.svg', data: svgFavicon(o) });
    files.push({ name: 'site.webmanifest', data: manifest(o) });
    files.push({ name: 'favicon-snippet.html', data: '<!-- Paste inside <head> -->\n' + snippet(o) + '\n' });
    return files;
  }

  PW.addStyle('favicon-generator', `
    .fav-preview { display: grid; gap: 14px; }
    .fav-tabs { display: grid; gap: 8px; }
    .fav-tabbar { display: flex; align-items: flex-end; gap: 8px; padding: 8px 10px 0; border-radius: 12px 12px 0 0; }
    .fav-tabbar.light { background: #dee1e6; } .fav-tabbar.dark { background: #202124; }
    .fav-tab { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 9px 9px 0 0; font: 500 12.5px/1 system-ui, sans-serif; min-width: 0; max-width: 240px; }
    .fav-tabbar.light .fav-tab { background: #fff; color: #202124; } .fav-tabbar.dark .fav-tab { background: #35363a; color: #e8eaed; }
    .fav-tab.other { background: transparent !important; opacity: .65; }
    .fav-tab span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fav-tab canvas { width: 16px; height: 16px; flex: none; }
    .fav-home { display: flex; gap: 26px; align-items: flex-start; justify-content: center; padding: 26px 14px 20px; border-radius: 16px; background: linear-gradient(160deg, #2b2d5c, #7a5a8c 55%, #e7a58a); }
    .fav-app { display: grid; justify-items: center; gap: 6px; color: #fff; font: 500 11.5px/1.2 system-ui, sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,.4); width: 76px; text-align: center; }
    .fav-app canvas { width: 62px; height: 62px; box-shadow: 0 6px 14px -6px rgba(0,0,0,.5); }
    .fav-app.ios canvas { border-radius: 14px; } .fav-app.android canvas { border-radius: 50%; }
    .fav-files figure { cursor: pointer; }
    .fav-files figure:hover { border-color: var(--line-2); }
    .fav-chooser { display: flex; gap: 8px; align-items: center; }
  `);

  PW.define('favicon-generator', {
    buildFiles, renderAll, svgFavicon, manifest, snippet, DEFAULTS,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:favicon-generator', {}));
      const ex = { format: 'zip' };
      let src = null, canvases = null, panel, bar, tabsEl, homeEl, grid, code, token = 0;
      const save = PW.debounce(() => PW.store.set('opts:favicon-generator', state), 400);
      const refresh = PW.debounce(async () => {
        const my = ++token;
        const c = await renderAll(state, src);
        if (my !== token) return;
        canvases = c; paint();
      }, 80);
      function view(canvas, cls) { const v = PW.cloneCanvas(canvas); if (cls) v.className = cls; return v; }
      function paint() {
        const title = state.name || 'My Website';
        PW.clear(tabsEl);
        ['light', 'dark'].forEach((t) => tabsEl.appendChild(h('div', { class: 'fav-tabbar ' + t },
          h('div', { class: 'fav-tab' }, view(canvases['favicon-32x32.png']), h('span', null, title)),
          h('div', { class: 'fav-tab other' }, h('span', null, 'Another tab')))));
        PW.clear(homeEl).append(
          h('div', { class: 'fav-app ios' }, view(canvases['apple-touch-icon.png']), h('span', null, state.shortName || 'App')),
          h('div', { class: 'fav-app android' }, view(canvases['maskable-icon-512x512.png']), h('span', null, state.shortName || 'App')),
          h('div', { class: 'fav-app' }, view(canvases['android-chrome-192x192.png']), h('span', null, 'Install icon')));
        PW.clear(grid);
        const list = [['favicon.ico', canvases['favicon-48x48.png'], '16, 32, 48']].concat(Object.keys(canvases).map((n) => [n, canvases[n], canvases[n].width + ' × ' + canvases[n].width]));
        list.forEach(([name, c, dim]) => {
          const fig = h('figure', { title: 'Download ' + name }, h('div', { class: 'icokit-tile' }, (() => { const v = view(c); const s = Math.min(c.width, 96); v.style.width = v.style.height = Math.max(32, s) + 'px'; return v; })()),
            h('figcaption', null, name), h('span', { class: 'tag' }, dim));
          fig.addEventListener('click', () => downloadOne(name));
          grid.appendChild(fig);
        });
        code.value = snippet(state);
        if (bar) bar.estimate();
      }
      async function downloadOne(name) {
        const files = await buildFiles(state, src, canvases);
        const f = files.find((x) => x.name === name); if (!f) return;
        PW.download(new Blob([f.data], { type: name.endsWith('.ico') ? 'image/x-icon' : name.endsWith('.png') ? 'image/png' : 'text/plain' }), name);
      }
      const sh = PW.shell(root, {
        start: true, stage: false,
        onReady(sh) {
          tabsEl = h('div', { class: 'fav-tabs' }); homeEl = h('div', { class: 'fav-home' });
          grid = h('div', { class: 'grid-out fav-files' });
          code = h('textarea', { class: 'code', rows: 9, readonly: true, spellcheck: false });
          const prev = h('div', { class: 'out-card fav-preview' }, h('h3', null, 'Preview'), tabsEl, homeEl);
          sh.main.append(prev,
            h('div', { class: 'out-card' }, h('h3', null, 'Files (click one to download it)'), grid),
            h('div', { class: 'out-card' }, h('div', { class: 'ico-head' }, h('h3', null, 'Paste into your <head>'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(code.value) }, PW.icon('copy', 15), 'Copy')), code));
          kit().then((k) => { k.dropOn(sh.main, (files) => sh.load(files)); });
          const pick = async () => { const f = await PW.ui.pickFiles({ accept: 'image/*' }); if (f.length) sh.load(f); };
          panel = PW.ui.panel([
            { type: 'seg', key: 'mode', label: 'Make it from', options: [['text', 'Letter or emoji', 'type'], ['image', 'Image', 'image']] },
            { type: 'text', key: 'text', label: 'Letters or emoji', maxlength: 16, placeholder: 'A, AB, ABC or an emoji', hint: 'Up to three characters.', when: (s) => s.mode === 'text' },
            { type: 'select', key: 'font', label: 'Font', options: PW.FONTS, when: (s) => s.mode === 'text' },
            { type: 'seg', key: 'weight', label: 'Weight', options: [['400', 'Regular'], ['700', 'Bold'], ['900', 'Heavy']], when: (s) => s.mode === 'text' },
            { type: 'color', key: 'textColor', label: 'Text colour', when: (s) => s.mode === 'text', swatches: ['#ffffff', '#1f1c18', '#e4572e', '#2563eb', '#16a34a', '#f5c518'] },
            { type: 'custom', when: (s) => s.mode === 'image', render: () => h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Image')),
              h('div', { class: 'fav-chooser' }, h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: pick }, PW.icon('upload', 15), 'Choose image'), h('span', { class: 'tiny fav-src-name' }, src ? src.name : 'Or drop or paste one anywhere here'))) },
            { type: 'seg', key: 'fit', label: 'Fit', options: [['contain', 'Fit inside'], ['cover', 'Fill and crop']], when: (s) => s.mode === 'image' },
            { type: 'section', label: 'Shape and colour' },
            { type: 'seg', key: 'shape', label: 'Shape', options: [['square', 'Square', 'square'], ['rounded', 'Rounded', 'squircle'], ['circle', 'Circle', 'circle']] },
            { type: 'slider', key: 'radius', label: 'Corner radius', min: 2, max: 50, unit: '%', reset: 22, when: (s) => s.shape === 'rounded' },
            { type: 'seg', key: 'bgMode', label: 'Background', options: [['color', 'Colour'], ['transparent', 'Transparent']] },
            { type: 'color', key: 'bgColor', label: 'Background colour', when: (s) => s.bgMode === 'color', swatches: ['#e4572e', '#1f1c18', '#2563eb', '#16a34a', '#7c3aed', '#ffffff'] },
            { type: 'color', key: 'fillColor', label: 'Fill for Apple and maskable icons', hint: 'These icons cannot be transparent.', when: (s) => s.bgMode === 'transparent', swatches: ['#ffffff', '#000000', '#f4f1ea'] },
            { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 40, unit: '%', reset: 12 },
            { type: 'section', label: 'Web app manifest' },
            { type: 'row', items: [{ type: 'text', key: 'name', label: 'Name', placeholder: 'My Website' }, { type: 'text', key: 'shortName', label: 'Short name', placeholder: 'Website' }] },
            { type: 'row', items: [{ type: 'color', key: 'themeColor', label: 'Theme colour' }, { type: 'color', key: 'manifestBg', label: 'Splash background' }] },
            { type: 'select', key: 'display', label: 'Display', options: [['standalone', 'Standalone (app-like)'], ['minimal-ui', 'Minimal UI'], ['fullscreen', 'Fullscreen'], ['browser', 'Browser tab']] },
            { type: 'text', key: 'path', label: 'Folder on your site', placeholder: '/', hint: 'Where you will upload the files. Used in the HTML and manifest.' },
          ], state, (k) => { if (k === 'path' && state.path && !state.path.endsWith('/')) state.path += '/'; save(); refresh(); });
          sh.panelBody.appendChild(panel);
          const icoBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('file-image', 17), 'Download favicon.ico only');
          icoBtn.addEventListener('click', () => downloadOne('favicon.ico'));
          bar = PW.ui.exportBar({
            state: ex, formats: ['zip'], label: 'Download all as ZIP', copy: false, extra: icoBtn,
            getCanvas: async () => { const files = await buildFiles(state, src, canvases); return PW.zip(files); },
            fullName: () => 'favicon-package.zip',
          });
          sh.footer.appendChild(bar);
          refresh();
        },
        async onLoad(items) {
          src = items[0]; state.mode = 'image';
          const n = panel.querySelector('.fav-src-name'); if (n) n.textContent = src.name;
          panel.refresh(); refresh();
        },
      });
      return { load: sh.load, state };
    },
    selfTest(t) {
      return (async () => {
        await kit();
        const o = Object.assign({}, DEFAULTS, { bgMode: 'transparent', fillColor: '#123456' });
        const files = await buildFiles(o, null);
        const by = (n) => files.find((f) => f.name === n);
        const ico = K.parseIco(by('favicon.ico').data);
        const apple = by('apple-touch-icon.png').data;
        const appleImg = await PW.loadImageElement(new t.window.Blob([apple], { type: 'image/png' }));
        const ac = PW.cloneCanvas(appleImg), st = t.stats(ac);
        const corner = Array.from(PW.ctx2d(ac).getImageData(0, 0, 1, 1).data);
        const svg = by('favicon.svg').data;
        const doc = new t.window.DOMParser().parseFromString(svg, 'image/svg+xml');
        const man = JSON.parse(by('site.webmanifest').data);
        const zip = await PW.zip(files);
        const fflate = await PW.lib('fflate');
        const names = Object.keys(fflate.unzipSync(await t.blobBytes(zip)));
        const imgFiles = await buildFiles(Object.assign({}, DEFAULTS, { mode: 'image' }), t.sources['logo.png']);
        const icon512 = await PW.loadImageElement(new t.window.Blob([imgFiles.find((f) => f.name === 'android-chrome-512x512.png').data], { type: 'image/png' }));
        const want = ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon-48x48.png', 'favicon-96x96.png', 'apple-touch-icon.png', 'android-chrome-192x192.png', 'android-chrome-512x512.png', 'maskable-icon-512x512.png', 'favicon.svg', 'site.webmanifest'];
        return [
          { name: 'favicon.ico holds 16, 32 and 48', ok: by('favicon.ico').data[2] === 1 && ico.count === 3 && ico.entries.map((e) => e.w).join() === '16,32,48' && ico.entries.every((e) => e.png) },
          { name: 'apple-touch-icon is 180 with no alpha', ok: ac.width === 180 && st.transparent === 0 && K.pngInfo(apple).colorType === 2, info: 'colour type ' + K.pngInfo(apple).colorType },
          { name: 'apple-touch-icon uses the fill colour', ok: corner[0] === 0x12 && corner[1] === 0x34 && corner[2] === 0x56, info: corner.join(',') },
          { name: 'SVG favicon parses and has the letter', ok: !doc.querySelector('parsererror') && doc.querySelector('text') && doc.querySelector('text').textContent === 'P' },
          { name: 'manifest icons exist in the ZIP', ok: man.icons.every((i) => names.includes(i.src.replace(/^\//, ''))) && man.icons.some((i) => i.purpose === 'maskable') },
          { name: 'ZIP has every file', ok: want.every((n) => names.includes(n)), info: names.join(' ') },
          { name: 'image mode renders 512 icon', ok: icon512.width === 512 && !imgFiles.some((f) => f.name === 'favicon.svg') },
        ];
      })();
    },
  });
})(window.PW);
