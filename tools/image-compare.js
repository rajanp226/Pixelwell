/* Image Compare: put two images (A and B) side by side in several ways.
 * Slider (vertical or horizontal divider), side by side, onion skin, difference (highlight or
 * amplified, with a threshold) and blink. Fit B to A or keep original sizes. Statistics of how
 * many pixels differ, plus export of the difference or side-by-side image. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let UID = 0;
  const uidOf = (s) => (s ? s.__uid || (s.__uid = ++UID) : 0);

  /* ---------- pixel work ---------- */
  /** Both images on one canvas size. scale < 1 gives smaller copies for the preview. */
  function align(A, B, o, scale) {
    scale = scale || 1;
    let W, H, ax = 0, ay = 0, bx = 0, by = 0, aw = A.width, ah = A.height, bw = B.width, bh = B.height;
    if (o.sizeMode === 'fit') { W = A.width; H = A.height; bw = W; bh = H; }
    else {
      W = Math.max(A.width, B.width); H = Math.max(A.height, B.height);
      if (o.anchor === 'center') { ax = (W - A.width) / 2; ay = (H - A.height) / 2; bx = (W - B.width) / 2; by = (H - B.height) / 2; }
    }
    const sw = Math.max(1, Math.round(W * scale)), shh = Math.max(1, Math.round(H * scale)), k = sw / W;
    const a = PW.createCanvas(sw, shh), b = PW.createCanvas(sw, shh);
    const xa = PW.ctx2d(a), xb = PW.ctx2d(b);
    xa.imageSmoothingQuality = xb.imageSmoothingQuality = 'high';
    xa.drawImage(A.canvas, Math.round(ax * k), Math.round(ay * k), Math.round(aw * k), Math.round(ah * k));
    xb.drawImage(B.canvas, Math.round(bx * k), Math.round(by * k), Math.round(bw * k), Math.round(bh * k));
    return { a, b, W, H };
  }

  /** Largest channel difference per pixel (0..255); missing pixels (alpha 0 on one side only) count as 255. */
  function diffMap(a, b) {
    const da = PW.getData(a).data, db = PW.getData(b).data, n = a.width * a.height, out = new Uint8Array(n), mean = new Float64Array(1);
    let sum = 0;
    for (let p = 0, i = 0; p < n; p++, i += 4) {
      const aa = da[i + 3], ba = db[i + 3];
      let m;
      if ((aa === 0) !== (ba === 0)) { m = 255; sum += 255 * 3; }
      else {
        const r = Math.abs(da[i] * aa - db[i] * ba) / 255, g = Math.abs(da[i + 1] * aa - db[i + 1] * ba) / 255, bl = Math.abs(da[i + 2] * aa - db[i + 2] * ba) / 255;
        const al = Math.abs(aa - ba);
        m = Math.max(r, g, bl, al); sum += r + g + bl;
      }
      out[p] = Math.round(m);
    }
    mean[0] = sum / (n * 3);
    return { map: out, meanAbs: mean[0], da, db };
  }

  /** { changed: 0..100 %, mean: 0..100 %, max: 0..255, pixels } */
  function stats(a, b, threshold) {
    const d = diffMap(a, b), t = Math.max(0, +threshold || 0);
    let changed = 0, max = 0;
    for (let i = 0; i < d.map.length; i++) { const v = d.map[i]; if (v > t) changed++; if (v > max) max = v; }
    return { changed: (changed / d.map.length) * 100, changedPx: changed, mean: (d.meanAbs / 255) * 100, max, pixels: d.map.length };
  }

  function diffImage(a, b, o) {
    const d = diffMap(a, b), W = a.width, H = a.height, out = PW.newImageData(W, H), od = out.data, t = Math.max(0, +o.threshold || 0);
    if (o.diffStyle === 'amplified') {
      const k = Math.max(1, +o.amplify || 1);
      for (let p = 0, i = 0; p < d.map.length; p++, i += 4) {
        if (d.map[p] <= t) { od[i] = od[i + 1] = od[i + 2] = 0; }
        else for (let c = 0; c < 3; c++) od[i + c] = Math.min(255, Math.abs(d.da[i + c] - d.db[i + c]) * k + (d.da[i + 3] !== d.db[i + 3] ? 255 : 0));
        od[i + 3] = 255;
      }
    } else {
      const col = PW.hexToRgb(o.highlight);
      for (let p = 0, i = 0; p < d.map.length; p++, i += 4) {
        if (d.map[p] > t) { od[i] = col.r; od[i + 1] = col.g; od[i + 2] = col.b; }
        else { // faint grey copy of A for context
          const l = PW.luma(d.da[i], d.da[i + 1], d.da[i + 2]) * (d.da[i + 3] / 255) + 255 * (1 - d.da[i + 3] / 255);
          const v = 255 - (255 - l) * 0.28; od[i] = od[i + 1] = od[i + 2] = v;
        }
        od[i + 3] = 255;
      }
    }
    return PW.putData(out);
  }

  function onionImage(a, b, o) {
    const c = PW.createCanvas(a.width, a.height), x = PW.ctx2d(c);
    x.drawImage(a, 0, 0); x.globalAlpha = PW.clamp((+o.opacity || 0) / 100, 0, 1); x.drawImage(b, 0, 0); x.globalAlpha = 1;
    return c;
  }

  function sideImage(a, b, o, unit) {
    unit = unit || 1;
    const gap = Math.round((+o.gap || 0) * unit), lab = o.labels ? Math.round(Math.max(14, a.height * 0.045)) : 0;
    const top = lab ? Math.round(lab * 1.8) : 0;
    const c = PW.createCanvas(a.width + b.width + gap, Math.max(a.height, b.height) + top), x = PW.ctx2d(c);
    if (o.sideBg !== 'transparent') { x.fillStyle = o.sideBg; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(a, 0, top); x.drawImage(b, a.width + gap, top);
    if (lab) {
      x.font = '650 ' + lab + 'px "Instrument Sans", system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center';
      x.fillStyle = PW.luma(...Object.values(PW.hexToRgb(o.sideBg === 'transparent' ? '#ffffff' : o.sideBg)).slice(0, 3)) > 140 ? '#1f1c18' : '#ffffff';
      x.fillText(o.labelA || 'A', a.width / 2, top / 2); x.fillText(o.labelB || 'B', a.width + gap + b.width / 2, top / 2);
    }
    return c;
  }

  const DEFAULTS = { mode: 'slider', orient: 'vertical', split: 50, opacity: 50, diffStyle: 'highlight', highlight: '#ff2d55', amplify: 6, threshold: 8,
    blinkMs: 600, sizeMode: 'fit', anchor: 'tl', labels: true, labelA: 'Before', labelB: 'After', gap: 16, sideBg: '#ffffff', exportWhat: 'diff' };

  const def = {
    defaults: DEFAULTS,
    testFiles: ['photo.jpg', 'photo2.jpg'],
    align, stats, diffImage, onionImage, sideImage,
    mount(root) {
      const opts = Object.assign({}, DEFAULTS);
      const saved = PW.store.get('opts:image-compare', {});
      for (const k in saved) if (k in DEFAULTS && typeof saved[k] === typeof DEFAULTS[k]) opts[k] = saved[k];
      const ex = Object.assign({ format: 'png', quality: 90 }, PW.store.get('export:image-compare', {}));
      const save = PW.debounce(() => { const o = {}; for (const k in DEFAULTS) o[k] = opts[k]; PW.store.set('opts:image-compare', o); PW.store.set('export:image-compare', { format: ex.format, quality: ex.quality }); }, 400);
      let panel, bar, slots, statBox, layer, blinkTimer = null, prev = null, prevKey = '', statKey = '', lastStats = null;
      const api = { opts, ex };
      const A = () => sh.items[0], B = () => sh.items[1];

      function slot(i) {
        const s = sh.items[i], label = i === 0 ? 'A' : 'B';
        const change = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon(s ? 'replace' : 'image-plus', 14), s ? 'Change' : 'Choose image ' + label);
        change.addEventListener('click', async () => {
          const f = await PW.ui.pickFiles({ accept: 'image/*' }); if (!f.length) return;
          try { const src = await PW.readImage(f[0]); sh.items[i] = src; if (i === 1 && !sh.items[0]) sh.items[0] = src; changed(); }
          catch (e) { PW.toast(e.message, 'error'); }
        });
        let thumb = h('span', { class: 'cmp-empty' }, PW.icon('image', 20));
        if (s) { const f = PW.fit(s.width, s.height, 56, 56); thumb = PW.cloneCanvas(s.canvas, f.width, f.height); }
        return h('div', { class: 'cmp-slot' }, h('span', { class: 'cmp-badge mono' }, label), h('span', { class: 'cmp-thumb' }, thumb),
          h('span', { class: 'cmp-meta' }, h('b', null, s ? s.name : 'No image yet'), h('small', { class: 'mono' }, s ? s.width + ' × ' + s.height : 'Add the second image')), change);
      }
      function paintSlots() {
        PW.clear(slots);
        const swap = h('button', { type: 'button', class: 'icon-btn icon-btn-lg', title: 'Swap A and B', disabled: !(A() && B()) }, PW.icon('arrow-left-right', 18));
        swap.addEventListener('click', () => { const [a, b] = sh.items; sh.items[0] = b; sh.items[1] = a; changed(); });
        slots.append(slot(0), swap, slot(1));
      }
      function changed() { prevKey = ''; statKey = ''; paintSlots(); render(); }

      function preview() {
        const key = [uidOf(A()), uidOf(B()), opts.sizeMode, opts.anchor].join('|');
        if (key !== prevKey || !prev) {
          const al = align(A(), B(), opts, 1);
          const s = Math.min(1, 1400 / Math.max(al.W, al.H));
          prev = s < 1 ? align(A(), B(), opts, s) : al;
          prev.scale = s; prevKey = key;
        }
        return prev;
      }
      function full() { return align(A(), B(), opts, 1); }

      function stopBlink() { if (blinkTimer) { clearInterval(blinkTimer); blinkTimer = null; } }
      function paintStats() {
        PW.clear(statBox);
        if (!lastStats) return;
        const s = lastStats, same = s.max === 0;
        statBox.appendChild(h('table', { class: 'kv' },
          h('tr', null, h('th', null, 'Pixels that differ'), h('td', null, s.changed.toFixed(s.changed < 1 && s.changed > 0 ? 3 : 2) + '%  (' + s.changedPx.toLocaleString() + ')')),
          h('tr', null, h('th', null, 'Mean difference'), h('td', null, s.mean.toFixed(3) + '%')),
          h('tr', null, h('th', null, 'Largest difference'), h('td', null, s.max + ' of 255')),
          h('tr', null, h('th', null, 'Compared at'), h('td', null, s.W + ' × ' + s.H))));
        statBox.appendChild(h('p', { class: 'panel-note ' + (same ? 'good' : s.changed < 1 ? '' : 'warn') }, same ? 'The images are identical.' : 'Pixels count as different when a channel changes by more than ' + opts.threshold + '.'));
      }

      const render = PW.rafThrottle(() => {
        if (!sh.stage || !A()) return;
        stopBlink(); PW.clear(layer); layer.className = 'cmp-layer';
        layer.onpointerdown = layer.onpointermove = layer.onpointerup = null;
        if (!B()) {
          sh.stage.show(A().canvas);
          sh.stage.caption('Add image B to compare.');
          lastStats = null; paintStats();
          return;
        }
        const p = preview(), o = opts;
        // statistics at full size (cached until the pair, size mode or threshold changes)
        const sk = prevKey + '|' + o.threshold;
        if (sk !== statKey) {
          const f = p.scale === 1 ? p : full();
          lastStats = Object.assign(stats(f.a, f.b, o.threshold), { W: f.W, H: f.H }); statKey = sk; paintStats();
        }
        const tag = (t, cls) => h('span', { class: 'cmp-tag ' + cls }, t);
        if (o.mode === 'slider') {
          sh.stage.show(p.a);
          const vert = o.orient === 'vertical';
          const bc = PW.cloneCanvas(p.b); bc.className = 'cmp-fill';
          const clip = h('div', { class: 'cmp-clip' }, bc);
          const handle = h('div', { class: 'cmp-handle ' + (vert ? 'v' : 'hz') }, h('span', { class: 'cmp-knob' }, PW.icon(vert ? 'chevrons-left-right' : 'chevrons-up-down', 16)));
          const apply = () => {
            const s = PW.clamp(opts.split, 0, 100);
            clip.style.clipPath = vert ? 'inset(0 0 0 ' + s + '%)' : 'inset(' + s + '% 0 0 0)';
            if (vert) handle.style.left = s + '%'; else handle.style.top = s + '%';
          };
          apply();
          layer.classList.add('drag', vert ? 'v' : 'hz');
          layer.append(clip, handle, tag(o.labelA || 'A', vert ? 'tl' : 'tl'), tag(o.labelB || 'B', vert ? 'tr' : 'bl'));
          const move = (e) => { const r = layer.getBoundingClientRect(); opts.split = Math.round(PW.clamp(vert ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height, 0, 1) * 1000) / 10; apply(); panel.refresh(); };
          layer.onpointerdown = (e) => { e.preventDefault(); layer.setPointerCapture(e.pointerId); move(e); layer.onpointermove = move; };
          layer.onpointerup = () => { layer.onpointermove = null; save(); };
          sh.stage.caption('Drag on the image to move the divider. ' + (o.labelA || 'A') + ' is ' + (vert ? 'left' : 'top') + ', ' + (o.labelB || 'B') + ' is ' + (vert ? 'right' : 'bottom') + '.');
        } else if (o.mode === 'side') {
          sh.stage.show(sideImage(p.a, p.b, o, p.scale));
          sh.stage.caption('Side by side · each ' + p.W + ' × ' + p.H);
        } else if (o.mode === 'onion') {
          sh.stage.show(onionImage(p.a, p.b, o));
          sh.stage.caption('Onion skin · ' + (o.labelB || 'B') + ' at ' + o.opacity + '% over ' + (o.labelA || 'A'));
        } else if (o.mode === 'diff') {
          sh.stage.show(diffImage(p.a, p.b, o));
          sh.stage.caption(o.diffStyle === 'amplified' ? 'Difference × ' + o.amplify + ' · black means no change' : 'Changed pixels are highlighted over a faint copy of ' + (o.labelA || 'A'));
        } else {
          sh.stage.show(p.a);
          const bc = PW.cloneCanvas(p.b); bc.className = 'cmp-fill';
          const which = tag(o.labelA || 'A', 'tl');
          layer.append(bc, which);
          let on = false;
          const flip = () => { if (!document.body.contains(layer)) { stopBlink(); return; } on = !on; bc.style.visibility = on ? 'visible' : 'hidden'; which.textContent = on ? (o.labelB || 'B') : (o.labelA || 'A'); };
          bc.style.visibility = 'hidden';
          blinkTimer = setInterval(flip, Math.max(80, +o.blinkMs || 600));
          sh.stage.caption('Blinking every ' + o.blinkMs + ' ms');
        }
        bar.estimate();
      });

      function exportCanvas() {
        if (!A() || !B()) throw new Error('Add both images first.');
        const f = full();
        if (opts.exportWhat === 'side') return sideImage(f.a, f.b, opts, 1);
        if (opts.exportWhat === 'onion') return onionImage(f.a, f.b, opts);
        return diffImage(f.a, f.b, opts);
      }

      const sh = PW.shell(root, {
        multiple: true, title: 'Drop two images to compare', icon: 'git-compare',
        hint: 'The first one is A, the second is B. You can swap them later.',
        onReady(s) {
          slots = h('div', { class: 'cmp-slots' });
          s.main.insertBefore(slots, s.stage);
          layer = h('div', { class: 'cmp-layer' });
          s.stage.overlay.appendChild(layer);
          statBox = h('div', { class: 'cmp-stats' });
          panel = PW.ui.panel([
            { type: 'seg', key: 'mode', label: 'View', options: [['slider', 'Slider'], ['side', 'Side by side'], ['onion', 'Onion'], ['diff', 'Difference'], ['blink', 'Blink']] },
            { type: 'seg', key: 'orient', label: 'Divider', when: (st) => st.mode === 'slider', options: [['vertical', 'Vertical', 'chevrons-left-right'], ['horizontal', 'Horizontal', 'chevrons-up-down']] },
            { type: 'slider', key: 'split', label: 'Divider position', min: 0, max: 100, step: 0.1, unit: '%', reset: 50, when: (st) => st.mode === 'slider' },
            { type: 'slider', key: 'opacity', label: 'Opacity of B', min: 0, max: 100, unit: '%', reset: 50, when: (st) => st.mode === 'onion' || st.exportWhat === 'onion' },
            { type: 'seg', key: 'diffStyle', label: 'Difference style', when: (st) => st.mode === 'diff' || st.exportWhat === 'diff', options: [['highlight', 'Highlight'], ['amplified', 'Amplified']] },
            { type: 'color', key: 'highlight', label: 'Highlight colour', when: (st) => (st.mode === 'diff' || st.exportWhat === 'diff') && st.diffStyle === 'highlight', swatches: ['#ff2d55', '#ff00ff', '#00c853', '#2962ff', '#ffab00'] },
            { type: 'slider', key: 'amplify', label: 'Amplify', min: 1, max: 30, unit: '×', reset: 6, when: (st) => (st.mode === 'diff' || st.exportWhat === 'diff') && st.diffStyle === 'amplified' },
            { type: 'slider', key: 'threshold', label: 'Threshold', min: 0, max: 128, reset: 8, hint: 'Ignore changes up to this much per channel (0 to 255). Also used for the statistics.' },
            { type: 'slider', key: 'blinkMs', label: 'Blink speed', min: 100, max: 2000, step: 50, unit: ' ms', reset: 600, when: (st) => st.mode === 'blink' },
            { type: 'section', label: 'Statistics' },
            { type: 'custom', render: () => statBox },
            { type: 'section', label: 'When sizes differ' },
            { type: 'seg', key: 'sizeMode', label: 'Size', options: [['fit', 'Fit B to A'], ['original', 'Original sizes']] },
            { type: 'seg', key: 'anchor', label: 'Line up from', when: (st) => st.sizeMode === 'original', options: [['tl', 'Top left'], ['center', 'Centre']] },
            { type: 'section', label: 'Labels' },
            { type: 'row', items: [
              { type: 'text', key: 'labelA', label: 'Name for A', maxlength: 40 },
              { type: 'text', key: 'labelB', label: 'Name for B', maxlength: 40 },
            ] },
            { type: 'toggle', key: 'labels', label: 'Show names in side by side' },
            { type: 'row', when: (st) => st.mode === 'side' || st.exportWhat === 'side', items: [
              { type: 'slider', key: 'gap', label: 'Gap', min: 0, max: 120, unit: ' px', reset: 16 },
              { type: 'color', key: 'sideBg', label: 'Background' },
            ] },
            { type: 'section', label: 'Export' },
            { type: 'select', key: 'exportWhat', label: 'Save', options: [['diff', 'Difference image'], ['side', 'Side by side image'], ['onion', 'Onion skin blend']] },
          ], opts, (k) => { if (k === 'sizeMode' || k === 'anchor') prevKey = ''; if (k === 'split' && opts.mode === 'slider' && layer.querySelector('.cmp-clip')) { const c = layer.querySelector('.cmp-clip'), hd = layer.querySelector('.cmp-handle'), vert = opts.orient === 'vertical'; c.style.clipPath = vert ? 'inset(0 0 0 ' + opts.split + '%)' : 'inset(' + opts.split + '% 0 0 0)'; if (vert) hd.style.left = opts.split + '%'; else hd.style.top = opts.split + '%'; save(); return; } render(); save(); });
          s.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({ state: ex, formats: ['png', 'jpeg', 'webp'],
            getCanvas: async () => { try { return exportCanvas(); } catch (e) { PW.toast(e.message, 'error'); return null; } },
            filename: () => (A() ? A().base : 'image') + '-' + (opts.exportWhat === 'side' ? 'side-by-side' : opts.exportWhat === 'onion' ? 'onion' : 'difference'), onChange: save });
          s.footer.appendChild(bar);
        },
        async onLoad(items, s) { if (s.items.length > 2) s.items.splice(2); changed(); },
        onReset() { stopBlink(); prev = null; prevKey = ''; },
      });
      api.load = sh.load; api.sh = sh; api.exportCanvas = exportCanvas;
      return api;
    },
    selfTest(t) {
      const a = t.small('photo.jpg', 320), b = t.small('photo2.jpg', 320), p = t.small('portrait.jpg', 320);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      return (async () => {
        const self = align(a, a, o({}));
        const s0 = stats(self.a, self.b, 0);
        const ab = align(a, b, o({}));
        const s1 = stats(ab.a, ab.b, 8);
        const fit = align(a, p, o({ sizeMode: 'fit' }));
        const orig = align(a, p, o({ sizeMode: 'original', anchor: 'center' }));
        const so = stats(orig.a, orig.b, 0);
        const d0 = diffImage(self.a, self.b, o({ diffStyle: 'amplified' }));
        const dStat = t.stats(d0);
        const hl = diffImage(ab.a, ab.b, o({ diffStyle: 'highlight', highlight: '#00ff00', threshold: 8 }));
        const hd = PW.getData(hl).data; let green = 0; for (let i = 0; i < hd.length; i += 4) if (hd[i] === 0 && hd[i + 1] === 255 && hd[i + 2] === 0) green++;
        const side = sideImage(ab.a, ab.b, o({ gap: 10, labels: false }));
        const on = onionImage(ab.a, ab.b, o({ opacity: 100 }));
        // A small edit: change one 10 × 10 block.
        const e = PW.cloneCanvas(a.canvas); const ex = PW.ctx2d(e); ex.fillStyle = '#ff0000'; ex.fillRect(0, 0, 10, 10);
        const es = stats(a.canvas, e, 0);
        return [
          { name: 'an image against itself differs by 0%', ok: s0.changed === 0 && s0.max === 0 && s0.mean === 0 },
          { name: 'two different photos differ', ok: s1.changed > 5 && s1.max > 50, info: s1.changed.toFixed(1) + '%, max ' + s1.max },
          { name: '10 × 10 edit gives exactly 100 changed pixels', ok: es.changedPx === 100, info: String(es.changedPx) },
          { name: 'difference of identical images is black', ok: dStat.mean === 0 },
          { name: 'highlight colour marks the changed pixels', ok: Math.abs(green / (ab.a.width * ab.a.height) * 100 - s1.changed) < 0.01, info: green + ' px' },
          { name: 'fit B to A gives A size; original keeps the larger box', ok: fit.W === a.width && fit.b.height === a.height && orig.W === Math.max(a.width, p.width) && orig.H === Math.max(a.height, p.height) && so.changed > 0 },
          { name: 'side by side width = A + gap + B', ok: side.width === ab.a.width * 2 + 10 && side.height === ab.a.height },
          { name: 'onion at 100% shows B', ok: t.diff(on, ab.b) < 0.002 },
        ];
      })();
    },
  };

  PW.addStyle('image-compare', `
    .cmp-slots { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: center; }
    .cmp-slot { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); min-width: 0; }
    .cmp-slot .btn { margin-left: auto; flex: none; }
    .cmp-badge { flex: none; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; background: var(--ink); color: var(--paper); font-weight: 700; font-size: 13px; }
    .cmp-thumb { flex: none; width: 56px; height: 56px; display: grid; place-items: center; border-radius: 10px; background: var(--paper-2); overflow: hidden; }
    .cmp-empty { color: var(--faint); }
    .cmp-meta { display: grid; min-width: 0; }
    .cmp-meta b { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cmp-meta small { color: var(--muted); font-size: 12px; }
    .cmp-layer { position: absolute; inset: 0; }
    .cmp-layer.drag.v { cursor: ew-resize; } .cmp-layer.drag.hz { cursor: ns-resize; }
    .cmp-layer.drag { touch-action: none; }
    .cmp-fill { position: absolute; inset: 0; width: 100% !important; height: 100% !important; }
    .cmp-clip { position: absolute; inset: 0; pointer-events: none; }
    .cmp-handle { position: absolute; pointer-events: none; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.25); }
    .cmp-handle.v { top: 0; bottom: 0; width: 2px; transform: translateX(-1px); }
    .cmp-handle.hz { left: 0; right: 0; height: 2px; transform: translateY(-1px); }
    .cmp-knob { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: #1f1c18; box-shadow: var(--sh-2); }
    .cmp-tag { position: absolute; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: rgba(31,28,24,.72); color: #fff; pointer-events: none; }
    .cmp-tag.tl { left: 10px; top: 10px; } .cmp-tag.tr { right: 10px; top: 10px; } .cmp-tag.bl { left: 10px; bottom: 10px; }
    @media (max-width: 640px) { .cmp-slots { grid-template-columns: 1fr; } }
  `);
  PW.define('image-compare', def);
})(window.PW);
