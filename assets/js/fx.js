/* Pocketnimbus motion layer: cursor glow, click ripples, water surface,
   card spotlight and tilt, magnetic buttons, scroll reveals and counters.
   Purely visual. Everything is pointer-events: none and stops when the
   user prefers reduced motion. */
(function () {
  const PW = window.PW = window.PW || {};
  const mm = (q) => (window.matchMedia ? window.matchMedia(q).matches : false);
  const calm = mm('(prefers-reduced-motion: reduce)');
  const fine = mm('(hover: hover) and (pointer: fine)');
  const root = document.documentElement;
  const fx = PW.fx = { calm };

  /* scroll reveal ------------------------------------------------------- */
  const io = 'IntersectionObserver' in window && !calm
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' })
    : null;
  fx.observe = (scope) => {
    (scope || document).querySelectorAll('.nb-in:not(.seen)').forEach((el) => io ? io.observe(el) : el.classList.add('seen'));
  };

  /* number counters ----------------------------------------------------- */
  fx.count = (el, to, ms) => {
    if (calm || !window.requestAnimationFrame) { el.textContent = to; return; }
    const t0 = performance.now(); ms = ms || 1400;
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };

  /* split a heading into animated words ---------------------------------- */
  fx.words = (el) => {
    if (calm) return el;
    let i = 0;
    const walk = (node) => Array.from(node.childNodes).forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((w) => {
          if (!w) return;
          if (/^\s+$/.test(w)) frag.appendChild(document.createTextNode(w));
          else { const s = document.createElement('span'); s.className = 'nb-word'; s.style.setProperty('--w', i++); s.textContent = w; frag.appendChild(s); }
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
    walk(el);
    return el;
  };

  /* water surface: a small height-field ripple simulation, drawn as light
     caustics and scaled up by CSS. Runs only while visible on screen. */
  fx.water = (canvas) => {
    if (calm || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx || !ctx.createImageData) return;
    const W = 180, H = 90;
    canvas.width = W; canvas.height = H;
    let a = new Float32Array(W * H), b = new Float32Array(W * H);
    const img = ctx.createImageData(W, H);
    let visible = true, last = 0, raf = 0;
    const drop = (x, y, r, s) => {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const xx = x + i, yy = y + j;
        if (xx > 0 && yy > 0 && xx < W - 1 && yy < H - 1 && i * i + j * j <= r * r) a[yy * W + xx] += s;
      }
    };
    const host = canvas.parentElement;
    const toGrid = (e) => { const r = canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
    host.addEventListener('pointermove', (e) => { const p = toGrid(e); drop(p[0], p[1], 2, 90); }, { passive: true });
    host.addEventListener('pointerdown', (e) => { const p = toGrid(e); drop(p[0], p[1], 4, 420); }, { passive: true });
    if ('IntersectionObserver' in window) new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); }).observe(canvas);
    function tick(t) {
      raf = 0;
      if (!canvas.isConnected) return;
      if (!visible || document.hidden) return;
      raf = requestAnimationFrame(tick);
      if (t - last < 30) return; // about 30 fps is plenty
      last = t;
      if (Math.random() < 0.06) drop(2 + Math.random() * (W - 4) | 0, 2 + Math.random() * (H - 4) | 0, 2, 160);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = y * W + x;
        b[k] = ((a[k - 1] + a[k + 1] + a[k - W] + a[k + W]) / 2 - b[k]) * 0.975;
      }
      const tmp = a; a = b; b = tmp;
      const d = img.data;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const k = y * W + x, sx = a[k - 1] - a[k + 1], sy = a[k - W] - a[k + W];
        const l = Math.max(-1, Math.min(1, (sx + sy) / 60));
        const o = k * 4, u = x / W;
        d[o] = 224 + 25 * l; d[o + 1] = 110 + 50 * u + 60 * l; d[o + 2] = 50 + 60 * u + 40 * l;
        d[o + 3] = Math.min(255, Math.abs(l) * 230 + 10);
      }
      ctx.putImageData(img, 0, 0);
    }
    raf = requestAnimationFrame(tick);
  };

  if (calm || !document.body) return;

  /* background blobs and scroll progress -------------------------------- */
  const sky = document.createElement('div');
  sky.className = 'nb-sky'; sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML = '<span class="nb-blob b1"></span><span class="nb-blob b2"></span><span class="nb-blob b3"></span>';
  document.body.prepend(sky);
  const bar = document.createElement('div');
  bar.className = 'nb-progress'; bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  const blobs = sky.querySelectorAll('.nb-blob');
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const max = root.scrollHeight - innerHeight, y = scrollY;
      bar.style.setProperty('--sp', max > 0 ? (y / max).toFixed(4) : 0);
      blobs.forEach((bl, i) => { bl.style.translate = '0 ' + (y * (i + 1) * -0.06).toFixed(1) + 'px'; });
    });
  }, { passive: true });

  /* click ripples on buttons, cards and chips. These run on click, not on
     press, so a drag or a scroll on a phone never grows a ripple. */
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || (e.clientX === 0 && e.clientY === 0)) return;
    const el = e.target.closest && e.target.closest('.btn, .tool-card, .cat-chip, .nb-tile, .chip, .seg-btn');
    if (el) {
      const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2.2;
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.classList.add('nb-ripple-host');
      const rip = document.createElement('span');
      rip.className = 'nb-ripple';
      Object.assign(rip.style, { width: s + 'px', height: s + 'px', left: (e.clientX - r.left - s / 2) + 'px', top: (e.clientY - r.top - s / 2) + 'px' });
      el.appendChild(rip);
      setTimeout(() => { rip.remove(); if (!el.querySelector('.nb-ripple')) el.classList.remove('nb-ripple-host'); }, 750);
    } else if (!e.target.closest('input, textarea, select, canvas, .stage, .workspace, .dropzone, label')) {
      ['', ' s2'].forEach((c) => { const sp = document.createElement('span'); sp.className = 'nb-splash' + c; sp.style.left = e.clientX + 'px'; sp.style.top = e.clientY + 'px'; document.body.appendChild(sp); setTimeout(() => sp.remove(), 1000); });
    }
  }, { passive: true });

  if (!fine) return;

  /* cursor ring and glow -------------------------------------------------- */
  const ring = document.createElement('div'); ring.className = 'nb-cursor';
  const dot = document.createElement('div'); dot.className = 'nb-dot';
  document.body.append(ring, dot);
  let mx = innerWidth / 2, my = innerHeight / 3, rx = mx, ry = my, moving = false;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mx = e.clientX; my = e.clientY;
    ring.classList.add('on'); dot.classList.add('on');
    dot.style.transform = 'translate(' + mx + 'px,' + my + 'px)';
    const hot = e.target.closest && e.target.closest('a, button, .tool-card, .nb-tile, input, select, .dropzone');
    ring.classList.toggle('big', !!hot);
    if (!moving) { moving = true; requestAnimationFrame(follow); }

    /* spotlight and tilt on cards */
    const card = e.target.closest && e.target.closest('.tool-card, .nb-tile');
    if (card) {
      const r = card.getBoundingClientRect(), px = (mx - r.left) / r.width, py = (my - r.top) / r.height;
      card.style.setProperty('--lx', (px * 100).toFixed(1) + '%');
      card.style.setProperty('--ly', (py * 100).toFixed(1) + '%');
      card.style.transform = 'perspective(700px) rotateX(' + ((0.5 - py) * 6).toFixed(2) + 'deg) rotateY(' + ((px - 0.5) * 6).toFixed(2) + 'deg) translateY(-3px)';
      card.dataset.tilt = '1';
    }
    /* magnetic buttons */
    const mag = e.target.closest && e.target.closest('.btn-primary, .nb-pop a, .btn-download');
    if (mag) {
      const r = mag.getBoundingClientRect();
      mag.style.translate = ((mx - r.left - r.width / 2) * 0.18).toFixed(1) + 'px ' + ((my - r.top - r.height / 2) * 0.25).toFixed(1) + 'px';
      mag.dataset.mag = '1';
    }
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    const el = e.target.closest && e.target.closest('[data-tilt], [data-mag]');
    if (el && !el.contains(e.relatedTarget)) { el.style.transform = ''; el.style.translate = ''; delete el.dataset.tilt; delete el.dataset.mag; }
  }, { passive: true });
  document.addEventListener('mouseleave', () => { ring.classList.remove('on'); dot.classList.remove('on'); });
  function follow() {
    rx += (mx - rx) * 0.18; ry += (my - ry) * 0.18;
    ring.style.transform = 'translate(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px)';
    root.style.setProperty('--mx', rx.toFixed(0) + 'px');
    root.style.setProperty('--my', ry.toFixed(0) + 'px');
    if (Math.abs(mx - rx) + Math.abs(my - ry) > 0.5) requestAnimationFrame(follow); else moving = false;
  }
})();
