/* Placeholder Image: dummy images of any size, with text, patterns and a border, as PNG, JPG, WebP or SVG.
 * Includes copyable SVG markup and data URI, and a batch of sizes as a ZIP. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const MAX = 8000;
  const SIZES = [
    ['Thumbnail', 150, 150], ['Avatar', 400, 400], ['Square post', 1080, 1080], ['Portrait post', 1080, 1350], ['Story', 1080, 1920],
    ['Open Graph', 1200, 630], ['X header', 1500, 500], ['Facebook cover', 820, 312], ['LinkedIn banner', 1584, 396], ['YouTube thumbnail', 1280, 720],
    ['HD', 1280, 720], ['Full HD', 1920, 1080], ['4:3', 800, 600], ['Leaderboard ad', 728, 90], ['Rectangle ad', 300, 250], ['Skyscraper ad', 160, 600], ['Hero', 1600, 900],
  ];
  const DEFAULTS = { w: 1200, h: 630, bg: '#d9d4cc', fg: '#6b645a', color2: '#b8b0a4', text: '', showText: true, font: 'Instrument Sans', weight: '600', fontSize: 0,
    pattern: 'none', patternOpacity: 35, border: 0, borderColor: '#6b645a', batch: '300x250\n728x90\n1200x630', batchFormat: 'png' };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dims = (o) => ({ w: PW.clamp(Math.round(o.w) || 1, 1, MAX), h: PW.clamp(Math.round(o.h) || 1, 1, MAX) });
  const label = (o, w, hh) => (o.text && o.text.trim() ? o.text : '{w} × {h}').replace(/\{w\}/g, w).replace(/\{h\}/g, hh);
  const fontStr = (o, px) => o.weight + ' ' + px + 'px "' + o.font + '", system-ui, sans-serif';
  const cell = (w, hh) => Math.max(8, Math.round(Math.min(w, hh) / 16));

  /** Font size in real pixels (auto fits 80% of the width and 40% of the height). */
  function fontSize(o, w, hh) {
    if (o.fontSize > 0) return o.fontSize;
    const m = PW.ctx2d(PW.createCanvas(4, 4)); m.font = fontStr(o, 100);
    const tw = Math.max(1, m.measureText(label(o, w, hh)).width);
    return Math.max(4, Math.min((w * 0.8 * 100) / tw, hh * 0.4));
  }

  /** Draw at scale s (1 = full size). */
  function render(o, s) {
    s = s || 1;
    const { w, h: hh } = dims(o), W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(hh * s));
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    x.scale(W / w, H / hh);
    x.fillStyle = o.bg; x.fillRect(0, 0, w, hh);
    const a = o.patternOpacity / 100, col = o.color2, g = cell(w, hh);
    x.save(); x.globalAlpha = o.pattern === 'gradient' ? 1 : a; x.fillStyle = col; x.strokeStyle = col;
    if (o.pattern === 'stripes') {
      x.beginPath();
      for (let k = -hh; k < w + hh; k += g * 2) { x.moveTo(k, 0); x.lineTo(k + g, 0); x.lineTo(k + g + hh, hh); x.lineTo(k + hh, hh); x.closePath(); }
      x.fill();
    } else if (o.pattern === 'grid') {
      x.lineWidth = Math.max(1, g / 16); x.beginPath();
      for (let k = g; k < w; k += g) { x.moveTo(k, 0); x.lineTo(k, hh); }
      for (let k = g; k < hh; k += g) { x.moveTo(0, k); x.lineTo(w, k); }
      x.stroke();
    } else if (o.pattern === 'dots') {
      x.beginPath();
      for (let yy = g / 2; yy < hh; yy += g) for (let xx = g / 2; xx < w; xx += g) { x.moveTo(xx + g * 0.12, yy); x.arc(xx, yy, g * 0.12, 0, Math.PI * 2); }
      x.fill();
    } else if (o.pattern === 'gradient') {
      const gr = x.createLinearGradient(0, 0, w, hh); gr.addColorStop(0, o.bg); gr.addColorStop(1, col);
      x.fillStyle = gr; x.fillRect(0, 0, w, hh);
    }
    x.restore();
    if (o.border > 0) { x.strokeStyle = o.borderColor; x.lineWidth = o.border; x.strokeRect(o.border / 2, o.border / 2, w - o.border, hh - o.border); }
    const t = o.showText === false ? '' : label(o, w, hh);
    if (t) {
      const fs = fontSize(o, w, hh);
      x.font = fontStr(o, fs); x.fillStyle = o.fg; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      x.fillText(t, w / 2, hh / 2 + fs * 0.35); // same placement as the SVG
    }
    return c;
  }

  /** Hand-written SVG with the same look. */
  function svg(o) {
    const { w, h: hh } = dims(o), g = cell(w, hh), a = (o.patternOpacity / 100).toFixed(2), t = o.showText === false ? '' : label(o, w, hh);
    let defs = '', fill = '';
    if (o.pattern === 'stripes') {
      const per = (g * Math.SQRT2).toFixed(3);
      defs = '<pattern id="p" width="' + per + '" height="' + per + '" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="' + (g * Math.SQRT1_2).toFixed(3) + '" height="' + per + '" fill="' + o.color2 + '" fill-opacity="' + a + '"/></pattern>';
      fill = '<rect width="100%" height="100%" fill="url(#p)"/>';
    } else if (o.pattern === 'grid') {
      defs = '<pattern id="p" width="' + g + '" height="' + g + '" patternUnits="userSpaceOnUse"><path d="M' + g + ' 0V' + g + 'M0 ' + g + 'H' + g + '" fill="none" stroke="' + o.color2 + '" stroke-opacity="' + a + '" stroke-width="' + Math.max(1, g / 16).toFixed(2) + '"/></pattern>';
      fill = '<rect width="100%" height="100%" fill="url(#p)"/>';
    } else if (o.pattern === 'dots') {
      defs = '<pattern id="p" width="' + g + '" height="' + g + '" patternUnits="userSpaceOnUse"><circle cx="' + g / 2 + '" cy="' + g / 2 + '" r="' + (g * 0.12).toFixed(2) + '" fill="' + o.color2 + '" fill-opacity="' + a + '"/></pattern>';
      fill = '<rect width="100%" height="100%" fill="url(#p)"/>';
    } else if (o.pattern === 'gradient') {
      defs = '<linearGradient id="p" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + w + '" y2="' + hh + '"><stop offset="0" stop-color="' + o.bg + '"/><stop offset="1" stop-color="' + o.color2 + '"/></linearGradient>';
      fill = '<rect width="100%" height="100%" fill="url(#p)"/>';
    }
    const border = o.border > 0 ? '<rect x="' + o.border / 2 + '" y="' + o.border / 2 + '" width="' + (w - o.border) + '" height="' + (hh - o.border) + '" fill="none" stroke="' + o.borderColor + '" stroke-width="' + o.border + '"/>' : '';
    const fs = fontSize(o, w, hh);
    const text = t ? '<text x="' + w / 2 + '" y="' + (hh / 2 + fs * 0.35).toFixed(1) + '" text-anchor="middle" font-family="' + esc(o.font) + ', system-ui, sans-serif" font-weight="' + o.weight + '" font-size="' + fs.toFixed(1) + '" fill="' + o.fg + '">' + esc(t) + '</text>' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hh + '" viewBox="0 0 ' + w + ' ' + hh + '">' + (defs ? '<defs>' + defs + '</defs>' : '') +
      '<rect width="100%" height="100%" fill="' + o.bg + '"/>' + fill + border + text + '</svg>';
  }
  const dataUri = (o) => 'data:image/svg+xml,' + encodeURIComponent(svg(o)).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%22/g, "'");

  function parseBatch(text) {
    const out = [];
    String(text || '').split(/[\n,;]+/).forEach((part) => {
      const m = part.trim().match(/^(\d{1,5})\s*[x×*X ]\s*(\d{1,5})$/);
      if (m) out.push([PW.clamp(+m[1], 1, MAX), PW.clamp(+m[2], 1, MAX)]);
    });
    return out;
  }
  async function batchZip(o) {
    const list = parseBatch(o.batch), files = [];
    for (const [w, hh] of list) {
      const oo = Object.assign({}, o, { w, h: hh }), name = 'placeholder-' + w + 'x' + hh;
      if (o.batchFormat === 'svg') files.push({ name: name + '.svg', data: svg(oo) });
      else files.push({ name: PW.fileName(name, o.batchFormat), blob: await PW.encode(render(oo, 1), o.batchFormat, { quality: 0.9 }) });
    }
    return PW.zip(files);
  }

  PW.addStyle('placeholder-image', `
    .ph-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .ph-actions .btn { justify-content: center; }
  `);

  PW.define('placeholder-image', {
    render, svg, dataUri, parseBatch, batchZip, DEFAULTS,
    mount(root) {
      const state = Object.assign({}, DEFAULTS, PW.store.get('opts:placeholder-image', {}));
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:placeholder-image', {}));
      let bar;
      const save = PW.debounce(() => { PW.store.set('opts:placeholder-image', state); PW.store.set('export:placeholder-image', { format: ex.format, quality: ex.quality }); }, 400);
      const name = () => 'placeholder-' + dims(state).w + 'x' + dims(state).h;
      const sh = PW.shell(root, {
        start: true,
        onReady(sh) {
          const draw = PW.rafThrottle(() => {
            const { w, h: hh } = dims(state), s = Math.min(1, 1600 / Math.max(w, hh));
            sh.stage.show(render(state, s)); sh.stage.caption(w + ' × ' + hh + (s < 1 ? ' · preview at ' + Math.round(s * 100) + '%' : ''));
            if (bar) bar.estimate();
          });
          const panel = PW.ui.panel([
            { type: 'row', items: [
              { type: 'number', key: 'w', label: 'Width', min: 1, max: MAX, unit: 'px' },
              { type: 'number', key: 'h', label: 'Height', min: 1, max: MAX, unit: 'px' },
            ] },
            { type: 'button', label: 'Swap width and height', icon: 'arrow-left-right', onClick: (s, emit) => { const t = s.w; s.w = s.h; s.h = t; emit('w'); } },
            { type: 'chips', key: '__size', label: 'Common sizes', options: SIZES.map(([l, w, hh]) => ({ label: l + ' ' + w + '×' + hh, value: l })),
              apply: (opt, s) => { const p = SIZES.find((x) => x[0] === opt.value); s.w = p[1]; s.h = p[2]; s.__size = p[0]; } },
            { type: 'section', label: 'Look' },
            { type: 'row', items: [
              { type: 'color', key: 'bg', label: 'Background' },
              { type: 'color', key: 'fg', label: 'Text' },
            ] },
            { type: 'chips', key: '__theme', label: 'Colour pairs', options: [
              { label: 'Stone', value: 'stone', swatch: '#d9d4cc' }, { label: 'Slate', value: 'slate', swatch: '#334155' }, { label: 'Sky', value: 'sky', swatch: '#bfdbfe' },
              { label: 'Mint', value: 'mint', swatch: '#bbf7d0' }, { label: 'Blush', value: 'blush', swatch: '#fecdd3' }, { label: 'Ink', value: 'ink', swatch: '#111111' }],
              apply: (opt, s) => { const T = { stone: ['#d9d4cc', '#6b645a', '#b8b0a4'], slate: ['#334155', '#e2e8f0', '#64748b'], sky: ['#bfdbfe', '#1e3a8a', '#93c5fd'], mint: ['#bbf7d0', '#14532d', '#86efac'], blush: ['#fecdd3', '#881337', '#fda4af'], ink: ['#111111', '#f5f5f5', '#444444'] }[opt.value];
                s.bg = T[0]; s.fg = T[1]; s.color2 = T[2]; s.borderColor = T[1]; s.__theme = opt.value; } },
            { type: 'toggle', key: 'showText', label: 'Show text' },
            { type: 'text', key: 'text', label: 'Text', placeholder: '{w} × {h}', hint: 'Leave empty to show the size. {w} and {h} are replaced with the numbers.', when: (s) => s.showText },
            { type: 'select', key: 'font', label: 'Font', options: PW.FONTS, when: (s) => s.showText },
            { type: 'seg', key: 'weight', label: 'Weight', options: [['400', 'Regular'], ['600', 'Semibold'], ['800', 'Bold']], when: (s) => s.showText },
            { type: 'slider', key: 'fontSize', label: 'Text size', min: 0, max: 400, unit: ' px', reset: 0, fmt: (v) => (v ? v + ' px' : 'Auto'), hint: 'At 0 the text fits itself to the image.', when: (s) => s.showText },
            { type: 'select', key: 'pattern', label: 'Pattern', options: [['none', 'None'], ['stripes', 'Stripes'], ['grid', 'Grid'], ['dots', 'Dots'], ['gradient', 'Diagonal gradient']] },
            { type: 'color', key: 'color2', label: 'Pattern colour', when: (s) => s.pattern !== 'none' },
            { type: 'slider', key: 'patternOpacity', label: 'Pattern strength', min: 5, max: 100, unit: '%', reset: 35, when: (s) => s.pattern !== 'none' && s.pattern !== 'gradient' },
            { type: 'slider', key: 'border', label: 'Border', min: 0, max: 60, unit: ' px', reset: 0 },
            { type: 'color', key: 'borderColor', label: 'Border colour', when: (s) => s.border > 0 },
            { type: 'section', label: 'SVG' },
            { type: 'custom', render: () => h('div', { class: 'ph-actions' },
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(svg(state)) }, PW.icon('code', 15), 'Copy SVG'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText(dataUri(state)) }, PW.icon('link', 15), 'Copy data URI'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.copyText('<img src="' + dataUri(state).replace(/"/g, '&quot;') + '" width="' + dims(state).w + '" height="' + dims(state).h + '" alt="">') }, PW.icon('copy', 15), 'Copy <img> tag'),
              h('button', { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => PW.download(new Blob([svg(state)], { type: 'image/svg+xml' }), name() + '.svg') }, PW.icon('download', 15), 'Download SVG')) },
            { type: 'section', label: 'Batch' },
            { type: 'textarea', key: 'batch', label: 'Sizes', rows: 4, placeholder: '300x250\n728x90', hint: 'One size per line, like 300x250. Uses the look above.' },
            { type: 'note', text: (s) => parseBatch(s.batch).length + ' valid size' + (parseBatch(s.batch).length === 1 ? '' : 's') + ' in the list.' },
            { type: 'seg', key: 'batchFormat', label: 'Batch format', options: [['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP'], ['svg', 'SVG']] },
            { type: 'button', label: 'Download batch as ZIP', icon: 'folder-down', onClick: async () => {
              if (!parseBatch(state.batch).length) { PW.toast('Add at least one size like 300x250.', 'error'); return; }
              try { PW.download(await batchZip(state), 'placeholders.zip'); } catch (e) { PW.toast(e.message, 'error'); }
            } },
          ], state, (k) => { save(); draw(); if (k === 'font' || k === 'weight') PW.fontsReady(fontStr(state, 64)).then(draw); });
          sh.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'], getCanvas: async () => render(state, 1), filename: name, onChange: save });
          sh.footer.appendChild(bar);
          draw(); PW.fontsReady(fontStr(state, 64)).then(draw);
        },
      });
      return { load: async () => {}, state };
    },
    selfTest(t) {
      return (async () => {
        const o = Object.assign({}, DEFAULTS, { w: 321, h: 123, pattern: 'stripes', border: 4, borderColor: '#ff0000' });
        const c = render(o, 1);
        const px = (x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
        const plain = render(Object.assign({}, DEFAULTS, { w: 200, h: 100, showText: false, bg: '#123456' }), 1);
        const p0 = Array.from(PW.ctx2d(plain).getImageData(50, 50, 1, 1).data);
        const results = [];
        for (const pat of ['none', 'stripes', 'grid', 'dots', 'gradient']) {
          const doc = new t.window.DOMParser().parseFromString(svg(Object.assign({}, o, { pattern: pat })), 'image/svg+xml');
          const el = doc.documentElement;
          results.push(!doc.querySelector('parsererror') && el.nodeName === 'svg' && el.getAttribute('width') === '321' && el.getAttribute('height') === '123');
        }
        const img = await PW.loadImageElement(new t.window.Blob([svg(o)], { type: 'image/svg+xml' }));
        const fflate = await PW.lib('fflate');
        const z = fflate.unzipSync(await t.blobBytes(await batchZip(Object.assign({}, DEFAULTS, { batch: '300x250, 728x90\nnonsense\n64x64' }))));
        const b = z['placeholder-728x90.png'], bw = b ? new DataView(b.buffer, b.byteOffset).getUint32(16) : 0;
        // Through the UI: export bar download
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = this.mount(host); Object.assign(api.state, { w: 640, h: 360 }); await t.sleep(300);
        const before = t.downloads.length; host.querySelector('.btn-download').click(); await t.sleep(500);
        const dl = t.downloads.slice(before).pop(); const dimg = dl ? await PW.loadImageElement(dl.blob) : null; host.remove();
        return [
          { name: 'output is exactly the requested size', ok: c.width === 321 && c.height === 123 },
          { name: 'border colour on the edge, background inside', ok: px(1, 60)[0] === 255 && px(1, 60)[1] === 0 && p0.slice(0, 3).join() === '18,52,86', info: px(1, 60).join(',') + ' / ' + p0.join(',') },
          { name: 'SVG parses for every pattern with width and height', ok: results.every(Boolean) },
          { name: 'SVG renders at the right size', ok: img.width === 321 && img.height === 123 },
          { name: 'data URI is an SVG', ok: /^data:image\/svg\+xml,/.test(dataUri(o)) && decodeURIComponent(dataUri(o).slice(19)).includes('<svg') },
          { name: 'batch ZIP has valid sizes only, right pixels', ok: Object.keys(z).length === 3 && bw === 728, info: Object.keys(z).join(' ') },
          { name: 'download from the export bar', ok: !!dimg && dimg.width === 640 && dimg.height === 360, info: dl ? dl.name : 'none' },
        ];
      })();
    },
  });
})(window.PW);
