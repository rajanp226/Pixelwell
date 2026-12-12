/* App Icon Generator: one image in, every iOS, watchOS, Android, macOS and web icon out, with the right
 * folders, Contents.json files and Android adaptive icon XML, in one ZIP. Uses the icon kit in image-to-ico.js. */
(function (PW) {
  'use strict';
  const h = PW.h;
  let K = null;
  async function kit() {
    if (K) return K;
    if (!PW.tools['image-to-ico']) await PW.loadScript('tools/image-to-ico.js');
    K = PW.tools['image-to-ico'].kit; return K;
  }

  // [size in points, scale, idiom, extra fields]
  const IOS = [
    [20, 2, 'iphone'], [20, 3, 'iphone'], [29, 2, 'iphone'], [29, 3, 'iphone'], [40, 2, 'iphone'], [40, 3, 'iphone'], [60, 2, 'iphone'], [60, 3, 'iphone'],
    [20, 1, 'ipad'], [20, 2, 'ipad'], [29, 1, 'ipad'], [29, 2, 'ipad'], [40, 1, 'ipad'], [40, 2, 'ipad'], [76, 1, 'ipad'], [76, 2, 'ipad'], [83.5, 2, 'ipad'],
    [60, 2, 'car'], [60, 3, 'car'],
    [1024, 1, 'ios-marketing'],
  ];
  const WATCH = [
    [24, 2, 'watch', { role: 'notificationCenter', subtype: '38mm' }], [27.5, 2, 'watch', { role: 'notificationCenter', subtype: '42mm' }],
    [29, 2, 'watch', { role: 'companionSettings' }], [29, 3, 'watch', { role: 'companionSettings' }],
    [33, 2, 'watch', { role: 'notificationCenter', subtype: '45mm' }],
    [40, 2, 'watch', { role: 'appLauncher', subtype: '38mm' }], [44, 2, 'watch', { role: 'appLauncher', subtype: '40mm' }], [46, 2, 'watch', { role: 'appLauncher', subtype: '41mm' }],
    [50, 2, 'watch', { role: 'appLauncher', subtype: '44mm' }], [51, 2, 'watch', { role: 'appLauncher', subtype: '45mm' }], [54, 2, 'watch', { role: 'appLauncher', subtype: '49mm' }],
    [86, 2, 'watch', { role: 'quickLook', subtype: '38mm' }], [98, 2, 'watch', { role: 'quickLook', subtype: '42mm' }], [108, 2, 'watch', { role: 'quickLook', subtype: '44mm' }],
    [117, 2, 'watch', { role: 'quickLook', subtype: '45mm' }], [129, 2, 'watch', { role: 'quickLook', subtype: '49mm' }],
    [1024, 1, 'watch-marketing'],
  ];
  const DENS = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];
  const MAC = [16, 32, 128, 256, 512];
  const PLATFORMS = [['ios', 'iOS and iPadOS'], ['watchos', 'watchOS'], ['android', 'Android'], ['macos', 'macOS'], ['web', 'Web / PWA']];
  const DEFAULTS = { platforms: ['ios', 'android', 'macos', 'web'], fit: 'contain', padding: 8, bg: '#ffffff', bgMode: 'color', adaptivePad: 0, legacy: 'rounded', mono: true, macShape: 'bigsur', mask: 'circle', name: 'AppIcon' };

  const fmtPt = (n) => (Number.isInteger(n) ? String(n) : String(n));
  const fileFor = (px) => 'Icon-' + px + '.png';

  /** Art on a square canvas. o.box overrides padding. */
  function art(src, px, o, extra) {
    return K.render(src.canvas, px, Object.assign({ fit: o.fit, padding: o.padding / 100, crisp: px <= 64 }, extra));
  }
  /** macOS Big Sur style: rounded body 824/1024 with a soft shadow, transparent around it. */
  function macIcon(src, px, o) {
    if (o.macShape === 'full') return art(src, px, o, { bg: o.bgMode === 'color' ? o.bg : null });
    const c = PW.createCanvas(px, px), x = PW.ctx2d(c), s = px / 1024, body = 824 * s, off = 100 * s, r = 185.4 * s;
    x.save(); x.shadowColor = 'rgba(0,0,0,0.3)'; x.shadowBlur = 20 * s; x.shadowOffsetY = 8 * s;
    x.fillStyle = o.bg; PW.roundRect(x, off, off, body, body, r); x.fill(); x.restore();
    x.save(); PW.roundRect(x, off, off, body, body, r); x.clip();
    x.fillStyle = o.bg; x.fillRect(off, off, body, body);
    const inner = Math.max(1, Math.round(body));
    x.drawImage(art(src, inner, o, { bg: null }), off, off, body, body);
    x.restore();
    return c;
  }
  function monochrome(fg) {
    const d = PW.getData(fg); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
    return PW.putData(d);
  }
  function contents(list) {
    return JSON.stringify({
      images: list.map(([pt, sc, idiom, extra]) => Object.assign({ filename: fileFor(Math.round(pt * sc)), idiom, scale: sc + 'x', size: fmtPt(pt) + 'x' + fmtPt(pt) }, extra || {})),
      info: { author: 'xcode', version: 1 },
    }, null, 2);
  }
  const XML_ADAPTIVE = (mono) => '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
    (mono ? '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n' : '') + '</adaptive-icon>\n';

  /** Build every file. progress(fraction, label) is optional. Returns [{ name, data }]. */
  async function buildPackage(src, o, progress) {
    await kit();
    const files = [], p = progress || (() => {}), has = (k) => o.platforms.includes(k);
    const fill = o.bg, legacyBg = o.bgMode === 'color' ? o.bg : null;
    const tick = async (f, label) => { p(f, label); await PW.nextFrame(); };
    if (has('ios')) {
      await tick(0.05, 'iOS icons');
      const done = new Set();
      for (const [pt, sc] of IOS) { const px = Math.round(pt * sc); if (done.has(px)) continue; done.add(px); files.push({ name: 'ios/AppIcon.appiconset/' + fileFor(px), data: await K.pngRGB(art(src, px, o, { bg: fill }), fill) }); }
      files.push({ name: 'ios/AppIcon.appiconset/Contents.json', data: contents(IOS) });
    }
    if (has('watchos')) {
      await tick(0.3, 'watchOS icons');
      const done = new Set();
      for (const [pt, sc] of WATCH) { const px = Math.round(pt * sc); if (done.has(px)) continue; done.add(px); files.push({ name: 'watchos/AppIcon.appiconset/' + fileFor(px), data: await K.pngRGB(art(src, px, o, { bg: fill }), fill) }); }
      files.push({ name: 'watchos/AppIcon.appiconset/Contents.json', data: contents(WATCH) });
    }
    if (has('android')) {
      await tick(0.5, 'Android icons');
      const box = (66 / 108) * (1 - (2 * o.adaptivePad) / 100);
      for (const [d, f] of DENS) {
        const dir = 'android/res/mipmap-' + d + '/', L = Math.round(48 * f), A = Math.round(108 * f);
        files.push({ name: dir + 'ic_launcher.png', data: await K.pngBytes(art(src, L, o, { bg: legacyBg || fill, shape: o.legacy === 'square' ? 'square' : 'rounded', radius: 0.18 })) });
        files.push({ name: dir + 'ic_launcher_round.png', data: await K.pngBytes(art(src, L, o, { bg: legacyBg || fill, shape: 'circle' })) });
        const fg = K.render(src.canvas, A, { fit: o.fit, box, crisp: false });
        files.push({ name: dir + 'ic_launcher_foreground.png', data: await K.pngBytes(fg) });
        if (o.mono) files.push({ name: dir + 'ic_launcher_monochrome.png', data: await K.pngBytes(monochrome(fg)) });
      }
      files.push({ name: 'android/res/mipmap-anydpi-v26/ic_launcher.xml', data: XML_ADAPTIVE(o.mono) });
      files.push({ name: 'android/res/mipmap-anydpi-v26/ic_launcher_round.xml', data: XML_ADAPTIVE(o.mono) });
      files.push({ name: 'android/res/values/ic_launcher_background.xml', data: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">' + o.bg.toUpperCase() + '</color>\n</resources>\n' });
      files.push({ name: 'android/playstore-icon.png', data: await K.pngRGB(art(src, 512, o, { bg: fill }), fill) });
    }
    if (has('macos')) {
      await tick(0.75, 'macOS icons');
      const set = [];
      for (const s of MAC) for (const sc of [1, 2]) {
        const px = s * sc, n = 'icon_' + s + 'x' + s + (sc === 2 ? '@2x' : '') + '.png', data = await K.pngBytes(macIcon(src, px, o));
        files.push({ name: 'macos/AppIcon.iconset/' + n, data }); files.push({ name: 'macos/AppIcon.appiconset/' + n, data });
        set.push({ filename: n, idiom: 'mac', scale: sc + 'x', size: s + 'x' + s });
      }
      files.push({ name: 'macos/AppIcon.appiconset/Contents.json', data: JSON.stringify({ images: set, info: { author: 'xcode', version: 1 } }, null, 2) });
    }
    if (has('web')) {
      await tick(0.9, 'Web icons');
      const wbg = o.bgMode === 'color' ? o.bg : null;
      files.push({ name: 'web/icon-192.png', data: await K.pngBytes(art(src, 192, o, { bg: wbg })) });
      files.push({ name: 'web/icon-512.png', data: await K.pngBytes(art(src, 512, o, { bg: wbg })) });
      files.push({ name: 'web/maskable-icon-512.png', data: await K.pngBytes(art(src, 512, o, { bg: fill, box: 0.6 * (1 - o.padding / 100) })) });
      files.push({ name: 'web/apple-touch-icon.png', data: await K.pngRGB(art(src, 180, o, { bg: fill }), fill) });
      files.push({ name: 'web/manifest-icons.json', data: JSON.stringify({ icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/maskable-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }, null, 2) });
    }
    files.push({ name: 'README.txt', data: readme(o) });
    p(1, 'Done');
    return files;
  }
  function readme(o) {
    const L = ['App icons made with Pocketnimbus. Everything was generated in your browser.', ''];
    if (o.platforms.includes('ios')) L.push('ios/AppIcon.appiconset: drag this folder into Assets.xcassets in Xcode (replace the existing AppIcon). Icons have no alpha channel, as Apple requires.');
    if (o.platforms.includes('watchos')) L.push('watchos/AppIcon.appiconset: goes into the watch app target\'s Assets.xcassets.');
    if (o.platforms.includes('android')) L.push('android/res: merge into app/src/main/res. Adaptive icons (Android 8+) use mipmap-anydpi-v26, older devices use the PNGs. playstore-icon.png is the 512 px store listing icon.');
    if (o.platforms.includes('macos')) L.push('macos/AppIcon.iconset: run "iconutil -c icns AppIcon.iconset" to get an .icns. macos/AppIcon.appiconset is the Xcode asset catalog version.');
    if (o.platforms.includes('web')) L.push('web: upload the PNGs and add the entries in manifest-icons.json to your web app manifest.');
    return L.join('\n') + '\n';
  }
  function countFiles(o) {
    const has = (k) => o.platforms.includes(k);
    const uniq = (l) => new Set(l.map(([pt, sc]) => Math.round(pt * sc))).size;
    return (has('ios') ? uniq(IOS) : 0) + (has('watchos') ? uniq(WATCH) : 0) + (has('android') ? DENS.length * (o.mono ? 4 : 3) + 1 : 0) + (has('macos') ? 20 : 0) + (has('web') ? 4 : 0);
  }

  PW.addStyle('app-icon-generator', `
    .aig-home { display: flex; flex-wrap: wrap; gap: 22px; justify-content: center; padding: 24px 14px; border-radius: 16px; background: linear-gradient(160deg, #1d3b37, #5f8a78 60%, #f3b38a); }
    .aig-app { display: grid; justify-items: center; gap: 7px; color: #fff; font: 500 11.5px/1.2 system-ui, sans-serif; text-shadow: 0 1px 2px rgba(0,0,0,.45); text-align: center; width: 92px; }
    .aig-app canvas { width: 72px; height: 72px; filter: drop-shadow(0 6px 10px rgba(0,0,0,.3)); }
    .aig-list { display: grid; gap: 10px; }
    .aig-plat { display: grid; gap: 6px; }
    .aig-plat b { font-size: 13px; }
    .aig-sizes { display: flex; flex-wrap: wrap; gap: 5px; }
  `);

  PW.define('app-icon-generator', {
    buildPackage, DEFAULTS, IOS, WATCH,
    mount(root) {
      const saved = PW.store.get('opts:app-icon-generator', {});
      const state = Object.assign({}, DEFAULTS, saved, { platforms: Array.isArray(saved.platforms) ? saved.platforms.slice() : DEFAULTS.platforms.slice() });
      const ex = { format: 'zip' };
      let src = null, panel, bar, homeEl, listEl, progress, token = 0;
      const save = PW.debounce(() => PW.store.set('opts:app-icon-generator', state), 400);
      const preview = PW.debounce(async () => {
        if (!src) return;
        const my = ++token; await kit(); if (my !== token) return;
        const S = 144;
        const mk = (label, canvas) => h('div', { class: 'aig-app' }, canvas, h('span', null, label));
        const ios = art(src, S, state, { bg: state.bg }); const ic = PW.createCanvas(S, S), ix = PW.ctx2d(ic); K.squircle(ix, 0, 0, S, S); ix.clip(); ix.drawImage(ios, 0, 0);
        // Android adaptive: background layer + foreground (66/108 safe zone), masked by the chosen launcher shape
        const ac = PW.createCanvas(S, S), ax = PW.ctx2d(ac);
        if (state.mask === 'circle') { ax.beginPath(); ax.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); } else if (state.mask === 'squircle') K.squircle(ax, 0, 0, S, S); else if (state.mask === 'rounded') PW.roundRect(ax, 0, 0, S, S, S * 0.22); else ax.rect(0, 0, S, S);
        ax.clip(); ax.fillStyle = state.bg; ax.fillRect(0, 0, S, S);
        const fg = K.render(src.canvas, Math.round(S * 108 / 72), { fit: state.fit, box: (66 / 108) * (1 - (2 * state.adaptivePad) / 100) });
        ax.drawImage(fg, -(fg.width - S) / 2, -(fg.height - S) / 2);
        PW.clear(homeEl).append(
          state.platforms.includes('ios') || state.platforms.includes('watchos') ? mk('iOS', ic) : null,
          state.platforms.includes('android') ? mk('Android', ac) : null,
          state.platforms.includes('android') ? mk('Android legacy', art(src, S, state, { bg: state.bg, shape: state.legacy === 'square' ? 'square' : 'rounded', radius: 0.18 })) : null,
          state.platforms.includes('macos') ? mk('macOS', macIcon(src, S, state)) : null,
          state.platforms.includes('web') ? mk('Web', art(src, S, state, { bg: state.bgMode === 'color' ? state.bg : null })) : null);
        if (!homeEl.children.length) homeEl.appendChild(h('span', { class: 'aig-app' }, 'Pick a platform'));
        PW.clear(listEl);
        const add = (label, sizes) => listEl.appendChild(h('div', { class: 'aig-plat' }, h('b', null, label), h('div', { class: 'aig-sizes' }, sizes.map((s) => h('span', { class: 'tag' }, s)))));
        const sizes = (l) => Array.from(new Set(l.map(([pt, sc]) => Math.round(pt * sc)))).sort((a, b) => a - b).map((n) => n + ' px');
        if (state.platforms.includes('ios')) add('iOS, iPadOS and CarPlay (no alpha)', sizes(IOS));
        if (state.platforms.includes('watchos')) add('watchOS (no alpha)', sizes(WATCH));
        if (state.platforms.includes('android')) add('Android launcher, round, adaptive (108 dp) and Play Store', DENS.map(([d, f]) => d + ' ' + Math.round(48 * f) + ' / ' + Math.round(108 * f)).concat(['Play 512']));
        if (state.platforms.includes('macos')) add('macOS iconset', MAC.map((s) => s + ' + @2x'));
        if (state.platforms.includes('web')) add('Web', ['192', '512', 'maskable 512', 'apple 180']);
        bar.estimate();
      }, 120);
      const sh = PW.shell(root, {
        title: 'Drop your app icon artwork', hint: 'A square image of 1024 px or more gives the sharpest results.', stage: false,
        onReady(sh) {
          homeEl = h('div', { class: 'aig-home' }); listEl = h('div', { class: 'aig-list' });
          sh.main.append(h('div', { class: 'out-card' }, h('h3', null, 'How it looks'), homeEl), h('div', { class: 'out-card' }, h('h3', null, 'Sizes in the ZIP'), listEl));
          kit().then((k) => k.dropOn(sh.main, (f) => sh.load(f)));
          let checks;
          panel = PW.ui.panel([
            { type: 'custom', render: () => { checks = h('div'); kit().then((k) => checks.appendChild(k.checks(state, 'platforms', PLATFORMS, onChange))); return h('div', { class: 'field' }, h('span', { class: 'field-label' }, h('span', null, 'Platforms')), checks); } },
            { type: 'note', text: (s) => countFiles(s) + ' images will be made.' },
            { type: 'seg', key: 'fit', label: 'Fit', options: [['contain', 'Fit inside'], ['cover', 'Fill and crop']] },
            { type: 'slider', key: 'padding', label: 'Padding', min: 0, max: 40, unit: '%', reset: 8 },
            { type: 'color', key: 'bg', label: 'Background colour', hint: 'iOS, watchOS and store icons always use it, since they cannot be transparent.', swatches: ['#ffffff', '#000000', '#1f1c18', '#2563eb', '#16a34a', '#e4572e'] },
            { type: 'seg', key: 'bgMode', label: 'Other icons', options: [['color', 'Use the colour'], ['transparent', 'Keep transparent']] },
            { type: 'section', label: 'Android' },
            { type: 'slider', key: 'adaptivePad', label: 'Extra adaptive padding', min: 0, max: 30, unit: '%', reset: 0, hint: 'Art already sits in the 66 dp safe zone of the 108 dp layer.' },
            { type: 'seg', key: 'legacy', label: 'Legacy icon shape', options: [['rounded', 'Rounded square'], ['square', 'Square']] },
            { type: 'toggle', key: 'mono', label: 'Themed icon layer', hint: 'Adds a monochrome layer for Android 13 themed icons.' },
            { type: 'seg', key: 'mask', label: 'Preview launcher mask', options: [['circle', 'Circle'], ['squircle', 'Squircle'], ['rounded', 'Rounded'], ['none', 'None']] },
            { type: 'section', label: 'macOS' },
            { type: 'seg', key: 'macShape', label: 'macOS style', options: [['bigsur', 'Rounded with margin'], ['full', 'Full bleed']] },
          ], state, onChange);
          sh.panelBody.appendChild(panel);
          progress = PW.ui.progress();
          bar = PW.ui.exportBar({
            state: ex, formats: ['zip'], label: 'Download ZIP', copy: false, extra: progress, estimate: false,
            getCanvas: async () => {
              if (!src) return null;
              if (!state.platforms.length) { PW.toast('Pick at least one platform.', 'error'); return null; }
              const files = await buildPackage(src, state, (f, l) => progress.set(f, l));
              progress.set(1, 'Zipping…'); const z = await PW.zip(files); progress.done(); return z;
            },
            fullName: () => (src ? src.base : 'app') + '-icons.zip',
          });
          sh.footer.appendChild(bar);
        },
        async onLoad(items) {
          src = items[0];
          if (src.width < 1024 || src.height < 1024) PW.toast('This image is smaller than 1024 px, so the largest icons will be upscaled.', 'error');
          preview();
        },
      });
      function onChange() { save(); panel.refresh(); preview(); }
      return { load: sh.load, state };
    },
    selfTest(t) {
      return (async () => {
        await kit();
        const src = t.sources['logo.png'];
        const o = Object.assign({}, DEFAULTS, { platforms: ['ios', 'watchos', 'android', 'macos', 'web'], bgMode: 'transparent' });
        const files = await buildPackage(src, o);
        const zip = await PW.zip(files), fflate = await PW.lib('fflate');
        const un = fflate.unzipSync(await t.blobBytes(zip)), names = Object.keys(un);
        const dec = (n) => new t.window.TextDecoder().decode(un[n]);
        const iosC = JSON.parse(dec('ios/AppIcon.appiconset/Contents.json')), watchC = JSON.parse(dec('watchos/AppIcon.appiconset/Contents.json'));
        const iosOk = iosC.images.every((im) => { const b = un['ios/AppIcon.appiconset/' + im.filename]; if (!b) return false; const info = K.pngInfo(b); const px = Math.round(parseFloat(im.size) * parseInt(im.scale, 10)); return info.w === px && info.h === px && info.colorType === 2; });
        const watchOk = watchC.images.every((im) => !!un['watchos/AppIcon.appiconset/' + im.filename]);
        const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
        const androidOk = Object.keys(dens).every((d) => { const a = un['android/res/mipmap-' + d + '/ic_launcher.png'], f = un['android/res/mipmap-' + d + '/ic_launcher_foreground.png']; return a && f && K.pngInfo(a).w === dens[d] && K.pngInfo(f).w === Math.round(dens[d] * 108 / 48); });
        const xml = new t.window.DOMParser().parseFromString(dec('android/res/mipmap-anydpi-v26/ic_launcher.xml'), 'application/xml');
        const macNames = names.filter((n) => n.startsWith('macos/AppIcon.iconset/'));
        const only = await buildPackage(src, Object.assign({}, DEFAULTS, { platforms: ['web'] }));
        const appleImg = await PW.loadImageElement(new t.window.Blob([un['ios/AppIcon.appiconset/Icon-1024.png']], { type: 'image/png' }));
        return [
          { name: 'iOS Contents.json files exist, right size, no alpha', ok: iosOk && iosC.images.length === IOS.length, info: iosC.images.length + ' entries' },
          { name: 'iOS 1024 has no transparent pixels', ok: t.stats(PW.cloneCanvas(appleImg)).transparent === 0 },
          { name: 'watchOS Contents.json files exist', ok: watchOk && watchC.images.some((i) => i.idiom === 'watch-marketing') },
          { name: 'Android mipmaps mdpi..xxxhdpi with 108 dp foregrounds', ok: androidOk },
          { name: 'adaptive icon XML parses', ok: !xml.querySelector('parsererror') && xml.documentElement.nodeName === 'adaptive-icon' && !!un['android/res/values/ic_launcher_background.xml'] },
          { name: 'macOS iconset has 10 files incl. 1024', ok: macNames.length === 10 && K.pngInfo(un['macos/AppIcon.iconset/icon_512x512@2x.png']).w === 1024 },
          { name: 'platform choice limits the output', ok: !only.some((f) => /^(ios|android|macos)\//.test(f.name)) && only.some((f) => f.name === 'web/maskable-icon-512.png') },
        ];
      })();
    },
  });
})(window.PW);
