/* Webcam Photo: take photos with your camera, right in the browser.
 * Camera picker, start and stop, mirror, resolution, shape, countdown (off, 3, 5, 10 s), flash and
 * an optional shutter sound, live filters (none, mono, sepia, warm, cool, vivid, fade, noir) with
 * strength, burst mode, a photo strip, and saving one photo or all of them as a ZIP. With no camera
 * (or access denied) you can open an image instead and still use the filters.
 * The capture and filter pipeline takes any drawable source (video, canvas or image). */
(function (PW) {
  'use strict';
  const h = PW.h;

  /* ---------------- pipeline (pure, works with any source) ---------------- */
  const FILTERS = [['none', 'None'], ['mono', 'Mono'], ['sepia', 'Sepia'], ['warm', 'Warm'], ['cool', 'Cool'], ['vivid', 'Vivid'], ['fade', 'Fade'], ['noir', 'Noir']];
  const RES = { auto: null, 480: [640, 480], 720: [1280, 720], 1080: [1920, 1080], 2160: [3840, 2160] };
  const ASPECT = { full: 0, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9 };
  const L = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

  /** One filter on one pixel, returns [r, g, b] (unclamped). */
  function filterPixel(id, r, g, b) {
    switch (id) {
      case 'mono': { const l = L(r, g, b); return [l, l, l]; }
      case 'sepia': return [0.393 * r + 0.769 * g + 0.189 * b, 0.349 * r + 0.686 * g + 0.168 * b, 0.272 * r + 0.534 * g + 0.131 * b];
      case 'warm': return [r * 1.1 + 10, g * 1.02 + 3, b * 0.84];
      case 'cool': return [r * 0.86, g * 1.0 + 3, b * 1.1 + 12];
      case 'vivid': { const l = L(r, g, b), s = 1.5, c = 1.12; return [(l + (r - l) * s - 128) * c + 128, (l + (g - l) * s - 128) * c + 128, (l + (b - l) * s - 128) * c + 128]; }
      case 'fade': { const l = L(r, g, b), k = 0.72; return [26 + 0.8 * (l + (r - l) * k), 24 + 0.8 * (l + (g - l) * k), 30 + 0.78 * (l + (b - l) * k)]; }
      case 'noir': { const l = (L(r, g, b) - 128) * 1.45 + 128; return [l, l, l]; }
      default: return [r, g, b];
    }
  }
  /** Apply a filter to ImageData in place. amount 0..100 mixes with the original. */
  function filterData(img, id, amount) {
    if (!id || id === 'none' || amount <= 0) return img;
    const d = img.data, k = Math.min(1, (amount == null ? 100 : amount) / 100);
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], f = filterPixel(id, r, g, b);
      d[i] = r + (f[0] - r) * k; d[i + 1] = g + (f[1] - g) * k; d[i + 2] = b + (f[2] - b) * k;
    }
    return img;
  }
  function sourceSize(src) { return { w: src.videoWidth || src.naturalWidth || src.width || 0, h: src.videoHeight || src.naturalHeight || src.height || 0 }; }

  /**
   * Draw one frame of any source into a canvas with crop, mirror and filter.
   * o = { mirror, filter, intensity, aspect }, max = longest side (0 = full size), target = canvas to reuse.
   */
  function renderFrame(src, o, max, target) {
    const s = sourceSize(src);
    if (!s.w || !s.h) return null;
    let sx = 0, sy = 0, sw = s.w, sh = s.h;
    const a = ASPECT[o.aspect] || 0;
    if (a) { if (sw / sh > a) { sw = Math.round(sh * a); sx = Math.round((s.w - sw) / 2); } else { sh = Math.round(sw / a); sy = Math.round((s.h - sh) / 2); } }
    const k = max && Math.max(sw, sh) > max ? max / Math.max(sw, sh) : 1;
    const w = Math.max(1, Math.round(sw * k)), hh = Math.max(1, Math.round(sh * k));
    const c = target || PW.createCanvas(w, hh);
    if (c.width !== w) c.width = w; if (c.height !== hh) c.height = hh;
    const x = PW.ctx2d(c, true);
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
    if (o.mirror) { x.translate(w, 0); x.scale(-1, 1); }
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, sx, sy, sw, sh, 0, 0, w, hh);
    x.restore();
    if (o.filter && o.filter !== 'none') { const d = x.getImageData(0, 0, w, hh); filterData(d, o.filter, o.intensity); x.putImageData(d, 0, 0); }
    return c;
  }
  /** Take `count` full-size frames `interval` ms apart. onShot(canvas, i) is called after each. */
  async function captureBurst(src, o, count, interval, onShot) {
    const out = [];
    for (let i = 0; i < count; i++) {
      if (i) await PW.sleep(interval);
      const c = renderFrame(src, o, 0);
      if (!c) break;
      out.push(c); if (onShot) onShot(c, i);
    }
    return out;
  }

  function cameraError(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Camera access was blocked. Allow the camera for this page in your browser settings, then press Start camera.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera was found. Plug one in and press Start camera, or open an image instead.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'The camera is busy. Close other apps that use it, then try again.';
    return 'The camera could not start here. ' + ((e && e.message) || '');
  }

  PW.addStyle('webcam-photo', `
    .wc-live { position: relative; border-radius: var(--r-lg); overflow: hidden; background: #171512; min-height: 320px; display: grid; place-items: center; box-shadow: var(--sh-1); }
    .wc-live canvas.wc-view { display: block; max-width: 100%; max-height: 70vh; width: auto; height: auto; }
    .wc-msg { display: grid; gap: 12px; justify-items: center; text-align: center; padding: 32px 22px; color: #f3ede3; max-width: 440px; }
    .wc-msg p { margin: 0; color: #cfc6b8; font-size: 14px; line-height: 1.5; }
    .wc-msg .pw-icon { color: #f3ede3; opacity: .8; }
    .wc-msg .wc-btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
    .wc-count { position: absolute; inset: 0; display: grid; place-items: center; font: 700 min(28vw, 180px)/1 var(--display, system-ui); color: #fff; text-shadow: 0 6px 30px rgba(0,0,0,.55); pointer-events: none; }
    .wc-count span { animation: wc-pop 1s var(--ease) both; }
    @keyframes wc-pop { 0% { transform: scale(1.5); opacity: 0; } 25% { transform: scale(1); opacity: 1; } 100% { opacity: .2; } }
    .wc-flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; }
    .wc-flash.go { animation: wc-flash .45s ease-out; }
    @keyframes wc-flash { 0% { opacity: .95; } 100% { opacity: 0; } }
    .wc-grid { position: absolute; inset: 0; pointer-events: none; background-image: linear-gradient(to right, transparent calc(33.33% - .5px), rgba(255,255,255,.45) 33.33%, transparent calc(33.33% + .5px), transparent calc(66.66% - .5px), rgba(255,255,255,.45) 66.66%, transparent calc(66.66% + .5px)), linear-gradient(to bottom, transparent calc(33.33% - .5px), rgba(255,255,255,.45) 33.33%, transparent calc(33.33% + .5px), transparent calc(66.66% - .5px), rgba(255,255,255,.45) 66.66%, transparent calc(66.66% + .5px)); }
    .wc-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; margin-top: 12px; }
    .wc-shutter { width: 64px; height: 64px; border-radius: 50%; border: 4px solid var(--surface); background: var(--persimmon); box-shadow: 0 0 0 2px var(--persimmon), var(--sh-2); cursor: pointer; display: grid; place-items: center; color: #fff; transition: transform .12s var(--ease); }
    .wc-shutter:hover { transform: scale(1.05); } .wc-shutter:active { transform: scale(.95); } .wc-shutter:disabled { opacity: .45; cursor: default; transform: none; }
    .wc-strip { display: flex; gap: 10px; overflow-x: auto; padding: 4px 2px 8px; }
    .wc-shot { position: relative; flex: none; border-radius: 10px; overflow: hidden; border: 2px solid transparent; cursor: pointer; background: var(--paper-2); }
    .wc-shot.on { border-color: var(--persimmon); }
    .wc-shot canvas { display: block; height: 96px; width: auto; }
    .wc-shot .wc-del { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 50%; border: 0; background: rgba(0,0,0,.6); color: #fff; display: grid; place-items: center; cursor: pointer; padding: 0; }
    .wc-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; } .wc-head h3 { margin: 0; }
    .wc-empty { color: var(--muted); font-size: 13px; margin: 0; }
  `);

  PW.define('webcam-photo', {
    FILTERS, filterData, filterPixel, renderFrame, captureBurst, sourceSize, cameraError,
    mount(root) {
      const state = Object.assign({ device: '', res: '720', mirror: true, aspect: 'full', filter: 'none', intensity: 100, timer: 0, burst: false, burstCount: 4, burstGap: 400, sound: true, grid: false },
        PW.store.get('opts:webcam-photo', {}));
      const ex = { format: 'jpeg', quality: 92 };
      const shots = []; let sel = -1;
      let stream = null, video = null, still = null, devices = [], running = false, busy = false, raf = 0;
      let panel, bar, live, view, msg, countEl, flashEl, gridEl, shutter, startBtn, stopBtn, stripEl, stripCount;
      const save = PW.debounce(() => PW.store.set('opts:webcam-photo', state), 400);
      const source = () => (stream && video && video.videoWidth ? video : still);

      function showMessage(text, icon) {
        PW.clear(msg);
        msg.append(PW.icon(icon || 'camera', 34), h('p', null, text),
          h('div', { class: 'wc-btns' },
            h('button', { type: 'button', class: 'btn btn-primary', onClick: start }, PW.icon('camera', 16), 'Start camera'),
            h('button', { type: 'button', class: 'btn btn-soft', onClick: openImage }, PW.icon('image-plus', 16), 'Open an image instead')));
        msg.hidden = false; view.hidden = true; syncButtons();
      }
      function syncButtons() {
        const have = !!source();
        if (shutter) shutter.disabled = !have || busy;
        if (startBtn) startBtn.hidden = running;
        if (stopBtn) stopBtn.hidden = !running;
      }

      async function listDevices() {
        try {
          if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
          devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
          panel.refresh();
        } catch (e) { /* ignore */ }
      }
      async function start() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          showMessage('This browser cannot reach a camera here. Camera access needs a secure page (https) and a recent browser. You can still open an image and use the filters.', 'camera-off');
          return false;
        }
        stop(true);
        const r = RES[state.res];
        const video0 = { width: r ? { ideal: r[0] } : undefined, height: r ? { ideal: r[1] } : undefined };
        if (state.device) video0.deviceId = { exact: state.device }; else video0.facingMode = 'user';
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: video0, audio: false });
        } catch (e) {
          if (state.device && e && e.name === 'OverconstrainedError') { state.device = ''; return start(); }
          stream = null; showMessage(cameraError(e), 'camera-off'); return false;
        }
        video = h('video', { playsinline: true, muted: true, autoplay: true });
        video.muted = true; video.setAttribute('playsinline', '');
        Object.assign(video.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
        live.appendChild(video);
        video.srcObject = stream;
        try { await video.play(); } catch (e) { /* autoplay may need the stream to be ready */ }
        running = true; still = null; msg.hidden = true; view.hidden = false;
        const track = stream.getVideoTracks()[0], set = track && track.getSettings ? track.getSettings() : {};
        if (set.deviceId && !state.device) state.device = set.deviceId;
        await listDevices();
        syncButtons(); loop();
        return true;
      }
      function stop(silent) {
        cancelAnimationFrame(raf); raf = 0;
        if (stream) stream.getTracks().forEach((t) => t.stop());
        stream = null; running = false;
        if (video) { video.srcObject = null; video.remove(); video = null; }
        if (!silent) { if (still) drawOnce(); else showMessage('The camera is off. Start it again whenever you are ready.', 'video-off'); }
        syncButtons();
      }
      function loop() {
        if (!running) return;
        if (!document.body.contains(root)) { stop(true); return; }
        if (video && video.readyState >= 2) renderFrame(video, state, 960, view);
        raf = requestAnimationFrame(loop);
      }
      function drawOnce() {
        const s = source(); if (!s) return;
        renderFrame(s, state, 960, view); view.hidden = false; msg.hidden = true;
        syncButtons();
      }
      async function openImage() {
        const files = await PW.ui.pickFiles({ accept: 'image/*' });
        if (files.length) await useFiles(files);
      }
      async function useFiles(files, sample) {
        let src = sample || null;
        if (!src && files && files[0]) { try { src = await PW.readImage(files[0]); } catch (e) { PW.toast(e.message, 'error'); return; } }
        if (!src) return;
        stop(true);
        still = src.canvas; drawOnce();
      }

      function beep() {
        if (!state.sound) return;
        try {
          const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
          const ac = beep.ac || (beep.ac = new AC()), t0 = ac.currentTime;
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = 'square'; o.frequency.setValueAtTime(1800, t0); o.frequency.exponentialRampToValueAtTime(400, t0 + 0.07);
          g.gain.setValueAtTime(0.08, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
          o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.1);
        } catch (e) { /* no audio */ }
      }
      function flash() { flashEl.classList.remove('go'); void flashEl.offsetWidth; flashEl.classList.add('go'); beep(); }
      async function countdown(n) {
        for (let i = n; i > 0; i--) {
          PW.clear(countEl).appendChild(h('span', null, String(i)));
          await PW.sleep(1000);
        }
        PW.clear(countEl);
      }
      async function takePhoto() {
        const s = source(); if (!s || busy) return [];
        busy = true; syncButtons();
        try {
          if (state.timer) await countdown(state.timer);
          const count = state.burst ? state.burstCount : 1;
          const got = await captureBurst(source() || s, state, count, state.burstGap, (c) => { flash(); addShot(c); });
          return got;
        } finally { busy = false; syncButtons(); }
      }
      function addShot(c) {
        const n = shots.length + 1;
        shots.push({ canvas: c, name: 'photo-' + String(n).padStart(2, '0'), filter: state.filter });
        sel = shots.length - 1; paintStrip();
      }
      function paintStrip() {
        PW.clear(stripEl);
        stripCount.textContent = shots.length ? shots.length + (shots.length === 1 ? ' photo' : ' photos') : '';
        if (!shots.length) { stripEl.appendChild(h('p', { class: 'wc-empty' }, 'Your photos will line up here.')); bar.estimate(); return; }
        shots.forEach((s, i) => {
          const f = PW.fit(s.canvas.width, s.canvas.height, 240, 96), th = PW.cloneCanvas(s.canvas, f.width, f.height);
          const del = h('button', { type: 'button', class: 'wc-del', title: 'Delete this photo' }, PW.icon('x', 13));
          del.addEventListener('click', (e) => { e.stopPropagation(); shots.splice(i, 1); sel = Math.min(sel, shots.length - 1); paintStrip(); });
          const item = h('div', { class: 'wc-shot' + (i === sel ? ' on' : ''), title: s.name, role: 'button', tabindex: '0' }, th, del);
          item.addEventListener('click', () => { sel = i; paintStrip(); });
          stripEl.appendChild(item);
        });
        bar.estimate();
      }
      async function downloadAll() {
        if (!shots.length) { PW.toast('Take a photo first.', 'error'); return; }
        const fmt = bar.format(), files = [];
        for (const s of shots) files.push({ name: PW.fileName(s.name, fmt), blob: await PW.encode(s.canvas, fmt, { quality: ex.quality / 100 }) });
        PW.download(await PW.zip(files), 'webcam-photos.zip');
      }

      const sh = PW.shell(root, {
        start: true, stage: false, panelTitle: 'Camera',
        onReady(sh) {
          view = PW.createCanvas(640, 480); view.className = 'wc-view'; view.hidden = true;
          msg = h('div', { class: 'wc-msg' });
          countEl = h('div', { class: 'wc-count', 'aria-live': 'assertive' }); flashEl = h('div', { class: 'wc-flash' }); gridEl = h('div', { class: 'wc-grid', hidden: !state.grid });
          live = h('div', { class: 'wc-live' }, view, gridEl, msg, countEl, flashEl);
          shutter = h('button', { type: 'button', class: 'wc-shutter', title: 'Take a photo (Space)', 'aria-label': 'Take a photo' }, PW.icon('aperture', 26));
          shutter.addEventListener('click', () => takePhoto());
          startBtn = h('button', { type: 'button', class: 'btn btn-soft' }, PW.icon('camera', 16), 'Start camera');
          startBtn.addEventListener('click', start);
          stopBtn = h('button', { type: 'button', class: 'btn btn-ghost', hidden: true }, PW.icon('video-off', 16), 'Stop');
          stopBtn.addEventListener('click', () => stop());
          const openBtn = h('button', { type: 'button', class: 'btn btn-ghost' }, PW.icon('image-plus', 16), 'Open an image');
          openBtn.addEventListener('click', openImage);
          stripEl = h('div', { class: 'wc-strip' }); stripCount = h('span', { class: 'tag' });
          const clearBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, PW.icon('trash-2', 14), 'Clear all');
          clearBtn.addEventListener('click', () => { shots.length = 0; sel = -1; paintStrip(); });
          sh.main.append(
            h('div', null, live, h('div', { class: 'wc-bar' }, startBtn, stopBtn, shutter, openBtn)),
            h('div', { class: 'out-card' }, h('div', { class: 'wc-head' }, h('h3', null, 'Photo strip ', stripCount), clearBtn), stripEl));
          panel = PW.ui.panel([
            { type: 'custom', render: (s, set) => {
              const sel = h('select', { class: 'input select', id: 'wc-device' });
              sel.addEventListener('change', () => set('device', sel.value));
              return h('div', { class: 'field field-select' }, h('label', { class: 'field-label', for: 'wc-device' }, h('span', null, 'Camera')), sel);
            }, sync: (el, s) => {
              const sel = el.querySelector('select');
              const opts = [['', 'Default camera']].concat(devices.map((d, i) => [d.deviceId, d.label || 'Camera ' + (i + 1)]));
              const sig = opts.map((o) => o.join('|')).join(';');
              if (sel._sig !== sig) { sel._sig = sig; PW.clear(sel); opts.forEach(([v, l]) => sel.appendChild(h('option', { value: v }, l))); }
              sel.value = opts.some((o) => o[0] === s.device) ? s.device : '';
            } },
            { type: 'select', key: 'res', label: 'Resolution', options: [['auto', 'Camera default'], ['480', '640 × 480'], ['720', '1280 × 720 (HD)'], ['1080', '1920 × 1080 (Full HD)'], ['2160', '3840 × 2160 (4K)']], hint: 'The camera uses the closest size it supports.' },
            { type: 'toggle', key: 'mirror', label: 'Mirror', hint: 'Flip left and right, like a mirror. Saved photos follow this too.' },
            { type: 'seg', key: 'aspect', label: 'Shape', options: [['full', 'Full'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:4', '3:4'], ['16:9', '16:9']] },
            { type: 'toggle', key: 'grid', label: 'Thirds grid', hint: 'A guide on screen only.' },
            { type: 'section', label: 'Filter' },
            { type: 'chips', key: 'filter', options: FILTERS.map(([v, l]) => ({ value: v, label: l })), grid: true },
            { type: 'slider', key: 'intensity', label: 'Strength', min: 0, max: 100, unit: '%', reset: 100, when: (s) => s.filter !== 'none' },
            { type: 'section', label: 'Shutter' },
            { type: 'seg', key: 'timer', label: 'Countdown', options: [[0, 'Off'], [3, '3 s'], [5, '5 s'], [10, '10 s']] },
            { type: 'toggle', key: 'burst', label: 'Burst mode', hint: 'Several photos in a row with one press.' },
            { type: 'row', when: (s) => s.burst, items: [
              { type: 'slider', key: 'burstCount', label: 'Photos', min: 2, max: 10, reset: 4 },
              { type: 'slider', key: 'burstGap', label: 'Gap', min: 100, max: 2000, step: 100, unit: ' ms', reset: 400 },
            ] },
            { type: 'toggle', key: 'sound', label: 'Shutter sound' },
            { type: 'note', text: 'Press Space to take a photo. Nothing leaves this device.' },
          ], state, (k) => {
            save();
            if (k === 'grid') gridEl.hidden = !state.grid;
            if ((k === 'device' || k === 'res') && running) start();
            else if (!running && still) drawOnce();
          });
          sh.panelBody.appendChild(panel);
          bar = PW.ui.exportBar({
            state: ex, formats: ['jpeg', 'png', 'webp'],
            getCanvas: async () => (shots[sel] ? shots[sel].canvas : null),
            filename: () => (shots[sel] ? shots[sel].name : 'photo'),
            onDownloadAll: downloadAll, allLabel: 'Download all as ZIP',
          });
          sh.footer.appendChild(bar);
          paintStrip();
          showMessage('Press Start camera and allow access when your browser asks. Photos stay on this device.', 'webcam');
          listDevices();
          const onKey = (e) => {
            if (!document.body.contains(root)) { document.removeEventListener('keydown', onKey); stop(true); return; }
            const tg = e.target; if (e.code !== 'Space' || (tg && /INPUT|TEXTAREA|SELECT|BUTTON/.test(tg.tagName))) return;
            if (source()) { e.preventDefault(); takePhoto(); }
          };
          document.addEventListener('keydown', onKey);
        },
      });
      return {
        load: (files, sample) => useFiles(files, sample), state, takePhoto, downloadAll, start, stop,
        get shots() { return shots; }, get view() { return view; }, get message() { return msg; },
      };
    },

    selfTest(t) {
      const def = this;
      return (async () => {
        // A sample "camera frame": left half red, right half grey, plus a mid-grey patch.
        const frame = PW.createCanvas(160, 90), fx = PW.ctx2d(frame);
        fx.fillStyle = '#c03020'; fx.fillRect(0, 0, 80, 90); fx.fillStyle = '#808080'; fx.fillRect(80, 0, 80, 90); fx.fillStyle = '#000000'; fx.fillRect(150, 80, 10, 10);
        const at = (c, x, y) => Array.from(PW.ctx2d(c, true).getImageData(x, y, 1, 1).data);
        const base = { mirror: false, filter: 'none', intensity: 100, aspect: 'full' };
        const shot = (o) => renderFrame(frame, Object.assign({}, base, o), 0);
        const plain = shot({}), mono = shot({ filter: 'mono' }), sepia = shot({ filter: 'sepia' }), warm = shot({ filter: 'warm' }), cool = shot({ filter: 'cool' });
        const vivid = shot({ filter: 'vivid' }), fade = shot({ filter: 'fade' }), half = shot({ filter: 'mono', intensity: 50 });
        const mir = shot({ mirror: true }), sq = shot({ aspect: '1:1' });
        const g = at(plain, 120, 40), m = at(mono, 20, 40), sp = at(sepia, 120, 40), wm = at(warm, 120, 40), cl = at(cool, 120, 40);
        const sat = (p) => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
        const fb = at(fade, 155, 85), hm = at(half, 20, 40);
        // The mounted tool with a still image as the source (getUserMedia does not exist in the test runner).
        const host = t.document.createElement('div'); t.document.body.appendChild(host);
        const api = def.mount(host);
        const noCam = /camera/i.test(api.message.textContent);
        await api.load(null, PW.makeSource(frame, 'frame.png'));
        Object.assign(api.state, { timer: 0, burst: false, filter: 'mono', mirror: true, aspect: 'full', sound: false });
        await api.takePhoto();
        Object.assign(api.state, { burst: true, burstCount: 3, burstGap: 10, filter: 'none' });
        await api.takePhoto();
        const first = api.shots[0] && api.shots[0].canvas;
        const n0 = t.downloads.length; await api.downloadAll();
        const z = t.downloads[n0], fflate = await PW.lib('fflate');
        const names = z ? Object.keys(fflate.unzipSync(await t.blobBytes(z.blob))) : [];
        const startMsg = await api.start();
        const denied = /secure page|could not|blocked/i.test(api.message.textContent);
        host.remove();
        return [
          { name: 'no filter leaves the frame as is', ok: t.diff(plain, frame) < 0.001 },
          { name: 'mono makes channels equal', ok: m[0] === m[1] && m[1] === m[2] && m[0] !== 0xc0, info: m.join(',') },
          { name: 'sepia turns grey brown (red > green > blue)', ok: sp[0] > sp[1] && sp[1] > sp[2] && sp[0] > g[0], info: sp.join(',') },
          { name: 'warm raises red and lowers blue, cool does the opposite', ok: wm[0] > g[0] && wm[2] < g[2] && cl[2] > g[2] && cl[0] < g[0], info: wm.join(',') + ' / ' + cl.join(',') },
          { name: 'vivid boosts saturation, fade lifts the blacks', ok: sat(at(vivid, 20, 40)) > sat(at(plain, 20, 40)) && fb[0] > 15 && fb[2] > 15, info: 'black -> ' + fb.join(',') },
          { name: 'strength 50% lands halfway to mono', ok: Math.abs(hm[0] - (0xc0 + m[0]) / 2) <= 2, info: hm.join(',') },
          { name: 'mirror flips left and right, 1:1 crops to a square', ok: at(mir, 150, 40)[0] === 0xc0 && at(mir, 5, 40)[0] === 0x80 && sq.width === 90 && sq.height === 90 },
          { name: 'capture from a sample source: 1 single plus a 3 photo burst', ok: api.shots.length === 4 && first.width === 160 && first.height === 90, info: api.shots.length + ' shots' },
          { name: 'captured photo has the filter and mirror applied', ok: (() => { const p = at(first, 150, 40); return p[0] === p[1] && p[1] === p[2] && p[0] > 40; })() },
          { name: 'ZIP holds every photo', ok: names.length === 4 && names.every((n) => /^photo-\d\d\.jpg$/.test(n)), info: names.join(' ') },
          { name: 'without a camera the tool explains and offers an image', ok: noCam && startMsg === false && denied, info: api.message.textContent.slice(0, 60) },
        ];
      })();
    },
  });
})(window.PW);
