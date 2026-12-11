/* Watermark: stamp text or a logo on one image or a whole batch.
 * Nine-point placement with a margin (or drag anywhere), or tiled across the image at an angle.
 * Opacity and blend mode apply to the whole watermark layer, so overlapping tiles never stack up. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const POS = [['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['ml', 'Middle left'], ['mc', 'Centre'], ['mr', 'Middle right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right']];
  const TEMPLATES = ['© {year} Your Name', 'CONFIDENTIAL', 'SAMPLE', 'DRAFT', 'Do not copy', '{name}'];
  const BLENDS = [['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['difference', 'Difference'], ['darken', 'Darken'], ['lighten', 'Lighten']];

  function tokens(text, src) {
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    return String(text || '')
      .replace(/\{year\}/gi, String(d.getFullYear()))
      .replace(/\{date\}/gi, d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()))
      .replace(/\{name\}/gi, (src && (src.full ? src.full.base : src.base)) || 'image');
  }
  function fontFor(o, px) { return (o.italic ? 'italic ' : '') + o.weight + ' ' + px + 'px "' + o.font + '", "Instrument Sans", Arial, sans-serif'; }

  /** The watermark itself (upright), sized for an image W pixels wide. */
  async function makeStamp(src, o) {
    const W = src.width;
    if (o.kind === 'logo') {
      const logo = o.logo; if (!logo || !logo.canvas) return null;
      const tw = Math.max(1, Math.round((o.logoSize / 100) * W)), th = Math.max(1, Math.round((tw * logo.height) / logo.width));
      // Step down for large reductions so the logo stays crisp.
      let c = logo.canvas;
      while (c.width / 2 > tw) c = PW.cloneCanvas(c, Math.round(c.width / 2), Math.round(c.height / 2));
      return PW.cloneCanvas(c, tw, th);
    }
    const text = tokens(o.text, src);
    if (!text.trim()) return null;
    const px = Math.max(4, (o.size / 100) * W), font = fontFor(o, px);
    await PW.fontsReady(fontFor(o, 64));
    const m = PW.ctx2d(PW.createCanvas(4, 4)); m.font = font;
    const lines = text.split('\n'), widths = lines.map((l) => m.measureText(l).width);
    const lh = px * 1.18, ow = o.outline ? (px * o.outlineWidth) / 100 : 0, sh = o.shadow ? px * 0.12 : 0;
    const pad = Math.ceil(ow + sh * 2 + px * 0.08 + 2);
    const c = PW.createCanvas(Math.ceil(Math.max(...widths, 1) + pad * 2), Math.ceil(lines.length * lh + pad * 2)), x = PW.ctx2d(c);
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.miterLimit = 2;
    const cx = c.width / 2;
    const pass = (fn) => lines.forEach((l, i) => fn(l, cx, pad + lh * (i + 0.5)));
    if (o.shadow) { x.shadowColor = 'rgba(0,0,0,0.45)'; x.shadowBlur = sh; x.shadowOffsetX = sh * 0.35; x.shadowOffsetY = sh * 0.45; }
    if (ow > 0) { x.strokeStyle = o.outlineColor; x.lineWidth = ow * 2; pass((l, X, Y) => x.strokeText(l, X, Y)); x.shadowColor = 'transparent'; }
    x.fillStyle = o.color;
    pass((l, X, Y) => x.fillText(l, X, Y));
    return c;
  }

  async function process(src, o) {
    const W = src.width, H = src.height;
    const out = PW.cloneCanvas(src.canvas);
    const stamp = await makeStamp(src, o);
    if (!stamp || o.opacity <= 0) return out;
    const layer = PW.createCanvas(W, H), lx = PW.ctx2d(layer);
    lx.imageSmoothingQuality = 'high';
    const sw = stamp.width, sh = stamp.height;
    if (o.layout === 'tile') {
      const gap = (o.spacing / 100) * W, cw = sw + gap, ch = sh + gap;
      const D = Math.hypot(W, H) / 2;
      const nx = Math.ceil(D / cw) + 2, ny = Math.ceil(D / ch) + 2;
      lx.translate(W / 2, H / 2); lx.rotate((o.angle * Math.PI) / 180);
      for (let j = -ny; j <= ny; j++) {
        const off = o.stagger && j % 2 ? cw / 2 : 0;
        for (let i = -nx; i <= nx; i++) lx.drawImage(stamp, i * cw + off - sw / 2, j * ch - sh / 2);
      }
    } else {
      const a = (o.rotate * Math.PI) / 180, bw = Math.abs(sw * Math.cos(a)) + Math.abs(sh * Math.sin(a)), bh = Math.abs(sw * Math.sin(a)) + Math.abs(sh * Math.cos(a));
      const m = (o.margin / 100) * Math.min(W, H);
      let cx, cy;
      if (o.pos === 'custom') { cx = (o.px / 100) * W; cy = (o.py / 100) * H; }
      else {
        const col = 'lcr'.indexOf(o.pos[1]), row = 'tmb'.indexOf(o.pos[0]);
        cx = col === 0 ? m + bw / 2 : col === 1 ? W / 2 : W - m - bw / 2;
        cy = row === 0 ? m + bh / 2 : row === 1 ? H / 2 : H - m - bh / 2;
      }
      lx.translate(cx, cy); lx.rotate(a); lx.drawImage(stamp, -sw / 2, -sh / 2);
    }
    const x = PW.ctx2d(out);
    x.globalAlpha = PW.clamp(o.opacity / 100, 0, 1);
    x.globalCompositeOperation = o.blend === 'normal' ? 'source-over' : o.blend;
    x.drawImage(layer, 0, 0);
    return out;
  }

  PW.addStyle('image-watermark', `
    .wm-grid { display: grid; grid-template-columns: repeat(3, 34px); gap: 5px; }
    .wm-grid button { width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--line-2); background: var(--surface); cursor: pointer; display: grid; place-items: center; padding: 0; }
    .wm-grid button::after { content: ''; width: 9px; height: 9px; border-radius: 3px; background: var(--faint); }
    .wm-grid button.on { border-color: var(--persimmon); background: var(--persimmon-soft); }
    .wm-grid button.on::after { background: var(--persimmon); }
    .wm-grid button:focus-visible { outline: 2px solid var(--persimmon); outline-offset: 2px; }
    .wm-pos { display: flex; gap: 14px; align-items: center; }
    .wm-pos p { margin: 0; font-size: 12.5px; color: var(--muted); }
  `);

  const tool = PW.simpleTool({
    title: 'Drop images to watermark',
    hint: 'Add one image or a whole batch. Every image gets the same watermark.',
    multiple: true,
    reorder: true,
    suffix: '-watermarked',
    formats: ['png', 'jpeg', 'webp', 'avif', 'source'],
    format: 'source',
    quality: 90,
    defaults: {
      kind: 'text', text: '© {year} Your Name', font: 'Instrument Sans', weight: '700', italic: false, color: '#ffffff',
      outline: true, outlineColor: '#000000', outlineWidth: 6, shadow: false, size: 5,
      logoSize: 20, layout: 'single', pos: 'br', px: 50, py: 50, margin: 3, rotate: 0,
      spacing: 10, angle: -30, stagger: true, opacity: 70, blend: 'normal',
    },
    presets: [
      { label: 'Corner credit', values: { kind: 'text', layout: 'single', pos: 'br', size: 4, opacity: 80, outline: true, rotate: 0, blend: 'normal' } },
      { label: 'Centre stamp', values: { layout: 'single', pos: 'mc', size: 12, opacity: 35, rotate: -20, outline: false, blend: 'normal' } },
      { label: 'Tiled diagonal', values: { layout: 'tile', size: 4, opacity: 25, angle: -30, spacing: 10, stagger: true, blend: 'normal' } },
      { label: 'Subtle overlay', values: { layout: 'tile', size: 6, opacity: 30, angle: -30, spacing: 14, outline: false, color: '#ffffff', blend: 'overlay' } },
    ],
    controls: [
      { type: 'seg', key: 'kind', label: 'Watermark', options: [['text', 'Text', 'type'], ['logo', 'Logo', 'image']] },
      { type: 'textarea', key: 'text', label: 'Text', rows: 2, when: (s) => s.kind === 'text', placeholder: '© {year} Your Name', hint: 'Use {name} for the file name, {year} or {date}. New lines are kept.' },
      { type: 'chips', key: '__tpl', label: 'Quick text', when: (s) => s.kind === 'text', options: TEMPLATES.map((t) => ({ label: t, value: t })), apply: (op, s) => { s.text = op.value; s.__tpl = op.value; } },
      { type: 'row', when: (s) => s.kind === 'text', items: [
        { type: 'select', key: 'font', label: 'Font', options: PW.FONTS },
        { type: 'select', key: 'weight', label: 'Weight', options: [['400', 'Regular'], ['700', 'Bold']] },
      ] },
      { type: 'toggle', key: 'italic', label: 'Italic', when: (s) => s.kind === 'text' },
      { type: 'slider', key: 'size', label: 'Text size', min: 1, max: 30, step: 0.5, unit: '% of width', reset: 5, when: (s) => s.kind === 'text' },
      { type: 'color', key: 'color', label: 'Text colour', when: (s) => s.kind === 'text', swatches: ['#ffffff', '#000000', '#f4e3c3', '#e2553b', '#2f5d54', '#3a7bd5'] },
      { type: 'toggle', key: 'outline', label: 'Outline', when: (s) => s.kind === 'text', hint: 'Keeps the text readable on busy photos.' },
      { type: 'row', when: (s) => s.kind === 'text' && s.outline, items: [
        { type: 'color', key: 'outlineColor', label: 'Outline colour' },
        { type: 'slider', key: 'outlineWidth', label: 'Thickness', min: 1, max: 25, unit: '%', reset: 6 },
      ] },
      { type: 'toggle', key: 'shadow', label: 'Soft shadow', when: (s) => s.kind === 'text' },
      { type: 'file', key: 'logo', label: 'Logo image', button: 'Choose logo', when: (s) => s.kind === 'logo', hint: 'A PNG with a transparent background works best.' },
      { type: 'slider', key: 'logoSize', label: 'Logo width', min: 2, max: 100, unit: '% of width', reset: 20, when: (s) => s.kind === 'logo' },
      { type: 'note', tone: 'warn', text: 'Choose a logo image to see it on your photos.', when: (s) => s.kind === 'logo' && !s.logo },
      { type: 'section', label: 'Placement' },
      { type: 'seg', key: 'layout', label: 'Layout', options: [['single', 'Single', 'square'], ['tile', 'Tiled', 'grid-3x3']] },
      { type: 'custom', when: (s) => s.layout === 'single', render: (s, set) => {
        const grid = h('div', { class: 'wm-grid', role: 'radiogroup', 'aria-label': 'Position' });
        POS.forEach(([v, l]) => grid.appendChild(h('button', { type: 'button', title: l, 'aria-label': l, role: 'radio', dataset: { v }, onClick: () => set('pos', v) })));
        const note = h('p', null, '');
        const el = h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Position')), h('div', { class: 'wm-pos' }, grid, note));
        el._grid = grid; el._note = note;
        return el;
      }, sync: (el, s) => {
        PW.$$('button', el._grid).forEach((b) => { const on = b.dataset.v === s.pos; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
        el._note.textContent = s.pos === 'custom' ? 'Placed by hand at ' + Math.round(s.px) + '%, ' + Math.round(s.py) + '%.' : 'Or drag on the image to place it anywhere.';
      } },
      { type: 'slider', key: 'margin', label: 'Margin', min: 0, max: 20, step: 0.5, unit: '%', reset: 3, when: (s) => s.layout === 'single' && s.pos !== 'custom' },
      { type: 'slider', key: 'rotate', label: 'Rotation', min: -180, max: 180, unit: '°', reset: 0, when: (s) => s.layout === 'single' },
      { type: 'slider', key: 'spacing', label: 'Spacing', min: 0, max: 50, step: 0.5, unit: '%', reset: 10, when: (s) => s.layout === 'tile' },
      { type: 'slider', key: 'angle', label: 'Angle', min: -90, max: 90, unit: '°', reset: -30, when: (s) => s.layout === 'tile' },
      { type: 'toggle', key: 'stagger', label: 'Offset every other row', when: (s) => s.layout === 'tile' },
      { type: 'section', label: 'Look' },
      { type: 'slider', key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', reset: 70 },
      { type: 'select', key: 'blend', label: 'Blend mode', options: BLENDS },
    ],
    process,
    setup(api) {
      const st = api.stage;
      let down = false;
      const place = (e) => {
        const c = st.current(); if (!c) return;
        const p = st.toImage(e);
        api.opts.pos = 'custom';
        api.opts.px = PW.clamp((p.x / c.width) * 100, 0, 100);
        api.opts.py = PW.clamp((p.y / c.height) * 100, 0, 100);
        api.panel.refresh(); api.render();
      };
      st.view.addEventListener('pointerdown', (e) => {
        if (api.opts.layout !== 'single' || e.button > 0 || e.target.closest('.compare-handle,.stage-tools')) return;
        down = true; place(e);
      });
      st.view.addEventListener('pointermove', (e) => { if (down) place(e); });
      window.addEventListener('pointerup', () => { down = false; });
    },
    caption: (src, out, o) => {
      const n = src.name + ' · ';
      const what = o.kind === 'logo' ? (o.logo ? 'logo ' + o.logoSize + '% wide' : 'no logo chosen yet') : '"' + tokens(o.text, src).split('\n')[0].slice(0, 32) + '"';
      return n + what + ' · ' + (o.layout === 'tile' ? 'tiled' : 'single') + ' · ' + o.opacity + '% opacity';
    },
    async selfTest(t) {
      const res = [];
      const ok = (name, cond, info) => res.push({ name, ok: !!cond, info: info || '' });
      const s = t.small('photo.jpg', 400);
      const run = (o) => PW.runProcess(this, s, Object.assign({}, this.defaults, o), { scale: 1, final: true });
      // Fraction of changed pixels in each quadrant.
      const quads = (out) => {
        const a = PW.getData(s.canvas).data, b = PW.getData(out).data, W = s.width, H = s.height, q = [0, 0, 0, 0], n = [0, 0, 0, 0];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, k = (y < H / 2 ? 0 : 2) + (x < W / 2 ? 0 : 1);
          n[k]++; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 6) q[k]++;
        }
        return q.map((v, i) => v / n[i]);
      };
      const single = quads(await run({ text: 'PIXELWELL', color: '#ff00ff', opacity: 100, size: 8 }));
      ok('single text lands in the bottom-right corner only', single[3] > 0.01 && single[0] === 0 && single[1] === 0 && single[2] === 0, single.map((v) => v.toFixed(3)).join(' '));
      const tl = quads(await run({ text: 'PIXELWELL', color: '#ff00ff', opacity: 100, size: 8, pos: 'tl' }));
      ok('position grid moves it to the top left', tl[0] > 0.01 && tl[3] === 0);
      const tiled = quads(await run({ text: 'PIXELWELL', layout: 'tile', opacity: 100, size: 4, spacing: 5 }));
      ok('tiled covers every quarter of the image', tiled.every((v) => v > 0.02), tiled.map((v) => v.toFixed(3)).join(' '));
      ok('opacity 0 leaves the image unchanged', t.diff(await run({ opacity: 0 }), s.canvas) === 0);
      ok('multiply with white text changes nothing', t.diff(await run({ color: '#ffffff', outline: false, blend: 'multiply', opacity: 100 }), s.canvas) < 0.001);
      const half = t.diff(await run({ color: '#000000', outline: false, opacity: 50, size: 10 }), s.canvas), full = t.diff(await run({ color: '#000000', outline: false, opacity: 100, size: 10 }), s.canvas);
      ok('opacity scales the effect', half > 0 && Math.abs(full / half - 2) < 0.25, (full / half).toFixed(2));
      // Logo: a solid red block 50% of the width, top-left corner, no margin.
      const red = PW.createCanvas(60, 30); const rx = PW.ctx2d(red); rx.fillStyle = '#ff0000'; rx.fillRect(0, 0, 60, 30);
      const lo = await run({ kind: 'logo', logo: PW.makeSource(red, 'red.png'), logoSize: 50, pos: 'tl', margin: 0, opacity: 100 });
      const d = PW.getData(lo).data; let maxX = -1, maxY = -1;
      for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) { const i = (y * s.width + x) * 4; if (d[i] > 240 && d[i + 1] < 15 && d[i + 2] < 15) { maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); } }
      ok('logo size is a percent of the image width', Math.abs(maxX + 1 - s.width / 2) <= 1 && Math.abs(maxY + 1 - s.width / 4) <= 1, (maxX + 1) + 'x' + (maxY + 1));
      ok('{name} and {year} are filled in', tokens('{name} {year}', { base: 'cat' }) === 'cat ' + new Date().getFullYear());
      // Batch: two images, ZIP download.
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host, {});
      await api.load(null, t.small('photo.jpg', 300)); await api.load(null, t.small('portrait.jpg', 300));
      await t.sleep(100);
      const btn = Array.from(host.querySelectorAll('button')).find((b) => /ZIP/.test(b.textContent));
      const n0 = t.downloads.length;
      if (btn) btn.click();
      for (let i = 0; i < 60 && t.downloads.length === n0; i++) await t.sleep(50);
      const z = t.downloads[n0];
      const fflate = await PW.lib('fflate');
      const files = z ? fflate.unzipSync(new Uint8Array(await z.blob.arrayBuffer())) : {};
      ok('batch downloads every image as a ZIP', Object.keys(files).length === 2 && Object.keys(files).every((n) => /-watermarked\.(png|jpg)$/.test(n)), Object.keys(files).join(','));
      host.remove();
      return res;
    },
  });
  tool.tokens = tokens;
  PW.define('image-watermark', tool);
})(window.PW);
