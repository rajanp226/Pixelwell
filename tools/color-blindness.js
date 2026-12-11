/* Colour Vision Simulator: simulate colour vision deficiencies with the Machado, Oliveira and
 * Fernandes (2009) model, applied in linear RGB. Anomalous trichromacy has a severity slider
 * (the published matrices at 0.1 steps, interpolated). Achromatopsia and blue-cone monochromacy
 * are luminance models. A grid shows every type side by side, and an optional daltonize step
 * shifts lost contrast into channels the viewer can still see. */
(function (PW) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* Machado et al. 2009, Table: severity 0.1 ... 1.0 (index 0 = 0.1). Row-major 3x3, linear RGB. */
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
  /** Matrix for a deficiency family at severity 0..1 (linear interpolation between table rows). */
  function machado(fam, sev) {
    sev = clamp(sev, 0, 1);
    const t = sev * 10, i = Math.floor(t), f = t - i, rows = MACHADO[fam];
    const a = i === 0 ? IDENT : rows[Math.min(9, i - 1)], b = i >= 10 ? rows[9] : rows[i];
    return a.map((v, k) => v + (b[k] - v) * f);
  }

  const TYPES = [
    { id: 'normal', label: 'Typical vision', short: 'Typical' },
    { id: 'protanopia', label: 'Protanopia (no red cones)', short: 'Protanopia', fam: 'protan', sev: 1 },
    { id: 'deuteranopia', label: 'Deuteranopia (no green cones)', short: 'Deuteranopia', fam: 'deutan', sev: 1 },
    { id: 'tritanopia', label: 'Tritanopia (no blue cones)', short: 'Tritanopia', fam: 'tritan', sev: 1 },
    { id: 'protanomaly', label: 'Protanomaly (weak red)', short: 'Protanomaly', fam: 'protan', anomalous: true },
    { id: 'deuteranomaly', label: 'Deuteranomaly (weak green)', short: 'Deuteranomaly', fam: 'deutan', anomalous: true },
    { id: 'tritanomaly', label: 'Tritanomaly (weak blue)', short: 'Tritanomaly', fam: 'tritan', anomalous: true },
    { id: 'achromatopsia', label: 'Achromatopsia (no colour)', short: 'Achromatopsia', mono: [0.2126, 0.7152, 0.0722] },
    // Blue-cone monochromacy: only S cones (and rods) work, so brightness follows the short-wavelength response.
    { id: 'bcm', label: 'Blue-cone monochromacy', short: 'Blue-cone mono.', mono: [0.01775, 0.10945, 0.87262] },
  ];
  const BY_ID = {}; TYPES.forEach((x) => { BY_ID[x.id] = x; });

  /* sRGB <-> linear */
  const TO_LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const LUT_N = 4096, TO_SRGB = new Uint8ClampedArray(LUT_N + 1);
  for (let i = 0; i <= LUT_N; i++) { const c = i / LUT_N; TO_SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
  const enc = (v) => TO_SRGB[Math.round(clamp(v, 0, 1) * LUT_N)];

  /** 3x3 matrix (linear RGB) that simulates the type, or null for typical vision. */
  function matrixFor(type, severity) {
    const T = BY_ID[type];
    if (!T || T.id === 'normal') return null;
    if (T.mono) { const m = T.mono; return [m[0], m[1], m[2], m[0], m[1], m[2], m[0], m[1], m[2]]; }
    return machado(T.fam, T.anomalous ? severity : 1);
  }

  /** Simulate (and optionally daltonize first) one ImageData. Returns a new ImageData. */
  function simulate(id, type, o) {
    const d = id.data, out = PW.newImageData(id.width, id.height), od = out.data;
    const M = matrixFor(type, o.severity / 100), T = BY_ID[type];
    const doDal = o.daltonize && M && !T.mono, k = o.dalStrength / 100;
    const showFixed = doDal && o.dalView === 'fixed';
    for (let i = 0; i < d.length; i += 4) {
      let r = TO_LIN[d[i]], g = TO_LIN[d[i + 1]], b = TO_LIN[d[i + 2]];
      if (!M) { od[i] = d[i]; od[i + 1] = d[i + 1]; od[i + 2] = d[i + 2]; od[i + 3] = d[i + 3]; continue; }
      let sr = M[0] * r + M[1] * g + M[2] * b, sg = M[3] * r + M[4] * g + M[5] * b, sb = M[6] * r + M[7] * g + M[8] * b;
      if (doDal) {
        // Fidaner-style daltonize: push the lost difference into channels this viewer still separates.
        const er = r - sr, eg = g - sg, eb = b - sb;
        if (T.fam === 'tritan') { r += (er + 0.7 * eb) * k; g += (eg + 0.7 * eb) * k; }
        else { g += (0.7 * er + eg) * k; b += (0.7 * er + eb) * k; }
        r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1);
        if (showFixed) { od[i] = enc(r); od[i + 1] = enc(g); od[i + 2] = enc(b); od[i + 3] = d[i + 3]; continue; }
        sr = M[0] * r + M[1] * g + M[2] * b; sg = M[3] * r + M[4] * g + M[5] * b; sb = M[6] * r + M[7] * g + M[8] * b;
      }
      od[i] = enc(sr); od[i + 1] = enc(sg); od[i + 2] = enc(sb); od[i + 3] = d[i + 3];
    }
    return out;
  }

  /** Compose labelled tiles into one canvas. tiles: [{ canvas, label }] */
  function compose(tiles, cols, tileW, tileH) {
    const pad = Math.max(6, Math.round(tileW * 0.02)), bar = Math.max(22, Math.round(Math.min(tileW, tileH) * 0.075));
    const rows = Math.ceil(tiles.length / cols);
    const W = cols * tileW + (cols + 1) * pad, H = rows * (tileH + bar) + (rows + 1) * pad;
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    x.fillStyle = '#f6f2eb'; x.fillRect(0, 0, W, H);
    x.textBaseline = 'middle';
    tiles.forEach((t, i) => {
      const cx = pad + (i % cols) * (tileW + pad), cy = pad + Math.floor(i / cols) * (tileH + bar + pad);
      x.drawImage(t.canvas, cx, cy, tileW, tileH);
      x.fillStyle = '#1e1b18';
      x.font = '600 ' + Math.round(bar * 0.52) + 'px "Instrument Sans", system-ui, sans-serif';
      let label = t.label;
      while (label.length > 4 && x.measureText(label).width > tileW - 8) label = label.slice(0, -2) + '…';
      x.fillText(label, cx + 2, cy + tileH + bar / 2 + 1);
    });
    return c;
  }

  async function render(src, o, ctx) {
    const final = !!(ctx && ctx.final);
    if (o.view === 'single') return simulate(PW.getData(src.canvas), o.type, o);
    await PW.fontsReady('600 20px "Instrument Sans"');
    // Tiles are capped so the grid stays a sensible size.
    const cap = o.view === 'grid' ? (final ? 1200 : 460) : (final ? 2400 : 700);
    const f = PW.fit(src.width, src.height, cap, cap);
    const base = f.width === src.width ? src.canvas : PW.cloneCanvas(src.canvas, f.width, f.height);
    const id = PW.getData(base);
    const tile = (type, label) => ({ canvas: PW.putData(simulate(id, type, o)), label });
    const sevNote = (T) => (T.anomalous ? ' ' + o.severity + '%' : '');
    if (o.view === 'split') {
      const T = BY_ID[o.type];
      return compose([{ canvas: base, label: 'Typical vision' }, tile(o.type, T.short + sevNote(T) + (o.daltonize && !T.mono && T.id !== 'normal' ? (o.dalView === 'fixed' ? ', corrected' : ', corrected as seen') : ''))], 2, f.width, f.height);
    }
    return compose(TYPES.map((T) => tile(T.id, T.short + sevNote(T))), 3, f.width, f.height);
  }

  PW.define('color-blindness', PW.simpleTool({
    title: 'Drop an image to see it through other eyes',
    hint: 'Simulates eight kinds of colour vision deficiency. Great for checking charts, maps and designs.',
    defaults: { type: 'deuteranopia', severity: 60, view: 'single', daltonize: false, dalStrength: 100, dalView: 'seen' },
    controls: [
      { type: 'seg', key: 'view', label: 'View', options: [['single', 'One type'], ['split', 'Side by side'], ['grid', 'All types']] },
      { type: 'select', key: 'type', label: 'Vision type', when: (s) => s.view !== 'grid', options: TYPES.map((x) => [x.id, x.label]) },
      { type: 'slider', key: 'severity', label: 'Severity', min: 0, max: 100, unit: '%', reset: 60, when: (s) => s.view === 'grid' || (BY_ID[s.type] && BY_ID[s.type].anomalous), hint: 'For the anomalous types: 0% is typical vision, 100% is the full loss of that cone type.' },
      { type: 'note', when: (s) => s.view === 'grid', text: 'The grid shows typical vision and all eight types. The severity slider sets the three anomalous types.' },
      { type: 'section', label: 'Correction' },
      { type: 'toggle', key: 'daltonize', label: 'Daltonize', hint: 'Shifts colour differences this viewer would lose into ones they can still see.' },
      { type: 'seg', key: 'dalView', label: 'Show', when: (s) => s.daltonize, options: [['seen', 'Corrected, as they see it'], ['fixed', 'Corrected image']] },
      { type: 'slider', key: 'dalStrength', label: 'Correction strength', min: 0, max: 200, unit: '%', reset: 100, when: (s) => s.daltonize },
      { type: 'note', when: (s) => s.daltonize && BY_ID[s.type] && BY_ID[s.type].mono && s.view !== 'grid', text: 'There are no colour differences to recover for this type, so correction has no effect.' },
      { type: 'note', text: 'Simulation uses the Machado 2009 model in linear RGB. Real vision varies from person to person.' },
    ],
    compare: true,
    process(src, o, ctx) { return render(src, o, ctx); },
    // The before/after slider only makes sense for the single view.
    onLoad(api) { api.opts.__compare = api.opts.view === 'single'; },
    onOption(api) { api.opts.__compare = api.opts.view === 'single'; },
    suffix: '-vision',
    caption: (src, out, o) => src.name + ' · ' + (o.view === 'grid' ? 'all types' : BY_ID[o.type].label),
    selfTest(t) {
      const def = this;
      const run = (src, o) => PW.runProcess(def, src, Object.assign({}, def.defaults, o), { scale: 1, final: true });
      const swatch = (cols) => { const c = PW.createCanvas(cols.length, 1), x = PW.ctx2d(c); cols.forEach((col, i) => { x.fillStyle = col; x.fillRect(i, 0, 1, 1); }); return PW.makeSource(c, 'sw.png'); };
      const dist = (d, i, j) => Math.hypot(d[i] - d[j], d[i + 1] - d[j + 1], d[i + 2] - d[j + 2]);
      return (async () => {
        const res = [];
        const rg = swatch(['#ff0000', '#00ff00']);
        const before = dist(PW.getData(rg.canvas).data, 0, 4);
        const deu = PW.getData(await run(rg, { type: 'deuteranopia' })).data, pro = PW.getData(await run(rg, { type: 'protanopia' })).data;
        res.push({ name: 'deuteranopia and protanopia pull red and green together', ok: dist(deu, 0, 4) < before * 0.75 && dist(pro, 0, 4) < before * 0.75, info: before.toFixed(0) + ' -> ' + dist(deu, 0, 4).toFixed(0) + ' / ' + dist(pro, 0, 4).toFixed(0) });
        const by = swatch(['#0000ff', '#ffff00', '#2060ff', '#30c040']);
        const tri = PW.getData(await run(by, { type: 'tritanopia' })).data, triBefore = dist(PW.getData(by.canvas).data, 8, 12);
        res.push({ name: 'tritanopia pulls blue and green together', ok: dist(tri, 8, 12) < triBefore * 0.8, info: triBefore.toFixed(0) + ' -> ' + dist(tri, 8, 12).toFixed(0) });
        const s = t.small('photo.jpg', 120);
        let grey = true;
        for (const type of ['achromatopsia', 'bcm']) { const d = PW.getData(await run(s, { type })).data; for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) { grey = false; break; } }
        res.push({ name: 'achromatopsia and blue-cone monochromacy are grey', ok: grey });
        res.push({ name: 'severity 0 is typical vision, 100 matches the dichromat', ok: t.diff(await run(s, { type: 'protanomaly', severity: 0 }), s.canvas) < 0.002 && t.diff(await run(s, { type: 'protanomaly', severity: 100 }), await run(s, { type: 'protanopia' })) < 0.001 });
        const mid = t.diff(await run(s, { type: 'deuteranomaly', severity: 50 }), s.canvas), full = t.diff(await run(s, { type: 'deuteranopia' }), s.canvas);
        res.push({ name: 'severity scales the effect', ok: mid > 0.002 && mid < full });
        let rowsOk = true; for (const fam in MACHADO) MACHADO[fam].forEach((m) => { for (let r = 0; r < 3; r++) if (Math.abs(m[r * 3] + m[r * 3 + 1] + m[r * 3 + 2] - 1) > 0.0015) rowsOk = false; });
        res.push({ name: 'every Machado matrix keeps white white (rows sum to 1)', ok: rowsOk });
        // White stays white and black stays black in every type.
        const wb = swatch(['#ffffff', '#000000']); let wbOk = true;
        for (const T of TYPES) { const d = PW.getData(await run(wb, { type: T.id, severity: 70 })).data; if (Math.min(d[0], d[1], d[2]) < 252 || Math.max(d[4], d[5], d[6]) > 3) wbOk = false; }
        res.push({ name: 'white and black are unchanged for every type', ok: wbOk });
        // Grid shows all 9 tiles; side by side shows 2.
        const g = await run(s, { view: 'grid' }), sp = await run(s, { view: 'split' });
        res.push({ name: 'grid is 3 × 3 tiles, side by side is 2 wide', ok: g.width > s.width * 3 && g.height > s.height * 3 && sp.width > s.width * 2 && sp.width < s.width * 3 && sp.height < s.height * 2 });
        // Daltonize makes red and green easier to tell apart for a deuteranope.
        const muted = swatch(['#b85a48', '#6f9a48']);
        const sim = PW.getData(await run(muted, { type: 'deuteranopia' })).data, dal = PW.getData(await run(muted, { type: 'deuteranopia', daltonize: true, dalView: 'seen' })).data;
        res.push({ name: 'daltonize restores red and green contrast', ok: dist(dal, 0, 4) > dist(sim, 0, 4) * 1.3, info: dist(sim, 0, 4).toFixed(0) + ' -> ' + dist(dal, 0, 4).toFixed(0) });
        return res;
      })();
    },
  }));
})(window.PW);
