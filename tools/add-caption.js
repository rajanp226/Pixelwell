/* Add Caption: a clean caption bar above or below an image, or a strip over its top or bottom.
 * Multi-line text with optional wrapping, font, weight, italic, size (or auto size to the width),
 * line height, alignment, padding, text and bar colours, bar opacity, a solid or fading strip for
 * overlays, outline and shadow. Sizes are relative to the image width, so a batch of mixed sizes
 * looks the same on every image. {name} and {n} insert the file name and number. */
(function (PW) {
  'use strict';

  const rgba = (hex, a) => { const c = PW.hexToRgb(hex); return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; };
  const fontCss = (o, px) => (o.italic ? 'italic ' : '') + o.weight + ' ' + Math.max(1, px).toFixed(2) + 'px "' + o.font + '", "Instrument Sans", Arial, sans-serif';

  function fillTokens(text, src, index) {
    return String(text || '').replace(/\{name\}/g, (src && src.base) || 'image').replace(/\{n\}/g, String((index || 0) + 1));
  }

  function wrapLines(ctx, text, maxW) {
    const out = [];
    String(text).split('\n').forEach((para) => {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); return; }
      let line = '';
      words.forEach((w) => {
        const test = line ? line + ' ' + w : w;
        if (line && ctx.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
      });
      out.push(line);
    });
    return out;
  }

  /** Work out sizes for an image of width W. Returns { fs, pad, lines, lh, barH }. */
  function layout(o, text, W) {
    const ctx = PW.ctx2d(PW.createCanvas(4, 4));
    const pad = Math.round((o.padding / 100) * W);
    const avail = Math.max(10, W - 2 * pad);
    let fs = (o.size / 100) * W, lines;
    if (o.autoSize) {
      lines = String(text).split('\n');
      ctx.font = fontCss(o, 100);
      const widest = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
      fs = Math.min((100 * avail) / widest, W * 0.3);
    } else {
      ctx.font = fontCss(o, fs);
      lines = o.wrap ? wrapLines(ctx, text, avail) : String(text).split('\n');
    }
    fs = Math.max(4, fs);
    const lh = fs * o.lineHeight;
    const barH = Math.round(lines.length * lh + 2 * pad);
    return { fs, pad, lines, lh, barH };
  }

  function drawCaption(src, o, ctx) {
    const W = src.width, H = src.height;
    const text = fillTokens(o.text, src, ctx && ctx.index);
    const empty = !text.trim();
    const L = layout(o, empty ? ' ' : text, W);
    const overlay = o.position === 'overlay-top' || o.position === 'overlay-bottom';
    const barH = empty && !overlay ? 0 : L.barH;
    const outH = overlay ? H : H + barH;
    const c = PW.createCanvas(W, outH), x = PW.ctx2d(c);
    const imgY = o.position === 'above' ? barH : 0;
    const barY = o.position === 'above' || o.position === 'overlay-top' ? 0 : o.position === 'below' ? H : H - barH;
    if (!overlay) { x.fillStyle = rgba(o.barColor, o.barOpacity / 100); x.fillRect(0, barY, W, barH); }
    x.drawImage(src.canvas, 0, imgY, W, H);
    if (empty) return c;
    if (overlay && o.barOpacity > 0) {
      if (o.barStyle === 'fade') {
        const ext = Math.min(H, barH * 1.8), top = o.position === 'overlay-top';
        const y0 = top ? 0 : H - ext, g = x.createLinearGradient(0, top ? 0 : H, 0, top ? ext : H - ext);
        g.addColorStop(0, rgba(o.barColor, o.barOpacity / 100)); g.addColorStop(0.55, rgba(o.barColor, (o.barOpacity / 100) * 0.7)); g.addColorStop(1, rgba(o.barColor, 0));
        x.fillStyle = g; x.fillRect(0, y0, W, ext);
      } else { x.fillStyle = rgba(o.barColor, o.barOpacity / 100); x.fillRect(0, barY, W, barH); }
    }
    x.font = fontCss(o, L.fs); x.textBaseline = 'middle';
    x.textAlign = o.align === 'left' ? 'left' : o.align === 'right' ? 'right' : 'center';
    const tx = o.align === 'left' ? L.pad : o.align === 'right' ? W - L.pad : W / 2;
    x.lineJoin = 'round'; x.miterLimit = 2;
    const ow = (o.outline / 100) * L.fs;
    const shadow = (on) => {
      if (on && o.shadow) { x.shadowColor = rgba(o.shadowColor, 0.75); x.shadowBlur = (o.shadowBlur / 100) * L.fs; x.shadowOffsetX = 0; x.shadowOffsetY = L.fs * 0.06; }
      else { x.shadowColor = 'rgba(0,0,0,0)'; x.shadowBlur = 0; x.shadowOffsetY = 0; }
    };
    L.lines.forEach((line, i) => {
      const y = barY + L.pad + L.lh * (i + 0.5);
      if (ow > 0) { shadow(true); x.strokeStyle = o.outlineColor; x.lineWidth = ow * 2; x.strokeText(line, tx, y); shadow(false); } else shadow(true);
      x.fillStyle = o.textColor; x.fillText(line, tx, y);
      shadow(false);
    });
    return c;
  }

  const POS = [['above', 'Above', 'arrow-up-to-line'], ['below', 'Below', 'arrow-down-to-line'], ['overlay-top', 'Over top', 'panel-top'], ['overlay-bottom', 'Over bottom', 'panel-bottom']];

  const tool = PW.simpleTool({
    title: 'Drop images to caption',
    hint: 'Add several to give them all the same caption. Use {name} for each file name.',
    multiple: true,
    suffix: '-caption',
    formats: ['png', 'jpeg', 'webp', 'avif'], format: 'jpeg', quality: 92, qualityControl: true,
    defaults: {
      text: 'Your caption here', position: 'below', font: 'Instrument Sans', weight: '600', italic: false, size: 5, autoSize: false, wrap: true, lineHeight: 1.25,
      align: 'center', padding: 3, textColor: '#1f1c18', barColor: '#ffffff', barOpacity: 100, barStyle: 'solid',
      outline: 0, outlineColor: '#000000', shadow: false, shadowColor: '#000000', shadowBlur: 25,
    },
    presets: [
      { label: 'Print', values: { position: 'below', font: 'Fraunces', weight: '400', italic: true, textColor: '#1f1c18', barColor: '#ffffff', barOpacity: 100, align: 'center', padding: 4, outline: 0, shadow: false } },
      { label: 'Title bar', values: { position: 'above', font: 'Instrument Sans', weight: '700', italic: false, textColor: '#ffffff', barColor: '#1f1c18', barOpacity: 100, align: 'left', padding: 3, outline: 0, shadow: false } },
      { label: 'Lower third', values: { position: 'overlay-bottom', font: 'Instrument Sans', weight: '600', italic: false, textColor: '#ffffff', barColor: '#000000', barOpacity: 60, barStyle: 'solid', align: 'left', padding: 3, outline: 0, shadow: false } },
      { label: 'Film fade', values: { position: 'overlay-bottom', font: 'Instrument Sans', weight: '500', italic: false, textColor: '#ffffff', barColor: '#000000', barOpacity: 80, barStyle: 'fade', align: 'center', padding: 4, outline: 0, shadow: true } },
      { label: 'Bold outline', values: { position: 'overlay-top', font: 'Anton', weight: '400', italic: false, textColor: '#ffffff', barOpacity: 0, align: 'center', padding: 3, outline: 8, outlineColor: '#000000', shadow: false } },
    ],
    controls: [
      { type: 'textarea', key: 'text', label: 'Caption', rows: 3, placeholder: 'Type a caption. Press Enter for a new line.', hint: '{name} becomes the file name and {n} the image number.' },
      { type: 'seg', key: 'position', label: 'Position', options: POS },
      { type: 'section', label: 'Text' },
      { type: 'select', key: 'font', label: 'Font', options: PW.FONTS },
      { type: 'row', items: [
        { type: 'select', key: 'weight', label: 'Weight', options: [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['900', 'Black']] },
        { type: 'toggle', key: 'italic', label: 'Italic' },
      ] },
      { type: 'toggle', key: 'autoSize', label: 'Fit text to the width', hint: 'Sizes the longest line to fill the space between the paddings.' },
      { type: 'slider', key: 'size', label: 'Text size', min: 1, max: 20, step: 0.5, unit: '%', reset: 5, when: (s) => !s.autoSize, hint: 'Share of the image width, so every image in a batch matches.' },
      { type: 'toggle', key: 'wrap', label: 'Wrap long lines', when: (s) => !s.autoSize },
      { type: 'slider', key: 'lineHeight', label: 'Line spacing', min: 0.8, max: 2.2, step: 0.05, reset: 1.25, fmt: (v) => v.toFixed(2) + '×' },
      { type: 'seg', key: 'align', label: 'Alignment', options: [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']], iconOnly: true },
      { type: 'color', key: 'textColor', label: 'Text colour', swatches: ['#1f1c18', '#ffffff', '#e4572e', '#f5c518', '#2563eb', '#16a34a'] },
      { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 12, step: 0.5, unit: '%', reset: 3 },
      { type: 'section', label: 'Bar' },
      { type: 'color', key: 'barColor', label: 'Bar colour', swatches: ['#ffffff', '#1f1c18', '#000000', '#f6f2eb', '#e4572e', '#1f6b5c'] },
      { type: 'slider', key: 'barOpacity', label: 'Bar opacity', min: 0, max: 100, unit: '%', reset: 100, hint: 'Below 100% above or below the image leaves a see-through bar in PNG and WebP.' },
      { type: 'seg', key: 'barStyle', label: 'Strip style', when: (s) => /overlay/.test(s.position), options: [['solid', 'Solid'], ['fade', 'Fade']] },
      { type: 'section', label: 'Outline and shadow' },
      { type: 'slider', key: 'outline', label: 'Outline', min: 0, max: 20, unit: '%', reset: 0, hint: 'Share of the text size. Handy for text over a photo.' },
      { type: 'color', key: 'outlineColor', label: 'Outline colour', when: (s) => s.outline > 0, swatches: ['#000000', '#ffffff', '#1f1c18'] },
      { type: 'toggle', key: 'shadow', label: 'Shadow' },
      { type: 'row', when: (s) => s.shadow, items: [
        { type: 'color', key: 'shadowColor', label: 'Shadow colour' },
        { type: 'slider', key: 'shadowBlur', label: 'Softness', min: 0, max: 100, unit: '%', reset: 25 },
      ] },
    ],
    async process(src, o, ctx) {
      await PW.fontsReady(fontCss(o, 48));
      return drawCaption(src, o, ctx);
    },
    caption(src, out, o) {
      const where = { above: 'caption above', below: 'caption below', 'overlay-top': 'over the top', 'overlay-bottom': 'over the bottom' }[o.position];
      return src.name + ' · ' + where + ' · ' + out.width + ' × ' + out.height;
    },
    onLoad(api) { api.opts.__compare = /overlay/.test(api.opts.position); },
    onOption(api) { api.opts.__compare = /overlay/.test(api.opts.position); },
    selfTest(t) {
      const def = this;
      const run = (src, o, index) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true, index: index || 0 });
      const at = (c, x, y) => PW.ctx2d(c, true).getImageData(Math.round(x), Math.round(y), 1, 1).data;
      const solid = (w, hh, col) => { const c = PW.createCanvas(w, hh), x = PW.ctx2d(c); x.fillStyle = col; x.fillRect(0, 0, w, hh); return PW.makeSource(c, 'solid.png'); };
      const topPart = (c) => { const o = PW.createCanvas(400, 300); PW.ctx2d(o).drawImage(c, 0, 0); return o; };
      const inkRows = (c, y0, y1, bg) => { const d = PW.getData(c).data; let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (Math.abs(d[i] - bg) > 60) { n++; break; } } return n; };
      return (async () => {
        const s = solid(400, 300, '#3070c0');
        const o1 = { text: 'Hello', size: 5, padding: 3, lineHeight: 1.25, wrap: true };
        const L1 = layout(Object.assign({}, def.defaults, o1), 'Hello', 400); // 1 line: 20 * 1.25 + 2 * 12 = 49
        const below = await run(s, o1), above = await run(s, Object.assign({}, o1, { position: 'above', barColor: '#000000', textColor: '#ffffff' }));
        const two = await run(s, Object.assign({}, o1, { text: 'Line one\nLine two' }));
        const over = await run(s, Object.assign({}, o1, { position: 'overlay-bottom', barColor: '#000000', barOpacity: 50 }));
        const blueOver = at(over, 2, 298), blueTop = at(over, 2, 2);
        const auto = await run(s, { text: 'Hi', autoSize: true, padding: 5 });
        const autoBar = auto.height - 300, autoL = layout(Object.assign({}, def.defaults, { autoSize: true, padding: 5 }), 'Hi', 400);
        const named = PW.makeSource(s.canvas, 'beach-day.png');
        const nameL = layout(Object.assign({}, def.defaults, { wrap: false }), fillTokens('{name} #{n}', named, 2), 400);
        const wide = await run(s, { text: 'a fairly long caption that will surely need to wrap onto more than one line here', size: 6 });
        const photo = t.small('photo.jpg', 360), batch = [];
        for (let i = 0; i < 2; i++) batch.push(await run(i ? t.small('portrait.jpg', 360) : photo, { text: 'Same caption' }, i));
        return [
          { name: 'caption below adds the expected height', ok: L1.barH === 49 && below.height === 349 && below.width === 400 && t.diff(topPart(below), s.canvas) < 0.001, info: below.width + ' × ' + below.height },
          { name: 'caption above puts the bar on top and moves the image down', ok: above.height === 349 && at(above, 2, 2)[0] === 0 && at(above, 2, 60)[2] === 0xc0, info: Array.from(at(above, 2, 60)).join(',') },
          { name: 'bar colour fills the bar and text is drawn in it', ok: at(below, 2, 340)[0] === 255 && inkRows(below, 300, 349, 255) > 8 },
          { name: 'two lines make a taller bar', ok: two.height - 300 === Math.round(2 * 20 * 1.25 + 24), info: String(two.height - 300) },
          { name: 'overlay keeps the size and tints only the strip', ok: over.width === 400 && over.height === 300 && blueOver[2] < 0xc0 * 0.6 && blueTop[2] === 0xc0, info: Array.from(blueOver).join(',') },
          { name: 'auto size fits the text to the width', ok: autoL.fs > 40 && autoBar === autoL.barH, info: 'font ' + autoL.fs.toFixed(1) },
          { name: '{name} and {n} are filled in', ok: nameL.lines[0] === 'beach-day #3', info: nameL.lines[0] },
          { name: 'long captions wrap onto several lines', ok: wide.height - 300 > Math.round(2 * 24 * 1.25), info: String(wide.height - 300) },
          { name: 'batch images get the same caption scaled to each width', ok: batch[0].height > photo.height && batch[1].height > 0 && batch.every((b) => b.width <= 360) },
        ];
      })();
    },
  });
  PW.define('add-caption', Object.assign(tool, { layout, drawCaption, fillTokens }));
})(window.PW);
