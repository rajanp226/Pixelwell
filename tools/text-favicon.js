/* Text Favicon: make a full favicon set from one to three letters or an emoji.
 * Font, weight, italic, size, nudge, text colour, solid / gradient / transparent background, shape
 * (square, rounded with radius, squircle, circle), padding and an optional border. Live previews at
 * 16, 32, 48, 180, 192 and 512, a fake browser tab and home screen, and a ZIP with favicon.ico
 * (16, 32, 48), PNG sizes, apple-touch-icon, Android icons, an SVG favicon, site.webmanifest and
 * the HTML to paste. Uses the icon kit in image-to-ico.js for the ICO and alpha-free PNG writers. */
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
    text: 'Pw', font: 'Instrument Sans', weight: '700', italic: false, scale: 100, dx: 0, dy: 0, textColor: '#ffffff',
    bgType: 'solid', bgColor: '#e4572e', bgColor2: '#7c3aed', gradAngle: 135, gradStyle: 'linear', fillColor: '#ffffff',
    shape: 'rounded', radius: 22, padding: 14, border: 0, borderColor: '#1f1c18',
    name: 'My Website', shortName: 'Website', themeColor: '#e4572e', manifestBg: '#ffffff', display: 'standalone', path: '/', single: 32,
  };
  const PREVIEW = [16, 32, 48, 180, 192, 512];
  const PNGS = [16, 32, 48, 96];
  const STYLES = [
    { label: 'Persimmon', swatch: '#e4572e', v: { bgType: 'solid', bgColor: '#e4572e', textColor: '#ffffff', shape: 'rounded', border: 0 } },
    { label: 'Ink', swatch: '#1f1c18', v: { bgType: 'solid', bgColor: '#1f1c18', textColor: '#f6f2eb', shape: 'rounded', border: 0 } },
    { label: 'Sunset', swatch: 'linear-gradient(135deg,#f97316,#db2777)', v: { bgType: 'gradient', bgColor: '#f97316', bgColor2: '#db2777', gradAngle: 135, gradStyle: 'linear', textColor: '#ffffff', shape: 'squircle', border: 0 } },
    { label: 'Ocean', swatch: 'linear-gradient(135deg,#06b6d4,#2563eb)', v: { bgType: 'gradient', bgColor: '#06b6d4', bgColor2: '#2563eb', gradAngle: 160, gradStyle: 'linear', textColor: '#ffffff', shape: 'circle', border: 0 } },
    { label: 'Paper', swatch: '#f6f2eb', v: { bgType: 'solid', bgColor: '#f6f2eb', textColor: '#1f1c18', shape: 'rounded', border: 6, borderColor: '#1f1c18' } },
    { label: 'Clear', swatch: 'repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/8px 8px', v: { bgType: 'transparent', textColor: '#e4572e', border: 0 } },
  ];

  /* ---------------- drawing (pure) ---------------- */
  function graphemes(s) {
    s = String(s || '').trim();
    if (typeof Intl !== 'undefined' && Intl.Segmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment);
    return Array.from(s);
  }
  const clipText = (s) => graphemes(s).slice(0, 3).join('');
  const fontStr = (o, px) => (o.italic ? 'italic ' : '') + o.weight + ' ' + px.toFixed(2) + 'px "' + o.font + '", system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Size and shift that make the text's ink fill a box of side `box`, centred on the origin. */
  function fitText(ctx, text, o, box) {
    const base = 100; ctx.font = fontStr(o, base); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(text);
    const asc = m.actualBoundingBoxAscent != null ? m.actualBoundingBoxAscent : base * 0.72, desc = m.actualBoundingBoxDescent != null ? m.actualBoundingBoxDescent : 0;
    const left = m.actualBoundingBoxLeft != null ? m.actualBoundingBoxLeft : m.width / 2, right = m.actualBoundingBoxRight != null ? m.actualBoundingBoxRight : m.width / 2;
    const tw = Math.max(1, left + right), th = Math.max(1, asc + desc);
    const s = Math.min(box / tw, box / th) * (o.scale / 100);
    return { size: base * s, dx: ((left - right) / 2) * s, dy: ((asc - desc) / 2) * s };
  }

  function shapePath(x, size, shape, radius) {
    if (K) return K.shapePath(x, size, shape, radius);
    x.beginPath();
    if (shape === 'circle') x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else if (shape === 'rounded' || shape === 'squircle') PW.roundRect(x, 0, 0, size, size, size * radius);
    else x.rect(0, 0, size, size);
  }

  /** Gradient end points for a CSS-style angle (0 = to top, 90 = to right) across a square of side s. */
  function gradLine(angle, s) {
    const a = (angle * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a);
    const half = (s * (Math.abs(dx) + Math.abs(dy))) / 2;
    return { x0: s / 2 - dx * half, y0: s / 2 - dy * half, x1: s / 2 + dx * half, y1: s / 2 + dy * half };
  }
  function bgFill(x, o, size) {
    if (o.bgType === 'gradient') {
      let g;
      if (o.gradStyle === 'radial') g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.7071);
      else { const l = gradLine(o.gradAngle, size); g = x.createLinearGradient(l.x0, l.y0, l.x1, l.y1); }
      g.addColorStop(0, o.bgColor); g.addColorStop(1, o.bgColor2);
      return g;
    }
    return o.bgColor;
  }

  /**
   * Draw one icon. v = { size, square: force a square shape, opaque: never transparent (Apple icon) }.
   */
  function drawIcon(o, v) {
    const size = v.size, c = PW.createCanvas(size, size), x = PW.ctx2d(c);
    const shape = v.square ? 'square' : o.shape;
    x.save();
    if (v.opaque) { x.fillStyle = o.bgType === 'transparent' ? o.fillColor : o.bgColor; x.fillRect(0, 0, size, size); }
    shapePath(x, size, shape, o.radius / 100); x.clip();
    if (o.bgType !== 'transparent') { x.fillStyle = bgFill(x, o, size); x.fillRect(0, 0, size, size); }
    if (o.border > 0) {
      x.lineWidth = (o.border / 100) * size * 2; x.strokeStyle = o.borderColor;
      shapePath(x, size, shape, o.radius / 100); x.stroke();
    }
    const t = clipText(o.text);
    if (t) {
      const box = size * (1 - 2 * (o.padding / 100));
      const f = fitText(x, t, o, box);
      x.font = fontStr(o, f.size); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = o.textColor;
      x.fillText(t, size / 2 + f.dx + (o.dx / 100) * size, size / 2 + f.dy + (o.dy / 100) * size);
    }
    x.restore();
    return c;
  }

  function svgFavicon(o) {
    const t = clipText(o.text);
    const m = PW.ctx2d(PW.createCanvas(4, 4)), f = fitText(m, t || 'A', o, 100 * (1 - 2 * o.padding / 100));
    const shapeAttr = (extra) => (o.shape === 'circle' ? '<circle cx="50" cy="50" r="50"' + extra + '/>'
      : '<rect width="100" height="100"' + (o.shape === 'rounded' || o.shape === 'squircle' ? ' rx="' + o.radius + '"' : '') + extra + '/>');
    let defs = '', fill = o.bgColor;
    if (o.bgType === 'gradient') {
      if (o.gradStyle === 'radial') defs = '<radialGradient id="g" cx="50" cy="50" r="70.71" gradientUnits="userSpaceOnUse">';
      else { const l = gradLine(o.gradAngle, 100); defs = '<linearGradient id="g" x1="' + l.x0.toFixed(2) + '" y1="' + l.y0.toFixed(2) + '" x2="' + l.x1.toFixed(2) + '" y2="' + l.y1.toFixed(2) + '" gradientUnits="userSpaceOnUse">'; }
      defs += '<stop offset="0" stop-color="' + o.bgColor + '"/><stop offset="1" stop-color="' + o.bgColor2 + '"/>' + (o.gradStyle === 'radial' ? '</radialGradient>' : '</linearGradient>');
      fill = 'url(#g)';
    }
    defs += '<clipPath id="s">' + shapeAttr('') + '</clipPath>';
    let body = '';
    if (o.bgType !== 'transparent') body += shapeAttr(' fill="' + fill + '"');
    if (o.border > 0) body += '<g clip-path="url(#s)">' + shapeAttr(' fill="none" stroke="' + o.borderColor + '" stroke-width="' + (o.border * 2) + '"') + '</g>';
    if (t) {
      body += '<text x="' + (50 + f.dx + o.dx).toFixed(2) + '" y="' + (50 + f.dy + o.dy).toFixed(2) + '" text-anchor="middle" font-family="' + esc(o.font) + ', system-ui, sans-serif" font-weight="' + o.weight + '"' +
        (o.italic ? ' font-style="italic"' : '') + ' font-size="' + f.size.toFixed(2) + '" fill="' + o.textColor + '">' + esc(t) + '</text>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>' + defs + '</defs>' + body + '</svg>';
  }

  function manifest(o) {
    const p = o.path || '/';
    return JSON.stringify({
      name: o.name, short_name: o.shortName,
      icons: [
        { src: p + 'android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: p + 'android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
      ],
      theme_color: o.themeColor, background_color: o.manifestBg, display: o.display, start_url: p,
    }, null, 2);
  }
  function snippet(o) {
    const p = o.path || '/';
    return [
      '<link rel="icon" href="' + p + 'favicon.ico" sizes="48x48">',
      '<link rel="icon" href="' + p + 'favicon.svg" type="image/svg+xml">',
      '<link rel="icon" type="image/png" sizes="32x32" href="' + p + 'favicon-32x32.png">',
      '<link rel="icon" type="image/png" sizes="16x16" href="' + p + 'favicon-16x16.png">',
      '<link rel="apple-touch-icon" sizes="180x180" href="' + p + 'apple-touch-icon.png">',
      '<link rel="manifest" href="' + p + 'site.webmanifest">',
      '<meta name="theme-color" content="' + o.themeColor + '">',
    ].join('\n');
  }

  /** Every canvas, keyed by file name. */
  async function renderAll(o) {
    await kit();
    await PW.fontsReady(fontStr(o, 64));
    const c = {};
    PNGS.forEach((s) => { c['favicon-' + s + 'x' + s + '.png'] = drawIcon(o, { size: s }); });
    c['apple-touch-icon.png'] = drawIcon(o, { size: 180, square: true, opaque: true });
    c['android-chrome-192x192.png'] = drawIcon(o, { size: 192 });
    c['android-chrome-512x512.png'] = drawIcon(o, { size: 512 });
    return c;
  }
  /** The whole package as [{ name, data }]. */
  async function buildFiles(o, canvases) {
    const c = canvases || (await renderAll(o));
    const files = [{ name: 'favicon.ico', data: await icoBytes(c) }];
    for (const name of Object.keys(c)) {
      const data = name === 'apple-touch-icon.png' ? await K.pngRGB(c[name], o.bgType === 'transparent' ? o.fillColor : o.bgColor) : await K.pngBytes(c[name]);
      files.push({ name, data });
    }
    files.push({ name: 'favicon.svg', data: svgFavicon(o) });
    files.push({ name: 'site.webmanifest', data: manifest(o) });
    files.push({ name: 'favicon-snippet.html', data: '<!-- Paste inside <head> -->\n' + snippet(o) + '\n' });
    return files;
  }
  async function icoBytes(c) {
    await kit();
    return K.ico(await Promise.all([16, 32, 48].map(async (s) => ({ w: s, h: s, data: await K.pngBytes(c['favicon-' + s + 'x' + s + '.png']) }))));
  }

  PW.addStyle('text-favicon', `
    .tf-sizes { display: flex; flex-wrap: wrap; gap: 10px; align-items: stretch; }
    .tf-size { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); cursor: pointer; transition: border-color .15s var(--ease), transform .15s var(--ease); }
    .tf-size:hover { border-color: var(--line-2); transform: translateY(-1px); }
    .tf-size .tf-art { display: flex; gap: 10px; align-items: center; justify-content: center; min-height: 72px; padding: 6px 10px; border-radius: 9px;
      background-color: #fff; background-image: linear-gradient(45deg, #ece8e1 25%, transparent 25%), linear-gradient(-45deg, #ece8e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ece8e1 75%), linear-gradient(-45deg, transparent 75%, #ece8e1 75%);
      background-size: 10px 10px; background-position: 0 0, 0 5px, 5px -5px, -5px 0; }
    .tf-size canvas.zoom { image-rendering: pixelated; image-rendering: crisp-edges; }
    .tf-size figcaption { font: 500 12px var(--mono); color: var(--muted); }
    .tf-browser { border-radius: 12px; overflow: hidden; border: 1px solid var(--line); }
    .tf-browser + .tf-browser { margin-top: 10px; }
    .tf-tabbar { display: flex; align-items: flex-end; gap: 4px; padding: 8px 10px 0; }
    .tf-dots { display: flex; gap: 6px; padding: 0 8px 12px 2px; }
    .tf-dots i { width: 10px; height: 10px; border-radius: 50%; background: #ff5f57; } .tf-dots i:nth-child(2) { background: #febc2e; } .tf-dots i:nth-child(3) { background: #28c840; }
    .tf-tab { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 9px 9px 0 0; font: 500 12.5px/1 system-ui, sans-serif; min-width: 0; width: 200px; }
    .tf-tab span { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tf-tab canvas { width: 16px; height: 16px; flex: none; }
    .tf-tab .tf-x { opacity: .55; font-size: 13px; }
    .tf-addr { display: flex; align-items: center; gap: 8px; padding: 7px 12px; font: 13px/1 system-ui, sans-serif; }
    .tf-addr .tf-url { flex: 1; padding: 7px 12px; border-radius: 999px; }
    .tf-browser.light .tf-tabbar { background: #dee1e6; } .tf-browser.light .tf-tab.on, .tf-browser.light .tf-addr { background: #fff; color: #202124; } .tf-browser.light .tf-url { background: #f1f3f4; color: #3c4043; }
    .tf-browser.dark .tf-tabbar { background: #1f2023; } .tf-browser.dark .tf-tab.on, .tf-browser.dark .tf-addr { background: #35363a; color: #e8eaed; } .tf-browser.dark .tf-url { background: #202124; color: #bdc1c6; }
    .tf-browser .tf-tab:not(.on) { color: #80868b; }
    .tf-bookmarks { display: flex; gap: 14px; padding: 6px 14px 8px; font: 12px system-ui, sans-serif; }
    .tf-browser.light .tf-bookmarks { background: #fff; color: #3c4043; border-bottom: 1px solid #e3e3e3; } .tf-browser.dark .tf-bookmarks { background: #35363a; color: #e8eaed; }
    .tf-bookmarks span { display: inline-flex; align-items: center; gap: 6px; } .tf-bookmarks canvas { width: 16px; height: 16px; }
    .tf-home { display: flex; gap: 26px; justify-content: center; padding: 24px 14px 18px; border-radius: 14px; margin-top: 12px; background: linear-gradient(160deg, #2b2d5c, #7a5a8c 55%, #e7a58a); }
    .tf-app { display: grid; justify-items: center; gap: 6px; color: #fff; font: 500 11.5px/1.2 system-ui, sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,.4); width: 76px; text-align: center; }
    .tf-app canvas { width: 60px; height: 60px; box-shadow: 0 6px 14px -6px rgba(0,0,0,.5); }
    .tf-app.ios canvas { border-radius: 14px; }
    .tf-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    .tf-head h3 { margin: 0; }
    .tf-single { display: flex; gap: 8px; align-items: flex-end; }
    .tf-single .field { flex: 1; margin: 0; }
    .tf-extra { display: grid; gap: 8px; margin-top: 8px; }
  `);

  PW.define('text-favicon', {
    DEFAULTS, drawIcon, renderAll, buildFiles, svgFavicon, manifest, snippet, icoBytes, clipText,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:text-favicon', {}));
      const ex = { format: 'zip' };
      let canvases = null, panel, bar, sizesEl, browserEl, homeEl, code, token = 0;
      const save = PW.debounce(() => PW.store.set('opts:text-favicon', state), 400);
      const view = (c, css) => { const v = PW.cloneCanvas(c); if (css) Object.assign(v.style, css); return v; };

      async function rebuild() {
        const my = ++token;
        const c = await renderAll(state);
        const big = {}; PREVIEW.forEach((s) => { big[s] = c['favicon-' + s + 'x' + s + '.png'] || (s === 180 ? c['apple-touch-icon.png'] : s === 192 ? c['android-chrome-192x192.png'] : s === 512 ? c['android-chrome-512x512.png'] : drawIcon(state, { size: s })); });
        if (my !== token) return;
        canvases = c; paint(big);
      }
      const refresh = PW.debounce(rebuild, 60);

      function paint(big) {
        PW.clear(sizesEl);
        PREVIEW.forEach((s) => {
          const name = s === 180 ? 'apple-touch-icon.png' : s === 192 ? 'android-chrome-192x192.png' : s === 512 ? 'android-chrome-512x512.png' : 'favicon-' + s + 'x' + s + '.png';
          const art = h('div', { class: 'tf-art' }, view(big[s], { width: Math.min(s, 112) + 'px', height: Math.min(s, 112) + 'px' }));
          if (s <= 48) art.appendChild(view(big[s], { width: s * 3 + 'px', height: s * 3 + 'px' })).classList.add('zoom');
          const fig = h('figure', { class: 'tf-size', title: 'Download ' + name, role: 'button', tabindex: '0' }, art, h('figcaption', null, s + ' × ' + s + (s <= 48 ? ' (and zoomed)' : '')));
          fig.addEventListener('click', () => downloadOne(name));
          fig.addEventListener('keydown', (e) => { if (e.key === 'Enter') downloadOne(name); });
          sizesEl.appendChild(fig);
        });
        const title = state.name || 'My Website', host = (state.name || 'my website').toLowerCase().replace(/[^a-z0-9]+/g, '') + '.com';
        PW.clear(browserEl);
        ['light', 'dark'].forEach((theme) => browserEl.appendChild(h('div', { class: 'tf-browser ' + theme },
          h('div', { class: 'tf-tabbar' }, h('div', { class: 'tf-dots' }, h('i'), h('i'), h('i')),
            h('div', { class: 'tf-tab on' }, view(canvases['favicon-32x32.png']), h('span', null, title), h('span', { class: 'tf-x' }, '×')),
            h('div', { class: 'tf-tab' }, h('span', null, 'New tab'))),
          h('div', { class: 'tf-addr' }, h('span', null, '←'), h('span', null, '→'), h('span', { class: 'tf-url' }, host)),
          h('div', { class: 'tf-bookmarks' }, h('span', null, view(canvases['favicon-32x32.png']), state.shortName || 'Website'), h('span', null, 'Docs'), h('span', null, 'Mail')))));
        PW.clear(homeEl).append(
          h('div', { class: 'tf-app ios' }, view(canvases['apple-touch-icon.png']), h('span', null, state.shortName || 'App')),
          h('div', { class: 'tf-app' }, view(canvases['android-chrome-192x192.png']), h('span', null, state.shortName || 'App')));
        code.value = snippet(state);
        if (bar) bar.estimate();
      }

      async function downloadOne(name) {
        if (!canvases) return;
        const files = await buildFiles(state, canvases);
        const f = files.find((x) => x.name === name); if (!f) return;
        const type = /\.ico$/.test(name) ? 'image/x-icon' : /\.png$/.test(name) ? 'image/png' : /\.svg$/.test(name) ? 'image/svg+xml' : 'text/plain';
        PW.download(new Blob([f.data], { type }), name);
      }
      async function downloadSize(size) {
        const name = 'favicon-' + size + 'x' + size + '.png';
        const c = (canvases && canvases[name]) || drawIcon(state, { size });
        PW.download(await PW.encode(c, 'png'), name);
      }

      const sh = PW.shell(root, {
        start: true, stage: false,
        onReady(sh) {
          sizesEl = h('div', { class: 'tf-sizes' });
          browserEl = h('div'); homeEl = h('div', { class: 'tf-home' });
          code = h('textarea', { class: 'code', rows: 8, readonly: true, spellcheck: false });
          sh.main.append(
            h('div', { class: 'out-card' }, h('h3', null, 'Sizes (click one to save it as a PNG)'), sizesEl),
            h('div', { class: 'out-card' }, h('h3', null, 'In a browser tab'), browserEl, homeEl),
            h('div', { class: 'out-card' }, h('div', { class: 'tf-head' }, h('h3', null, 'Paste into your <head>'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(code.value) }, PW.icon('copy', 15), 'Copy')), code));
          panel = PW.ui.panel([
            { type: 'chips', key: '__style', label: 'Quick styles', options: STYLES.map((s) => ({ label: s.label, value: s.label, swatch: s.swatch })), apply: (o, s) => { Object.assign(s, STYLES.find((x) => x.label === o.value).v); s.__style = o.value; } },
            { type: 'section', label: 'Text' },
            { type: 'text', key: 'text', label: 'Letters or emoji', maxlength: 24, placeholder: 'A, AB, ABC or an emoji', hint: 'One to three characters. Emoji keep their own colours.' },
            { type: 'select', key: 'font', label: 'Font', options: PW.FONTS },
            { type: 'row', items: [
              { type: 'select', key: 'weight', label: 'Weight', options: [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']] },
              { type: 'toggle', key: 'italic', label: 'Italic' },
            ] },
            { type: 'slider', key: 'scale', label: 'Text size', min: 30, max: 150, unit: '%', reset: 100, hint: '100% fills the space inside the padding.' },
            { type: 'color', key: 'textColor', label: 'Text colour', swatches: ['#ffffff', '#1f1c18', '#e4572e', '#2563eb', '#16a34a', '#f5c518'] },
            { type: 'row', items: [
              { type: 'slider', key: 'dx', label: 'Nudge sideways', min: -25, max: 25, unit: '%', reset: 0 },
              { type: 'slider', key: 'dy', label: 'Nudge up or down', min: -25, max: 25, unit: '%', reset: 0 },
            ] },
            { type: 'section', label: 'Background' },
            { type: 'seg', key: 'bgType', options: [['solid', 'Colour'], ['gradient', 'Gradient'], ['transparent', 'None']] },
            { type: 'color', key: 'bgColor', label: 'Background colour', when: (s) => s.bgType === 'solid', swatches: ['#e4572e', '#1f1c18', '#2563eb', '#16a34a', '#7c3aed', '#ffffff'] },
            { type: 'row', when: (s) => s.bgType === 'gradient', items: [{ type: 'color', key: 'bgColor', label: 'From' }, { type: 'color', key: 'bgColor2', label: 'To' }] },
            { type: 'seg', key: 'gradStyle', label: 'Gradient', when: (s) => s.bgType === 'gradient', options: [['linear', 'Linear'], ['radial', 'Radial']] },
            { type: 'slider', key: 'gradAngle', label: 'Angle', min: 0, max: 360, unit: '°', reset: 135, when: (s) => s.bgType === 'gradient' && s.gradStyle === 'linear' },
            { type: 'color', key: 'fillColor', label: 'Fill for the Apple icon', hint: 'Apple touch icons cannot be transparent.', when: (s) => s.bgType === 'transparent', swatches: ['#ffffff', '#000000', '#f4f1ea'] },
            { type: 'section', label: 'Shape' },
            { type: 'seg', key: 'shape', options: [['square', 'Square', 'square'], ['rounded', 'Rounded', 'square-round-corner'], ['squircle', 'Squircle', 'squircle'], ['circle', 'Circle', 'circle']] },
            { type: 'slider', key: 'radius', label: 'Corner radius', min: 2, max: 50, unit: '%', reset: 22, when: (s) => s.shape === 'rounded' },
            { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 40, unit: '%', reset: 14 },
            { type: 'slider', key: 'border', label: 'Border', min: 0, max: 15, unit: '%', reset: 0 },
            { type: 'color', key: 'borderColor', label: 'Border colour', when: (s) => s.border > 0, swatches: ['#1f1c18', '#ffffff', '#e4572e', '#f5c518'] },
            { type: 'section', label: 'Site details' },
            { type: 'row', items: [{ type: 'text', key: 'name', label: 'Site name', placeholder: 'My Website' }, { type: 'text', key: 'shortName', label: 'Short name', placeholder: 'Website' }] },
            { type: 'row', items: [{ type: 'color', key: 'themeColor', label: 'Theme colour' }, { type: 'color', key: 'manifestBg', label: 'Splash background' }] },
            { type: 'select', key: 'display', label: 'Display when installed', options: [['standalone', 'Standalone (app-like)'], ['minimal-ui', 'Minimal UI'], ['fullscreen', 'Fullscreen'], ['browser', 'Browser tab']] },
            { type: 'text', key: 'path', label: 'Folder on your site', placeholder: '/', hint: 'Where you will upload the files. Used in the HTML and the manifest.' },
          ], state, (k) => {
            if (k !== '__style') state.__style = null;
            if (k === 'path' && state.path && !state.path.endsWith('/')) state.path += '/';
            save(); refresh();
          });
          sh.panelBody.appendChild(panel);

          const icoBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('file-image', 17), 'Download favicon.ico');
          icoBtn.addEventListener('click', () => downloadOne('favicon.ico'));
          const svgBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-block' }, PW.icon('file-code', 17), 'Download favicon.svg');
          svgBtn.addEventListener('click', () => downloadOne('favicon.svg'));
          const single = { size: state.single };
          const pngRow = h('div', { class: 'tf-single' },
            PW.ui.panel([{ type: 'select', key: 'size', label: 'One PNG', options: [16, 32, 48, 64, 96, 128, 180, 192, 256, 512].map((s) => [s, s + ' × ' + s]) }], single, () => { state.single = single.size; save(); }),
            h('button', { type: 'button', class: 'btn btn-soft', onClick: () => downloadSize(+single.size) }, PW.icon('download', 16), 'PNG'));
          bar = PW.ui.exportBar({
            state: ex, formats: ['zip'], label: 'Download all as ZIP', copy: false,
            extra: h('div', { class: 'tf-extra' }, icoBtn, svgBtn, pngRow),
            getCanvas: async () => PW.zip(await buildFiles(state, canvases)),
            fullName: () => 'favicon-package.zip',
          });
          sh.footer.appendChild(bar);
          rebuild();
        },
      });
      return { load: async () => {}, state, rebuild, downloadOne, downloadSize, get canvases() { return canvases; } };
    },

    selfTest(t) {
      const def = this;
      return (async () => {
        await kit();
        const fflate = await PW.lib('fflate');
        const o = Object.assign({}, DEFAULTS, { text: 'AB' });
        const files = await buildFiles(o);
        const by = (n) => files.find((f) => f.name === n);
        const icoData = by('favicon.ico').data, ico = K.parseIco(icoData);
        const zipNames = Object.keys(fflate.unzipSync(await t.blobBytes(await PW.zip(files))));
        const pngSizes = {};
        for (const f of files) if (/\.png$/.test(f.name)) pngSizes[f.name] = K.pngInfo(f.data).w + 'x' + K.pngInfo(f.data).h;
        const wantPng = { 'favicon-16x16.png': '16x16', 'favicon-32x32.png': '32x32', 'favicon-48x48.png': '48x48', 'apple-touch-icon.png': '180x180', 'android-chrome-192x192.png': '192x192', 'android-chrome-512x512.png': '512x512' };
        const pngOk = Object.keys(wantPng).every((n) => pngSizes[n] === wantPng[n]);
        const man = JSON.parse(by('site.webmanifest').data);
        // Transparent background in a circle: corners clear, text pixels painted, apple icon still opaque.
        const clear = Object.assign({}, DEFAULTS, { text: 'W', bgType: 'transparent', shape: 'circle', textColor: '#ff0000', scale: 120 });
        const c64 = drawIcon(clear, { size: 64 }), st = t.stats(c64);
        const corner = PW.ctx2d(c64).getImageData(0, 0, 1, 1).data[3];
        const appleClear = drawIcon(clear, { size: 180, square: true, opaque: true });
        // Gradient runs top to bottom at 180 degrees.
        const grad = drawIcon(Object.assign({}, DEFAULTS, { text: '', bgType: 'gradient', bgColor: '#ff0000', bgColor2: '#0000ff', gradAngle: 180, shape: 'square' }), { size: 64 });
        const gd = PW.getData(grad).data, top = [gd[32 * 4], gd[32 * 4 + 2]], bot = [gd[(63 * 64 + 32) * 4], gd[(63 * 64 + 32) * 4 + 2]];
        // Nudge moves the ink to the right.
        const inkX = (c) => { const d = PW.getData(c).data; let sx = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80) { sx += (i / 4) % c.width; n++; } return n ? sx / n : -1; };
        const plain = Object.assign({}, DEFAULTS, { text: 'I', bgType: 'transparent', textColor: '#ff0000' });
        const x0 = inkX(drawIcon(plain, { size: 96 })), x1 = inkX(drawIcon(Object.assign({}, plain, { dx: 20 }), { size: 96 }));
        // The mounted UI renders previews and the ZIP download works.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host);
        await t.sleep(300);
        const tiles = host.querySelectorAll('.tf-size').length, tabs = host.querySelectorAll('.tf-tab.on canvas').length;
        const nBefore = t.downloads.length;
        await api.downloadSize(48);
        const dl = t.downloads[nBefore];
        const dlInfo = dl ? K.pngInfo(await t.blobBytes(dl.blob)) : {};
        host.remove();
        return [
          { name: 'favicon.ico header is 00 00 01 00 with 16, 32 and 48', ok: icoData[0] === 0 && icoData[1] === 0 && icoData[2] === 1 && icoData[3] === 0 && ico.count === 3 && ico.entries.map((e) => e.w + 'x' + e.h).join() === '16x16,32x32,48x48' && ico.entries.every((e) => e.png), info: ico.entries.map((e) => e.w).join(',') },
          { name: 'every PNG has the right size', ok: pngOk, info: JSON.stringify(pngSizes) },
          { name: 'apple-touch-icon has no alpha channel', ok: K.pngInfo(by('apple-touch-icon.png').data).colorType === 2 },
          { name: 'ZIP holds the ICO, PNGs, SVG, manifest and HTML', ok: ['favicon.ico', 'favicon.svg', 'site.webmanifest', 'favicon-snippet.html'].concat(Object.keys(wantPng)).every((n) => zipNames.includes(n)), info: zipNames.join(' ') },
          { name: 'manifest is valid JSON and its icons are in the ZIP', ok: man.icons.length === 2 && man.icons.every((i) => zipNames.includes(i.src.replace(/^\//, ''))) },
          { name: 'snippet and SVG carry the letters', ok: /favicon\.ico/.test(by('favicon-snippet.html').data) && />AB<\/text>/.test(by('favicon.svg').data) },
          { name: 'transparent circle: clear corners, painted text, opaque Apple icon', ok: corner === 0 && st.transparent > 0.3 && st.transparent < 0.98 && t.stats(appleClear).transparent === 0, info: 'clear ' + st.transparent.toFixed(2) },
          { name: 'gradient at 180° runs from the first colour at the top to the second at the bottom', ok: top[0] > 200 && top[1] < 60 && bot[1] > 200 && bot[0] < 60, info: top.join(',') + ' / ' + bot.join(',') },
          { name: 'sideways nudge moves the letter right', ok: x0 > 0 && x1 - x0 > 15, info: x0.toFixed(1) + ' -> ' + x1.toFixed(1) },
          { name: 'previews at six sizes and a browser tab are shown', ok: tiles === 6 && tabs === 2, info: tiles + ' tiles, ' + tabs + ' tabs' },
          { name: 'single PNG download is 48 × 48', ok: !!dl && dl.name === 'favicon-48x48.png' && dlInfo.w === 48 && dlInfo.h === 48, info: dl ? dl.name : 'none' },
          { name: 'text is limited to three characters', ok: clipText('ABCDE') === 'ABC' },
        ];
      })();
    },
  });
})(window.PW);
