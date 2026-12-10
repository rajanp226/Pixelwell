// Loads index.html in jsdom (with node-canvas) and checks the home page renders.
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push(e.message); });
vc.on('error', (e) => errors.push(String(e)));
JSDOM.fromFile(path.join(root, 'index.html'), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, url: 'file://' + root + '/index.html' })
  .then((dom) => new Promise((r) => dom.window.addEventListener('load', () => setTimeout(() => r(dom), 300))))
  .then((dom) => {
    const d = dom.window.document;
    const cards = d.querySelectorAll('.tool-card').length;
    console.log('tools registered:', dom.window.PW.REGISTRY.length, '| cards on home:', cards, '| category chips:', d.querySelectorAll('.cat-chip').length);
    console.log('errors:', errors.length ? errors : 'none');
    process.exit(errors.length || cards < 50 ? 1 : 0);
  });
