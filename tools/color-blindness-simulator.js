/* Colour Vision Grid: one image seen through eight kinds of colour vision at once.
 * Typical vision plus protanopia, deuteranopia, tritanopia, their weak (anomalous) forms,
 * achromatopsia and achromatomaly, side by side with labels and short notes. Click a tile for a large
 * before and after view. A severity slider sets the weak forms. Save one simulation, all of them as a
 * ZIP, or the whole grid as one image. A palette check shows how a list of colours changes.
 * Model: Machado, Oliveira and Fernandes (2009) in linear RGB; the achromatic types use luminance. */
(function (PW) {
  'use strict';
  const h = PW.h;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* Machado et al. 2009, severity 0.1 ... 1.0. Row-major 3x3, linear RGB. */
  const MACHADO = {
    protan: [
      [0.856167, 0.182038, -0.038205, 0.029342, 0.955115, 0.015544, -0.002880, -0.001563, 1.004443],
      [0.734766, 0.334872, -0.069637, 0.051840, 0.919198, 0.028963, -0.004928, -0.004209, 1.009137],
      [0.630323, 0.465641, -0.095964, 0.069181, 0.890046, 0.040773, -0.006308, -0.007724, 1.014032],
      [0.539009, 0.579343, -0.118352, 0.082546, 0.866121, 0.051332, -0.007136, -0.011959, 1.019095],
      [0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301],
      [0.385450, 0.769005, -0.154455, 0.100526, 0.829802, 0.069673, -0.007442, -0.022190, 1.029632],
      [0.319627, 0.849633, -0.169261, 0.106241, 0.815969, 0.077790, -0.007025, -0.028051, 1.035076],
      [0.259411, 0.923008, -0.182420, 0.110296, 0.804340, 0.085364, -0.006276, -0.034346, 1.040622],
      [0.203876, 0.990338, -0.194214, 0.112975, 0.794542, 0.092483, -0.005222, -0.041043, 1.046265],
      [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    ],
    deutan: [
      [0.866435, 0.177704, -0.044139, 0.049567, 0.939063, 0.011370, -0.003453, 0.007233, 0.996220],
      [0.760729, 0.319078, -0.079807, 0.090568, 0.889315, 0.020117, -0.006027, 0.013325, 0.992702],
      [0.675425, 0.433850, -0.109275, 0.125303, 0.847755, 0.026942, -0.007950, 0.018572, 0.989378],
      [0.605511, 0.528560, -0.134071, 0.155318, 0.812366, 0.032316, -0.009376, 0.023176, 0.986200],
      [0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.010410, 0.027275, 0.983136],
      [0.498864, 0.674741, -0.173604, 0.205199, 0.754872, 0.039929, -0.011131, 0.030969, 0.980162],
      [0.457771, 0.731899, -0.189670, 0.226409, 0.731012, 0.042579, -0.011595, 0.034333, 0.977261],
      [0.422823, 0.781057, -0.203881, 0.245752, 0.709602, 0.044646, -0.011843, 0.037423, 0.974421],
      [0.392952, 0.823610, -0.216562, 0.263559, 0.690210, 0.046232, -0.011910, 0.040281, 0.971630],
      [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
    ],
    tritan: [
      [0.926670, 0.092514, -0.019184, 0.021191, 0.964503, 0.014306, 0.008437, 0.054813, 0.936750],
      [0.895720, 0.133330, -0.029050, 0.029997, 0.945400, 0.024603, 0.013027, 0.104707, 0.882266],
      [0.905871, 0.127791, -0.033662, 0.026856, 0.941251, 0.031893, 0.013410, 0.148296, 0.838294],
      [0.948035, 0.089490, -0.037526, 0.014364, 0.946792, 0.038844, 0.010853, 0.193991, 0.795156],
      [1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913],
      [1.104996, -0.046633, -0.058363, -0.032137, 0.971635, 0.060503, 0.001336, 0.317922, 0.680742],
      [1.193214, -0.109812, -0.083402, -0.058496, 0.979410, 0.079086, -0.002346, 0.403492, 0.598854],
      [1.257728, -0.139648, -0.118081, -0.078003, 0.975409, 0.102594, -0.003316, 0.501214, 0.502102],
      [1.278864, -0.125333, -0.153531, -0.084748, 0.957674, 0.127074, -0.000989, 0.601151, 0.399838],
      [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
    ],
  };
  const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  function machado(fam, sev) {
    sev = clamp(sev, 0, 1);
    const t = sev * 10, i = Math.floor(t), f = t - i, rows = MACHADO[fam];
    const a = i === 0 ? IDENT : rows[Math.min(9, i - 1)], b = i >= 10 ? rows[9] : rows[i];
    return a.map((v, k) => v + (b[k] - v) * f);
  }
  const LUM = [0.2126, 0.7152, 0.0722];
  const GREY = [LUM[0], LUM[1], LUM[2], LUM[0], LUM[1], LUM[2], LUM[0], LUM[1], LUM[2]];

  const TYPES = [
    { id: 'normal', name: 'Typical vision', note: 'How most people see it, for comparison.' },
    { id: 'protanopia', name: 'Protanopia', fam: 'protan', note: 'No red cones. Reds look dark and brownish. About 1% of men.' },
    { id: 'deuteranopia', name: 'Deuteranopia', fam: 'deutan', note: 'No green cones. Red and green look alike. About 1% of men.' },
    { id: 'tritanopia', name: 'Tritanopia', fam: 'tritan', note: 'No blue cones. Blue meets green and yellow turns pinkish. Rare.' },
    { id: 'protanomaly', name: 'Protanomaly', fam: 'protan', weak: true, note: 'Weak red cones. Reds look duller. About 1% of men.' },
    { id: 'deuteranomaly', name: 'Deuteranomaly', fam: 'deutan', weak: true, note: 'Weak green cones. The most common type, about 5% of men.' },
    { id: 'tritanomaly', name: 'Tritanomaly', fam: 'tritan', weak: true, note: 'Weak blue cones. Blue and green are harder to tell apart.' },
    { id: 'achromatopsia', name: 'Achromatopsia', mono: true, note: 'No colour at all, only light and dark. Very rare.' },
    { id: 'achromatomaly', name: 'Achromatomaly', mono: true, weak: true, note: 'Weak colour vision overall. Every colour looks faded.' },
  ];
  const BY_ID = {}; TYPES.forEach((x) => { BY_ID[x.id] = x; });

  const TO_LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const LUT_N = 4096, TO_SRGB = new Uint8ClampedArray(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) { const c = i / LUT_N; TO_SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
  const enc = (v) => TO_SRGB[Math.round(clamp(v, 0, 1) * LUT_N)];

  /** The 3x3 linear-RGB matrix for a type at severity 0..1, or null for typical vision. */
  function matrixFor(id, sev) {
    const T = BY_ID[id];
    if (!T || id === 'normal') return null;
    if (T.mono) { const k = T.weak ? sev : 1; return IDENT.map((v, i) => v + (GREY[i] - v) * k); }
    return machado(T.fam, T.weak ? sev : 1);
  }

  /** Simulate a type on ImageData. severity is 0..100 (used by the weak forms). Returns new ImageData. */
  function simulate(data, id, severity) {
    const d = data.data, out = PW.newImageData(data.width, data.height), od = out.data;
    const M = matrixFor(id, (severity == null ? 60 : severity) / 100);
    if (!M) { od.set(d); return out; }
    for (let i = 0; i < d.length; i += 4) {
      const r = TO_LIN[d[i]], g = TO_LIN[d[i + 1]], b = TO_LIN[d[i + 2]];
      od[i] = enc(M[0] * r + M[1] * g + M[2] * b); od[i + 1] = enc(M[3] * r + M[4] * g + M[5] * b); od[i + 2] = enc(M[6] * r + M[7] * g + M[8] * b); od[i + 3] = d[i + 3];
    }
    return out;
  }
  function simulateHex(hex, id, severity) {
    const c = PW.hexToRgb(hex), d = PW.newImageData(1, 1); d.data[0] = c.r; d.data[1] = c.g; d.data[2] = c.b; d.data[3] = 255;
    const o = simulate(d, id, severity).data; return PW.rgbToHex(o[0], o[1], o[2]);
  }
  const parsePalette = (s) => (String(s || '').match(/#?\b[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) || []).map((x) => (x[0] === '#' ? x : '#' + x).toLowerCase()).map((x) => (x.length === 4 ? '#' + x[1] + x[1] + x[2] + x[2] + x[3] + x[3] : x)).slice(0, 16);

  function wrap(ctx, text, maxW) {
    const out = []; let line = '';
    text.split(/\s+/).forEach((w) => { const t = line ? line + ' ' + w : w; if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t; });
    if (line) out.push(line);
    return out;
  }

  /** The whole grid as one canvas. base: a canvas already sized for one tile. */
  function composeGrid(base, o) {
    const tw = base.width, th = base.height, cols = o.cols, rows = Math.ceil(TYPES.length / cols);
    const pad = Math.max(8, Math.round(tw * 0.03)), fs = Math.max(11, Math.round(tw * 0.045)), small = Math.max(9, Math.round(fs * 0.72));
    const meas = PW.ctx2d(PW.createCanvas(4, 4)); meas.font = '400 ' + small + 'px "Instrument Sans", system-ui, sans-serif';
    const noteLines = o.labels && o.notes ? Math.max(...TYPES.map((T) => wrap(meas, T.note, tw).length)) : 0;
    const textH = o.labels ? Math.round(fs * 1.5 + noteLines * small * 1.3 + (noteLines ? pad * 0.4 : 0)) : 0;
    const W = cols * tw + (cols + 1) * pad, H = rows * (th + textH) + (rows + 1) * pad;
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    const dark = o.gridBg === 'dark';
    x.fillStyle = dark ? '#1f1c18' : '#f6f2eb'; x.fillRect(0, 0, W, H);
    const data = PW.getData(base);
    TYPES.forEach((T, i) => {
      const cx = pad + (i % cols) * (tw + pad), cy = pad + Math.floor(i / cols) * (th + textH + pad);
      x.drawImage(PW.putData(simulate(data, T.id, o.severity)), cx, cy);
      if (!o.labels) return;
      x.textBaseline = 'top'; x.fillStyle = dark ? '#f6f2eb' : '#1e1b18';
      x.font = '600 ' + fs + 'px "Instrument Sans", system-ui, sans-serif';
      x.fillText(T.name + (T.weak ? ' ' + o.severity + '%' : ''), cx, cy + th + pad * 0.4);
      if (o.notes) {
        x.font = '400 ' + small + 'px "Instrument Sans", system-ui, sans-serif'; x.fillStyle = dark ? '#bdb5a9' : '#6b645a';
        wrap(x, T.note, tw).forEach((line, k) => x.fillText(line, cx, cy + th + pad * 0.4 + fs * 1.4 + k * small * 1.3));
      }
    });
    return c;
  }

  PW.addStyle('color-blindness-simulator', `
    .cvg-grid { display: grid; grid-template-columns: repeat(var(--cols, 3), minmax(0, 1fr)); gap: 12px; }
    .cvg-tile { margin: 0; display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); cursor: pointer; text-align: left; font: inherit; color: inherit; transition: border-color .15s var(--ease), box-shadow .15s var(--ease); }
    .cvg-tile:hover { border-color: var(--line-2); }
    .cvg-tile.on { border-color: var(--persimmon); box-shadow: 0 0 0 2px var(--persimmon-soft); }
    .cvg-tile canvas { width: 100%; height: auto; border-radius: 8px; display: block; }
    .cvg-tile b { font-size: 13.5px; font-weight: 650; }
    .cvg-tile small { font-size: 12px; color: var(--muted); line-height: 1.35; }
    .cvg-pal { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .cvg-pal th { text-align: left; font-weight: 500; color: var(--muted); padding: 4px 8px 4px 0; white-space: nowrap; }
    .cvg-pal td { padding: 3px; }
    .cvg-sw { display: block; min-width: 38px; height: 26px; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
    .cvg-sw span { display: block; padding-top: 28px; font: 10px var(--mono); color: var(--muted); }
    .cvg-pal tr td { padding-bottom: 16px; }
    .cvg-extra { display: grid; gap: 8px; }
    @media (max-width: 700px) { .cvg-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `);

  PW.define('color-blindness-simulator', {
    TYPES, simulate, simulateHex, composeGrid, parsePalette, matrixFor,
    mount(root) {
      const state = Object.assign({ type: 'deuteranopia', severity: 60, cols: 3, labels: true, notes: true, gridBg: 'light', palette: '' }, PW.store.get('opts:color-blindness-simulator', {}));
      const ex = { format: 'png', quality: 92 };
      let src = null, prev = null, thumb = null, panel, bar, gridEl, palCard, palBody, progress;
      const save = PW.debounce(() => PW.store.set('opts:color-blindness-simulator', state), 400);
      const fitTo = (s, max) => { const f = PW.fit(s.width, s.height, max, max); return f.width === s.width && f.height === s.height ? s.canvas : PW.cloneCanvas(s.canvas, f.width, f.height); };

      function showLarge() {
        if (!prev) return;
        const T = BY_ID[state.type];
        const sim = PW.putData(simulate(PW.getData(prev), state.type, state.severity));
        sh.stage.show(sim, state.type === 'normal' ? null : PW.cloneCanvas(prev));
        sh.stage.caption(src.name + ' · ' + T.name + (T.weak ? ' at ' + state.severity + '%' : '') + (state.type === 'normal' ? '' : ' · drag the slider to compare'));
        PW.$$('.cvg-tile', gridEl).forEach((el) => el.classList.toggle('on', el.dataset.type === state.type));
        bar.estimate();
      }
      function paintGrid() {
        if (!thumb) return;
        const data = PW.getData(thumb);
        PW.clear(gridEl); gridEl.style.setProperty('--cols', state.cols);
        TYPES.forEach((T) => {
          const c = PW.putData(simulate(data, T.id, state.severity));
          const tile = h('button', { type: 'button', class: 'cvg-tile', dataset: { type: T.id }, title: 'View ' + T.name + ' large' }, c,
            h('b', null, T.name + (T.weak ? ' · ' + state.severity + '%' : '')), state.notes ? h('small', null, T.note) : null);
          tile.addEventListener('click', () => { state.type = T.id; panel.refresh(); save(); showLarge(); });
          gridEl.appendChild(tile);
        });
      }
      function paintPalette() {
        const cols = parsePalette(state.palette);
        palCard.hidden = !cols.length;
        PW.clear(palBody);
        if (!cols.length) return;
        const table = h('table', { class: 'cvg-pal' });
        TYPES.forEach((T) => {
          table.appendChild(h('tr', null, h('th', null, T.name), cols.map((hex) => {
            const s = simulateHex(hex, T.id, state.severity);
            return h('td', null, h('span', { class: 'cvg-sw', style: { background: s }, title: hex + ' looks like ' + s }, h('span', null, s)));
          })));
        });
        palBody.appendChild(table);
      }
      const repaint = PW.debounce(() => { paintGrid(); showLarge(); paintPalette(); }, 60);

      const full = (id) => PW.putData(simulate(PW.getData(src.canvas), id, state.severity));
      const gridImage = (max) => composeGrid(fitTo(src, max || 800), state);
      async function downloadAll() {
        const files = [];
        const sims = TYPES.filter((T) => T.id !== 'normal');
        for (let i = 0; i < sims.length; i++) {
          progress.set(i / (sims.length + 1), 'Simulating ' + sims[i].name);
          await PW.nextFrame();
          files.push({ name: src.base + '-' + sims[i].id + '.png', blob: await PW.encode(full(sims[i].id), 'png') });
        }
        progress.set(sims.length / (sims.length + 1), 'Making the grid');
        files.push({ name: src.base + '-grid.png', blob: await PW.encode(gridImage(), 'png') });
        PW.download(await PW.zip(files), src.base + '-colour-vision.zip');
        progress.set(1, 'Done'); progress.done();
      }
      async function downloadGrid() { PW.download(await PW.encode(gridImage(), ex.format === 'jpeg' ? 'jpeg' : 'png', { quality: ex.quality / 100 }), src.base + '-colour-vision-grid.' + (ex.format === 'jpeg' ? 'jpg' : 'png')); }

      const sh = PW.shell(root, {
        title: 'Drop an image to see it through other eyes', hint: 'Charts, maps, UI and photos. Every simulation runs on this device.',
        onReady(sh) {
          gridEl = h('div', { class: 'cvg-grid' });
          palBody = h('div');
          palCard = h('div', { class: 'out-card', hidden: true }, h('h3', null, 'Your palette through each type'), palBody);
          sh.main.append(h('div', { class: 'out-card' }, h('h3', null, 'All types (click one to see it large)'), gridEl), palCard);
          panel = PW.ui.panel([
            { type: 'select', key: 'type', label: 'Large view', options: TYPES.map((T) => [T.id, T.name]) },
            { type: 'note', text: (s) => BY_ID[s.type].note },
            { type: 'slider', key: 'severity', label: 'Severity of the weak forms', min: 0, max: 100, unit: '%', reset: 60, hint: 'For protanomaly, deuteranomaly, tritanomaly and achromatomaly. 100% matches the full loss.' },
            { type: 'section', label: 'Grid' },
            { type: 'seg', key: 'cols', label: 'Columns', options: [[2, '2'], [3, '3'], [5, '5']] },
            { type: 'toggle', key: 'labels', label: 'Labels on the saved grid' },
            { type: 'toggle', key: 'notes', label: 'Short descriptions', when: (s) => s.labels },
            { type: 'seg', key: 'gridBg', label: 'Grid background', options: [['light', 'Light'], ['dark', 'Dark']] },
            { type: 'section', label: 'Palette check' },
            { type: 'textarea', key: 'palette', label: 'Colours', rows: 2, placeholder: '#e4572e #2563eb #16a34a', hint: 'Paste hex colours to see how each type sees them.' },
            { type: 'note', text: 'Uses the Machado 2009 model. Real vision varies from person to person.' },
          ], state, (k) => {
            save();
            if (k === 'type') { showLarge(); return; }
            if (k === 'palette') { paintPalette(); return; }
            if (k === 'labels' || k === 'notes' || k === 'gridBg') { if (k === 'notes') paintGrid(); return; }
            repaint();
          });
          sh.panelBody.appendChild(panel);
          progress = PW.ui.progress();
          const gridBtn = h('button', { type: 'button', class: 'btn btn-soft btn-block' }, PW.icon('layout-grid', 17), 'Download the grid as one image');
          gridBtn.addEventListener('click', () => downloadGrid().catch((e) => PW.toast(e.message, 'error')));
          bar = PW.ui.exportBar({
            state: ex, formats: ['png', 'jpeg', 'webp'],
            getCanvas: async () => (src ? full(state.type) : null),
            filename: () => (src ? src.base : 'image') + '-' + state.type,
            onDownloadAll: downloadAll, allLabel: 'Download all as ZIP',
            extra: h('div', { class: 'cvg-extra' }, gridBtn, progress),
          });
          sh.footer.appendChild(bar);
        },
        async onLoad(items) {
          src = items[0];
          prev = fitTo(src, 1200); thumb = fitTo(src, 420);
          paintGrid(); showLarge(); paintPalette();
        },
      });
      return { load: sh.load, state, downloadAll, downloadGrid, get grid() { return gridEl; } };
    },

    selfTest(t) {
      const def = this;
      const swatch = (cols) => { const c = PW.createCanvas(cols.length, 1), x = PW.ctx2d(c); cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(i, 0, 1, 1); }); return PW.getData(c); };
      const dist = (d, i, j) => Math.hypot(d[i] - d[j], d[i + 1] - d[j + 1], d[i + 2] - d[j + 2]);
      return (async () => {
        const rg = swatch(['#ff0000', '#00ff00']), rgBefore = dist(rg.data, 0, 4);
        const deu = simulate(rg, 'deuteranopia').data, pro = simulate(rg, 'protanopia').data;
        const by = swatch(['#2060ff', '#30c040']), tri = simulate(by, 'tritanopia').data;
        const red = simulate(swatch(['#ff0000']), 'protanopia').data;
        const s = t.small('photo.jpg', 160), sd = PW.getData(s.canvas);
        const ach = simulate(sd, 'achromatopsia').data; let grey = true;
        for (let i = 0; i < ach.length; i += 4) if (Math.abs(ach[i] - ach[i + 1]) > 1 || Math.abs(ach[i] - ach[i + 2]) > 1) { grey = false; break; }
        const sat = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) n += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return n; };
        const weak0 = simulate(sd, 'deuteranomaly', 0), weak50 = simulate(sd, 'deuteranomaly', 50), full = simulate(sd, 'deuteranopia');
        const d50 = t.diff(PW.putData(weak50), s.canvas), dFull = t.diff(PW.putData(full), s.canvas);
        const grid = composeGrid(s.canvas, { cols: 3, labels: true, notes: true, severity: 60, gridBg: 'light' });
        const pal = simulateHex('#ff0000', 'achromatopsia'), palList = parsePalette('#E4572E, 2563eb and #abc');
        // Mounted tool: nine tiles, click selects, ZIP holds eight simulations and the grid.
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host);
        await api.load(null, PW.makeSource(PW.cloneCanvas(s.canvas), 'chart.png'));
        const tiles = api.grid.querySelectorAll('.cvg-tile');
        tiles[3].click();
        const selected = api.state.type;
        const n0 = t.downloads.length; await api.downloadAll();
        const z = t.downloads[n0];
        const fflate = await PW.lib('fflate');
        const unz = z ? fflate.unzipSync(await t.blobBytes(z.blob)) : {};
        const names = Object.keys(unz);
        const g0 = t.downloads.length; await api.downloadGrid(); const gdl = t.downloads[g0];
        host.remove();
        return [
          { name: 'deuteranopia and protanopia pull red and green together', ok: dist(deu, 0, 4) < rgBefore * 0.75 && dist(pro, 0, 4) < rgBefore * 0.75, info: rgBefore.toFixed(0) + ' -> ' + dist(deu, 0, 4).toFixed(0) + ' / ' + dist(pro, 0, 4).toFixed(0) },
          { name: 'protanopia makes pure red darker (lower luminance) and less red', ok: red[0] < 140 && LUM[0] * TO_LIN[red[0]] + LUM[1] * TO_LIN[red[1]] + LUM[2] * TO_LIN[red[2]] < LUM[0] * 0.8, info: Array.from(red.slice(0, 3)).join(',') },
          { name: 'tritanopia pulls blue and green together', ok: dist(tri, 0, 4) < dist(by.data, 0, 4) * 0.8 },
          { name: 'achromatopsia is grey', ok: grey && pal[1] === pal[3] && pal[3] === pal[5] },
          { name: 'weak forms: 0% unchanged, 50% between typical and full', ok: t.diff(PW.putData(weak0), s.canvas) < 0.002 && d50 > 0.002 && d50 < dFull, info: d50.toFixed(4) + ' < ' + dFull.toFixed(4) },
          { name: 'achromatomaly fades colour without removing it', ok: (() => { const a = sat(simulate(sd, 'achromatomaly', 50).data); return a < sat(sd.data) * 0.7 && a > sat(sd.data) * 0.2; })() },
          { name: 'grid is 3 columns by 3 rows of tiles', ok: grid.width > s.width * 3 && grid.width < s.width * 3.4 && grid.height > s.height * 3, info: grid.width + ' × ' + grid.height },
          { name: 'palette parsing finds three colours', ok: palList.join() === '#e4572e,#2563eb,#aabbcc', info: palList.join() },
          { name: 'nine tiles and clicking one selects it', ok: tiles.length === 9 && selected === 'tritanopia', info: tiles.length + ' / ' + selected },
          { name: 'ZIP holds eight simulations and the grid', ok: names.length === 9 && names.includes('chart-protanopia.png') && names.includes('chart-grid.png') && names.includes('chart-achromatomaly.png'), info: names.join(' ') },
          { name: 'grid downloads as one image', ok: !!gdl && /grid\.png$/.test(gdl.name) && gdl.blob.size > 1000 },
        ];
      })();
    },
  });
})(window.PW);
