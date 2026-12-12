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
    const a = h('a', { class: 'tool-card tint-' + cat.tint, href: '#/t/' + t.id, draggable: 'false', style: { '--i': i || 0 } },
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

  function renderHome() {
    document.title = 'Pocketnimbus · Free image and PDF tools that never upload your files';
    const m = PW.clear(main());
    const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Search ' + PW.REGISTRY.length + ' tools: resize, remove background, favicon…', 'aria-label': 'Search tools', value: homeState.q, autocomplete: 'off' });
    const count = h('span', { class: 'search-count mono' });
    const results = h('div', { class: 'home-results' });
    const chips = h('nav', { class: 'cat-chips', 'aria-label': 'Categories' });

    const nPdf = PW.REGISTRY.filter((t) => t.cat === 'pdf').length;
    const water = h('canvas', { class: 'nb-water', 'aria-hidden': 'true' });
    const title = h('h1', { class: 'hero-title' }, 'Every file chore, ', h('em', null, 'handled'), ' in your browser.');
    const statNum = (n) => { const b = h('b', null, '0'); b.dataset.n = n; return b; };
    const popular = ['image-compress', 'remove-background', 'image-resize', 'pdf-merge', 'pdf-compress', 'pdf-to-jpg']
      .map(PW.toolMeta).filter(Boolean);
    const tiles = h('div', { class: 'nb-tiles' }, PW.CATEGORIES.map((c, i) => {
      const n = PW.REGISTRY.filter((t) => t.cat === c.id).length;
      const b = h('button', { type: 'button', class: 'nb-tile nb-in tint-' + c.tint, style: { '--d': (i * 45) + 'ms' } },
        h('span', { class: 'ti' }, PW.icon(c.icon, 20)), h('b', null, c.name), h('small', null, n + (n === 1 ? ' tool' : ' tools')));
      b.addEventListener('click', () => {
        homeState.cat = c.id; homeState.q = ''; input.value = '';
        PW.$$('.cat-chip', chips).forEach((x) => x.classList.toggle('on', x.dataset.cat === c.id));
        draw(true);
        const bar = PW.$('.cat-bar', m); if (bar && bar.scrollIntoView) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return b;
    }));
    const smart = PW.smartDrop ? PW.smartDrop.card() : null;
    PW.handoff = null;
    const hero = h('section', { class: 'hero nb-hero' },
      water,
      h('div', { class: 'hero-copy' },
        h('p', { class: 'eyebrow' }, h('span', { class: 'dot' }), PW.REGISTRY.length + ' tools · works offline · nothing uploaded'),
        PW.fx ? PW.fx.words(title) : title,
        h('p', { class: 'hero-sub' }, 'Compress, convert, retouch and cut out images. Merge, split, sign and convert PDFs. It all runs on this device, so your files never leave it and there is nothing to sign up for.'),
        h('label', { class: 'search' }, PW.icon('search', 20), input, h('kbd', null, '/'), count),
        smart ? smart.el : null,
        popular.length ? h('div', { class: 'nb-pop' }, h('span', null, 'Popular:'), popular.map((t) => h('a', { href: '#/t/' + t.id }, t.name))) : null,
        h('div', { class: 'nb-stats' },
          h('div', { class: 'nb-stat nb-in' }, statNum(PW.REGISTRY.length), h('span', null, 'free tools')),
          h('div', { class: 'nb-stat nb-in', style: { '--d': '80ms' } }, statNum(PW.REGISTRY.length - nPdf), h('span', null, 'for images')),
          h('div', { class: 'nb-stat nb-in', style: { '--d': '160ms' } }, statNum(nPdf), h('span', null, 'for PDFs')),
          h('div', { class: 'nb-stat nb-in', style: { '--d': '240ms' } }, h('b', null, '0'), h('span', null, 'files uploaded')))),
      tiles);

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
    if (PW.fx) {
      PW.fx.observe(m);
      PW.$$('[data-n]', hero).forEach((b) => PW.fx.count(b, +b.dataset.n));
      PW.fx.water(water);
    } else PW.$$('[data-n]', hero).forEach((b) => { b.textContent = b.dataset.n; });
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
    const R = PW.REGISTRY, cats = PW.CATEGORIES.filter((c) => R.some((t) => t.cat === c.id));
    const inCat = (id) => R.filter((t) => t.cat === id);
    const nPdf = R.filter((t) => t.cat === 'pdf').length, nImg = R.length - nPdf;
    const link = (id, text) => { const t = PW.toolMeta(id); return t ? h('a', { href: '#/t/' + id }, text || t.name) : h('span', null, text || id); };
    const jump = (id) => { const el = document.getElementById('guide-' + id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    const libs = [
      ['pdf.js', 'Apache-2.0', 'Shows PDF pages and reads their text', 'vendor/pdfjs/LICENSE'],
      ['pdf-lib', 'MIT', 'Reads, changes and writes PDFs', 'vendor/pdf-lib/LICENSE.md'],
      ['fflate', 'MIT', 'Builds ZIP downloads', 'vendor/fflate/LICENSE'],
      ['gifenc', 'MIT', 'Encodes animated GIFs', 'vendor/gifenc/LICENSE.md'],
      ['gifuct-js', 'MIT', 'Decodes GIF frames', 'vendor/gifuct/LICENSE'],
      ['exifr', 'MIT', 'Reads EXIF, IPTC and XMP', 'vendor/exifr/LICENSE'],
      ['Lucide icons', 'ISC', 'Interface icons', 'vendor/LICENSE-lucide.txt'],
      ['Fraunces, Instrument Sans, JetBrains Mono, Anton, Caveat', 'SIL OFL 1.1', 'Typefaces', 'vendor/fonts/'],
    ];
    const step = (n, title, text) => h('li', { class: 'ab-step' }, h('span', { class: 'ab-num mono' }, String(n)), h('div', null, h('b', null, title), h('p', null, text)));
    const faq = [
      ['Do my files get uploaded anywhere?', 'No. Every tool works inside this browser tab. Files are read from your device, changed in memory and saved to your downloads. There is no server that receives them.'],
      ['Is it free? Do I need an account?', 'Yes, it is free, and no. There are no accounts, no sign-ups, no watermarks and no daily limits. The only limit is your device\'s memory.'],
      ['Does it work on a phone?', 'Yes. Every tool works in a modern mobile browser. Very large files and long batches go faster on a computer.'],
      ['Can I use it without internet?', 'Once a tool has opened, it keeps working without a connection, because all the work happens on your device.'],
      ['Can it open locked PDFs?', 'Unlock PDF and Change PDF Password open a PDF when you know its password. Nothing here guesses or breaks passwords.'],
      ['Which browsers work best?', 'Recent Chrome, Edge, Firefox and Safari. AVIF saving appears only in browsers that can make AVIF files.'],
    ];

    // Tool guide with a filter
    const filter = h('input', { type: 'search', class: 'input ab-filter', placeholder: 'Filter the guide, for example "compress" or "password"', 'aria-label': 'Filter the tool guide' });
    const guideEl = h('div', { class: 'ab-guide' });
    const emptyEl = h('p', { class: 'ab-empty', hidden: true }, 'No tool matches that. Try another word.');
    function drawGuide() {
      const q = filter.value.trim().toLowerCase();
      const hit = (t) => !q || (t.name + ' ' + t.blurb + ' ' + (t.keywords || '') + ' ' + PW.guideFor(t)).toLowerCase().includes(q);
      PW.clear(guideEl); let shown = 0;
      cats.forEach((c) => {
        const list = inCat(c.id).filter(hit);
        if (!list.length) return;
        shown += list.length;
        guideEl.appendChild(h('section', { class: 'ab-group tint-' + c.tint, id: 'guide-' + c.id },
          h('div', { class: 'cat-head' }, h('span', { class: 'cat-badge' }, PW.icon(c.icon, 20)), h('div', null, h('h3', null, c.name), h('p', null, c.blurb)), h('span', { class: 'cat-count mono' }, list.length + (list.length === 1 ? ' tool' : ' tools'))),
          h('ul', { class: 'ab-tools' }, list.map((t) => h('li', null,
            h('a', { class: 'ab-tool-name', href: '#/t/' + t.id }, h('span', { class: 'ab-ico' }, PW.icon(t.icon, 17)), t.name),
            h('p', { class: 'ab-what' }, t.blurb),
            h('p', { class: 'ab-how' }, h('b', null, 'How: '), PW.guideFor(t)))))));
      });
      emptyEl.hidden = shown > 0;
    }
    filter.addEventListener('input', PW.debounce(drawGuide, 120));
    drawGuide();

    m.appendChild(h('section', { class: 'about' },
      h('p', { class: 'eyebrow' }, h('span', { class: 'dot' }), 'About Pocketnimbus'),
      (PW.fx ? PW.fx.words : (x) => x)(h('h1', { class: 'hero-title small' }, 'Every tool, ', h('em', null, 'explained.'))),
      h('p', { class: 'ab-lede' }, 'Pocketnimbus is ' + R.length + ' free tools: ' + nImg + ' for images and ' + nPdf + ' for PDFs. They all run inside your web browser, so your files never leave your device. Below is what each tool does and how to use it.'),
      h('ul', { class: 'ab-pills' }, ['Free to use', 'Nothing is uploaded', 'No sign-up', 'No watermarks', 'Works offline once open'].map((x) => h('li', null, PW.icon('check', 15), x))),

      h('div', { class: 'about-grid ab-top' },
        h('div', { class: 'prose' },
          h('h2', null, 'Your files stay in this browser'),
          h('p', null, 'When you open a file, it is read from your disk into this page\'s memory, changed by your own device and saved back to your downloads. No part of it is sent anywhere, so there are no queues, no accounts and no limits beyond your device\'s memory.'),
          h('h3', null, 'Check it yourself'),
          h('ol', { class: 'ab-steps' },
            step(1, 'Open your browser\'s developer tools', 'Press F12, or right-click and choose Inspect, then open the Network tab.'),
            step(2, 'Use any tool', 'Drop a file and download the result. No request carries your file.'),
            step(3, 'Go offline', 'Turn off Wi-Fi after a tool has opened. It keeps working, because the work happens on your device.'))),
        h('div', null,
          h('h2', { class: 'ab-h2' }, 'How every tool works'),
          h('ol', { class: 'ab-steps boxed' },
            step(1, 'Pick a tool', 'Search on the home page, or press Ctrl K (Cmd K on a Mac) anywhere to jump to one.'),
            step(2, 'Add your files', 'Drag them in, choose them, or paste an image straight from the clipboard.'),
            step(3, 'Adjust and download', 'Change the settings while the preview updates, then download. Many files come back as one ZIP.')),
          h('p', { class: 'ab-note' }, 'Settings you change are remembered in this browser only.'))),

      h('h2', { class: 'ab-h2' }, 'All ' + cats.length + ' groups at a glance'),
      h('div', { class: 'ab-table-wrap' }, h('table', { class: 'ab-table' },
        h('thead', null, h('tr', null, h('th', null, 'Group'), h('th', null, 'Tools'), h('th', null, 'What it is for'), h('th', null, 'Popular'))),
        h('tbody', null, cats.map((c) => h('tr', null,
          h('td', null, h('button', { type: 'button', class: 'ab-jump', onClick: () => jump(c.id) }, c.name)),
          h('td', { class: 'mono' }, String(inCat(c.id).length)),
          h('td', null, c.blurb),
          h('td', { class: 'ab-pop' }, inCat(c.id).slice(0, 3).map((t, k) => [k ? ', ' : '', link(t.id)]))))))),

      h('h2', { class: 'ab-h2' }, 'Quick recipes'),
      h('ul', { class: 'ab-recipes' },
        h('li', null, h('b', null, 'Send a big scan by email: '), link('pdf-merge'), ' the pages, then ', link('pdf-compress'), ' to make it smaller, and ', link('pdf-protect'), ' if it is private.'),
        h('li', null, h('b', null, 'Get photos ready for a website: '), link('batch-resize'), ' them, then ', link('batch-convert'), ' to WebP, and ', link('remove-metadata'), ' to drop the location.'),
        h('li', null, h('b', null, 'Share a screenshot that looks good: '), link('screenshot-studio'), ' for a background and shadow, ', link('blur-redact'), ' for anything private.'),
        h('li', null, h('b', null, 'Sign and return a form: '), link('pdf-sign'), ' to add your signature, then ', link('pdf-flatten'), ' so the answers stay fixed.'),
        h('li', null, h('b', null, 'Give a talk from a PDF: '), link('pdf-annotate'), ' to mark it up, then ', link('pdf-presentation'), ' to show it full screen with a timer.')),

      h('div', { class: 'ab-guide-head' },
        h('h2', { class: 'ab-h2', id: 'tool-guide' }, 'Tool guide'),
        h('p', null, 'Every tool, with what it does and how to use it, by group.')),
      filter, guideEl, emptyEl,

      h('div', { class: 'about-grid ab-bottom' },
        h('div', { class: 'prose' },
          h('h2', null, 'Questions'),
          h('div', { class: 'ab-faq' }, faq.map(([q, a]) => h('details', null, h('summary', null, q), h('p', null, a)))),
          h('h2', null, 'Good to know'),
          h('ul', null,
            h('li', null, 'Very large images are previewed at a lighter size while you edit, then saved at full resolution.'),
            h('li', null, 'PDF tools keep the real text of your pages, except Redact PDF, which turns pages into pictures on purpose so nothing hidden is left.'),
            h('li', null, 'Password limits on printing or copying are respected by most PDF apps, but not all of them.'))),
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
