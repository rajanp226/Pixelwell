/* Side-by-Side Stitcher: join screenshots left to right. Finds where neighbours overlap and removes the
 * repeated columns, with a manual value per seam, left and right trimming, height matching, vertical
 * alignment, spacing, outer padding, rounded corners and a background. Detection is adapted from
 * the vertical stitcher in tools/stitch-images.js, rewritten for columns. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let UID = 0;
  const uidOf = (s) => s.__hsUid || (s.__hsUid = ++UID);

  /* ---------- trimming and height matching ---------- */
  /** Canvases ready to join: trimmed left and right, and scaled to a shared height when asked. */
  function prepare(items, o) {
    const n = items.length;
    const left = Math.max(0, Math.round(+o.trimLeft || 0)), right = Math.max(0, Math.round(+o.trimRight || 0));
    const hs = items.map((s) => s.height);
    const target = o.match === 'first' ? hs[0] : o.match === 'smallest' ? Math.min(...hs) : o.match === 'largest' ? Math.max(...hs) : 0;
    return items.map((src, i) => {
      const t0 = i > 0 ? left : 0, t1 = i < n - 1 ? right : 0;
      const keep = Math.max(1, src.width - t0 - t1), start = Math.min(t0, src.width - 1);
      const k = target ? target / src.height : 1;
      const key = [start, keep, target].join(':');
      src.__hsPrep = src.__hsPrep || {};
      if (!src.__hsPrep[key]) {
        const c = PW.createCanvas(Math.max(1, Math.round(keep * k)), Math.max(1, Math.round(src.height * k))), x = PW.ctx2d(c);
        x.imageSmoothingQuality = 'high';
        x.drawImage(src.canvas, start, 0, keep, src.height, 0, 0, c.width, c.height);
        const keys = Object.keys(src.__hsPrep); if (keys.length > 6) delete src.__hsPrep[keys[0]];
        src.__hsPrep[key] = c;
      }
      return src.__hsPrep[key];
    });
  }

  /* ---------- overlap detection ---------- */
  /** Where a band of height `band` sits inside an image of height `full` for an alignment. */
  const bandOffset = (full, band, align) => (align === 'top' ? 0 : align === 'bottom' ? full - band : Math.floor((full - band) / 2));

  /** One signature per column: S bin means of luma down a band of the given height. */
  function signatures(canvas, band, align) {
    const len = canvas.width, full = canvas.height;
    const bl = Math.min(band, full), off = bandOffset(full, bl, align);
    const sampleH = Math.min(bl, 384);
    // Squash the vertical axis only, so every column keeps its exact position.
    const c = PW.createCanvas(len, sampleH), x = PW.ctx2d(c, true);
    x.drawImage(canvas, 0, off, len, bl, 0, 0, len, sampleH);
    const d = x.getImageData(0, 0, len, sampleH).data;
    const S = Math.min(64, sampleH), sig = new Float32Array(len * S), detail = new Uint8Array(len);
    for (let col = 0; col < len; col++) {
      let mean = 0, sq = 0;
      for (let b = 0; b < S; b++) {
        const a0 = Math.floor((b * sampleH) / S), a1 = Math.max(a0 + 1, Math.floor(((b + 1) * sampleH) / S));
        let sum = 0;
        for (let a = a0; a < a1; a++) {
          const i = (a * len + col) * 4;
          sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * (d[i + 3] / 255);
        }
        const v = sum / (a1 - a0);
        sig[col * S + b] = v; mean += v; sq += v * v;
      }
      mean /= S;
      detail[col] = Math.sqrt(Math.max(0, sq / S - mean * mean)) > 3 ? 1 : 0;
    }
    return { sig, detail, len, S };
  }

  /** Best overlap (in columns) between the right end of A and the left start of B. */
  function detect(ca, cb, o) {
    const band = Math.min(ca.height, cb.height), align = o.align || 'center';
    const A = signatures(ca, band, align), B = signatures(cb, band, align), S = A.S;
    const nA = A.len, nB = B.len, maxK = Math.min(nA, nB) - 1, minK = 4;
    if (maxK < minK) return { overlap: 0, score: Infinity, found: false };
    const colDiff = (ia, ib) => { let s = 0; const pa = ia * S, pb = ib * S; for (let b = 0; b < S; b++) s += Math.abs(A.sig[pa + b] - B.sig[pb + b]); return s / S; };
    // Columns of A with visible detail, as a prefix count, so plain bands do not count as a match.
    const pre = new Int32Array(nA + 1); for (let i = 0; i < nA; i++) pre[i + 1] = pre[i] + A.detail[i];
    const coarse = [];
    for (let k = minK; k <= maxK; k++) {
      if (pre[nA] - pre[nA - k] < 3) continue;
      const m = Math.min(k, 96); let sum = 0;
      for (let t = 0; t < m; t++) { const r = Math.floor(((t + 0.5) * k) / m); sum += colDiff(nA - k + r, r); }
      coarse.push({ k, s: sum / m });
    }
    if (!coarse.length) return { overlap: 0, score: Infinity, found: false };
    coarse.sort((p, q) => p.s - q.s);
    const fine = coarse.slice(0, 8).map(({ k }) => { let sum = 0; for (let r = 0; r < k; r++) sum += colDiff(nA - k + r, r); return { k, s: sum / k }; });
    fine.sort((p, q) => p.s - q.s);
    const best = fine[0].s;
    // Among near-ties prefer the largest overlap (smaller ones only cover plain columns). The tie margin
    // grows with the noise of the best match, so a clean exact match is not traded for a 1 px shift.
    const tol = Math.max(0.06, Math.min(0.35, best * 0.5));
    const pick = fine.filter((f) => f.s <= best + tol).sort((p, q) => q.k - p.k)[0];
    const found = pick.s < 6;
    return { overlap: found ? pick.k : 0, score: pick.s, found };
  }

  /* ---------- layout and drawing ---------- */
  function geometry(prep, overlaps, o) {
    const gap = Math.max(0, Math.round(+o.spacing || 0)), pad = Math.max(0, Math.round(+o.padding || 0));
    const tall = Math.max(...prep.map((c) => c.height));
    const parts = []; let pos = pad;
    prep.forEach((c, i) => {
      const prevW = i > 0 ? prep[i - 1].width : 0;
      const skip = i > 0 ? PW.clamp(Math.round(overlaps[i - 1] || 0), 0, Math.min(c.width - 1, prevW)) : 0;
      const y = pad + (o.align === 'top' ? 0 : o.align === 'bottom' ? tall - c.height : Math.round((tall - c.height) / 2));
      parts.push({ c, skip, x: pos, w: c.width - skip, y, h: c.height });
      pos += c.width - skip + (i < prep.length - 1 ? gap : 0);
    });
    return { W: pos + pad, H: tall + pad * 2, parts };
  }

  function compose(prep, overlaps, o, s) {
    const g = geometry(prep, overlaps, o);
    s = s || 1;
    const out = PW.createCanvas(Math.max(1, Math.round(g.W * s)), Math.max(1, Math.round(g.H * s))), x = PW.ctx2d(out);
    x.imageSmoothingQuality = 'high';
    x.setTransform(out.width / g.W, 0, 0, out.height / g.H, 0, 0);
    if (o.bgMode === 'color') { x.fillStyle = o.bg; x.fillRect(0, 0, g.W, g.H); }
    const r = Math.max(0, +o.radius || 0), rounded = r > 0 && (+o.spacing || 0) > 0;
    g.parts.forEach((p) => {
      if (rounded) { x.save(); PW.roundRect(x, p.x, p.y, p.w, p.h, Math.min(r, p.w / 2, p.h / 2)); x.clip(); }
      x.drawImage(p.c, p.skip, 0, p.w, p.c.height, p.x, p.y, p.w, p.h);
      if (rounded) x.restore();
    });
    return out;
  }

  const DEFAULTS = { auto: true, trimLeft: 0, trimRight: 0, match: 'first', align: 'center', spacing: 0, padding: 0, radius: 0, bgMode: 'color', bg: '#ffffff' };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['shot-top.png', 'shot-bottom.png'],
    prepare, detect, compose, geometry,
    mount(root) {
      const opts = Object.assign({}, DEFAULTS);
      const saved = PW.store.get('opts:screenshot-stitch-horizontal', {});
      for (const k in saved) if (k in DEFAULTS && typeof saved[k] === typeof DEFAULTS[k]) opts[k] = saved[k];
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:screenshot-stitch-horizontal', {}));
      const save = PW.debounce(() => {
        const o = {}; for (const k in DEFAULTS) o[k] = opts[k];
        PW.store.set('opts:screenshot-stitch-horizontal', o);
        PW.store.set('export:screenshot-stitch-horizontal', { format: ex.format, quality: ex.quality });
      }, 400);
      const found = new Map();      // detection cache
      const manual = {};            // seam key -> overlap typed by hand
      let panel, bar, strip, seamBox, errBox, token = 0, lastSeamSig = '';

      const detKey = (a, b) => [uidOf(a), uidOf(b), opts.trimLeft, opts.trimRight, opts.match, opts.align].join('|');
      const seamKey = (a, b) => uidOf(a) + '>' + uidOf(b);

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

      function renderSeams(seams) {
        const sig = opts.auto + ';' + seams.map((s) => s.key + ':' + (s.detected ? s.detected.overlap : '-') + ':' + s.manual).join(',');
        const inputs = PW.$$('input', seamBox);
        if (sig === lastSeamSig && inputs.length === seams.length) {
          seams.forEach((s, i) => { if (document.activeElement !== inputs[i]) inputs[i].value = Math.round(s.value); });
          return;
        }
        lastSeamSig = sig;
        PW.clear(seamBox);
        if (!seams.length) { seamBox.appendChild(h('p', { class: 'panel-note' }, 'Add a second screenshot to join them.')); return; }
        seams.forEach((s) => {
          const d = s.detected;
          const tag = s.manual ? h('span', { class: 'tag' }, 'Set by hand') : !opts.auto ? h('span', { class: 'tag' }, 'Manual') : d && d.found ? h('span', { class: 'tag good' }, 'Found ' + d.overlap + ' px') : h('span', { class: 'tag warn' }, 'No match');
          const inp = h('input', { type: 'number', class: 'input', min: 0, step: 1, value: Math.round(s.value), title: 'Overlapping columns to remove at this seam' });
          inp.addEventListener('input', () => { const v = parseInt(inp.value, 10); if (!isNaN(v) && v >= 0) { manual[s.key] = v; api.render(); } });
          const reset = h('button', { type: 'button', class: 'icon-btn', title: opts.auto ? 'Use the detected value' : 'Back to 0', hidden: !s.manual }, PW.icon('rotate-ccw', 15));
          reset.addEventListener('click', () => { delete manual[s.key]; lastSeamSig = ''; api.render(); });
          seamBox.appendChild(h('div', { class: 'hstitch-seam' },
            h('span', { class: 'hstitch-pair mono' }, (s.i + 1) + ' + ' + (s.i + 2)), tag,
            h('div', { class: 'input-unit hstitch-in' }, inp, h('span', null, 'px')), reset));
        });
      }

      const api = { opts, render: null, load: null, manual };
      const sh = PW.shell(root, {
        multiple: true, title: 'Drop screenshots to join side by side', icon: 'columns-3',
        hint: 'Add them from left to right. Any overlap between neighbours is found and removed.',
        onReady(s) {
          strip = PW.ui.fileStrip({ reorder: true, onAdd: (f) => s.load(f),
            onRemove: (i) => { s.items.splice(i, 1); if (!s.items.length) { s.ws.reset.click(); return; } changed(); },
            onReorder: (a, b) => { const [m] = s.items.splice(a, 1); s.items.splice(b, 0, m); changed(); } });
          s.main.insertBefore(strip, s.stage);
          panel = PW.ui.panel([
            { type: 'toggle', key: 'auto', label: 'Find overlaps automatically', hint: 'Looks for the strip of columns where each pair matches best.' },
            { type: 'section', label: 'Overlap per seam', aside: 'columns' },
            { type: 'custom', render: () => (seamBox = h('div', { class: 'hstitch-seams' })) },
            { type: 'note', text: 'Type a number to override a seam. The arrow puts it back.' },
            { type: 'button', label: 'Reverse the order', icon: 'arrow-left-right', onClick: () => { sh.items.reverse(); changed(); } },
            { type: 'section', label: 'Trim fixed side bars' },
            { type: 'row', items: [
              { type: 'number', key: 'trimLeft', label: 'Left', min: 0, unit: 'px' },
              { type: 'number', key: 'trimRight', label: 'Right', min: 0, unit: 'px' },
            ] },
            { type: 'note', text: 'Left is cut from every screenshot except the first, right from every one except the last. Handy for sticky sidebars.' },
            { type: 'section', label: 'Layout' },
            { type: 'select', key: 'match', label: 'Heights', options: [['first', 'Match the first'], ['smallest', 'Match the shortest'], ['largest', 'Match the tallest'], ['off', 'Keep original sizes']] },
            { type: 'seg', key: 'align', label: 'Line up', hint: 'Where shorter screenshots sit. Also used to compare rows when finding overlaps.', options: [['top', 'Top', 'align-vertical-justify-start'], ['center', 'Centre', 'align-vertical-justify-center'], ['bottom', 'Bottom', 'align-vertical-justify-end']] },
            { type: 'slider', key: 'spacing', label: 'Spacing', min: 0, max: 200, unit: ' px', reset: 0 },
            { type: 'slider', key: 'padding', label: 'Outer padding', min: 0, max: 300, unit: ' px', reset: 0 },
            { type: 'slider', key: 'radius', label: 'Corner radius', min: 0, max: 80, unit: ' px', reset: 0, when: (st) => st.spacing > 0, hint: 'Rounds each screenshot. Needs some spacing.' },
            { type: 'seg', key: 'bgMode', label: 'Background', options: [['color', 'Colour'], ['transparent', 'Transparent']] },
            { type: 'color', key: 'bg', label: 'Background colour', when: (st) => st.bgMode === 'color', swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#eef2f7', '#0b1026'] },
          ], opts, (k) => { if (k === 'auto' || k === 'trimLeft' || k === 'trimRight' || k === 'match' || k === 'align') lastSeamSig = ''; api.render(); save(); });
          s.panelBody.appendChild(panel);
          errBox = h('div'); s.panelBody.appendChild(errBox);
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp', 'avif'], quality: true,
            getCanvas: async () => { const r = solve(s.items); return compose(r.prep, r.overlaps, opts, 1); },
            filename: () => (s.items[0] ? s.items[0].base : 'screenshots') + '-side-by-side', onChange: save });
          s.footer.appendChild(bar);
        },
        async onLoad() { changed(); },
        onReset() { found.clear(); lastSeamSig = ''; },
      });
      function changed() { strip.render(sh.items, -1); lastSeamSig = ''; api.render(); }
      api.load = sh.load;
      api.sh = sh;
      api.solve = () => solve(sh.items);
      api.render = PW.rafThrottle(async () => {
        const items = sh.items; if (!items.length || !sh.stage) return;
        const my = ++token; sh.stage.busy(true);
        try {
          await PW.nextFrame();
          const r = solve(items);
          if (my !== token) return;
          renderSeams(r.seams);
          const g = geometry(r.prep, r.overlaps, opts);
          const s = Math.min(1, 1400 / g.H, 6000 / g.W);
          sh.stage.show(compose(r.prep, r.overlaps, opts, s));
          const removed = r.overlaps.reduce((a, b) => a + b, 0);
          sh.stage.caption(items.length + ' screenshot' + (items.length === 1 ? '' : 's') + ' · ' + g.W + ' × ' + g.H + ' px' + (removed ? ' · ' + removed + ' px of overlap removed' : ''));
          PW.clear(errBox);
          bar.estimate();
        } catch (e) { PW.clear(errBox).appendChild(PW.ui.error(e.message || String(e))); }
        finally { sh.stage.busy(false); }
      });
      return api;
    },
    selfTest(t) {
      return (async () => {
        const full = t.sources['screenshot.png'];
        const o = (x) => Object.assign({}, DEFAULTS, x);
        const cut = (x0, x1) => { const c = PW.createCanvas(x1 - x0, full.height); PW.ctx2d(c).drawImage(full.canvas, -x0, 0); return PW.makeSource(c, 'part-' + x0 + '.png'); };
        // One image cut into two halves that share 240 columns.
        const v = o({});
        const A = cut(0, 760), B = cut(520, full.width);
        const p = prepare([A, B], v), d = detect(p[0], p[1], v), out = compose(p, [d.overlap], v, 1);
        // Three pieces with overlaps of 120 and 160.
        const P1 = cut(0, 500), P2 = cut(380, 900), P3 = cut(740, full.width);
        const p3 = prepare([P1, P2, P3], v), d1 = detect(p3[0], p3[1], v), d2 = detect(p3[1], p3[2], v);
        const out3 = compose(p3, [d1.overlap, d2.overlap], v, 1);
        // Unrelated photos.
        const q1 = t.small('photo.jpg', 400), q2 = t.small('portrait.jpg', 400);
        const nq = prepare([q1, q2], v), nd = detect(nq[0], nq[1], v);
        // Alignment with original sizes: a 200 px tall red block and a 100 px tall blue block.
        const blk = (w, hh, col) => { const c = PW.createCanvas(w, hh), x = PW.ctx2d(c); x.fillStyle = col; x.fillRect(0, 0, w, hh); return PW.makeSource(c, col + '.png'); };
        const R = blk(100, 200, '#ff0000'), Bl = blk(100, 100, '#0000ff');
        const at = (c, x, y) => Array.from(PW.ctx2d(c).getImageData(x, y, 1, 1).data);
        const al = (align) => { const oo = o({ match: 'off', align, bg: '#00ff00' }); return compose(prepare([R, Bl], oo), [0], oo, 1); };
        const top = al('top'), bot = al('bottom'), mid = al('center');
        // Height matching scales the second image.
        const mh = prepare([R, Bl], o({ match: 'first' }));
        // Manual overlap, spacing and padding.
        const man = compose(p, [100], o({ spacing: 20, padding: 10 }), 1);
        const png = await t.blobBytes(await PW.encode(out, 'png'));
        // The same halves saved as JPEG (noisy pixels) still line up.
        const jpg = async (src) => PW.readImage(new t.window.File([await PW.encode(src.canvas, 'jpeg', { quality: 0.7 })], src.name.replace('.png', '.jpg'), { type: 'image/jpeg' }));
        const jA = await jpg(A), jB = await jpg(B), jp = prepare([jA, jB], v), jd = detect(jp[0], jp[1], v);
        return [
          { name: 'overlap of 240 columns found (' + d.overlap + ')', ok: Math.abs(d.overlap - 240) <= 2, info: 'score ' + d.score.toFixed(2) },
          { name: 'two overlapping halves rebuild the original width and pixels', ok: out.width === full.width && out.height === full.height && t.diff(out, full.canvas) < 0.01, info: out.width + 'x' + out.height },
          { name: 'three pieces rebuild the original', ok: Math.abs(d1.overlap - 120) <= 2 && Math.abs(d2.overlap - 160) <= 2 && out3.width === full.width && t.diff(out3, full.canvas) < 0.01, info: d1.overlap + ', ' + d2.overlap + ', width ' + out3.width },
          { name: 'unrelated photos have no overlap', ok: nd.overlap === 0 && !nd.found, info: 'score ' + nd.score.toFixed(1) },
          { name: 'top, centre and bottom alignment', ok: at(top, 150, 10)[2] > 200 && at(top, 150, 150)[1] > 200 && at(bot, 150, 10)[1] > 200 && at(bot, 150, 150)[2] > 200 && at(mid, 150, 30)[1] > 200 && at(mid, 150, 100)[2] > 200 },
          { name: 'height matching scales to the first', ok: mh[1].height === 200 && mh[1].width === 200 },
          { name: 'manual overlap, spacing and padding set the size', ok: man.width === 760 + (full.width - 520) - 100 + 20 + 20 && man.height === full.height + 20, info: man.width + 'x' + man.height },
          { name: 'trim cuts only inner edges', ok: (() => { const tp = prepare([A, B], o({ trimLeft: 30, trimRight: 12 })); return tp[0].width === 760 - 12 && tp[1].width === full.width - 520 - 30; })() },
          { name: 'JPEG-compressed halves still match', ok: Math.abs(jd.overlap - 240) <= 2, info: jd.overlap + ', score ' + jd.score.toFixed(2) },
          { name: 'PNG export bytes', ok: png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47 },
        ];
      })();
    },
  };

  PW.addStyle('screenshot-stitch-horizontal', `
    .hstitch-seams { display: grid; gap: 6px; }
    .hstitch-seam { display: grid; grid-template-columns: auto 1fr 96px auto; gap: 8px; align-items: center; }
    .hstitch-pair { font-size: 12.5px; color: var(--ink-2); }
    .hstitch-seam .tag { justify-self: start; }
    .hstitch-in .input { padding: 6px 8px; font-family: var(--mono); font-size: 13px; }
  `);
  PW.define('screenshot-stitch-horizontal', def);
})(window.PW);
