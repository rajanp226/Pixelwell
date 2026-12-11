/* GIF Maker: turn images into an animated GIF.
 * Frame order (drag, reverse, ping-pong), delay in ms or fps with per-frame overrides, play count,
 * output width with contain / cover / stretch, background colour or transparency,
 * 2 to 256 colours with optional Floyd–Steinberg dithering. The preview plays the real encoded frames. */
(function (PW) {
  'use strict';
  const h = PW.h;

  const DEFAULTS = { width: 480, fit: 'contain', bg: '#ffffff', transparent: false, timing: 'ms', delay: 200, fps: 5,
    loop: 'forever', loops: 3, order: 'normal', colors: 256, dither: true };

  function u8(d) { return new Uint8Array(d.buffer, d.byteOffset, d.length); }
  function outSize(first, o) {
    const W = Math.round(PW.clamp(+o.width || first.width, 16, 2000));
    return { W, H: Math.max(1, Math.round(W * first.height / first.width)) };
  }
  function baseDelay(o) { return o.timing === 'fps' ? 1000 / PW.clamp(+o.fps || 1, 0.1, 50) : +o.delay || 100; }
  /** GIF stores delays in hundredths of a second; below 20 ms most viewers slow it down, so stay at 20 or more. */
  function gifDelay(ms) { return Math.max(20, Math.round(ms / 10) * 10); }
  function sequence(n, order) {
    const f = Array.from({ length: n }, (_, i) => i);
    if (order === 'reverse') return f.reverse();
    if (order === 'pingpong') return n > 2 ? f.concat(f.slice(1, -1).reverse()) : f;
    return f;
  }

  /** Draw one source into the W × H frame. */
  function compose(src, W, H, o) {
    const c = PW.createCanvas(W, H), x = PW.ctx2d(c);
    if (!o.transparent) { x.fillStyle = o.bg || '#ffffff'; x.fillRect(0, 0, W, H); }
    x.imageSmoothingQuality = 'high';
    let cur = src.canvas;
    const sw = src.width, sh = src.height;
    let dw = W, dh = H, dx = 0, dy = 0;
    if (o.fit !== 'stretch') {
      const s = o.fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
      dw = sw * s; dh = sh * s; dx = (W - dw) / 2; dy = (H - dh) / 2;
    }
    // halve big sources first so the reduction stays smooth
    while (cur.width / 2 >= dw && cur.height / 2 >= dh && cur.width > 4) cur = PW.cloneCanvas(cur, Math.round(cur.width / 2), Math.round(cur.height / 2));
    x.drawImage(cur, dx, dy, dw, dh);
    return c;
  }

  /** Map pixels to the palette with Floyd–Steinberg error diffusion (serpentine scan). */
  function dither(d, w, hh, pal, clear) {
    const n = w * hh, idx = new Uint8Array(n), buf = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { buf[i * 3] = d[i * 4]; buf[i * 3 + 1] = d[i * 4 + 1]; buf[i * 3 + 2] = d[i * 4 + 2]; }
    const cache = new Int16Array(32768).fill(-1);
    const nearest = (r, g, b) => {
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let k = cache[key];
      if (k >= 0) return k;
      let best = 1e9;
      for (let j = 0; j < pal.length; j++) {
        const p = pal[j], dr = p[0] - r, dg = p[1] - g, db = p[2] - b, e = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (e < best) { best = e; k = j; }
      }
      cache[key] = k; return k;
    };
    const push = (x, y, er, eg, eb, f) => {
      if (x < 0 || x >= w || y >= hh) return;
      const j = (y * w + x) * 3; buf[j] += er * f; buf[j + 1] += eg * f; buf[j + 2] += eb * f;
    };
    for (let y = 0; y < hh; y++) {
      const rtl = y & 1, dir = rtl ? -1 : 1;
      for (let s = 0; s < w; s++) {
        const x = rtl ? w - 1 - s : s, p = y * w + x;
        if (clear && clear[p]) continue;
        const r = PW.clamp(buf[p * 3], 0, 255), g = PW.clamp(buf[p * 3 + 1], 0, 255), b = PW.clamp(buf[p * 3 + 2], 0, 255);
        const k = nearest(r | 0, g | 0, b | 0), c = pal[k];
        idx[p] = k;
        const er = r - c[0], eg = g - c[1], eb = b - c[2];
        push(x + dir, y, er, eg, eb, 7 / 16); push(x - dir, y + 1, er, eg, eb, 3 / 16);
        push(x, y + 1, er, eg, eb, 5 / 16); push(x + dir, y + 1, er, eg, eb, 1 / 16);
      }
    }
    return idx;
  }

  /** Quantize one frame. Returns { index, palette, transparentIndex }. */
  function quantizeFrame(gifenc, canvas, o) {
    const w = canvas.width, hh = canvas.height, d = u8(PW.getData(canvas).data), n = w * hh;
    const colors = PW.clamp(Math.round(+o.colors || 256), 2, 256);
    let clear = null, nClear = 0;
    if (o.transparent) {
      clear = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 128) { clear[i] = 1; nClear++; }
    }
    let src = d;
    if (nClear) {
      src = new Uint8Array(Math.max(1, n - nClear) * 4);
      for (let i = 0, j = 0; i < n; i++) if (!clear[i]) { src[j++] = d[i * 4]; src[j++] = d[i * 4 + 1]; src[j++] = d[i * 4 + 2]; src[j++] = 255; }
    }
    const want = nClear ? Math.max(1, colors - 1) : colors;
    let pal = nClear === n ? [[0, 0, 0]] : gifenc.quantize(src, Math.max(2, want));
    if (pal.length > want) pal = pal.slice(0, want);
    const index = o.dither ? dither(d, w, hh, pal, nClear ? clear : null) : gifenc.applyPalette(d, pal);
    let transparentIndex = -1;
    if (nClear) {
      transparentIndex = pal.length; pal = pal.concat([[0, 0, 0]]);
      for (let i = 0; i < n; i++) if (clear[i]) index[i] = transparentIndex;
    }
    return { index, palette: pal, transparentIndex };
  }

  function indexToCanvas(q, w, hh) {
    const img = PW.newImageData(w, hh), a = img.data;
    for (let i = 0; i < q.index.length; i++) {
      const k = q.index[i];
      if (k === q.transparentIndex) continue;
      const c = q.palette[k]; a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = 255;
    }
    return PW.putData(img);
  }

  /** Build the GIF. overrides: Map(source -> ms). Returns { blob, frames: [canvas], delays: [ms], W, H }. */
  async function makeGif(sources, o, overrides, onProgress, isStale) {
    const gifenc = await PW.lib('gifenc');
    const { W, H } = outSize(sources[0], o);
    const seq = sequence(sources.length, o.order);
    const composed = new Map(), quant = new Map();
    const enc = gifenc.GIFEncoder();
    const frames = [], delays = [];
    const repeat = o.loop === 'forever' ? 0 : Math.max(1, Math.round(+o.loops || 1)) === 1 ? -1 : Math.round(+o.loops) - 1;
    for (let f = 0; f < seq.length; f++) {
      if (isStale && isStale()) return null;
      const i = seq[f], src = sources[i];
      if (!quant.has(i)) {
        if (!composed.has(i)) composed.set(i, compose(src, W, H, o));
        quant.set(i, quantizeFrame(gifenc, composed.get(i), o));
      }
      const q = quant.get(i);
      const ms = gifDelay(overrides && overrides.has(src) ? overrides.get(src) : baseDelay(o));
      enc.writeFrame(q.index, W, H, { palette: q.palette, delay: ms, repeat, transparent: q.transparentIndex >= 0, transparentIndex: Math.max(0, q.transparentIndex), dispose: o.transparent ? 2 : -1 });
      if (!q.canvas) q.canvas = indexToCanvas(q, W, H);
      frames.push(q.canvas); delays.push(ms);
      if (onProgress) { onProgress((f + 1) / seq.length); await PW.nextFrame(); }
    }
    enc.finish();
    return { blob: new Blob([enc.bytes()], { type: 'image/gif' }), frames, delays, W, H, repeat };
  }

  PW.addStyle('gif-maker', `
    .gm-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .gm-bar .gm-count { font-family: var(--mono); font-size: 12.5px; color: var(--muted); }
    .gm-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .gm-frame { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; }
    .gm-frame .field { min-width: 0; }
    .stage.gm-pixel .stage-canvas { image-rendering: pixelated; }
  `);

  PW.define('gif-maker', {
    mount(root) {
      const o = Object.assign({}, DEFAULTS, PW.store.get('opts:gif-maker', {}));
      const overrides = new Map();
      let sel = 0, panel, strip, stats, progress, dlBtn, playBtn, countEl, view, frameEl, token = 0, result = null;
      let playing = true, timer = null, fi = 0, frames = [], delays = [];
      const save = PW.debounce(() => PW.store.set('opts:gif-maker', o), 300);

      const sh = PW.shell(root, {
        multiple: true, accept: 'image/*', title: 'Drop the frames for your GIF', icon: 'film',
        hint: 'Add two or more images. Drag them into order. GIFs added here count as one frame each.',
        onReady(sh) {
          strip = PW.ui.fileStrip({
            reorder: true, accept: 'image/*',
            onAdd: (f) => sh.load(f),
            onSelect: (i) => { sel = i; strip.render(sh.items, sel); panel.refresh(); },
            onRemove: (i) => { overrides.delete(sh.items[i]); sh.items.splice(i, 1); if (!sh.items.length) { sh.ws.reset.click(); return; } sel = Math.min(sel, sh.items.length - 1); changed(); },
            onReorder: (a, b) => { const [m] = sh.items.splice(a, 1); sh.items.splice(b, 0, m); sel = b; changed(); },
          });
          playBtn = h('button', { type: 'button', class: 'btn btn-soft btn-sm' }, PW.icon('pause', 15), h('span', null, 'Pause'));
          playBtn.addEventListener('click', () => { playing = !playing; paintPlay(); if (playing) tick(); else clearTimeout(timer); });
          countEl = h('span', { class: 'gm-count' });
          sh.main.insertBefore(strip, sh.stage);
          sh.main.insertBefore(h('div', { class: 'gm-bar' }, playBtn, countEl), sh.stage.nextSibling);

          // per-frame delay for the selected frame
          frameEl = h('div');
          const frameCtl = () => {
            PW.clear(frameEl);
            const src = sh.items[sel]; if (!src) return frameEl;
            const inp = h('input', { type: 'number', class: 'input', min: 20, step: 10, placeholder: String(gifDelay(baseDelay(o))), value: overrides.has(src) ? overrides.get(src) : '' });
            inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (v > 0) overrides.set(src, v); else overrides.delete(src); changed(); });
            const clr = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', title: 'Use the main delay for this frame' }, 'Default');
            clr.addEventListener('click', () => { overrides.delete(src); changed(); });
            frameEl.appendChild(h('div', { class: 'gm-frame' },
              h('div', { class: 'field' }, h('label', { class: 'field-label' }, h('span', null, 'Delay for frame ' + (sel + 1))), h('div', { class: 'input-unit' }, inp, h('span', null, 'ms'))), clr));
            return frameEl;
          };
          panel = PW.ui.panel([
            { type: 'section', label: 'Timing' },
            { type: 'seg', key: 'timing', label: 'Speed set by', options: [['ms', 'Delay'], ['fps', 'Frames per second']] },
            { type: 'slider', key: 'delay', label: 'Delay between frames', min: 20, max: 2000, step: 10, unit: ' ms', reset: 200, when: (s) => s.timing === 'ms' },
            { type: 'slider', key: 'fps', label: 'Frames per second', min: 1, max: 50, unit: ' fps', reset: 5, when: (s) => s.timing === 'fps' },
            { type: 'custom', render: frameCtl, sync: () => frameCtl() },
            { type: 'button', label: 'Clear all frame delays', icon: 'undo-2', when: () => overrides.size > 0, onClick: (s, emit) => { overrides.clear(); emit('delay'); } },
            { type: 'seg', key: 'order', label: 'Order', options: [['normal', 'Forward'], ['reverse', 'Reverse'], ['pingpong', 'Ping-pong']] },
            { type: 'seg', key: 'loop', label: 'Repeat', options: [['forever', 'Forever'], ['count', 'Set number']] },
            { type: 'number', key: 'loops', label: 'Play this many times', min: 1, max: 1000, when: (s) => s.loop === 'count' },
            { type: 'section', label: 'Size' },
            { type: 'number', key: 'width', label: 'Width', min: 16, max: 2000, unit: 'px', hint: 'The height follows the first frame.' },
            { type: 'seg', key: 'fit', label: 'Fit frames', options: [['contain', 'Contain'], ['cover', 'Cover'], ['stretch', 'Stretch']] },
            { type: 'toggle', key: 'transparent', label: 'Transparent background', hint: 'GIF transparency is on or off per pixel, so soft edges get hard.' },
            { type: 'color', key: 'bg', label: 'Background colour', when: (s) => !s.transparent, swatches: ['#ffffff', '#000000', '#f6f2eb', '#1f1c18', '#e0552e'] },
            { type: 'section', label: 'Colours' },
            { type: 'slider', key: 'colors', label: 'Colours per frame', min: 2, max: 256, reset: 256 },
            { type: 'toggle', key: 'dither', label: 'Dithering', hint: 'Smooths gradients with fine dots. Off gives flat colour and often smaller files.' },
          ], o, () => { save(); changed(); });
          sh.panelBody.appendChild(panel);

          stats = h('div', { class: 'gm-stats' });
          progress = PW.ui.progress();
          dlBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block btn-download' }, PW.icon('download', 18), h('span', null, 'Download GIF'));
          dlBtn.addEventListener('click', download);
          sh.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Export')), stats, dlBtn, progress));
        },
        onLoad(items, sh) {
          if (sh.items.length === items.length) { sel = 0; o.width = Math.min(+o.width || 480, sh.items[0].width, 2000); panel.refresh(); }
          changed();
        },
        onReset() { overrides.clear(); clearTimeout(timer); result = null; frames = []; view = null; token++; },
      });

      function paintPlay() {
        PW.clear(playBtn).append(PW.icon(playing ? 'pause' : 'play', 15), h('span', null, playing ? 'Pause' : 'Play'));
      }

      function setFrames(f, d) {
        frames = f; delays = d; fi = 0;
        const first = frames[0]; if (!first) return;
        if (!view || view.width !== first.width || view.height !== first.height) { view = PW.createCanvas(first.width, first.height); sh.stage.show(view); }
        clearTimeout(timer); draw(); if (playing) timer = setTimeout(tick, delays[0]);
      }
      function draw() {
        if (!view || !frames.length) return;
        const x = PW.ctx2d(view); x.clearRect(0, 0, view.width, view.height); x.drawImage(frames[fi % frames.length], 0, 0);
        countEl.textContent = 'Frame ' + ((fi % frames.length) + 1) + ' of ' + frames.length + ' · ' + delays[fi % frames.length] + ' ms';
      }
      function tick() {
        if (!document.body.contains(root) || !frames.length) return;
        fi = (fi + 1) % frames.length; draw();
        timer = setTimeout(tick, delays[fi]);
      }

      function changed() {
        if (!sh.items.length || !strip) return;
        strip.render(sh.items, sel);
        panel.refresh();
        result = null;
        // show the frames straight away while the real GIF is being made
        const { W, H } = outSize(sh.items[0], o);
        const k = Math.min(1, 640 / W);
        const seq = sequence(sh.items.length, o.order);
        const quick = sh.items.map((s) => compose(s, Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), o));
        setFrames(seq.map((i) => quick[i]), seq.map((i) => gifDelay(overrides.has(sh.items[i]) ? overrides.get(sh.items[i]) : baseDelay(o))));
        sh.stage.caption(W + ' × ' + H + ' · ' + seq.length + ' frames · making the GIF…');
        encodeSoon();
      }
      const encodeSoon = PW.debounce(() => encode(), 350);

      async function encode() {
        if (!sh.items.length) return null;
        const my = ++token;
        sh.stage.busy(true);
        try {
          const r = await makeGif(sh.items, o, overrides, (p) => { if (my === token) progress.set(p, 'Making the GIF ' + Math.round(p * 100) + '%'); }, () => my !== token);
          if (!r || my !== token) return null;
          result = r;
          progress.set(1, 'Ready'); progress.done();
          setFrames(r.frames, r.delays);
          const total = r.delays.reduce((a, b) => a + b, 0);
          sh.stage.caption(r.W + ' × ' + r.H + ' · ' + r.frames.length + ' frames · ' + (total / 1000).toFixed(2) + ' s per loop · ' + (o.loop === 'forever' ? 'repeats forever' : 'plays ' + o.loops + (o.loops == 1 ? ' time' : ' times')));
          PW.clear(stats).append(
            h('div', { class: 'stat' }, h('span', null, 'File size'), h('b', { class: 'mono' }, PW.formatBytes(r.blob.size))),
            h('div', { class: 'stat' }, h('span', null, 'Frames'), h('b', { class: 'mono' }, r.frames.length)),
            h('div', { class: 'stat' }, h('span', null, 'Length'), h('b', { class: 'mono' }, (total / 1000).toFixed(2) + ' s')));
          return r;
        } catch (e) { PW.toast(e.message || String(e), 'error'); return null; }
        finally { if (my === token) sh.stage.busy(false); }
      }

      async function download() {
        dlBtn.disabled = true;
        const r = result || await encode();
        if (r) PW.download(r.blob, (sh.items[0] ? sh.items[0].base : 'animation') + '-animated.gif');
        dlBtn.disabled = false;
      }

      return { load: sh.load, opts: o, shell: sh, overrides, encode, download };
    },

    makeGif, sequence, quantizeFrame,

    async selfTest(t) {
      const PW = t.PW, gifuct = await PW.lib('gifuct'), gifenc = await PW.lib('gifenc');
      const a = t.small('photo.jpg', 200), b = t.small('portrait.jpg', 200), c = t.small('photo2.jpg', 200);
      const o = (x) => Object.assign({}, DEFAULTS, x);
      const decode = async (blob) => {
        const buf = new Uint8Array(await blob.arrayBuffer());
        const parsed = gifuct.parseGIF(buf);
        const imgs = parsed.frames.filter((f) => f.image);
        let loop = null;
        for (let i = 0; i < buf.length - 16; i++) if (buf[i] === 0x4e && String.fromCharCode(...buf.slice(i, i + 11)) === 'NETSCAPE2.0') { loop = buf[i + 13] | (buf[i + 14] << 8); break; }
        return { parsed, frames: gifuct.decompressFrames(parsed, true), delays: imgs.map((f) => f.gce.delay * 10), loop };
      };
      const ov = new Map([[b, 500]]);
      const r1 = await makeGif([a, b, c], o({ width: 120, delay: 150, order: 'pingpong', loop: 'count', loops: 3 }), ov);
      const d1 = await decode(r1.blob);
      const r2 = await makeGif([a, b], o({ width: 80, colors: 2, dither: false, timing: 'fps', fps: 10 }), null);
      const d2 = await decode(r2.blob);
      const perFrame = d2.frames.map((f) => { const u = new Set(); f.pixels.forEach((p) => u.add(f.colorTable[p].join(','))); return u.size; });
      const used = { size: Math.max(...perFrame) };
      const logo = t.small('logo.png', 120);
      const r3 = await makeGif([logo, a], o({ width: 100, transparent: true, fit: 'contain' }), null);
      const d3 = await decode(r3.blob);
      const qa = quantizeFrame(gifenc, PW.cloneCanvas(a.canvas, 60, 40), o({ colors: 8, dither: true }));
      const qb = quantizeFrame(gifenc, PW.cloneCanvas(a.canvas, 60, 40), o({ colors: 8, dither: false }));
      let differ = 0; for (let i = 0; i < qa.index.length; i++) if (qa.palette[qa.index[i]].join() !== qb.palette[qb.index[i]].join()) differ++;
      // UI: load three files, encode, download
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const api = this.mount(host);
      await api.load([t.files['icon-1.png'], t.files['icon-2.png'], t.files['icon-3.png']]);
      api.opts.order = 'reverse';
      const n0 = t.downloads.length;
      await api.encode(); await api.download();
      const dl = t.downloads[n0];
      const d4 = dl ? await decode(dl.blob) : null;
      host.remove();
      return [
        { name: 'ping-pong of 3 images gives 4 frames', ok: d1.frames.length === 4 && r1.W === 120, info: d1.frames.length + ' frames' },
        { name: 'delays and a per-frame override are stored', ok: d1.delays.join(',') === '150,500,150,500', info: d1.delays.join(',') },
        { name: 'play 3 times writes a loop count of 2', ok: d1.loop === 2, info: String(d1.loop) },
        { name: '10 fps is 100 ms and 2 colours stay 2 colours', ok: d2.delays.every((x) => x === 100) && used.size <= 2 && d2.loop === 0, info: perFrame.join(',') + ' colours per frame' },
        { name: 'transparent background keeps clear pixels', ok: d3.frames[0].transparentIndex != null && d3.frames[0].disposalType === 2 && d3.frames[0].patch[3] === 0 },
        { name: 'dithering changes how pixels are mapped', ok: differ > 50, info: differ + ' pixels differ' },
        { name: 'download gives a 3 frame GIF', ok: !!d4 && d4.frames.length === 3 && /\.gif$/.test(dl.name), info: dl && dl.name },
      ];
    },
  });
})(window.PW);
