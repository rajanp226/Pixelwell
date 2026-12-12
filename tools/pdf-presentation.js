/* PDF Presentation: show a PDF as slides, full screen, with a timer and keyboard controls.
 * Arrow keys, Space, Page Up/Down, Home/End, F for full screen, B for a black screen, Esc to leave.
 * Click or tap the right side to go on, the left side to go back. Nothing leaves the device. Uses tools/_pdf-kit.js. */
(function (PW) {
  'use strict';
  const KIT = 'tools/_pdf-kit.js';
  const h = (...a) => PW.h(...a);

  PW.addStyle('pdf-presentation', `
    .pps-view { position: relative; background: #111; border-radius: 14px; overflow: hidden; aspect-ratio: 16 / 10; display: flex; align-items: center; justify-content: center; user-select: none; outline: none; touch-action: pan-y; }
    .pps-view canvas { max-width: 100%; max-height: 100%; display: block; box-shadow: 0 2px 18px rgba(0,0,0,.5); background: #fff; }
    .pps-view.black canvas { visibility: hidden; }
    .pps-view:fullscreen, .pps-view.fs { border-radius: 0; aspect-ratio: auto; width: 100vw; height: 100vh; background: #000; }
    .pps-view.fs { position: fixed; inset: 0; z-index: 1000; }
    .pps-hud { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 14px; font: 13px/1.2 var(--mono, monospace); color: #eee; background: linear-gradient(transparent, rgba(0,0,0,.55)); opacity: 0; transition: opacity .25s; pointer-events: none; }
    .pps-view:hover .pps-hud, .pps-view.hud .pps-hud { opacity: 1; }
    .pps-hud .late { color: #ff8a80; }
    .pps-bar { height: 3px; background: #4dabf7; position: absolute; left: 0; bottom: 0; transition: width .3s; }
    .pps-ctrl { display: flex; gap: 8px; align-items: center; justify-content: center; flex-wrap: wrap; margin-top: 10px; font-size: 13px; }
    .pps-keys { font-size: 12.5px; color: var(--muted); line-height: 1.6; }
    .pps-keys kbd { font-family: var(--mono); font-size: 11.5px; padding: 1px 5px; border: 1px solid var(--line); border-radius: 5px; background: var(--card); }
  `);

  const clock = (s) => { s = Math.max(0, Math.round(s)); const hh = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };

  function mountTool(root) {
    const K = PW.pdfKit;
    const o = Object.assign({ timer: 'up', minutes: 10, auto: false, every: 10, loop: false }, PW.store.get('opts:pdf-presentation', {}));
    let vdoc = null, src = null, n = 0, i = 0, gen = 0, black = false, fsOn = false;
    let view, canvasHolder, hud, posEl, timeEl, bar, ctrl, info, startAt = null, pausedFor = 0, pauseStart = null, lastFlip = Date.now(), ticker = null;
    const cache = new Map();

    const target = () => {
      const r = view && view.getBoundingClientRect ? view.getBoundingClientRect() : { width: 0, height: 0 };
      const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
      return Math.round(Math.min(3000, Math.max(900, (fsOn ? Math.max(screen.width || 0, screen.height || 0) : Math.max(r.width, r.height)) * dpr)));
    };
    async function slide(k) {
      const size = target(), key = k + ':' + size;
      if (!cache.has(key)) cache.set(key, K.thumb(vdoc, k + 1, size));
      if (cache.size > 8) cache.delete(cache.keys().next().value);
      return cache.get(key);
    }
    async function show() {
      if (!vdoc) return;
      const my = ++gen;
      try {
        const c = await slide(i);
        if (my !== gen || !vdoc) return;
        PW.clear(canvasHolder); canvasHolder.appendChild(c);
        if (i + 1 < n) slide(i + 1).catch(() => {});
      } catch (e) { if (my === gen) PW.toast(e.message || 'This slide could not be drawn.', 'error'); }
      paint();
    }
    function go(k) {
      if (!vdoc) return;
      const nk = o.loop ? ((k % n) + n) % n : PW.clamp(k, 0, n - 1);
      if (startAt == null && nk !== i) startAt = Date.now();
      if (nk === i) { paint(); return; }
      i = nk; black = false; lastFlip = Date.now(); show();
    }
    const elapsed = () => (startAt == null ? 0 : (Date.now() - startAt - pausedFor - (pauseStart ? Date.now() - pauseStart : 0)) / 1000);
    function paint() {
      if (!view) return;
      view.classList.toggle('black', black);
      view.classList.toggle('fs', fsOn && !document.fullscreenElement);
      posEl.textContent = n ? (i + 1) + ' / ' + n : '';
      const e = elapsed();
      if (o.timer === 'down') { const left = o.minutes * 60 - e; timeEl.textContent = (left < 0 ? '+' : '') + clock(Math.abs(left)); timeEl.classList.toggle('late', left < 0); }
      else if (o.timer === 'up') { timeEl.textContent = clock(e); timeEl.classList.remove('late'); }
      else timeEl.textContent = '';
      if (pauseStart) timeEl.textContent += ' (paused)';
      bar.style.width = n ? ((i + 1) / n * 100) + '%' : '0';
      if (info) info.textContent = n ? 'Slide ' + (i + 1) + ' of ' + n + (o.auto ? ' · moves on every ' + o.every + ' s' : '') + '.' : '';
    }
    function tick() {
      if (!vdoc) return;
      if (o.auto && !pauseStart && !black && Date.now() - lastFlip >= o.every * 1000) {
        if (i < n - 1 || o.loop) go(i + 1); else lastFlip = Date.now();
      }
      paint();
    }
    function togglePause() { if (pauseStart) { pausedFor += Date.now() - pauseStart; lastFlip += Date.now() - pauseStart; pauseStart = null; } else { if (startAt == null) startAt = Date.now(); pauseStart = Date.now(); } paint(); }
    function resetTimer() { startAt = null; pausedFor = 0; pauseStart = null; lastFlip = Date.now(); paint(); }
    async function fullscreen(on) {
      if (on == null) on = !fsOn;
      fsOn = on;
      try {
        if (on && view.requestFullscreen && !document.fullscreenElement) await view.requestFullscreen();
        else if (!on && document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
      } catch (e) { /* the page keeps its own full-window view */ }
      if (on) { view.focus(); if (startAt == null) startAt = Date.now(); }
      paint(); cache.clear(); await show();
    }

    function onKey(e) {
      if (!vdoc || !root.isConnected) return;
      const tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return;
      if (!fsOn && !(view.contains(e.target) || e.target === view)) return; // only when the slides have focus, or in full screen
      const k = e.key;
      let used = true;
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter' || k === 'n') go(i + 1);
      else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || k === 'p') go(i - 1);
      else if (k === 'Home') go(0);
      else if (k === 'End') go(n - 1);
      else if (k === 'f' || k === 'F') fullscreen();
      else if (k === 'b' || k === 'B' || k === '.') { black = !black; paint(); }
      else if (k === 't' || k === 'T') togglePause();
      else if (k === 'r' || k === 'R') resetTimer();
      else if (k === 'Escape') { if (fsOn) fullscreen(false); else used = false; }
      else used = false;
      if (used) e.preventDefault();
    }
    const onFs = () => { if (!document.fullscreenElement && fsOn) { fsOn = false; cache.clear(); show(); } };

    const api = {
      opts: o,
      get index() { return i; }, get count() { return n; }, get black() { return black; }, get view() { return view; }, get fullscreenOn() { return fsOn; },
      get canvas() { return canvasHolder && canvasHolder.firstChild; },
      next: () => go(i + 1), prev: () => go(i - 1), go, tick, togglePause, resetTimer, fullscreen, elapsed,
      key: (k) => onKey({ key: k, target: view, preventDefault() {} }),
      shown: () => show(),
      load: (f, s) => sh.load(f, s),
    };

    const sh = PW.shell(root, {
      mode: 'file', accept: '.pdf,application/pdf', stage: false, icon: 'presentation',
      title: 'Drop a PDF to present', hint: 'Shows it as slides, full screen, with a timer. Everything stays on your device.',
      sample: { name: 'Sample slides' },
      onReady(s) {
        posEl = h('span'); timeEl = h('span');
        hud = h('div', { class: 'pps-hud' }, posEl, timeEl);
        bar = h('div', { class: 'pps-bar' });
        canvasHolder = h('div', { style: 'display:contents' });
        view = h('div', { class: 'pps-view', tabindex: '0', role: 'region', 'aria-label': 'Slides. Use the arrow keys to move.' }, canvasHolder, hud, bar);
        view.addEventListener('click', (e) => { const r = view.getBoundingClientRect(); view.focus(); if (r.width && e.clientX - r.left < r.width * 0.3) go(i - 1); else go(i + 1); });
        let sx = null;
        view.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
        view.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 40) { e.preventDefault(); go(i + (dx < 0 ? 1 : -1)); } });
        let hudT = null;
        view.addEventListener('mousemove', () => { view.classList.add('hud'); clearTimeout(hudT); hudT = setTimeout(() => view.classList.remove('hud'), 1800); });
        const b = (icon, label, fn, cls) => h('button', { type: 'button', class: 'btn ' + (cls || 'btn-ghost') + ' btn-sm', onClick: fn, 'aria-label': label, title: label }, PW.icon(icon, 16), cls ? label : null);
        ctrl = h('div', { class: 'pps-ctrl' },
          b('chevron-left', 'Previous slide', () => go(i - 1)),
          b('chevron-right', 'Next slide', () => go(i + 1)),
          b('presentation', 'Present full screen', () => fullscreen(true), 'btn-primary'),
          b('timer', 'Pause or go on with the timer', togglePause),
          b('rotate-ccw', 'Restart the timer', resetTimer));
        s.main.appendChild(h('div', { class: 'out-card' }, view, ctrl));
        s.panelBody.appendChild(PW.ui.panel([
          { type: 'section', label: 'Timer' },
          { type: 'seg', key: 'timer', label: 'Show', options: [['up', 'Time used'], ['down', 'Time left'], ['off', 'Nothing']] },
          { type: 'slider', key: 'minutes', label: 'Talk length', min: 1, max: 90, step: 1, unit: ' min', reset: 10, when: (st) => st.timer === 'down' },
          { type: 'section', label: 'Slides' },
          { type: 'toggle', key: 'auto', label: 'Move on by itself' },
          { type: 'slider', key: 'every', label: 'Every', min: 2, max: 120, step: 1, unit: ' s', reset: 10, when: (st) => st.auto },
          { type: 'toggle', key: 'loop', label: 'Start again after the last slide' },
        ], o, () => { PW.store.set('opts:pdf-presentation', o); lastFlip = Date.now(); paint(); }));
        s.panelBody.appendChild(h('div', { class: 'pps-keys' },
          h('div', null, h('kbd', null, '→'), ' ', h('kbd', null, 'Space'), ' next · ', h('kbd', null, '←'), ' back'),
          h('div', null, h('kbd', null, 'Home'), ' ', h('kbd', null, 'End'), ' first and last'),
          h('div', null, h('kbd', null, 'F'), ' full screen · ', h('kbd', null, 'Esc'), ' leave'),
          h('div', null, h('kbd', null, 'B'), ' black screen · ', h('kbd', null, 'T'), ' pause timer · ', h('kbd', null, 'R'), ' restart timer'),
          h('div', null, 'Click the right side of a slide to go on, the left side to go back.')));
        info = h('div', { class: 'pk-result' });
        s.footer.appendChild(h('div', { class: 'export' }, h('div', { class: 'export-head' }, h('span', null, 'Slides')), info));
        document.addEventListener('keydown', onKey);
        document.addEventListener('fullscreenchange', onFs);
        ticker = setInterval(() => { if (!root.isConnected) { clearInterval(ticker); document.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); return; } tick(); }, 500);
        paint();
      },
      async onLoad(files) {
        try {
          const r = await K.readFile(files[0]);
          if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } }
          cache.clear();
          vdoc = await K.openView(r.bytes, (wrong) => Promise.resolve(window.prompt(wrong ? 'That password did not work. Try again:' : 'This PDF has a password. Type it to open it:') || null));
          src = r; n = vdoc.numPages; i = 0; black = false; resetTimer();
          await show();
          view.focus();
        } catch (e) { PW.toast(e.message || String(e), 'error'); if (sh.ws) sh.ws.reset.click(); }
      },
      onReset() { if (fsOn) fullscreen(false); if (vdoc) { try { vdoc.destroy(); } catch (e) { /* ignore */ } } vdoc = null; src = null; n = 0; i = 0; cache.clear(); if (canvasHolder) PW.clear(canvasHolder); paint(); },
    });
    const baseLoad = sh.load;
    sh.load = async (files, smp) => {
      if (smp) { try { files = [await K.samplePdf(6, 'sample-slides.pdf')]; } catch (e) { PW.toast(e.message, 'error'); return; } }
      return baseLoad(files, null);
    };
    return api;
  }

  PW.define('pdf-presentation', {
    testFiles: ['pages-10.pdf'], mountWait: 1200,
    mount(root) {
      const ready = PW.loadScript(KIT).then(() => mountTool(root));
      return { load: async (f, s) => (await ready).load(f, s), ready };
    },

    async selfTest(t) {
      await PW.loadScript(KIT);
      const out = [];
      const host = t.document.createElement('div'); t.document.body.appendChild(host);
      const outer = this.mount(host), api = await outer.ready;
      api.opts.auto = false; api.opts.loop = false; api.opts.timer = 'up';
      await api.load([t.files['pages-10.pdf']]); await t.sleep(300);
      const c0 = api.canvas;
      out.push({ name: 'opens on slide 1 of 10 and draws it', ok: api.count === 10 && api.index === 0 && !!c0 && c0.width > 0 && c0.height > c0.width, info: api.count + ' slides, ' + (c0 ? c0.width + 'x' + c0.height : 'none') });

      api.key('ArrowRight'); api.key(' '); api.key('PageDown');
      const a = api.index;
      api.key('ArrowLeft');
      const b = api.index;
      api.key('End'); const e = api.index; api.key('ArrowRight'); const e2 = api.index;
      api.key('Home'); const hm = api.index; api.key('ArrowLeft'); const hm2 = api.index;
      out.push({ name: 'keys move through the slides and stop at the ends', ok: a === 3 && b === 2 && e === 9 && e2 === 9 && hm === 0 && hm2 === 0, info: [a, b, e, e2, hm, hm2].join(',') });

      api.go(3); await api.shown(); await t.sleep(100);
      const c3 = api.canvas;
      api.key('b'); const blk = api.black && api.view.classList.contains('black'); api.key('b');
      out.push({ name: 'the turned page 4 (a wide sheet turned upright) shows upright, and B blanks the screen and back', ok: !!c3 && c3.height > c3.width && api.index === 3 && blk && !api.black, info: (c3 ? c3.width + 'x' + c3.height : 'none') + ' at ' + api.index });

      // moving on by itself, and looping
      api.opts.auto = true; api.opts.every = 0.05; api.opts.loop = true;
      api.go(9); await t.sleep(80); api.tick();
      const looped = api.index;
      api.opts.auto = false; api.opts.loop = false; api.opts.every = 10;
      api.resetTimer();
      const t0 = api.elapsed(); api.next(); await t.sleep(1100); const t1 = api.elapsed();
      api.togglePause(); await t.sleep(300); const t2 = api.elapsed(); api.togglePause();
      out.push({ name: 'moves on by itself and loops; the timer starts with the first move and pauses', ok: looped === 0 && t0 === 0 && t1 >= 1 && t1 < 2 && Math.abs(t2 - t1) < 0.25, info: 'loop to ' + (looped + 1) + ', timer ' + t1.toFixed(1) + 's then ' + t2.toFixed(1) + 's' });

      await api.fullscreen(true);
      const fsOk = api.fullscreenOn && api.view.classList.contains('fs');
      api.key('Escape');
      await t.sleep(50);
      out.push({ name: 'full screen opens (a full-window view where the browser does not allow it) and Esc leaves', ok: fsOk && !api.fullscreenOn && !api.view.classList.contains('fs'), info: fsOk ? 'ok' : 'no' });
      host.remove();
      return out;
    },
  });
})(window.PW);
