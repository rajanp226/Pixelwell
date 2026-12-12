/*!
 * Pixelwell UI kit: dropzone, control panels, preview stage, export bar,
 * and PW.simpleTool, the runner most tools are built on.
 */
(function (PW) {
  'use strict';
  const h = PW.h;
  const ui = (PW.ui = {});

  /* ------------------------------------------------------------------ *
   * Sample image (so every tool can be tried without a file)
   * ------------------------------------------------------------------ */
  const SAMPLE_LOOKS = [
    { sky: ['#f3b38a', '#f6d7b0', '#cfe0da'], hills: ['#9bb3a2', '#5f8a78', '#2f5d54', '#1d3b37'], name: 'sample-landscape' },
    { sky: ['#8fb8de', '#cfe3ef', '#eef3ea'], hills: ['#a9c3b0', '#78a08a', '#4b7565', '#2c4a42'], name: 'sample-morning' },
    { sky: ['#2b2d5c', '#7a5a8c', '#e7a58a'], hills: ['#6a5d7b', '#4a4260', '#2e2a42', '#1a1828'], name: 'sample-dusk' },
    { sky: ['#f0c27a', '#f6e2b8', '#f3e9d6'], hills: ['#d9a66b', '#c4844c', '#9c5f35', '#6e3f22'], name: 'sample-desert' },
  ];
  PW.sampleImage = function (w, h2, variant) {
    w = w || 1600; h2 = h2 || 1067;
    const look = SAMPLE_LOOKS[(variant || 0) % SAMPLE_LOOKS.length];
    const c = PW.createCanvas(w, h2), x = PW.ctx2d(c);
    const sky = x.createLinearGradient(0, 0, 0, h2 * 0.7);
    sky.addColorStop(0, look.sky[0]); sky.addColorStop(0.45, look.sky[1]); sky.addColorStop(1, look.sky[2]);
    x.fillStyle = sky; x.fillRect(0, 0, w, h2);
    // sun
    const sun = x.createRadialGradient(w * 0.68, h2 * 0.36, 0, w * 0.68, h2 * 0.36, w * 0.16);
    sun.addColorStop(0, 'rgba(255,244,214,1)'); sun.addColorStop(0.35, 'rgba(255,214,150,0.9)'); sun.addColorStop(1, 'rgba(255,214,150,0)');
    x.fillStyle = sun; x.fillRect(0, 0, w, h2);
    x.fillStyle = '#fff6e2'; x.beginPath(); x.arc(w * 0.68, h2 * 0.36, w * 0.045, 0, Math.PI * 2); x.fill();
    // hills
    const hills = [[look.hills[0], 0.55, 0.06, 1.3], [look.hills[1], 0.63, 0.07, 2.1], [look.hills[2], 0.72, 0.05, 3.3], [look.hills[3], 0.83, 0.04, 4.7]];
    hills.forEach(([col, base, amp, f], k) => {
      x.fillStyle = col; x.beginPath(); x.moveTo(0, h2);
      for (let i = 0; i <= 64; i++) { const t = i / 64; x.lineTo(t * w, h2 * (base - amp * Math.sin(t * Math.PI * f + k) - amp * 0.5 * Math.sin(t * 9 + k * 2))); }
      x.lineTo(w, h2); x.closePath(); x.fill();
    });
    // birds
    x.strokeStyle = 'rgba(40,40,40,0.55)'; x.lineWidth = Math.max(2, w / 600);
    [[0.3, 0.22], [0.34, 0.2], [0.38, 0.25]].forEach(([bx, by]) => {
      x.beginPath(); x.moveTo(w * bx - 14, h2 * by); x.quadraticCurveTo(w * bx - 6, h2 * by - 8, w * bx, h2 * by);
      x.quadraticCurveTo(w * bx + 6, h2 * by - 8, w * bx + 14, h2 * by); x.stroke();
    });
    // fine texture so compression and effects have something to work on
    const d = x.getImageData(0, 0, w, h2), a = d.data, rnd = PW.rng(7);
    for (let i = 0; i < a.length; i += 4) { const n = (rnd() - 0.5) * 10; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
    x.putImageData(d, 0, 0);
    return PW.makeSource(c, look.name + '.png');
  };

  /* ------------------------------------------------------------------ *
   * Dropzone
   * ------------------------------------------------------------------ */
  /**
   * ui.dropzone({ multiple, accept, title, hint, icon, onFiles(files), sample: true })
   * Accepts drag-and-drop, click to choose, and paste.
   */
  ui.dropzone = function (o) {
    o = o || {};
    const input = h('input', { type: 'file', accept: o.accept || 'image/*', multiple: !!o.multiple, hidden: true,
      onChange: () => { if (input.files.length) o.onFiles(Array.from(input.files)); input.value = ''; } });
    const choose = h('button', { class: 'btn btn-primary btn-lg', type: 'button', onClick: () => input.click() },
      PW.icon('upload', 18), o.multiple ? 'Choose images' : 'Choose an image');
    const sampleBtn = o.sample === false ? null : h('button', { class: 'btn btn-ghost', type: 'button',
      onClick: async () => {
        if (o.onSample) return o.onSample();
        if (!o.multiple) return o.onFiles(null, PW.sampleImage());
        for (let i = 0; i < 3; i++) await o.onFiles(null, PW.sampleImage(1200, 800, i));
      } }, o.multiple ? 'or try samples' : 'or try a sample');
    const zone = h('div', { class: 'dropzone', tabindex: '0', role: 'button', 'aria-label': o.title || 'Choose an image' },
      h('div', { class: 'dz-art', 'aria-hidden': 'true' },
        h('span', { class: 'dz-card c1' }), h('span', { class: 'dz-card c2' }),
        h('span', { class: 'dz-card c3' }, PW.icon(o.icon || 'image-plus', 30))),
      h('h2', { class: 'dz-title' }, o.title || (o.multiple ? 'Drop your images here' : 'Drop an image here')),
      h('p', { class: 'dz-hint' }, o.hint || 'JPG, PNG, WebP, AVIF, GIF, SVG and more. You can also paste from the clipboard.'),
      h('div', { class: 'dz-actions' }, choose, sampleBtn),
      h('p', { class: 'dz-private' }, h('span', { class: 'dot' }), 'Stays on this device. Nothing is uploaded.'),
      input);
    zone.addEventListener('click', (e) => { if (e.target === zone) input.click(); });
    zone.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === zone) { e.preventDefault(); input.click(); } });
    let depth = 0;
    zone.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.classList.add('over'); });
    zone.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    zone.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; zone.classList.remove('over'); } });
    zone.addEventListener('drop', (e) => {
      e.preventDefault(); depth = 0; zone.classList.remove('over');
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) { zone.classList.add('got'); o.onFiles(o.multiple ? files : files.slice(0, 1)); }
    });
    ui.onPaste(zone, (files) => o.onFiles(o.multiple ? files : files.slice(0, 1)));
    zone.open = () => input.click();
    // a file picked on the home page's "drop any file" card comes along here
    if (PW.handoff && PW.handoff.length) {
      const hf = PW.handoff; PW.handoff = null;
      setTimeout(() => { if (document.body.contains(zone)) { zone.classList.add('got'); o.onFiles(o.multiple ? hf : hf.slice(0, 1)); } }, 0);
    }
    return zone;
  };

  /** Listen for pasted image files while `el` is in the document. */
  ui.onPaste = function (el, cb) {
    const handler = (e) => {
      if (!document.body.contains(el)) { document.removeEventListener('paste', handler); return; }
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(PW.isImageFile);
      if (files.length) { e.preventDefault(); cb(files); }
    };
    document.addEventListener('paste', handler);
  };

  /** Hidden file picker; returns a function that opens it and resolves with files. */
  ui.pickFiles = function (opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: opts.accept || 'image/*', multiple: !!opts.multiple, hidden: true });
      input.addEventListener('change', () => { resolve(Array.from(input.files || [])); input.remove(); });
      document.body.appendChild(input); input.click();
    });
  };

  /* ------------------------------------------------------------------ *
   * Controls panel (declarative)
   * ------------------------------------------------------------------ */
  let uid = 0;
  const nid = (p) => (p || 'c') + '-' + (++uid);

  /**
   * ui.panel(schema, state, onChange) -> element with .refresh() and .set(key, value)
   * Schema item types: slider, number, select, seg, color, toggle, text, textarea,
   * chips, file, button, section, note, row, custom. Any item may have when(state).
   */
  ui.panel = function (schema, state, onChange) {
    const root = h('div', { class: 'panel-controls' });
    const items = [];
    const emit = (key) => { refresh(); onChange && onChange(key, state); };
    function build(list, parent) {
      list.forEach((it) => {
        const el = control(it, state, emit);
        if (!el) return;
        items.push({ it, el });
        parent.appendChild(el);
      });
    }
    function refresh() {
      items.forEach(({ it, el }) => {
        if (it.when) el.hidden = !it.when(state);
        if (el._sync) el._sync();
      });
    }
    build(schema, root);
    refresh();
    root.refresh = refresh;
    root.set = (k, v) => { state[k] = v; refresh(); };
    return root;
  };

  function field(it, control, extra) {
    const id = control.id || (control.id = nid('f'));
    return h('div', { class: 'field field-' + it.type + (it.class ? ' ' + it.class : '') },
      it.label ? h('label', { class: 'field-label', for: id }, h('span', null, it.label), extra || null) : null,
      control,
      it.hint ? h('p', { class: 'field-hint' }, it.hint) : null);
  }

  function control(it, state, emit) {
    const set = (v) => { state[it.key] = v; emit(it.key); };
    switch (it.type) {
      case 'section':
        return h('div', { class: 'panel-section' }, h('span', null, it.label), it.aside ? h('span', { class: 'aside' }, it.aside) : null);
      case 'note':
        return h('p', { class: 'panel-note' + (it.tone ? ' ' + it.tone : '') }, typeof it.text === 'function' ? it.text(state) : it.text);
      case 'slider': {
        const fmt = it.fmt || ((v) => (Number.isInteger(it.step || 1) ? Math.round(v) : (+v).toFixed(String(it.step).split('.')[1]?.length || 1)) + (it.unit || ''));
        const out = h('output', { class: 'field-value' });
        const r = h('input', { type: 'range', min: it.min ?? 0, max: it.max ?? 100, step: it.step ?? 1 });
        const paint = () => { const p = ((r.value - r.min) / (r.max - r.min)) * 100; r.style.setProperty('--p', p + '%'); out.textContent = fmt(+r.value); };
        r.value = state[it.key]; paint();
        r.addEventListener('input', () => { paint(); set(+r.value); });
        r.addEventListener('dblclick', () => { if (it.reset != null) { r.value = it.reset; paint(); set(+r.value); } });
        const el = field(it, r, out);
        el._sync = () => { if (+r.value !== +state[it.key]) { r.value = state[it.key]; paint(); } };
        return el;
      }
      case 'number': {
        const inp = h('input', { type: 'number', class: 'input', min: it.min, max: it.max, step: it.step || 1, value: state[it.key] });
        inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (!isNaN(v)) set(it.min != null ? Math.max(it.min, it.max != null ? Math.min(it.max, v) : v) : v); });
        const wrap = h('div', { class: 'input-unit' }, inp, it.unit ? h('span', null, it.unit) : null);
        const el = field(it, wrap); el._sync = () => { if (document.activeElement !== inp && +inp.value !== +state[it.key]) inp.value = state[it.key]; };
        wrap.id = inp.id = nid('n');
        return el;
      }
      case 'text': case 'textarea': {
        const inp = it.type === 'text'
          ? h('input', { type: 'text', class: 'input', placeholder: it.placeholder || '', maxlength: it.maxlength })
          : h('textarea', { class: 'input', rows: it.rows || 3, placeholder: it.placeholder || '' });
        inp.value = state[it.key] ?? '';
        inp.addEventListener('input', () => set(inp.value));
        const el = field(it, inp); el._sync = () => { if (document.activeElement !== inp && inp.value !== state[it.key]) inp.value = state[it.key] ?? ''; };
        return el;
      }
      case 'select': {
        const sel = h('select', { class: 'input select' }, (typeof it.options === 'function' ? it.options(state) : it.options).map((o) => {
          const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v }, l);
        }));
        sel.value = state[it.key];
        sel.addEventListener('change', () => set(isNaN(+sel.value) || sel.value === '' ? sel.value : (typeof state[it.key] === 'number' ? +sel.value : sel.value)));
        const el = field(it, sel); el._sync = () => { if (sel.value !== String(state[it.key])) sel.value = state[it.key]; };
        return el;
      }
      case 'seg': {
        const g = h('div', { class: 'seg', role: 'radiogroup' });
        const btns = it.options.map((o) => {
          const [v, l, ic] = Array.isArray(o) ? o : [o, o];
          const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', title: typeof l === 'string' ? l : '' },
            ic ? PW.icon(ic, 16) : null, it.iconOnly && ic ? null : h('span', null, l));
          b.addEventListener('click', () => set(v));
          b._v = v; g.appendChild(b); return b;
        });
        const el = field(it, g);
        el._sync = () => btns.forEach((b) => { const on = b._v === state[it.key]; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
        return el;
      }
      case 'color': {
        const inp = h('input', { type: 'color', class: 'color-input', value: toHex6(state[it.key]) });
        const txt = h('input', { type: 'text', class: 'input mono color-text', value: state[it.key], maxlength: 9, spellcheck: false });
        inp.addEventListener('input', () => { txt.value = inp.value; set(inp.value); });
        txt.addEventListener('change', () => { const v = txt.value.trim(); if (/^#?[0-9a-f]{3,8}$/i.test(v)) { const hx = v[0] === '#' ? v : '#' + v; inp.value = toHex6(hx); set(hx); } });
        const sw = it.swatches ? h('div', { class: 'swatches' }, it.swatches.map((c) => h('button', {
          type: 'button', class: 'swatch', title: c, style: { background: c }, onClick: () => { inp.value = toHex6(c); txt.value = c; set(c); } }))) : null;
        const wrap = h('div', { class: 'color-row' }, h('span', { class: 'color-chip' }, inp), txt);
        const el = field(it, h('div', null, wrap, sw));
        el._sync = () => { if (document.activeElement !== txt) txt.value = state[it.key]; inp.value = toHex6(state[it.key]); };
        inp.id = nid('col');
        return el;
      }
      case 'toggle': {
        const cb = h('input', { type: 'checkbox', class: 'switch-input', checked: !!state[it.key] });
        cb.addEventListener('change', () => set(cb.checked));
        const el = h('label', { class: 'field field-toggle' + (it.class ? ' ' + it.class : '') },
          h('span', { class: 'toggle-text' }, h('span', { class: 'field-label-text' }, it.label), it.hint ? h('small', null, it.hint) : null),
          h('span', { class: 'switch' }, cb, h('span', { class: 'switch-track' })));
        el._sync = () => { cb.checked = !!state[it.key]; };
        return el;
      }
      case 'chips': {
        const wrap = h('div', { class: 'chips' + (it.grid ? ' chips-grid' : '') });
        const opts = typeof it.options === 'function' ? it.options(state) : it.options;
        const btns = opts.map((o) => {
          const b = h('button', { type: 'button', class: 'chip' + (o.thumb ? ' chip-thumb' : '') },
            o.thumb ? h('span', { class: 'chip-img', style: { background: o.thumb } }) : null,
            o.swatch ? h('span', { class: 'chip-swatch', style: { background: o.swatch } }) : null,
            o.icon ? PW.icon(o.icon, 15) : null,
            h('span', null, o.label));
          b.addEventListener('click', () => { if (it.apply) { it.apply(o, state); emit(it.key); } else set(o.value); });
          b._v = o.value; wrap.appendChild(b); return b;
        });
        const el = field(it, wrap);
        el._sync = () => btns.forEach((b) => b.classList.toggle('on', it.key != null && b._v === state[it.key]));
        return el;
      }
      case 'file': {
        const name = h('span', { class: 'file-name' }, state[it.key] ? state[it.key].name : 'No file chosen');
        const btn = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('upload', 15), it.button || 'Choose');
        const clear = h('button', { type: 'button', class: 'icon-btn', title: 'Remove', hidden: !state[it.key] }, PW.icon('x', 15));
        btn.addEventListener('click', async () => {
          const files = await ui.pickFiles({ accept: it.accept || 'image/*' });
          if (!files.length) return;
          try { state[it.key] = await PW.readImage(files[0]); name.textContent = files[0].name; clear.hidden = false; emit(it.key); }
          catch (e) { PW.toast(e.message, 'error'); }
        });
        clear.addEventListener('click', () => { state[it.key] = null; name.textContent = 'No file chosen'; clear.hidden = true; emit(it.key); });
        return field(it, h('div', { class: 'file-row' }, btn, name, clear));
      }
      case 'button':
        return h('button', { type: 'button', class: 'btn ' + (it.style || 'btn-soft') + ' btn-block', onClick: () => it.onClick(state, emit) },
          it.icon ? PW.icon(it.icon, 16) : null, it.label);
      case 'row': {
        const row = h('div', { class: 'field-row' });
        const subs = it.items.map((sub) => { const e = control(sub, state, emit); row.appendChild(e); return { sub, e }; });
        row._sync = () => subs.forEach(({ sub, e }) => { if (sub.when) e.hidden = !sub.when(state); if (e._sync) e._sync(); });
        return row;
      }
      case 'custom': {
        const el = it.render(state, (k, v) => { state[k] = v; emit(k); });
        if (it.sync && el) el._sync = () => it.sync(el, state);
        return el;
      }
      default:
        return null;
    }
  }
  function toHex6(c) {
    if (!c) return '#000000';
    if (c[0] !== '#') c = '#' + c;
    if (c.length === 4) return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return c.slice(0, 7);
  }

  /* ------------------------------------------------------------------ *
   * Stage: shows a canvas, with zoom and an optional before/after slider
   * ------------------------------------------------------------------ */
  ui.stage = function (opts) {
    opts = opts || {};
    const view = h('div', { class: 'stage-view' });
    const inner = h('div', { class: 'stage-inner' });
    view.appendChild(inner);
    const caption = h('div', { class: 'stage-caption' });
    const zoomLabel = h('span', { class: 'zoom-label mono' }, 'Fit');
    let zoom = 0; // 0 = fit
    const setZoom = (z) => { zoom = z; layout(); };
    const tools = h('div', { class: 'stage-tools' },
      h('button', { class: 'icon-btn', title: 'Zoom out', type: 'button', onClick: () => setZoom(Math.max(0.1, (zoom || fitScale()) / 1.25)) }, PW.icon('zoom-out', 16)),
      zoomLabel,
      h('button', { class: 'icon-btn', title: 'Zoom in', type: 'button', onClick: () => setZoom(Math.min(16, (zoom || fitScale()) * 1.25)) }, PW.icon('zoom-in', 16)),
      h('button', { class: 'icon-btn', title: 'Fit to view', type: 'button', onClick: () => setZoom(0) }, PW.icon('maximize', 16)),
      h('button', { class: 'icon-btn', title: 'Actual size', type: 'button', onClick: () => setZoom(1) }, h('span', { class: 'mono tiny' }, '1:1')));
    const root = h('div', { class: 'stage' + (opts.className ? ' ' + opts.className : '') }, view,
      h('div', { class: 'stage-bar' }, caption, opts.noZoom ? null : tools));
    let current = null, before = null, split = 0.5, compareOn = false;
    const overlay = h('div', { class: 'stage-overlay' });

    function fitScale() {
      if (!current) return 1;
      const r = view.getBoundingClientRect();
      const pad = 32;
      return Math.min(1, (r.width - pad) / current.width, (Math.max(240, r.height) - pad) / current.height) || 1;
    }
    function layout() {
      if (!current) return;
      const s = zoom || fitScale();
      const w = Math.max(1, Math.round(current.width * s)), hh = Math.max(1, Math.round(current.height * s));
      inner.style.width = w + 'px'; inner.style.height = hh + 'px';
      zoomLabel.textContent = zoom ? Math.round(zoom * 100) + '%' : 'Fit';
      root.classList.toggle('zoomed', !!zoom);
      root.scale = s;
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => layout()) : null;
    if (ro) ro.observe(view);

    function paint() {
      PW.clear(inner);
      if (!current) return;
      current.classList && current.classList.add('stage-canvas');
      inner.appendChild(current);
      if (compareOn && before) {
        before.classList && before.classList.add('stage-canvas', 'stage-before');
        const clip = h('div', { class: 'compare-clip' }, before);
        const handle = h('div', { class: 'compare-handle', role: 'slider', tabindex: '0', 'aria-label': 'Before and after', 'aria-valuemin': '0', 'aria-valuemax': '100' },
          h('span', { class: 'compare-knob' }, PW.icon('chevrons-left-right', 16)));
        const tagB = h('span', { class: 'compare-tag left' }, 'Before'), tagA = h('span', { class: 'compare-tag right' }, 'After');
        inner.appendChild(clip); inner.appendChild(handle); inner.appendChild(tagB); inner.appendChild(tagA);
        const apply = () => { clip.style.clipPath = 'inset(0 ' + (100 - split * 100) + '% 0 0)'; handle.style.left = split * 100 + '%'; handle.setAttribute('aria-valuenow', Math.round(split * 100)); };
        apply();
        const move = (e) => { const r = inner.getBoundingClientRect(); split = PW.clamp((e.clientX - r.left) / r.width, 0, 1); apply(); };
        handle.addEventListener('pointerdown', (e) => { e.preventDefault(); handle.setPointerCapture(e.pointerId); handle.onpointermove = move; });
        handle.addEventListener('pointerup', () => { handle.onpointermove = null; });
        handle.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { split = Math.max(0, split - 0.05); apply(); } if (e.key === 'ArrowRight') { split = Math.min(1, split + 0.05); apply(); } });
        inner.addEventListener('dblclick', () => { split = 0.5; apply(); });
      }
      inner.appendChild(overlay);
      layout();
    }

    root.show = function (canvas, beforeCanvas) {
      const first = !current;
      current = canvas; before = beforeCanvas || null; compareOn = !!beforeCanvas;
      paint();
      if (first && !PW.reducedMotion()) { inner.classList.remove('pop'); void inner.offsetWidth; inner.classList.add('pop'); }
    };
    root.caption = (text) => { caption.textContent = text || ''; };
    root.overlay = overlay;
    root.inner = inner;
    root.view = view;
    root.layout = layout;
    root.busy = (on) => root.classList.toggle('busy', !!on);
    /** Convert a pointer event to image pixel coordinates. */
    root.toImage = (e) => {
      const r = inner.getBoundingClientRect();
      const s = current ? current.width / r.width : 1;
      return { x: (e.clientX - r.left) * s, y: (e.clientY - r.top) * s };
    };
    root.current = () => current;
    return root;
  };

  /* ------------------------------------------------------------------ *
   * Export bar
   * ------------------------------------------------------------------ */
  /**
   * ui.exportBar({ formats, format, quality, getCanvas(), filename(), scale: bool,
   *   onDownloadAll?, allLabel?, extraButtons?, background? })
   * state is shared so settings persist with the tool.
   */
  ui.exportBar = function (o) {
    const st = o.state;
    if (!st.format) st.format = o.format || 'png';
    if (st.quality == null) st.quality = 90;
    if (st.scale == null) st.scale = 1;
    const sizeOut = h('span', { class: 'est mono' }, '');
    const fmtWrap = h('div');
    const qualityWrap = h('div');
    const scaleWrap = h('div');
    let formats = o.formats || ['png', 'jpeg', 'webp'];

    const buildFormats = () => {
      PW.clear(fmtWrap);
      if (formats.length > 1) {
        const segEl = ui.panel([{ type: 'seg', key: 'format', label: 'Format', options: formats.map((f) => [f, f === 'source' ? 'Original' : PW.FORMAT_LABEL[f] || f.toUpperCase()]) }], st, () => { refreshQ(); estimate(); o.onChange && o.onChange(); });
        fmtWrap.appendChild(segEl);
      }
    };
    const refreshQ = () => {
      PW.clear(qualityWrap);
      const f = st.format === 'source' ? o.sourceFormat && o.sourceFormat() : st.format;
      if (o.quality !== false && /jpeg|webp|avif/.test(f || '')) {
        qualityWrap.appendChild(ui.panel([{ type: 'slider', key: 'quality', label: 'Quality', min: 1, max: 100, unit: '%' }], st, () => { estimate(); o.onChange && o.onChange(); }));
      }
      if (f === 'jpeg' && o.background !== false) {
        if (!st.bg) st.bg = '#ffffff';
      }
    };
    if (o.scale) {
      scaleWrap.appendChild(ui.panel([{ type: 'seg', key: 'scale', label: 'Export size', options: (o.scales || [0.5, 1, 2, 3]).map((s) => [s, s + '×']) }], st, () => { estimate(); o.onChange && o.onChange(); }));
    }
    const filename = () => (o.filename ? o.filename() : 'pocketnimbus');
    const resolveFormat = () => (st.format === 'source' ? (o.sourceFormat && o.sourceFormat()) || 'png' : st.format);

    async function makeBlob() {
      let canvas = await o.getCanvas({ final: true, scale: st.scale });
      if (!canvas) return null;
      if (canvas instanceof Blob) return canvas;
      if (o.scale && st.scale !== 1) canvas = PW.cloneCanvas(canvas, canvas.width * st.scale, canvas.height * st.scale);
      return PW.encode(canvas, resolveFormat(), { quality: st.quality / 100 });
    }
    const estimate = PW.debounce(async () => {
      if (o.estimate === false) return;
      try {
        sizeOut.textContent = '…';
        const b = await makeBlob();
        sizeOut.textContent = b ? PW.formatBytes(b.size) : '';
        if (o.onEstimate) o.onEstimate(b);
      } catch (e) { sizeOut.textContent = ''; }
    }, 350);

    const dl = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, o.label || 'Download'));
    dl.addEventListener('click', async () => {
      dl.disabled = true; dl.classList.add('working');
      try {
        const b = await makeBlob();
        if (b) { const f = resolveFormat(); PW.download(b, o.fullName ? o.fullName(f) : PW.fileName(filename(), f)); dl.classList.add('done'); setTimeout(() => dl.classList.remove('done'), 1400); }
      } catch (e) { PW.toast(e.message || String(e), 'error'); }
      dl.disabled = false; dl.classList.remove('working');
    });
    const copy = o.copy === false ? null : h('button', { type: 'button', class: 'icon-btn icon-btn-lg', title: 'Copy image' }, PW.icon('copy', 18));
    if (copy) copy.addEventListener('click', async () => { const c = await o.getCanvas({ final: true, scale: st.scale }); if (c && !(c instanceof Blob)) PW.copyImage(c); });
    const all = o.onDownloadAll ? h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('folder-down', 17), o.allLabel || 'Download all as ZIP') : null;
    if (all) all.addEventListener('click', async () => { all.disabled = true; try { await o.onDownloadAll(st); } catch (e) { PW.toast(e.message, 'error'); } all.disabled = false; });

    const bar = h('div', { class: 'export' },
      h('div', { class: 'export-head' }, h('span', null, 'Export'), sizeOut),
      fmtWrap, qualityWrap, scaleWrap,
      h('div', { class: 'export-actions' }, dl, copy), all, o.extra || null);
    (async () => {
      const wanted = formats;
      const avail = [];
      for (const f of wanted) if (f === 'source' || !['png', 'jpeg', 'webp', 'avif', 'bmp'].includes(f) || (await PW.canEncode(f))) avail.push(f);
      formats = avail;
      if (!formats.includes(st.format)) st.format = formats[0];
      buildFormats(); refreshQ(); estimate();
    })();
    bar.estimate = estimate;
    bar.format = resolveFormat;
    bar.makeBlob = makeBlob;
    return bar;
  };

  /* ------------------------------------------------------------------ *
   * Progress
   * ------------------------------------------------------------------ */
  ui.progress = function () {
    const fill = h('span', { class: 'progress-fill' });
    const label = h('span', { class: 'progress-label' });
    const el = h('div', { class: 'progress', hidden: true }, h('span', { class: 'progress-track' }, fill), label);
    el.set = (v, text) => { el.hidden = false; fill.style.width = Math.round(PW.clamp(v, 0, 1) * 100) + '%'; label.textContent = text || ''; };
    el.done = () => { setTimeout(() => { el.hidden = true; }, 600); };
    return el;
  };

  /* ------------------------------------------------------------------ *
   * File strip (thumbnails for multi-image tools, with reorder)
   * ------------------------------------------------------------------ */
  ui.fileStrip = function (o) {
    const list = h('div', { class: 'strip', role: 'list' });
    const add = h('button', { type: 'button', class: 'strip-add', title: 'Add images' }, PW.icon('plus', 20));
    add.addEventListener('click', async () => { const f = await ui.pickFiles({ multiple: true, accept: o.accept }); if (f.length) o.onAdd(f); });
    const wrap = h('div', { class: 'strip-wrap' }, list, add);
    let dragFrom = -1;
    wrap.render = (items, selected) => {
      PW.clear(list);
      items.forEach((src, i) => {
        const thumb = PW.cloneCanvas(src.canvas, ...Object.values(PW.fit(src.width, src.height, 120, 120)).slice(0, 2));
        const item = h('div', { class: 'strip-item' + (i === selected ? ' on' : ''), role: 'listitem', draggable: o.reorder ? 'true' : null, title: src.name },
          thumb, h('span', { class: 'strip-n mono' }, i + 1),
          h('button', { type: 'button', class: 'strip-x', title: 'Remove', onClick: (e) => { e.stopPropagation(); o.onRemove(i); } }, PW.icon('x', 13)));
        item.addEventListener('click', () => o.onSelect && o.onSelect(i));
        if (o.reorder) {
          item.addEventListener('dragstart', (e) => { dragFrom = i; item.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
          item.addEventListener('dragend', () => item.classList.remove('dragging'));
          item.addEventListener('dragover', (e) => { e.preventDefault(); item.classList.add('drop-target'); });
          item.addEventListener('dragleave', () => item.classList.remove('drop-target'));
          item.addEventListener('drop', (e) => { e.preventDefault(); item.classList.remove('drop-target'); if (dragFrom >= 0 && dragFrom !== i) o.onReorder(dragFrom, i); dragFrom = -1; });
        }
        list.appendChild(item);
      });
    };
    return wrap;
  };

  /* ------------------------------------------------------------------ *
   * Interactive overlays (crop box, rectangular regions)
   * ------------------------------------------------------------------ */
  /**
   * ui.cropBox(stage, rect, { aspect: number|0, min: 8, dim: true, grid: true, round: false, onChange(rect), onEnd(rect) })
   * rect is in image pixels {x,y,w,h}. Returns { el, set(rect), get(), setAspect(a), detach() }.
   */
  ui.cropBox = function (stage, rect, o) {
    o = o || {};
    const box = h('div', { class: 'ov-box' + (o.dim === false ? ' no-dim' : '') });
    if (o.grid !== false) box.appendChild(h('div', { class: 'ov-grid' }));
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((k) => box.appendChild(h('span', { class: 'ov-handle', dataset: { h: k } })));
    const size = h('span', { class: 'ov-size' }); box.appendChild(size);
    if (o.round) box.style.borderRadius = '50%';
    let r = Object.assign({}, rect), aspect = o.aspect || 0;
    const W = () => stage.current().width, H = () => stage.current().height;
    function clampRect() {
      const min = o.min || 8;
      r.w = PW.clamp(r.w, min, W()); r.h = PW.clamp(r.h, min, H());
      if (aspect) {
        if (r.w / r.h > aspect) r.w = r.h * aspect; else r.h = r.w / aspect;
        if (r.w > W()) { r.w = W(); r.h = r.w / aspect; }
        if (r.h > H()) { r.h = H(); r.w = r.h * aspect; }
      }
      r.x = PW.clamp(r.x, 0, W() - r.w); r.y = PW.clamp(r.y, 0, H() - r.h);
    }
    function paint() {
      box.style.left = (r.x / W()) * 100 + '%'; box.style.top = (r.y / H()) * 100 + '%';
      box.style.width = (r.w / W()) * 100 + '%'; box.style.height = (r.h / H()) * 100 + '%';
      size.textContent = Math.round(r.w) + ' × ' + Math.round(r.h);
    }
    let drag = null;
    box.addEventListener('pointerdown', (e) => {
      e.preventDefault(); box.setPointerCapture(e.pointerId);
      drag = { k: e.target.dataset.h || 'move', p: stage.toImage(e), r0: Object.assign({}, r) };
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = stage.toImage(e), dx = p.x - drag.p.x, dy = p.y - drag.p.y, a = drag.r0, k = drag.k;
      if (k === 'move') { r = { x: a.x + dx, y: a.y + dy, w: a.w, h: a.h }; }
      else {
        let x1 = a.x, y1 = a.y, x2 = a.x + a.w, y2 = a.y + a.h;
        if (k.includes('w')) x1 = PW.clamp(a.x + dx, 0, x2 - 8);
        if (k.includes('e')) x2 = PW.clamp(a.x + a.w + dx, x1 + 8, W());
        if (k.includes('n')) y1 = PW.clamp(a.y + dy, 0, y2 - 8);
        if (k.includes('s')) y2 = PW.clamp(a.y + a.h + dy, y1 + 8, H());
        let w = x2 - x1, hh = y2 - y1;
        if (aspect) {
          if (k === 'n' || k === 's') w = hh * aspect;
          else if (k === 'e' || k === 'w') hh = w / aspect;
          else if (w / hh > aspect) hh = w / aspect; else w = hh * aspect;
          if (k.includes('w')) x1 = x2 - w;
          if (k.includes('n')) y1 = y2 - hh;
        }
        r = { x: x1, y: y1, w, h: hh };
      }
      clampRect(); paint(); if (o.onChange) o.onChange(Object.assign({}, r));
    });
    const end = () => { if (drag) { drag = null; if (o.onEnd) o.onEnd(Object.assign({}, r)); } };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    stage.overlay.appendChild(box);
    clampRect(); paint();
    return {
      el: box,
      get: () => Object.assign({}, r),
      set: (nr) => { r = Object.assign({}, nr); clampRect(); paint(); },
      setAspect: (a) => {
        aspect = a || 0;
        if (aspect) { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; r.w = Math.min(W(), H() * aspect); r.h = r.w / aspect; r.x = cx - r.w / 2; r.y = cy - r.h / 2; }
        clampRect(); paint(); if (o.onChange) o.onChange(Object.assign({}, r));
      },
      detach: () => box.parentNode && box.parentNode.removeChild(box),
    };
  };

  /**
   * ui.regions(stage, { onChange(list), onSelect(i) }) lets the user draw and move several rectangles (image pixels).
   * Returns { list, selected, el, paint(), clear(), drop(i), undo() }.
   */
  ui.regions = function (stage, o) {
    o = o || {};
    const layer = h('div', { class: 'ov-draw', title: 'Drag to mark an area' });
    const api = { list: [], selected: -1 };
    const changed = () => { if (o.onChange) o.onChange(api.list); };
    function paint() {
      PW.$$('.ov-region', layer).forEach((e) => e.parentNode.removeChild(e));
      const W = stage.current().width, H = stage.current().height;
      api.list.forEach((r, i) => {
        const el = h('div', { class: 'ov-region' + (i === api.selected ? ' sel' : ''), style: { left: (r.x / W) * 100 + '%', top: (r.y / H) * 100 + '%', width: (r.w / W) * 100 + '%', height: (r.h / H) * 100 + '%' } });
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation(); e.preventDefault(); el.setPointerCapture(e.pointerId);
          api.selected = i; if (o.onSelect) o.onSelect(i);
          const p0 = stage.toImage(e), r0 = Object.assign({}, r);
          el.onpointermove = (ev) => {
            const p = stage.toImage(ev);
            r.x = PW.clamp(r0.x + p.x - p0.x, 0, W - r.w); r.y = PW.clamp(r0.y + p.y - p0.y, 0, H - r.h);
            el.style.left = (r.x / W) * 100 + '%'; el.style.top = (r.y / H) * 100 + '%';
          };
          el.onpointerup = () => { el.onpointermove = null; paint(); changed(); };
        });
        layer.appendChild(el);
      });
    }
    let start = null, ghost = null;
    layer.addEventListener('pointerdown', (e) => {
      if (e.target !== layer) return;
      e.preventDefault(); layer.setPointerCapture(e.pointerId);
      start = stage.toImage(e);
      ghost = h('div', { class: 'ov-region sel' }); layer.appendChild(ghost);
    });
    layer.addEventListener('pointermove', (e) => {
      if (!start) return;
      const p = stage.toImage(e), W = stage.current().width, H = stage.current().height;
      const x = PW.clamp(Math.min(p.x, start.x), 0, W), y = PW.clamp(Math.min(p.y, start.y), 0, H);
      const w = Math.min(Math.abs(p.x - start.x), W - x), hh = Math.min(Math.abs(p.y - start.y), H - y);
      Object.assign(ghost.style, { left: (x / W) * 100 + '%', top: (y / H) * 100 + '%', width: (w / W) * 100 + '%', height: (hh / H) * 100 + '%' });
      ghost._r = { x, y, w, h: hh };
    });
    layer.addEventListener('pointerup', () => {
      if (ghost && ghost._r && ghost._r.w > 4 && ghost._r.h > 4) { api.list.push(ghost._r); api.selected = api.list.length - 1; }
      start = null; if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost); ghost = null;
      paint(); changed();
    });
    stage.overlay.appendChild(layer);
    api.el = layer;
    api.paint = paint;
    api.clear = () => { api.list.length = 0; api.selected = -1; paint(); changed(); };
    api.drop = (i) => { api.list.splice(i, 1); api.selected = -1; paint(); changed(); };
    api.undo = () => { api.list.pop(); api.selected = -1; paint(); changed(); };
    return api;
  };


  /* ------------------------------------------------------------------ *
   * Workspace layout
   * ------------------------------------------------------------------ */
  /** Creates the two-column workspace: { root, main, side, panelBody, footer } */
  ui.workspace = function (opts) {
    opts = opts || {};
    const main = h('div', { class: 'ws-main' });
    const panelBody = h('div', { class: 'ws-panel-body' });
    const footer = h('div', { class: 'ws-panel-foot' });
    const reset = h('button', { type: 'button', class: 'link-btn', title: 'Start over with a new image' }, PW.icon('rotate-ccw', 14), 'New image');
    const side = h('aside', { class: 'ws-panel' },
      h('div', { class: 'ws-panel-head' }, h('span', null, opts.title || 'Settings'), opts.onReset ? reset : null),
      panelBody, footer);
    if (opts.onReset) reset.addEventListener('click', opts.onReset);
    const root = h('div', { class: 'workspace' + (opts.wide ? ' wide' : '') }, main, side);
    return { root, main, side, panelBody, footer, reset };
  };

  /** Friendly error box inside a tool. */
  ui.error = function (msg) {
    return h('div', { class: 'tool-error' }, PW.icon('circle-alert', 18), h('span', null, msg));
  };


  /* ------------------------------------------------------------------ *
   * PW.shell: the frame for custom tools (dropzone -> workspace)
   * ------------------------------------------------------------------ */
  /**
   * PW.shell(root, {
   *   multiple, accept, title, hint, icon,
   *   mode: 'image' (default, sources are decoded images) | 'file' (raw File objects),
   *   wide: false,            // full-width main column
   *   stage: true,            // create a ui.stage() in the main column
   *   panelTitle: 'Settings',
   *   start: false,           // build the workspace right away (tools that need no input)
   *   onReady(shell),         // called once when the workspace is first built
   *   onLoad(items, shell),   // called after every load with the new items (sources or files)
   *   onReset(shell)
   * }) -> shell { load(files, sample), items, ws, stage, main, panelBody, footer, dz, root }
   * A sample (from the "try a sample" button) is a source object; in 'file' mode it is
   * converted to a PNG File first.
   */
  PW.shell = function (root, o) {
    o = o || {};
    const sh = { root, items: [], ws: null, stage: null };
    const dz = ui.dropzone({ multiple: o.multiple, accept: o.accept, title: o.title, hint: o.hint, icon: o.icon, sample: o.sample,
      onFiles: (files, sample) => sh.load(files, sample) });
    sh.dz = dz;
    function build() {
      if (sh.ws) return;
      if (dz.parentNode) dz.parentNode.removeChild(dz);
      sh.ws = ui.workspace({ wide: o.wide, title: o.panelTitle, onReset: o.start ? null : () => {
        sh.items = []; if (sh.ws.root.parentNode) sh.ws.root.parentNode.removeChild(sh.ws.root); sh.ws = null; sh.stage = null; root.appendChild(dz); if (o.onReset) o.onReset(sh);
      } });
      sh.main = sh.ws.main; sh.panelBody = sh.ws.panelBody; sh.footer = sh.ws.footer;
      if (o.stage !== false) { sh.stage = ui.stage(); sh.main.appendChild(sh.stage); }
      root.appendChild(sh.ws.root);
      if (o.onReady) o.onReady(sh);
    }
    sh.load = async function (files, sample) {
      const add = [];
      if (o.mode === 'file') {
        if (sample) { const b = await PW.encode(sample.canvas, 'png'); add.push(new File([b], (sample.base || 'sample') + '.png', { type: 'image/png' })); }
        if (files) for (const f of files) add.push(f);
      } else {
        if (sample) add.push(sample);
        if (files) for (const f of files) { try { add.push(await PW.readImage(f)); } catch (e) { PW.toast((f.name || 'File') + ': ' + e.message, 'error'); } }
      }
      if (!add.length) return;
      sh.items = o.multiple ? sh.items.concat(add) : add.slice(0, 1);
      build();
      if (o.onLoad) await o.onLoad(add, sh);
    };
    if (o.start) build(); else root.appendChild(dz);
    return sh;
  };

  /* ------------------------------------------------------------------ *
   * PW.simpleTool: the common "image(s) in -> options -> image out" tool
   * ------------------------------------------------------------------ */
  /**
   * spec = {
   *   multiple: false,             // accept several images (batch); adds a strip + ZIP export
   *   reorder: false,              // allow reordering in the strip
   *   title, hint, icon,           // dropzone text
   *   controls: [...],             // ui.panel schema
   *   defaults: {...},             // option defaults (remembered between visits)
   *   presets: [{label, values}],  // optional quick presets shown first
   *   compare: true,               // before/after slider
   *   previewMax: 1400,            // preview is processed at this size; export at full size
   *   process(src, opts, ctx) -> canvas | ImageData | Promise   ctx = { scale, final, index }
   *   formats: ['png','jpeg','webp','avif'], format: 'png' | 'source',
   *   suffix: '-edited',           // added to the download name
   *   caption(src, out, opts) -> string
   *   setup(api)                   // optional hook after the workspace is built
   *   onLoad(api)                  // after images are (re)loaded, before the first render
   *   afterRender(api, out, prev)  // after each preview render (prev = {src, scale})
   *   onOption(api, key)           // a control changed (before the re-render)
   *   renderOnExport: false        // re-render the preview when export format/quality change
   * }
   */
  PW.simpleTool = function (spec) {
    spec.isSimple = true;
    spec.mount = function (root, app) { return runSimple(spec, root, app); };
    return spec;
  };

  /** Run a spec's process() and always return a canvas. */
  PW.runProcess = async function (spec, src, opts, ctx) {
    let out = await spec.process(src, opts, ctx || { scale: 1, final: true, index: 0 });
    if (out && out.data && out.width && !out.getContext) out = PW.putData(out);
    return out;
  };

  function previewSource(src, max) {
    if (src.width <= max && src.height <= max) return { src, scale: 1 };
    const f = PW.fit(src.width, src.height, max, max);
    const c = PW.cloneCanvas(src.canvas, f.width, f.height);
    return { src: Object.assign({}, src, { canvas: c, width: c.width, height: c.height, full: src }), scale: f.scale };
  }

  function runSimple(spec, root, app) {
    const id = spec.id;
    const opts = Object.assign({}, spec.defaults || {}, stripNonPersist(PW.store.get('opts:' + id, {}), spec));
    const ex = Object.assign({ format: spec.format || (spec.formats ? spec.formats[0] : 'png'), quality: spec.quality || 90 }, PW.store.get('export:' + id, {}));
    const saveOpts = PW.debounce(() => { PW.store.set('opts:' + id, persistable(opts, spec)); PW.store.set('export:' + id, { format: ex.format, quality: ex.quality, scale: ex.scale }); }, 400);
    let sources = [], sel = 0, previews = [], lastOut = null, lastBlob = null;
    const max = spec.previewMax || 1400;

    const dz = ui.dropzone({ multiple: spec.multiple, title: spec.title, hint: spec.hint, icon: spec.icon || (app && app.meta && app.meta.icon), accept: spec.accept,
      onFiles: (files, sample) => load(files, sample) });
    root.appendChild(dz);

    let ws, stage, panel, bar, strip, progress, errBox;

    async function load(files, sample) {
      const add = [];
      if (sample) add.push(sample);
      if (files) {
        for (const f of files) {
          try { add.push(await PW.readImage(f)); } catch (e) { PW.toast((f.name || 'File') + ': ' + e.message, 'error'); }
        }
      }
      if (!add.length) return;
      if (!spec.multiple) { sources = add.slice(0, 1); sel = 0; }
      else { sources = sources.concat(add); }
      previews = sources.map((s) => previewSource(s, max));
      if (!ws) buildWorkspace();
      if (strip) strip.render(sources, sel);
      if (spec.onLoad) spec.onLoad(api);
      render();
    }

    function buildWorkspace() {
      dz.remove();
      ws = ui.workspace({ onReset: () => { sources = []; previews = []; ws.root.remove(); ws = null; root.appendChild(dz); } });
      stage = ui.stage();
      if (spec.multiple) {
        strip = ui.fileStrip({ reorder: spec.reorder, accept: spec.accept,
          onAdd: (f) => load(f), onSelect: (i) => { sel = i; strip.render(sources, sel); render(); },
          onRemove: (i) => { sources.splice(i, 1); previews.splice(i, 1); if (!sources.length) { ws.reset.click(); return; } sel = Math.min(sel, sources.length - 1); strip.render(sources, sel); render(); },
          onReorder: (a, b) => { const [m] = sources.splice(a, 1); sources.splice(b, 0, m); const [p] = previews.splice(a, 1); previews.splice(b, 0, p); sel = b; strip.render(sources, sel); render(); } });
        ws.main.appendChild(strip);
      }
      ws.main.appendChild(stage);
      if (spec.presets) {
        ws.panelBody.appendChild(ui.panel([{ type: 'chips', key: '__preset', label: 'Presets', options: spec.presets.map((p) => ({ label: p.label, value: p.label, swatch: p.swatch })), apply: (o) => {
          const p = spec.presets.find((x) => x.label === o.value); Object.assign(opts, p.values); opts.__preset = p.label; panel.refresh(); render(); saveOpts();
        } }], opts, () => {}));
      }
      panel = ui.panel(spec.controls || [], opts, (k) => { if (k !== '__preset') opts.__preset = null; if (spec.onOption) spec.onOption(api, k); render(); saveOpts(); });
      ws.panelBody.appendChild(panel);
      errBox = h('div');
      ws.panelBody.appendChild(errBox);
      progress = ui.progress();
      bar = ui.exportBar({
        state: ex,
        formats: spec.formats || ['png', 'jpeg', 'webp', 'avif'],
        quality: spec.qualityControl,
        scale: spec.exportScale,
        copy: !spec.multiple || true,
        sourceFormat: () => { const t = sources[sel] && sources[sel].type; return PW.EXT[t] === 'jpg' ? 'jpeg' : (['png', 'webp', 'avif'].includes(PW.EXT[t]) ? PW.EXT[t] : 'png'); },
        getCanvas: async () => { try { return await full(sel); } catch (e) { PW.toast(e.message, 'error'); return null; } },
        filename: () => (sources[sel] ? sources[sel].base : 'image') + (spec.suffix || ''),
        onDownloadAll: spec.multiple ? downloadAll : null,
        extra: progress,
        onChange: () => { saveOpts(); if (spec.renderOnExport) render(); },
        onEstimate: (b) => { lastBlob = b; if (spec.onEstimate) spec.onEstimate(b, api); },
      });
      ws.footer.appendChild(bar);
      root.appendChild(ws.root);
      if (spec.setup) spec.setup(api);
    }

    async function full(i) {
      const src = sources[i];
      return PW.runProcess(spec, src, opts, { scale: 1, final: true, index: i, sources, ex, api });
    }

    async function downloadAll() {
      const files = [];
      for (let i = 0; i < sources.length; i++) {
        progress.set(i / sources.length, 'Processing ' + (i + 1) + ' of ' + sources.length);
        await PW.nextFrame();
        const c = await full(i);
        const f = bar.format();
        const fmt = ex.format === 'source' ? (PW.EXT[sources[i].type] === 'jpg' ? 'jpeg' : PW.EXT[sources[i].type] || 'png') : f;
        const safeFmt = ['png', 'jpeg', 'webp', 'avif'].includes(fmt) || (fmt === 'bmp' && ex.format !== 'source') ? fmt : 'png';
        files.push({ name: PW.fileName(sources[i].base + (spec.suffix || ''), safeFmt), blob: await PW.encode(c, safeFmt, { quality: ex.quality / 100 }) });
      }
      progress.set(1, 'Zipping…');
      PW.download(await PW.zip(files), 'pocketnimbus-' + id + '.zip');
      progress.set(1, 'Done'); progress.done();
    }

    let token = 0;
    const render = PW.rafThrottle(async function () {
      if (!sources.length || !stage) return;
      const my = ++token;
      const p = previews[sel];
      stage.busy(true);
      try {
        const out = await PW.runProcess(spec, p.src, opts, { scale: p.scale, final: false, index: sel, sources, ex, api });
        if (my !== token) return;
        lastOut = out;
        PW.clear(errBox);
        const showBefore = spec.compare !== false && opts.__compare !== false;
        stage.show(out, showBefore ? PW.cloneCanvas(p.src.canvas, out.width, out.height) : null);
        const src = sources[sel];
        stage.caption(spec.caption ? spec.caption(src, out, opts) : (src.name + ' · ' + src.width + ' × ' + src.height));
        bar.estimate();
        if (spec.afterRender) spec.afterRender(api, out, p);
      } catch (e) {
        console.error(e);
        PW.clear(errBox).appendChild(ui.error(e.message || String(e)));
      } finally { stage.busy(false); }
    });

    const api = { opts, ex, render, get lastBlob() { return lastBlob; }, get exportBar() { return bar; }, get sources() { return sources; }, get selected() { return sel; }, get stage() { return stage; }, get panel() { return panel; }, get workspace() { return ws; }, get last() { return lastOut; }, load };
    return api;
  }
  function persistable(opts, spec) {
    const o = {};
    const skip = new Set();
    (function walk(list) { (list || []).forEach((it) => { if (it.items) walk(it.items); if (it.key && (it.persist === false || it.type === 'file')) skip.add(it.key); }); })(spec.controls);
    for (const k in opts) if (!skip.has(k) && !k.startsWith('__') && typeof opts[k] !== 'object') o[k] = opts[k];
    return o;
  }
  function stripNonPersist(saved, spec) {
    const known = new Set(Object.keys(spec.defaults || {}));
    const o = {};
    for (const k in saved) if (known.has(k)) o[k] = saved[k];
    return o;
  }
})(window.PW);
