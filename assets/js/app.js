/*!
 * Pixelwell app shell: routing, home page, tool pages, quick search.
 */
(function (PW) {
  'use strict';
  const h = PW.h;
  const app = (PW.app = {});
  const main = () => document.getElementById('main');

  /* ------------------------------------------------------------------ *
   * Favourites + recents
   * ------------------------------------------------------------------ */
  const pins = () => PW.store.get('pins', []);
  const recents = () => PW.store.get('recent', []);
  const togglePin = (id) => { const p = pins(); const i = p.indexOf(id); if (i >= 0) p.splice(i, 1); else p.unshift(id); PW.store.set('pins', p); return i < 0; };
  const pushRecent = (id) => { const r = recents().filter((x) => x !== id); r.unshift(id); PW.store.set('recent', r.slice(0, 6)); };

  /* ------------------------------------------------------------------ *
   * Search
   * ------------------------------------------------------------------ */
  function score(t, q) {
    if (!q) return 1;
    const name = t.name.toLowerCase(), hay = (t.name + ' ' + t.blurb + ' ' + t.keywords + ' ' + PW.category(t.cat).name).toLowerCase();
    let s = 0;
    for (const w of q.toLowerCase().split(/\s+/).filter(Boolean)) {
      if (name.startsWith(w)) s += 6; else if (name.includes(w)) s += 4;
      else if (hay.includes(w)) s += 1.5; else return 0;
    }
    return s;
  }
  app.search = (q) => PW.REGISTRY.map((t) => [t, score(t, q)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([t]) => t);

  /* ------------------------------------------------------------------ *
   * Cards
   * ------------------------------------------------------------------ */
  function card(t, i) {
    const cat = PW.category(t.cat);
    const a = h('a', { class: 'tool-card tint-' + cat.tint, href: '#/t/' + t.id, style: { '--i': i || 0 } },
      h('span', { class: 'tc-icon' }, PW.icon(t.icon, 22)),
      h('span', { class: 'tc-body' },
        h('span', { class: 'tc-name' }, t.name),
        h('span', { class: 'tc-blurb' }, t.blurb)),
      h('span', { class: 'tc-go' }, PW.icon('arrow-up-right', 16)));
    if (pins().includes(t.id)) a.classList.add('pinned');
    return a;
  }

  function reveal(scope) {
    const els = PW.$$('.reveal', scope);
    if (PW.reducedMotion() || typeof IntersectionObserver === 'undefined') { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -40px 0px' });
    els.forEach((e) => io.observe(e));
  }

  /* ------------------------------------------------------------------ *
   * Home
   * ------------------------------------------------------------------ */
  let homeState = { q: '', cat: 'all' };

  function heroArt() {
    const src = PW.sampleImage(720, 480);
    const url = src.canvas.toDataURL('image/jpeg', 0.86);
    const photo = (cls, extra) => h('div', { class: 'ha-photo ' + cls, style: { backgroundImage: 'url(' + url + ')' } }, extra || null);
    return h('div', { class: 'hero-art', 'aria-hidden': 'true' },
      photo('p3'), photo('p2'),
      h('div', { class: 'ha-main' },
        photo('p1'),
        h('div', { class: 'ha-fx', style: { backgroundImage: 'url(' + url + ')' } }),
        h('span', { class: 'ha-scan' })),
      h('span', { class: 'ha-chip c1' }, PW.icon('file-down', 14), h('b', null, '−72%'), ' 2.4 MB → 680 KB'),
      h('span', { class: 'ha-chip c2' }, PW.icon('scaling', 14), '1080 × 1080'),
      h('span', { class: 'ha-chip c3' }, PW.icon('repeat-2', 14), 'PNG → WebP'));
  }

  function renderHome() {
    document.title = 'Pocketnimbus · Free image and PDF tools that never upload your files';
    const m = PW.clear(main());
    const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Search ' + PW.REGISTRY.length + ' tools: resize, remove background, favicon…', 'aria-label': 'Search tools', value: homeState.q, autocomplete: 'off' });
    const count = h('span', { class: 'search-count mono' });
    const results = h('div', { class: 'home-results' });
    const chips = h('nav', { class: 'cat-chips', 'aria-label': 'Categories' });

    const hero = h('section', { class: 'hero' },
      h('div', { class: 'hero-copy' },
        h('p', { class: 'eyebrow' }, h('span', { class: 'dot' }), PW.REGISTRY.length + ' tools · works offline · nothing uploaded'),
        h('h1', { class: 'hero-title' }, 'Every image chore, ', h('em', null, 'handled'), ' right here in your browser.'),
        h('p', { class: 'hero-sub' }, 'Compress, convert, retouch, cut out, frame and package images in seconds. Your files never leave this device, so there is nothing to sign up for and nothing to wait on.'),
        h('label', { class: 'search' }, PW.icon('search', 20), input, h('kbd', null, '/'), count)),
      heroArt());

    const cats = [{ id: 'all', short: 'All tools', icon: 'layout-grid' }].concat(PW.CATEGORIES);
    cats.forEach((c) => {
      const n = c.id === 'all' ? PW.REGISTRY.length : PW.REGISTRY.filter((t) => t.cat === c.id).length;
      const b = h('button', { type: 'button', class: 'cat-chip' + (homeState.cat === c.id ? ' on' : ''), dataset: { cat: c.id } },
        PW.icon(c.icon, 16), h('span', null, c.short), h('span', { class: 'n mono' }, n));
      b.addEventListener('click', () => { homeState.cat = c.id; PW.$$('.cat-chip', chips).forEach((x) => x.classList.toggle('on', x.dataset.cat === c.id)); draw(true); });
      chips.appendChild(b);
    });

    function section(title, sub, list, icon, tint) {
      return h('section', { class: 'cat-section reveal' },
        h('header', { class: 'cat-head' },
          h('span', { class: 'cat-badge tint-' + (tint || 'pine') }, PW.icon(icon || 'layout-grid', 18)),
          h('div', null, h('h2', null, title), sub ? h('p', null, sub) : null),
          h('span', { class: 'cat-count mono' }, list.length + (list.length === 1 ? ' tool' : ' tools'))),
        h('div', { class: 'card-grid' }, list.map((t, i) => card(t, i))));
    }

    function draw(animate) {
      PW.clear(results);
      const q = homeState.q.trim();
      let list = app.search(q);
      if (homeState.cat !== 'all') list = list.filter((t) => t.cat === homeState.cat);
      count.textContent = q ? list.length + ' found' : '';
      if (!list.length) {
        results.appendChild(h('div', { class: 'empty' }, PW.icon('search-x', 28), h('p', null, 'No tool matches “' + q + '”.'),
          h('button', { class: 'btn btn-soft', type: 'button', onClick: () => { homeState.q = ''; input.value = ''; homeState.cat = 'all'; renderHome(); } }, 'Show all tools')));
      } else if (q || homeState.cat !== 'all') {
        const c = PW.category(homeState.cat);
        results.appendChild(section(q ? 'Results' : c.name, q ? null : c.blurb, list, c ? c.icon : 'search', c ? c.tint : 'pine'));
      } else {
        const p = pins().map(PW.toolMeta).filter(Boolean);
        const r = recents().map(PW.toolMeta).filter(Boolean).filter((t) => !pins().includes(t.id)).slice(0, 4);
        if (p.length) results.appendChild(section('Pinned', 'Your favourites, one click away.', p, 'star', 'ochre'));
        if (r.length) results.appendChild(section('Recently used', null, r, 'history', 'sky'));
        PW.CATEGORIES.forEach((c) => results.appendChild(section(c.name, c.blurb, list.filter((t) => t.cat === c.id), c.icon, c.tint)));
      }
      if (animate) results.classList.remove('fade'), void results.offsetWidth, results.classList.add('fade');
      reveal(results);
    }
    input.addEventListener('input', PW.debounce(() => { homeState.q = input.value; draw(false); }, 80));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const first = PW.$('.tool-card', results); if (first) location.hash = first.getAttribute('href'); }
      if (e.key === 'Escape') { input.value = ''; homeState.q = ''; draw(false); }
    });

    const promise = h('section', { class: 'promise reveal' },
      [['shield-check', 'Private by design', 'Images are processed with your own device’s CPU. There is no server to send them to.'],
        ['wifi-off', 'Works offline', 'Once the page has loaded, every tool keeps working without a connection.'],
        ['infinity', 'No limits, no marks', 'No accounts, no watermarks, no daily caps. Batch as many files as you like.']]
        .map(([ic, t, d]) => h('div', { class: 'promise-item' }, h('span', { class: 'promise-icon' }, PW.icon(ic, 22)), h('h3', null, t), h('p', null, d))));

    m.appendChild(hero);
    m.appendChild(h('div', { class: 'cat-bar' }, chips));
    m.appendChild(results);
    m.appendChild(promise);
    draw(false);
    reveal(m);
    app.focusSearch = () => input.focus();
  }

  /* ------------------------------------------------------------------ *
   * Tool page
   * ------------------------------------------------------------------ */
  async function renderTool(id) {
    const meta = PW.toolMeta(id);
    if (!meta) return renderNotFound();
    const cat = PW.category(meta.cat);
    document.title = meta.name + ' · Pocketnimbus';
    pushRecent(id);
    const m = PW.clear(main());
    const pinBtn = h('button', { type: 'button', class: 'icon-btn pin' + (pins().includes(id) ? ' on' : ''), title: 'Pin to home page', 'aria-pressed': pins().includes(id) },
      PW.icon('star', 18));
    pinBtn.addEventListener('click', () => { const on = togglePin(id); pinBtn.classList.toggle('on', on); pinBtn.setAttribute('aria-pressed', on); PW.toast(on ? 'Pinned to your home page' : 'Unpinned'); });
    const toolRoot = h('div', { class: 'tool-root' }, h('div', { class: 'tool-loading' }, h('span', { class: 'spinner' }), 'Loading tool…'));
    const related = PW.REGISTRY.filter((t) => t.cat === meta.cat && t.id !== id).slice(0, 4);

    m.appendChild(h('section', { class: 'tool-page tint-' + cat.tint },
      h('header', { class: 'tool-head' },
        h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' },
          h('a', { href: '#/' }, 'All tools'), PW.icon('chevron-right', 14),
          h('a', { href: '#/', onClick: () => { homeState.cat = meta.cat; homeState.q = ''; } }, cat.name)),
        h('div', { class: 'tool-title-row' },
          h('span', { class: 'tool-badge' }, PW.icon(meta.icon, 26)),
          h('div', null, h('h1', { class: 'tool-title' }, meta.name), h('p', { class: 'tool-blurb' }, meta.blurb)),
          pinBtn)),
      toolRoot,
      h('section', { class: 'tool-foot reveal' },
        h('div', { class: 'how' },
          h('h2', null, 'How it works'),
          h('ol', null,
            h('li', null, h('b', null, 'Add your image. '), 'Drop it in, choose it, or paste it.'),
            h('li', null, h('b', null, 'Adjust. '), 'The preview updates as you go, at full quality on export.'),
            h('li', null, h('b', null, 'Download. '), 'Your file is made on this device and never uploaded.'))),
        related.length ? h('div', { class: 'related' }, h('h2', null, 'More in ' + cat.name),
          h('div', { class: 'card-grid compact' }, related.map((t, i) => card(t, i)))) : null)));
    reveal(m);

    try {
      if (!PW.tools[id]) await PW.loadScript('tools/' + id + '.js');
      const def = PW.tools[id];
      if (!def) throw new Error('This tool did not load.');
      PW.clear(toolRoot);
      if (location.hash.replace(/^#\/t\//, '') !== id) return; // navigated away meanwhile
      def.mount(toolRoot, { meta, category: cat });
    } catch (e) {
      console.error(e);
      PW.clear(toolRoot).appendChild(PW.ui.error('Sorry, this tool could not start: ' + e.message));
    }
  }

  /* ------------------------------------------------------------------ *
   * About
   * ------------------------------------------------------------------ */
  function renderAbout() {
    document.title = 'About · Pocketnimbus';
    const m = PW.clear(main());
    const libs = [
      ['pdf-lib', 'MIT', 'Writes PDFs for Images to PDF', 'vendor/pdf-lib/LICENSE.md'],
      ['fflate', 'MIT', 'Builds ZIP downloads', 'vendor/fflate/LICENSE'],
      ['gifenc', 'MIT', 'Encodes animated GIFs', 'vendor/gifenc/LICENSE.md'],
      ['gifuct-js', 'MIT', 'Decodes GIF frames', 'vendor/gifuct/LICENSE'],
      ['exifr', 'MIT', 'Reads EXIF, IPTC and XMP', 'vendor/exifr/LICENSE'],
      ['Lucide icons', 'ISC', 'Interface icons', 'vendor/LICENSE-lucide.txt'],
      ['Fraunces, Instrument Sans, JetBrains Mono, Anton, Caveat', 'SIL OFL 1.1', 'Typefaces', 'vendor/fonts/'],
    ];
    m.appendChild(h('section', { class: 'about' },
      h('p', { class: 'eyebrow' }, h('span', { class: 'dot' }), 'About'),
      h('h1', { class: 'hero-title small' }, 'A quiet workshop ', h('em', null, 'for images.')),
      h('div', { class: 'about-grid' },
        h('div', { class: 'prose' },
          h('p', null, 'Pocketnimbus is a collection of ' + PW.REGISTRY.length + ' image and PDF tools that run entirely inside your web browser. When you open a file, it is read from your disk into this page’s memory, processed with your own device’s CPU, and saved back to your downloads. No part of it is sent anywhere.'),
          h('p', null, 'Because there is no server doing the work, there are no accounts, no queues, no watermarks and no limits beyond your device’s memory. Once the page has loaded, it keeps working offline.'),
          h('h2', null, 'Good to know'),
          h('ul', null,
            h('li', null, 'AVIF export appears only in browsers that can encode it.'),
            h('li', null, 'Very large images are previewed at a lighter size while you edit, then exported at full resolution.'),
            h('li', null, 'Settings you change are remembered in this browser only.'))),
        h('div', { class: 'credits' },
          h('h2', null, 'Open-source credits'),
          h('ul', { class: 'credit-list' }, libs.map(([n, l, d, p]) => h('li', null, h('div', null, h('b', null, n), h('span', null, d)), h('a', { href: p, class: 'mono' }, l))))))));
  }

  function renderNotFound() {
    const m = PW.clear(main());
    m.appendChild(h('section', { class: 'empty big' }, PW.icon('image-off', 34), h('h1', null, 'That page isn’t here.'), h('a', { class: 'btn btn-primary', href: '#/' }, 'Browse all tools')));
  }

  /* ------------------------------------------------------------------ *
   * Quick switcher (Ctrl/Cmd + K)
   * ------------------------------------------------------------------ */
  function openSwitcher() {
    if (PW.$('.switcher')) return;
    const input = h('input', { type: 'search', class: 'switcher-input', placeholder: 'Jump to a tool…', autocomplete: 'off', 'aria-label': 'Jump to a tool' });
    const list = h('ul', { class: 'switcher-list', role: 'listbox' });
    let idx = 0, items = [];
    const close = () => { dlg.classList.add('out'); setTimeout(() => dlg.remove(), 180); };
    const go = (t) => { close(); location.hash = '#/t/' + t.id; };
    const draw = () => {
      items = app.search(input.value).slice(0, 8); idx = 0; PW.clear(list);
      items.forEach((t, i) => {
        const li = h('li', { role: 'option', class: i === idx ? 'on' : '' }, PW.icon(t.icon, 18), h('span', null, t.name), h('small', null, PW.category(t.cat).short));
        li.addEventListener('click', () => go(t)); li.addEventListener('mousemove', () => { idx = i; mark(); });
        list.appendChild(li);
      });
    };
    const mark = () => PW.$$('li', list).forEach((li, i) => li.classList.toggle('on', i === idx));
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); mark(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); mark(); e.preventDefault(); }
      if (e.key === 'Enter' && items[idx]) go(items[idx]);
      if (e.key === 'Escape') close();
    });
    const dlg = h('div', { class: 'switcher', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Jump to a tool' },
      h('div', { class: 'switcher-scrim', onClick: close }),
      h('div', { class: 'switcher-box' }, h('div', { class: 'switcher-head' }, PW.icon('search', 18), input, h('kbd', null, 'esc')), list));
    document.body.appendChild(dlg);
    draw(); input.focus();
  }
  app.openSwitcher = openSwitcher;

  /* ------------------------------------------------------------------ *
   * Router
   * ------------------------------------------------------------------ */
  function route() {
    const hash = location.hash || '#/';
    const run = () => {
      if (hash.startsWith('#/t/')) renderTool(decodeURIComponent(hash.slice(4)));
      else if (hash === '#/about') renderAbout();
      else renderHome();
      PW.$$('.nav-link').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === (hash.startsWith('#/t/') ? '#/' : hash)));
    };
    const scrollTop = () => window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (document.startViewTransition && !PW.reducedMotion()) {
      document.startViewTransition(() => { run(); scrollTop(); });
    } else {
      run(); scrollTop();
      const el = main(); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    }
  }

  function boot() {
    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSwitcher(); }
      else if (e.key === '/' && !typing) { e.preventDefault(); if (app.focusSearch && PW.$('.search-input')) app.focusSearch(); else openSwitcher(); }
    });
    const sw = PW.$('#open-switcher');
    if (sw) sw.addEventListener('click', openSwitcher);
    const y = PW.$('#year'); if (y) y.textContent = new Date().getFullYear();
    // header shadow on scroll
    const head = PW.$('.site-head');
    const onScroll = () => head && head.classList.toggle('scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    route();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window.PW);
