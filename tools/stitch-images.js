/* Screenshot Stitcher: join screenshots into one long image (or a wide one),
 * finding the overlap between neighbours automatically, with a manual value per seam,
 * header and footer trimming for sticky bars, width matching, spacing and background. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let UID = 0;
  const uidOf = (s) => s.__uid || (s.__uid = ++UID);

  /* ---------- preparing images (trim + match size) ---------- */
  /** Returns canvases ready to stitch: trimmed and scaled to a shared width (vertical) or height (horizontal). */
  function prepare(items, o) {
    const vert = o.direction !== 'horizontal', n = items.length;
    const head = Math.max(0, Math.round(+o.trimHead || 0)), tail = Math.max(0, Math.round(+o.trimTail || 0));
    const cross = (s) => (vert ? s.width : s.height);
    const vals = items.map(cross);
    const target = o.normalize === 'first' ? vals[0] : o.normalize === 'smallest' ? Math.min(...vals) : o.normalize === 'largest' ? Math.max(...vals) : 0;
    return items.map((src, i) => {
      const t0 = i > 0 ? head : 0, t1 = i < n - 1 ? tail : 0;
      const len = (vert ? src.height : src.width), keep = Math.max(1, len - t0 - t1);
      const start = Math.min(t0, len - 1);
      const k = target ? target / cross(src) : 1;
      const key = [start, keep, target, vert].join(':');
      src.__prep = src.__prep || {};
      if (!src.__prep[key]) {
        const cw = Math.max(1, Math.round(cross(src) * k)), lw = Math.max(1, Math.round(keep * k));
        const c = vert ? PW.createCanvas(cw, lw) : PW.createCanvas(lw, cw), x = PW.ctx2d(c);
        x.imageSmoothingQuality = 'high';
        if (vert) x.drawImage(src.canvas, 0, start, src.width, keep, 0, 0, c.width, c.height);
        else x.drawImage(src.canvas, start, 0, keep, src.height, 0, 0, c.width, c.height);
        const keys = Object.keys(src.__prep); if (keys.length > 6) delete src.__prep[keys[0]];
        src.__prep[key] = c;
      }
      return src.__prep[key];
    });
  }

  /* ---------- overlap detection ---------- */
  /** One signature per line (row when vertical, column when horizontal): S bin means of luma
   *  across a centred band of the given cross size. */
  function signatures(canvas, vert, crossLen) {
    const len = vert ? canvas.height : canvas.width, full = vert ? canvas.width : canvas.height;
    const cl = Math.min(crossLen, full), off = Math.floor((full - cl) / 2);
    const sampleCross = Math.min(cl, 384);
    // Squash the cross axis only, so every line keeps its exact position.
    const c = vert ? PW.createCanvas(sampleCross, len) : PW.createCanvas(len, sampleCross), x = PW.ctx2d(c, true);
    if (vert) x.drawImage(canvas, off, 0, cl, len, 0, 0, sampleCross, len);
    else x.drawImage(canvas, 0, off, len, cl, 0, 0, len, sampleCross);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const S = Math.min(64, sampleCross), sig = new Float32Array(len * S), detail = new Uint8Array(len);
    for (let l = 0; l < len; l++) {
      let mean = 0, sq = 0;
      for (let b = 0; b < S; b++) {
        const a0 = Math.floor((b * sampleCross) / S), a1 = Math.max(a0 + 1, Math.floor(((b + 1) * sampleCross) / S));
        let sum = 0;
        for (let a = a0; a < a1; a++) {
          const i = (vert ? l * sampleCross + a : a * len + l) * 4;
          sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * (d[i + 3] / 255);
        }
        const v = sum / (a1 - a0);
        sig[l * S + b] = v; mean += v; sq += v * v;
      }
      mean /= S;
      detail[l] = Math.sqrt(Math.max(0, sq / S - mean * mean)) > 3 ? 1 : 0;
    }
    return { sig, detail, len, S };
  }

  /** Best overlap (in lines) between the end of A and the start of B. Returns { overlap, score, found }. */
  function detect(ca, cb, o) {
    const vert = o.direction !== 'horizontal';
    const crossLen = Math.min(vert ? ca.width : ca.height, vert ? cb.width : cb.height);
    const A = signatures(ca, vert, crossLen), B = signatures(cb, vert, crossLen), S = A.S;
    const nA = A.len, nB = B.len, maxK = Math.min(nA, nB) - 1, minK = 4;
    if (maxK < minK) return { overlap: 0, score: Infinity, found: false };
    const rowDiff = (ia, ib) => { let s = 0; const pa = ia * S, pb = ib * S; for (let b = 0; b < S; b++) s += Math.abs(A.sig[pa + b] - B.sig[pb + b]); return s / S; };
    // Lines of A with visible detail, as a prefix count, so blank bands do not count as a match.
    const pre = new Int32Array(nA + 1); for (let i = 0; i < nA; i++) pre[i + 1] = pre[i] + A.detail[i];
    const coarse = [];
    for (let k = minK; k <= maxK; k++) {
      if (pre[nA] - pre[nA - k] < 3) continue;
      const m = Math.min(k, 96); let sum = 0;
      for (let t = 0; t < m; t++) { const r = Math.floor(((t + 0.5) * k) / m); sum += rowDiff(nA - k + r, r); }
      coarse.push({ k, s: sum / m });
    }
    if (!coarse.length) return { overlap: 0, score: Infinity, found: false };
    coarse.sort((p, q) => p.s - q.s);
    const fine = coarse.slice(0, 8).map(({ k }) => { let sum = 0; for (let r = 0; r < k; r++) sum += rowDiff(nA - k + r, r); return { k, s: sum / k }; });
    fine.sort((p, q) => p.s - q.s);
    const best = fine[0].s;
    // Among near-ties prefer the largest overlap (smaller ones only cover blank lines).
    const pick = fine.filter((f) => f.s <= best + 0.35).sort((p, q) => q.k - p.k)[0];
    const found = pick.s < 6;
    return { overlap: found ? pick.k : 0, score: pick.s, found };
  }

  /* ---------- compose ---------- */
  function geometry(prep, overlaps, o) {
    const vert = o.direction !== 'horizontal', gap = Math.max(0, Math.round(+o.spacing || 0));
    const cross = Math.max(...prep.map((c) => (vert ? c.width : c.height)));
    const parts = []; let pos = 0;
    prep.forEach((c, i) => {
      const len = vert ? c.height : c.width;
      const prevLen = i > 0 ? (vert ? prep[i - 1].height : prep[i - 1].width) : 0;
      const skip = i > 0 ? PW.clamp(Math.round(overlaps[i - 1] || 0), 0, Math.min(len - 1, prevLen)) : 0;
      const cl = vert ? c.width : c.height;
      parts.push({ c, skip, at: pos, len: len - skip, crossAt: Math.round((cross - cl) / 2), cross: cl });
      pos += len - skip + (i < prep.length - 1 ? gap : 0);
    });
    return { W: vert ? cross : pos, H: vert ? pos : cross, parts, vert };
  }

  function compose(prep, overlaps, o, s) {
    const g = geometry(prep, overlaps, o);
    s = s || 1;
    const out = PW.createCanvas(Math.max(1, Math.round(g.W * s)), Math.max(1, Math.round(g.H * s))), x = PW.ctx2d(out);
    x.imageSmoothingQuality = 'high';
    x.setTransform(out.width / g.W, 0, 0, out.height / g.H, 0, 0);
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, g.W, g.H); }
    g.parts.forEach((p) => {
      if (g.vert) x.drawImage(p.c, 0, p.skip, p.c.width, p.len, p.crossAt, p.at, p.c.width, p.len);
      else x.drawImage(p.c, p.skip, 0, p.len, p.c.height, p.at, p.crossAt, p.len, p.c.height);
    });
    return out;
  }

  const DEFAULTS = { direction: 'vertical', auto: true, trimHead: 0, trimTail: 0, normalize: 'first', spacing: 0, bgMode: 'color', bg: '#ffffff' };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['shot-top.png', 'shot-bottom.png'],
    prepare, detect, compose, geometry,
    mount(root) {
      const opts = Object.assign({}, DEFAULTS);
      const saved = PW.store.get('opts:stitch-images', {});
      for (const k in saved) if (k in DEFAULTS && typeof saved[k] === typeof DEFAULTS[k]) opts[k] = saved[k];
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:stitch-images', {}));
      const save = PW.debounce(() => { const o = {}; for (const k in DEFAULTS) o[k] = opts[k]; PW.store.set('opts:stitch-images', o); PW.store.set('export:stitch-images', { format: ex.format, quality: ex.quality }); }, 400);
      const found = new Map();      // detection cache: key -> result
      const manual = {};            // seam key -> overlap set by hand
      let panel, bar, strip, seamBox, errBox, token = 0, lastSeamSig = '';

      const detKey = (a, b) => [uidOf(a), uidOf(b), opts.direction, opts.trimHead, opts.trimTail, opts.normalize].join('|');
      const seamKey = (a, b) => uidOf(a) + '>' + uidOf(b) + '|' + opts.direction;

      function solve(items) {
        const prep = prepare(items, opts);
        const seams = [];
        for (let i = 0; i < items.length - 1; i++) {
          let d = null;
          if (opts.auto) {
            const k = detKey(items[i], items[i + 1]);
            if (!found.has(k)) found.set(k, detect(prep[i], prep[i + 1], opts));
            d = found.get(k);
          }
          const mk = seamKey(items[i], items[i + 1]);
          const value = manual[mk] != null ? manual[mk] : d ? d.overlap : 0;
          seams.push({ i, key: mk, detected: d, value, manual: manual[mk] != null });
        }
        return { prep, seams, overlaps: seams.map((s) => s.value) };
      }

      function renderSeams(items, seams) {
        const sig = seams.map((s) => s.key + ':' + (s.detected ? s.detected.overlap : '-') + ':' + s.manual).join(',');
        const inputs = PW.$$('input', seamBox);
        if (sig === lastSeamSig && inputs.length === seams.length) {
          seams.forEach((s, i) => { if (document.activeElement !== inputs[i]) inputs[i].value = Math.round(s.value); });
          return;
        }
        lastSeamSig = sig;
        PW.clear(seamBox);
        if (!seams.length) { seamBox.appendChild(h('p', { class: 'panel-note' }, 'Add a second image to stitch.')); return; }
        const unit = opts.direction === 'horizontal' ? 'columns' : 'rows';
        seams.forEach((s) => {
          const d = s.detected;
          const tag = !opts.auto ? h('span', { class: 'tag' }, 'Manual') : d && d.found ? h('span', { class: 'tag good' }, 'Found ' + d.overlap + ' px') : h('span', { class: 'tag warn' }, 'No match');
          const inp = h('input', { type: 'number', class: 'input', min: 0, step: 1, value: Math.round(s.value), title: 'Overlapping ' + unit + ' to remove' });
          inp.addEventListener('input', () => { const v = parseInt(inp.value, 10); if (!isNaN(v) && v >= 0) { manual[s.key] = v; api.render(); } });
          const reset = h('button', { type: 'button', class: 'icon-btn', title: 'Use the detected value', hidden: !s.manual }, PW.icon('rotate-ccw', 15));
          reset.addEventListener('click', () => { delete manual[s.key]; api.render(); });
          seamBox.appendChild(h('div', { class: 'stitch-seam' },
            h('span', { class: 'stitch-pair mono' }, (s.i + 1) + ' → ' + (s.i + 2)), tag,
            h('div', { class: 'input-unit stitch-in' }, inp, h('span', null, 'px')), reset));
        });
      }

      const api = { opts, render: null, load: null };
      const sh = PW.shell(root, {
        multiple: true, title: 'Drop screenshots to stitch', icon: 'panels-top-left',
        hint: 'Add them in order. Overlapping parts are found and removed for you.',
        onReady(s) {
          strip = PW.ui.fileStrip({ reorder: true, onAdd: (f) => s.load(f),
            onRemove: (i) => { s.items.splice(i, 1); if (!s.items.length) { s.ws.reset.click(); return; } changed(); },
            onReorder: (a, b) => { const [m] = s.items.splice(a, 1); s.items.splice(b, 0, m); changed(); } });
          s.main.insertBefore(strip, s.stage);
          panel = PW.ui.panel([
            { type: 'seg', key: 'direction', label: 'Direction', options: [['vertical', 'Vertical', 'rows-2'], ['horizontal', 'Horizontal', 'columns-2']] },
            { type: 'toggle', key: 'auto', label: 'Find overlaps automatically', hint: 'Looks for the band where each pair matches best.' },
            { type: 'section', label: 'Overlap per seam', aside: 'px' },
            { type: 'custom', render: () => (seamBox = h('div', { class: 'stitch-seams' })) },
            { type: 'section', label: 'Trim sticky bars' },
            { type: 'row', items: [
              { type: 'number', key: 'trimHead', label: 'Header', min: 0, unit: 'px', when: (st) => st.direction === 'vertical' },
              { type: 'number', key: 'trimTail', label: 'Footer', min: 0, unit: 'px', when: (st) => st.direction === 'vertical' },
              { type: 'number', key: 'trimHead', label: 'Left', min: 0, unit: 'px', when: (st) => st.direction === 'horizontal' },
              { type: 'number', key: 'trimTail', label: 'Right', min: 0, unit: 'px', when: (st) => st.direction === 'horizontal' },
            ] },
            { type: 'note', text: (st) => (st.direction === 'vertical'
              ? 'The header is cut from every image except the first, and the footer from every image except the last.'
              : 'The left part is cut from every image except the first, and the right part from every image except the last.') },
            { type: 'section', label: 'Layout' },
            { type: 'select', key: 'normalize', label: 'Match sizes', options: (st) => [['first', 'Match the first image'], ['smallest', 'Match the smallest'], ['largest', 'Match the largest'], ['off', 'Keep original sizes']],
              hint: 'Vertical stitches share a width, horizontal ones share a height.' },
            { type: 'slider', key: 'spacing', label: 'Spacing', min: 0, max: 120, unit: ' px', reset: 0 },
            { type: 'seg', key: 'bgMode', label: 'Background', options: [['color', 'Colour'], ['transparent', 'Transparent']] },
            { type: 'color', key: 'bg', label: 'Background colour', when: (st) => st.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18'] },
          ], opts, (k) => { if (k === 'direction' || k === 'trimHead' || k === 'trimTail' || k === 'normalize') lastSeamSig = ''; api.render(); save(); });
          s.panelBody.appendChild(panel);
          errBox = h('div'); s.panelBody.appendChild(errBox);
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp', 'avif'],
            getCanvas: async () => { const r = solve(s.items); return compose(r.prep, r.overlaps, opts, 1); },
            filename: () => (s.items[0] ? s.items[0].base : 'screenshot') + '-stitched', onChange: save });
          s.footer.appendChild(bar);
        },
        async onLoad() { changed(); },
        onReset() { found.clear(); lastSeamSig = ''; },
      });
      function changed() { strip.render(sh.items, -1); lastSeamSig = ''; api.render(); }
      api.load = sh.load;
      api.sh = sh;
      api.render = PW.rafThrottle(async () => {
        const items = sh.items; if (!items.length || !sh.stage) return;
        const my = ++token; sh.stage.busy(true);
        try {
          await PW.nextFrame();
          const r = solve(items);
          if (my !== token) return;
          renderSeams(items, r.seams);
          const g = geometry(r.prep, r.overlaps, opts);
          const crossDim = g.vert ? g.W : g.H, mainDim = g.vert ? g.H : g.W;
          const s = Math.min(1, 1400 / crossDim, 6000 / mainDim);
          sh.stage.show(compose(r.prep, r.overlaps, opts, s));
          const removed = r.overlaps.reduce((a, b) => a + b, 0);
          sh.stage.caption(items.length + ' images · ' + g.W + ' × ' + g.H + ' px' + (removed ? ' · ' + removed + ' px of overlap removed' : ''));
          PW.clear(errBox);
          bar.estimate();
        } catch (e) { PW.clear(errBox).appendChild(PW.ui.error(e.message || String(e))); }
        finally { sh.stage.busy(false); }
      });
      return api;
    },
    selfTest(t) {
      const top = t.sources['shot-top.png'], bottom = t.sources['shot-bottom.png'], full = t.sources['screenshot.png'];
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const v = o({});
      const prep = prepare([top, bottom], v);
      const d = detect(prep[0], prep[1], v);
      const offset = top.height - d.overlap;     // where the second shot starts in the page
      const out = compose(prep, [d.overlap], v, 1);
      // Horizontal: cut the full screenshot into two pieces that share 240 columns.
      const left = PW.createCanvas(760, full.height); PW.ctx2d(left).drawImage(full.canvas, 0, 0);
      const right = PW.createCanvas(full.width - 520, full.height); PW.ctx2d(right).drawImage(full.canvas, -520, 0);
      const ho = o({ direction: 'horizontal' });
      const L = PW.makeSource(left, 'left.png'), R = PW.makeSource(right, 'right.png');
      const hp = prepare([L, R], ho), hd = detect(hp[0], hp[1], ho), hout = compose(hp, [hd.overlap], ho, 1);
      // Unrelated photos: no overlap.
      const p1 = t.small('photo.jpg', 400), p2 = t.small('portrait.jpg', 400);
      const np = prepare([p1, p2], v), nd = detect(np[0], np[1], v);
      // Trimming a 64 px header from the second image.
      const tp = prepare([top, bottom], o({ trimHead: 64, trimTail: 10 }));
      // A second shot that repeats a 64 px sticky header: trim it, then the overlap is 136 rows.
      const sticky = PW.createCanvas(full.width, 500), sx = PW.ctx2d(sticky);
      sx.drawImage(full.canvas, 0, -300); sx.drawImage(full.canvas, 0, 0, full.width, 64, 0, 0, full.width, 64);
      const so = o({ trimHead: 64 }), sp = prepare([top, PW.makeSource(sticky, 'sticky.png')], so), sd = detect(sp[0], sp[1], so);
      const sout = compose(sp, [sd.overlap], so, 1);
      return [
        { name: 'overlap found: second shot starts 300 px down (overlap ' + d.overlap + ' px)', ok: Math.abs(offset - 300) <= 2, info: 'offset ' + offset },
        { name: 'stitched result rebuilds the full page', ok: out.width === full.width && out.height === full.height && t.diff(out, full.canvas) < 0.01, info: out.width + 'x' + out.height },
        { name: 'horizontal overlap of 240 columns found', ok: Math.abs(hd.overlap - 240) <= 2 && hout.width === full.width, info: hd.overlap + ', width ' + hout.width },
        { name: 'unrelated photos have no overlap', ok: nd.overlap === 0 && !nd.found, info: 'score ' + nd.score.toFixed(1) },
        { name: 'header trimmed only from later images, footer only from earlier', ok: tp[0].height === top.height - 10 && tp[1].height === bottom.height - 64 },
        { name: 'sticky header trimmed, page rebuilt', ok: Math.abs(sd.overlap - 136) <= 2 && sout.height === full.height && t.diff(sout, full.canvas) < 0.01, info: 'overlap ' + sd.overlap },
        { name: 'manual overlap and spacing set the length', ok: compose(prep, [100], o({ spacing: 20 }), 1).height === 500 + 500 - 100 + 20 },
      ];
    },
  };

  PW.addStyle('stitch-images', `
    .stitch-seams { display: grid; gap: 6px; }
    .stitch-seam { display: grid; grid-template-columns: auto 1fr 96px auto; gap: 8px; align-items: center; }
    .stitch-pair { font-size: 12.5px; color: var(--ink-2); }
    .stitch-seam .tag { justify-self: start; }
    .stitch-in .input { padding: 6px 8px; font-family: var(--mono); font-size: 13px; }
  `);
  PW.define('stitch-images', def);
})(window.PW);
