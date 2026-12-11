/* Meme Maker: classic top and bottom captions, extra draggable text boxes, an outline-and-shadow
 * impact style or any bundled font, auto-fit sizing, a modern caption-bar layout, and blank starter canvases. */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------- drawing (pure, used by the UI and the tests) ---------- */
  const fontWeight = (fam) => (/^(Anton|Impact)$/.test(fam) ? '400' : '700');
  const fontCss = (fam, size, weight) => (weight || fontWeight(fam)) + ' ' + Math.max(1, size).toFixed(1) + 'px "' + fam + '", Impact, "Arial Black", sans-serif';

  /** Wrap to maxW. With breakWords, a word wider than the box is split by character. */
  function wrap(ctx, text, maxW, breakWords) {
    const out = [], fits = (t) => ctx.measureText(t).width <= maxW;
    String(text).split('\n').forEach((para) => {
      let line = '';
      para.split(/\s+/).filter(Boolean).forEach((wd) => {
        const test = line ? line + ' ' + wd : wd;
        if (fits(test)) { line = test; return; }
        if (line) out.push(line);
        if (!breakWords || fits(wd)) { line = wd; return; }
        line = '';
        for (const ch of wd) { if (line && !fits(line + ch)) { out.push(line); line = ch; } else line += ch; }
      });
      out.push(line);
    });
    return out;
  }
  const widest = (ctx, lines) => lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);

  /** Size and wrap one box inside an image area of W x H. */
  function layoutBox(ctx, box, st, W, H) {
    const text = st.upper ? box.text.toUpperCase() : box.text;
    const bw = Math.max(10, box.w * W), base = Math.min(W, H);
    const lineH = st.lineHeight;
    let size, lines;
    if (st.sizeMode === 'auto') {
      size = base * (box.kind === 'extra' ? 0.09 : 0.12);
      const maxH = H * (box.kind === 'extra' ? 0.3 : 0.32), min = Math.max(8, base * 0.022);
      for (;;) {
        ctx.font = fontCss(st.font, size);
        lines = wrap(ctx, text, bw, size <= min);
        if ((widest(ctx, lines) <= bw && lines.length * size * lineH <= maxH) || size <= min) break;
        size = Math.max(min, size * 0.92);
      }
    } else {
      size = (st.size / 100) * base;
      ctx.font = fontCss(st.font, size);
      lines = wrap(ctx, text, bw, true);
    }
    const lh = size * lineH, bh = Math.max(1, lines.length) * lh;
    const cy = box.y * H;
    const y0 = box.anchor === 'top' ? cy : box.anchor === 'bottom' ? cy - bh : cy - bh / 2;
    return { lines, size, lh, x: box.x * W - bw / 2, y: y0, w: bw, h: bh };
  }

  function drawLines(ctx, L, st, offY) {
    const tx = st.align === 'left' ? L.x : st.align === 'right' ? L.x + L.w : L.x + L.w / 2;
    ctx.font = fontCss(st.font, L.size);
    ctx.textAlign = st.align; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    const sw = (st.strokeW / 100) * L.size * 2;
    const shadow = () => { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = L.size * 0.18; ctx.shadowOffsetX = ctx.shadowOffsetY = L.size * 0.05; };
    const noShadow = () => { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = ctx.shadowOffsetY = 0; };
    L.lines.forEach((line, i) => {
      const y = offY + L.y + L.lh * (i + 0.5);
      if (sw > 0) {
        if (st.shadow) shadow(); else noShadow();
        ctx.strokeStyle = st.stroke; ctx.lineWidth = sw; ctx.strokeText(line, tx, y);
        noShadow();
      } else if (st.shadow) shadow();
      ctx.fillStyle = st.fill; ctx.fillText(line, tx, y);
      noShadow();
    });
  }

  /** Caption bar layout for width W. */
  function layoutBar(ctx, text, st, W) {
    const pad = W * 0.045, size = (st.capSize / 100) * W;
    ctx.font = fontCss(st.capFont, size, '600');
    const lines = wrap(ctx, text || '', W - pad * 2, true);
    const lh = size * 1.25;
    return { lines, size, lh, pad, h: Math.round(lines.length * lh + pad * 2) };
  }

  /**
   * Render the meme. img: a canvas (the picture), st: state. Returns { canvas, rects, barH }.
   * rects: [{ id, x, y, w, h }] in output pixels, for the drag handles.
   */
  function drawMeme(img, st) {
    const W = img.width, H = img.height;
    const meas = PW.ctx2d(PW.createCanvas(4, 4));
    const caption = st.mode === 'caption';
    const topBox = st.boxes.find((b) => b.kind === 'top');
    const bar = caption ? layoutBar(meas, topBox ? topBox.text : '', st, W) : null;
    const barH = bar ? bar.h : 0;
    const c = PW.createCanvas(W, H + barH), x = PW.ctx2d(c);
    const rects = [];
    if (bar) {
      x.fillStyle = st.barColor; x.fillRect(0, 0, W, barH);
      x.font = fontCss(st.capFont, bar.size, '600'); x.fillStyle = st.capColor; x.textBaseline = 'middle'; x.textAlign = st.capAlign;
      const tx = st.capAlign === 'left' ? bar.pad : st.capAlign === 'right' ? W - bar.pad : W / 2;
      bar.lines.forEach((l, i) => x.fillText(l, tx, bar.pad + bar.lh * (i + 0.5)));
      if (topBox) rects.push({ id: topBox.id, x: 0, y: 0, w: W, h: barH, fixed: true });
    }
    x.drawImage(img, 0, barH, W, H);
    st.boxes.forEach((b) => {
      if (caption && b.kind === 'top') return;
      const L = layoutBox(x, b, st, W, H);
      if (b.text.trim()) drawLines(x, L, st, barH);
      rects.push({ id: b.id, x: L.x, y: L.y + barH, w: L.w, h: Math.max(L.h, L.lh), empty: !b.text.trim() });
    });
    return { canvas: c, rects, barH };
  }

  /* ---------- starter canvases ---------- */
  const TEMPLATES = [
    { id: 'white', label: 'White', swatch: '#ffffff' },
    { id: 'black', label: 'Black', swatch: '#111111' },
    { id: 'sand', label: 'Sand', swatch: '#efe3cc' },
    { id: 'two', label: 'Two panels', icon: 'rows-2' },
    { id: 'four', label: 'Four panels', icon: 'grid-2x2' },
  ];
  function template(id) {
    const S = 1080, c = PW.createCanvas(S, S), x = PW.ctx2d(c);
    const solid = { white: '#ffffff', black: '#111111', sand: '#efe3cc' }[id];
    if (solid) { x.fillStyle = solid; x.fillRect(0, 0, S, S); }
    else {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
      const g = 12, tones = ['#dcd6cb', '#c9d6dc', '#d9cfe0', '#d3dcc8'];
      const cells = id === 'two' ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
      cells.forEach(([cx, cy, cw, ch], i) => { x.fillStyle = tones[i]; x.fillRect(cx * S + g, cy * S + g, cw * S - g * 2, ch * S - g * 2); });
    }
    return PW.makeSource(c, 'blank-' + id + '.png');
  }
  let nextId = 1;
  const mkBox = (kind, text, x, y, w, anchor) => ({ id: 'b' + nextId++, kind, text: text || '', x, y, w, anchor });
  function boxesFor(layout) {
    if (layout === 'two') return [mkBox('top', 'When you find a tool', 0.5, 0.25, 0.9, 'middle'), mkBox('bottom', 'that runs offline', 0.5, 0.75, 0.9, 'middle')];
    if (layout === 'four') return [mkBox('top', '', 0.5, 0.03, 0.94, 'top'), mkBox('bottom', '', 0.5, 0.97, 0.94, 'bottom'),
      mkBox('extra', 'Panel one', 0.25, 0.25, 0.44, 'middle'), mkBox('extra', 'Panel two', 0.75, 0.25, 0.44, 'middle'),
      mkBox('extra', 'Panel three', 0.25, 0.75, 0.44, 'middle'), mkBox('extra', 'Panel four', 0.75, 0.75, 0.44, 'middle')];
    return [mkBox('top', 'Top text', 0.5, 0.03, 0.94, 'top'), mkBox('bottom', 'Bottom text', 0.5, 0.97, 0.94, 'bottom')];
  }

  const DEFAULTS = { font: 'Anton', upper: true, sizeMode: 'auto', size: 10, lineHeight: 1.1, fill: '#ffffff', stroke: '#000000', strokeW: 8, align: 'center', shadow: false,
    mode: 'classic', capFont: 'Instrument Sans', capSize: 6, capColor: '#111111', barColor: '#ffffff', capAlign: 'left' };

  PW.define('meme-generator', {
    drawMeme, template, boxesFor, DEFAULTS,
    mount(root) {
      const saved = PW.store.get('opts:meme-generator', {});
      const st = Object.assign({}, DEFAULTS, saved, { boxes: boxesFor('classic'), sel: null });
      const ex = Object.assign({ format: 'jpeg', quality: 90 }, PW.store.get('export:meme-generator', {}));
      const save = PW.debounce(() => {
        const o = {}; Object.keys(DEFAULTS).forEach((k) => { o[k] = st[k]; });
        PW.store.set('opts:meme-generator', o); PW.store.set('export:meme-generator', { format: ex.format, quality: ex.quality });
      }, 400);
      let src = null, prev = null, display = null, rects = [], listEl = null, panel = null, bar = null, fromTemplate = null;
      const handles = new Map();

      const fontPromises = {};
      const ensureFonts = () => Promise.all([st.font, st.capFont].map((f) => fontPromises[f] || (fontPromises[f] = PW.fontsReady(fontCss(f, 48)))));

      const sh = PW.shell(root, {
        title: 'Drop a picture to make a meme',
        hint: 'Or start from a blank canvas below.',
        onReady,
        async onLoad(items) {
          // Coming back from a blank canvas to a real picture: restore the classic look and layout.
          if (!/^blank-/.test(items[0].name || '') && fromTemplate) {
            st.fill = '#ffffff'; st.stroke = '#000000';
            if (fromTemplate === 'two' || fromTemplate === 'four') st.boxes = boxesFor('classic');
          }
          fromTemplate = /^blank-/.test(items[0].name || '') ? fromTemplate : null;
          await setSource(items[0]);
        },
      });
      // Blank starter canvases on the dropzone, for people without a picture.
      const starters = h('div', { class: 'mm-starters' }, h('span', { class: 'tiny' }, 'Blank canvas:'),
        TEMPLATES.map((tp) => h('button', { type: 'button', class: 'chip', onClick: (e) => { e.stopPropagation(); useTemplate(tp.id); } },
          tp.swatch ? h('span', { class: 'chip-swatch', style: { background: tp.swatch } }) : PW.icon(tp.icon, 15), h('span', null, tp.label))));
      sh.dz.insertBefore(starters, sh.dz.querySelector('.dz-private'));

      async function useTemplate(id) {
        st.boxes = boxesFor(id === 'two' || id === 'four' ? id : 'classic'); st.sel = null;
        if (id === 'white' || id === 'sand') { st.fill = '#111111'; st.stroke = '#ffffff'; }
        else { st.fill = '#ffffff'; st.stroke = '#000000'; }
        fromTemplate = id;
        await sh.load(null, template(id));
      }
      async function setSource(s) {
        src = s;
        const f = PW.fit(s.width, s.height, 1400, 1400);
        prev = f.scale < 1 ? PW.cloneCanvas(s.canvas, f.width, f.height) : s.canvas;
        display = null;
        if (panel) panel.refresh();
        renderList();
        await render();
      }

      function onReady() {
        panel = PW.ui.panel(controls(), st, (k) => { if (k === '__add') return; save(); render(); });
        listEl = h('div', { class: 'mm-list' });
        sh.panelBody.append(
          h('div', { class: 'panel-section' }, h('span', null, 'Text'), h('span', { class: 'aside' }, 'drag on the image to move')),
          listEl,
          h('button', { type: 'button', class: 'btn btn-soft btn-block mm-add', onClick: addBox }, PW.icon('plus', 16), 'Add a text box'),
          panel);
        bar = PW.ui.exportBar({ state: ex, formats: ['jpeg', 'png', 'webp'], format: 'jpeg',
          getCanvas: async () => { await ensureFonts(); return drawMeme(src.canvas, st).canvas; },
          filename: () => (src ? src.base : 'meme') + '-meme', onChange: save });
        sh.footer.appendChild(bar);
        sh.stage.overlay.classList.add('mm-overlay');
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', () => { drag = null; });
      }

      function controls() {
        const fonts = PW.FONTS.map(([v, l]) => [v, l]);
        return [
          { type: 'section', label: 'Style' },
          { type: 'select', key: 'font', label: 'Font', options: fonts },
          { type: 'toggle', key: 'upper', label: 'All capitals' },
          { type: 'seg', key: 'sizeMode', label: 'Text size', options: [['auto', 'Fit automatically'], ['manual', 'Fixed']] },
          { type: 'slider', key: 'size', label: 'Size', min: 2, max: 25, step: 0.5, unit: '%', when: (s) => s.sizeMode === 'manual', hint: 'Share of the shorter side of the image.' },
          { type: 'row', items: [{ type: 'color', key: 'fill', label: 'Text colour', swatches: ['#ffffff', '#111111', '#ffd400', '#e0552e'] }, { type: 'color', key: 'stroke', label: 'Outline', swatches: ['#000000', '#ffffff', '#1f2a44'] }] },
          { type: 'slider', key: 'strokeW', label: 'Outline width', min: 0, max: 20, unit: '%', reset: 8 },
          { type: 'seg', key: 'align', label: 'Alignment', iconOnly: true, options: [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']] },
          { type: 'slider', key: 'lineHeight', label: 'Line spacing', min: 0.8, max: 1.6, step: 0.05, reset: 1.1, fmt: (v) => v.toFixed(2) + '×' },
          { type: 'toggle', key: 'shadow', label: 'Drop shadow' },
          { type: 'section', label: 'Layout' },
          { type: 'seg', key: 'mode', options: [['classic', 'Classic', 'type'], ['caption', 'Caption bar', 'panel-top']] },
          { type: 'note', text: 'The top text sits in a white bar above the picture.', when: (s) => s.mode === 'caption' },
          { type: 'select', key: 'capFont', label: 'Caption font', options: fonts, when: (s) => s.mode === 'caption' },
          { type: 'slider', key: 'capSize', label: 'Caption size', min: 3, max: 12, step: 0.5, unit: '%', reset: 6, when: (s) => s.mode === 'caption' },
          { type: 'row', when: (s) => s.mode === 'caption', items: [{ type: 'color', key: 'barColor', label: 'Bar colour', swatches: ['#ffffff', '#111111', '#f6f2eb'] }, { type: 'color', key: 'capColor', label: 'Caption colour', swatches: ['#111111', '#ffffff'] }] },
          { type: 'seg', key: 'capAlign', label: 'Caption alignment', iconOnly: true, when: (s) => s.mode === 'caption', options: [['left', 'Left', 'align-left'], ['center', 'Centre', 'align-center'], ['right', 'Right', 'align-right']] },
          { type: 'section', label: 'Blank canvas' },
          { type: 'chips', key: '__tpl', options: TEMPLATES.map((tp) => ({ label: tp.label, value: tp.id, swatch: tp.swatch, icon: tp.icon })), apply: (o) => { useTemplate(o.value); } },
        ];
      }

      function label(b) {
        if (b.kind === 'top') return st.mode === 'caption' ? 'Caption' : 'Top';
        if (b.kind === 'bottom') return 'Bottom';
        return 'Text ' + (st.boxes.filter((x) => x.kind === 'extra').indexOf(b) + 1);
      }
      function renderList() {
        if (!listEl) return;
        PW.clear(listEl);
        st.boxes.forEach((b) => {
          const ta = h('textarea', { class: 'input mm-text', rows: 2, placeholder: label(b) + ' text' });
          ta.value = b.text;
          ta.addEventListener('input', () => { b.text = ta.value; render(); });
          ta.addEventListener('focus', () => { st.sel = b.id; paintHandles(); markList(); });
          const del = b.kind === 'extra' ? h('button', { type: 'button', class: 'icon-btn', title: 'Delete this text box', onClick: () => removeBox(b.id) }, PW.icon('trash-2', 15)) : null;
          const row = h('div', { class: 'mm-row' + (st.sel === b.id ? ' on' : ''), dataset: { id: b.id } },
            h('div', { class: 'mm-row-head' }, h('span', null, label(b)), del), ta);
          row._ta = ta;
          listEl.appendChild(row);
        });
      }
      function markList() { if (listEl) Array.from(listEl.children).forEach((r) => r.classList.toggle('on', r.dataset.id === st.sel)); }
      function addBox() {
        const n = st.boxes.filter((b) => b.kind === 'extra').length;
        const b = mkBox('extra', 'New text', 0.5, PW.clamp(0.5 + ((n % 5) - 2) * 0.08, 0.1, 0.9), 0.6, 'middle');
        st.boxes.push(b); st.sel = b.id; renderList(); render();
        const row = listEl && listEl.querySelector('[data-id="' + b.id + '"]'); if (row) { row._ta.focus(); row._ta.select(); }
        return b;
      }
      function removeBox(id) {
        const i = st.boxes.findIndex((b) => b.id === id && b.kind === 'extra'); if (i < 0) return;
        st.boxes.splice(i, 1); if (st.sel === id) st.sel = null; renderList(); render();
      }

      /* ----- drag handles over the stage ----- */
      let drag = null;
      function paintHandles() {
        if (!sh.stage || !display) return;
        const W = display.width, H = display.height, seen = new Set();
        rects.forEach((r) => {
          seen.add(r.id);
          let el = handles.get(r.id);
          if (!el) {
            el = h('div', { class: 'mm-handle', tabindex: '0', role: 'button', 'aria-label': 'Text box. Drag to move, arrow keys to nudge.' });
            el.addEventListener('pointerdown', (e) => startDrag(e, r.id));
            el.addEventListener('keydown', (e) => keyMove(e, r.id));
            handles.set(r.id, el); sh.stage.overlay.appendChild(el);
          }
          const b = st.boxes.find((x) => x.id === r.id);
          el.classList.toggle('on', st.sel === r.id); el.classList.toggle('empty', !!r.empty); el.classList.toggle('fixed', !!r.fixed);
          el.dataset.label = r.empty && b ? label(b) : '';
          Object.assign(el.style, { left: (r.x / W) * 100 + '%', top: (r.y / H) * 100 + '%', width: (r.w / W) * 100 + '%', height: (r.h / H) * 100 + '%' });
          if (b && b.kind === 'extra' && !el._x) {
            el._x = h('button', { type: 'button', class: 'mm-x', title: 'Delete', onClick: (e) => { e.stopPropagation(); removeBox(r.id); } }, PW.icon('x', 12));
            el._x.addEventListener('pointerdown', (e) => e.stopPropagation());
            el.appendChild(el._x);
          }
        });
        handles.forEach((el, id) => { if (!seen.has(id)) { el.remove(); handles.delete(id); } });
      }
      function startDrag(e, id) {
        const b = st.boxes.find((x) => x.id === id); if (!b) return;
        st.sel = id; markList(); paintHandles();
        const row = listEl && listEl.querySelector('[data-id="' + id + '"]'); if (row) row.scrollIntoView({ block: 'nearest' });
        if (st.mode === 'caption' && b.kind === 'top') return;
        e.preventDefault();
        drag = { b, p: sh.stage.toImage(e), x: b.x, y: b.y };
      }
      function onMove(e) {
        if (!drag || !prev) return;
        const p = sh.stage.toImage(e);
        drag.b.x = PW.clamp(drag.x + (p.x - drag.p.x) / prev.width, 0, 1);
        drag.b.y = PW.clamp(drag.y + (p.y - drag.p.y) / prev.height, 0, 1);
        render();
      }
      function keyMove(e, id) {
        const b = st.boxes.find((x) => x.id === id); if (!b) return;
        const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (k) { e.preventDefault(); const s = e.shiftKey ? 0.05 : 0.01; b.x = PW.clamp(b.x + k[0] * s, 0, 1); b.y = PW.clamp(b.y + k[1] * s, 0, 1); render(); }
        else if ((e.key === 'Delete' || e.key === 'Backspace') && b.kind === 'extra') { e.preventDefault(); removeBox(id); }
      }

      let busy = false, again = false;
      async function render() {
        if (!src || !sh.stage) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
          await ensureFonts();
          const r = drawMeme(prev, st);
          rects = r.rects;
          if (!display || display.width !== r.canvas.width || display.height !== r.canvas.height) { display = r.canvas; sh.stage.show(display); }
          else { const x = PW.ctx2d(display); x.clearRect(0, 0, display.width, display.height); x.drawImage(r.canvas, 0, 0); }
          const sc = src.width / prev.width;
          sh.stage.caption(src.name + ' · ' + Math.round(r.canvas.width * sc) + ' × ' + Math.round(r.canvas.height * sc) + (r.barH ? ' with caption bar' : ''));
          paintHandles();
          if (bar) bar.estimate();
        } catch (e) { console.error(e); PW.toast(e.message || String(e), 'error'); }
        busy = false;
        if (again) { again = false; await nextFrameRender(); }
      }
      const nextFrameRender = async () => { await PW.nextFrame(); return render(); };

      return { load: sh.load, state: st, addBox, removeBox, useTemplate, render, get canvas() { return display; }, get exportBar() { return bar; } };
    },

    selfTest(t) {
      const def = this;
      return (async () => {
        const blank = template('black');
        const st = Object.assign({}, DEFAULTS, { boxes: boxesFor('classic'), fill: '#ff2020', strokeW: 0, sizeMode: 'manual', size: 10 });
        st.boxes[0].text = 'Hello there'; st.boxes[1].text = '';
        const out = drawMeme(blank.canvas, st).canvas;
        const d = PW.ctx2d(out, true).getImageData(0, 0, out.width, Math.round(out.height * 0.2)).data;
        let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 70 && d[i + 2] < 70) red++;
        const low = PW.ctx2d(out, true).getImageData(0, Math.round(out.height * 0.5), out.width, Math.round(out.height * 0.4)).data;
        let redLow = 0; for (let i = 0; i < low.length; i += 4) if (low[i] > 200 && low[i + 1] < 70) redLow++;

        const cap = drawMeme(blank.canvas, Object.assign({}, st, { mode: 'caption' }));
        const capTop = PW.ctx2d(cap.canvas, true).getImageData(2, 2, 1, 1).data;
        const outline = drawMeme(blank.canvas, Object.assign({}, st, { strokeW: 15, stroke: '#00ff00' })).canvas;
        const od = PW.getData(outline).data; let green = 0; for (let i = 0; i < od.length; i += 4) if (od[i + 1] > 200 && od[i] < 80) green++;
        const long = Object.assign({}, DEFAULTS, { boxes: boxesFor('classic') });
        long.boxes[0].text = 'This is a very long caption that should shrink and wrap so that it still fits inside the picture nicely';
        const lr = drawMeme(blank.canvas, long).rects[0];
        const meas = PW.ctx2d(PW.createCanvas(2, 2));
        const L = layoutBox(meas, long.boxes[0], long, blank.width, blank.height);
        meas.font = fontCss(long.font, L.size);
        const fits = widest(meas, L.lines) <= lr.w + 0.5 && L.lines.length > 1;

        // The real UI: mount, add and delete a box, export a file.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host, {});
        await api.useTemplate('white');
        await t.sleep(50);
        const n0 = api.state.boxes.length;
        const added = api.addBox(); const n1 = api.state.boxes.length;
        api.removeBox(added.id); const n2 = api.state.boxes.length;
        const blob = await api.exportBar.makeBlob();
        const bytes = blob ? await t.blobBytes(blob) : new Uint8Array(0);
        host.remove();
        return [
          { name: 'text colour shows near the top', ok: red > 200, info: red + ' red pixels' },
          { name: 'empty bottom text draws nothing', ok: redLow === 0 },
          { name: 'caption bar adds its height above the picture', ok: cap.barH > 20 && cap.canvas.height === blank.height + cap.barH && capTop[0] === 255 && capTop[1] === 255, info: 'bar ' + cap.barH + ' px' },
          { name: 'outline colour is drawn', ok: green > 200, info: green + ' px' },
          { name: 'auto size wraps long text inside the box', ok: fits, info: L.lines.length + ' lines at ' + L.size.toFixed(1) + ' px' },
          { name: 'text boxes can be added and deleted', ok: n1 === n0 + 1 && n2 === n0, info: n0 + ' -> ' + n1 + ' -> ' + n2 },
          { name: 'export makes a JPEG of the canvas', ok: bytes[0] === 0xff && bytes[1] === 0xd8, info: bytes.length + ' bytes' },
        ];
      })();
    },
  });

  PW.addStyle('meme-generator', `
    .mm-starters { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; margin-top: 14px; }
    .mm-starters .tiny { color: var(--muted); margin-right: 4px; }
    .mm-list { display: grid; gap: 8px; margin-bottom: 8px; }
    .mm-row { display: grid; gap: 4px; padding: 8px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); transition: border-color .15s var(--ease); }
    .mm-row.on { border-color: var(--persimmon); }
    .mm-row-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--ink-2); min-height: 24px; }
    .mm-text { resize: vertical; min-height: 44px; }
    .mm-add { margin-bottom: 6px; }
    .mm-handle { position: absolute; border: 1.5px dashed transparent; border-radius: 4px; cursor: move; touch-action: none; outline: none; }
    .mm-handle:hover, .mm-handle:focus-visible { border-color: rgba(255, 255, 255, .85); box-shadow: 0 0 0 1px rgba(0, 0, 0, .35); }
    .mm-handle.on { border-color: var(--persimmon); box-shadow: 0 0 0 1px rgba(255, 255, 255, .6); }
    .mm-handle.fixed { cursor: pointer; }
    .mm-handle.empty { border-color: rgba(255, 255, 255, .5); background: rgba(0, 0, 0, .12); }
    .mm-handle.empty::after { content: attr(data-label); position: absolute; inset: 0; display: grid; place-items: center; font-size: 12px; color: #fff; text-shadow: 0 1px 2px rgba(0, 0, 0, .6); pointer-events: none; }
    .mm-x { position: absolute; top: -10px; right: -10px; width: 22px; height: 22px; border-radius: 50%; border: 0; display: none; place-items: center; background: var(--ink); color: var(--paper); cursor: pointer; box-shadow: var(--sh-2); }
    .mm-handle.on .mm-x, .mm-handle:hover .mm-x { display: grid; }
  `);
})(window.PW);
