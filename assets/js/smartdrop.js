/* "Drop any file" on the home page: works out what kind of file it is and
   offers the tools that can open it. The file stays on this device and is
   handed straight to the tool page that is picked. */
(function () {
  const PW = window.PW;
  const h = PW.h;
  const IMG = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'svg', 'ico', 'tif', 'tiff', 'heic', 'heif'];
  const DOCS = { docx: ['word-to-pdf'], html: ['html-to-pdf'], htm: ['html-to-pdf'], md: ['markdown-to-pdf'], markdown: ['markdown-to-pdf'], txt: ['text-to-pdf', 'markdown-to-pdf'], pptx: ['powerpoint-to-pdf'] };
  const DOC_TOOLS = ['powerpoint-to-pdf', 'word-to-pdf', 'html-to-pdf', 'markdown-to-pdf', 'text-to-pdf'];
  const TOP_PDF = ['pdf-viewer', 'pdf-editor', 'pdf-studio', 'pdf-compress', 'pdf-merge', 'pdf-split', 'pdf-organize', 'pdf-to-jpg', 'pdf-sign', 'pdf-protect', 'pdf-to-text', 'pdf-to-excel', 'pdf-to-markdown', 'pdf-rotate', 'pdf-watermark', 'pdf-page-numbers'];
  const TOP_IMG = ['image-compress', 'image-resize', 'image-convert', 'remove-background', 'image-crop', 'images-to-pdf', 'image-rotate', 'image-watermark', 'remove-metadata', 'image-to-ico'];

  const ext = (f) => ((f.name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  function kindOf(f) {
    const e = ext(f), t = (f.type || '').toLowerCase();
    if (e === 'pdf' || t === 'application/pdf') return 'pdf';
    if (DOCS[e]) return e === 'htm' ? 'html' : e === 'markdown' ? 'md' : e;
    if (e === 'doc') return 'doc';
    if (e === 'ppt') return 'ppt';
    if (t.startsWith('image/') || IMG.includes(e)) return 'image';
    return 'other';
  }
  const LABEL = { pdf: 'PDF', image: 'Image', docx: 'Word document', pptx: 'PowerPoint file', ppt: 'Old PowerPoint file', html: 'Web page', md: 'Markdown file', txt: 'Text file', doc: 'Old Word document', other: 'File' };

  /** The tools that fit these files, best first. */
  function suggest(files) {
    const kind = kindOf(files[0]), e = ext(files[0]).replace('jpeg', 'jpg').replace('tiff', 'tif');
    const many = files.length > 1;
    const R = PW.REGISTRY;
    let ids = [];
    if (kind === 'pdf') {
      ids = (many ? ['pdf-merge', 'pdf-page-counter', 'pdf-compare'] : []).concat(TOP_PDF, R.filter((t) => t.id.startsWith('pdf-')).map((t) => t.id));
    } else if (kind === 'image') {
      const ok = R.filter((t) => t.cat !== 'pdf' && t.cat !== 'generate' && !t.id.startsWith('pdf-') && !DOC_TOOLS.includes(t.id)).map((t) => t.id);
      const exact = ok.filter((id) => id.startsWith(e + '-to-'));
      ids = exact.concat(many ? ['images-to-pdf', 'batch-compress', 'batch-resize'] : [], TOP_IMG, ok);
    } else if (DOCS[kind]) ids = DOCS[kind];
    const seen = new Set();
    return ids.filter((id) => !seen.has(id) && seen.add(id)).map(PW.toolMeta).filter(Boolean);
  }

  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  /** Build the drop card. onCategory(catId) lets the home page show a whole group. */
  function card(onCategory) {
    const out = h('div', { class: 'nb-drop-out', hidden: true, 'aria-live': 'polite' });
    const input = h('input', { type: 'file', multiple: true, hidden: true });
    const zone = h('div', { class: 'nb-drop', role: 'button', tabindex: '0', 'aria-label': 'Drop any file, or choose one' },
      h('span', { class: 'nb-drop-icon' }, PW.icon('upload', 26)),
      h('span', { class: 'nb-drop-text' }, h('b', null, 'Drop any file here'), h('small', null, 'or click to choose one. Images, PDFs, Word, PowerPoint, HTML, Markdown and text. I’ll show what you can do with it.')),
      input);
    const open = () => input.click();
    zone.addEventListener('click', (e) => { if (e.target !== input) open(); });
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    input.addEventListener('change', () => { if (input.files.length) show(Array.from(input.files)); input.value = ''; });

    function show(files) {
      const kind = kindOf(files[0]), list = suggest(files);
      PW.clear(out); out.hidden = false;
      const name = files.length > 1 ? files.length + ' files' : files[0].name;
      out.appendChild(h('p', { class: 'nb-drop-what' }, PW.icon(kind === 'pdf' ? 'file-text' : kind === 'image' ? 'image' : 'file', 16),
        h('b', null, name), ' · ' + LABEL[kind] + (files.length > 1 ? 's' : '') + ' · ' + size(files.reduce((a, f) => a + (f.size || 0), 0))));
      if (!list.length) {
        out.appendChild(h('p', { class: 'nb-drop-none' }, kind === 'doc' || kind === 'ppt'
          ? (kind === 'doc' ? 'This is an old .doc file. Open it in Word or Google Docs, save it as .docx, then drop it here again.' : 'This is an old .ppt file. Open it in PowerPoint or Google Slides, save it as .pptx, then drop it here again.')
          : 'Pocketnimbus can’t open this kind of file yet. It works with images, PDFs, Word (.docx), PowerPoint (.pptx), HTML, Markdown and text files.'));
        return;
      }
      out.appendChild(h('p', { class: 'nb-drop-ask' }, 'What would you like to do?'));
      const grid = h('div', { class: 'nb-drop-tools' });
      const add = (t) => {
        const cat = PW.category(t.cat);
        const b = h('button', { type: 'button', class: 'nb-drop-tool tint-' + cat.tint },
          h('span', { class: 'ti' }, PW.icon(t.icon, 18)), h('span', null, h('b', null, t.name), h('small', null, t.blurb)));
        b.addEventListener('click', () => { PW.handoff = files.slice(); location.hash = '#/t/' + t.id; });
        grid.appendChild(b);
      };
      list.slice(0, 9).forEach(add);
      out.appendChild(grid);
      if (list.length > 9) {
        const more = h('button', { type: 'button', class: 'btn btn-soft nb-drop-more' }, 'Show all ' + list.length + ' tools that fit');
        more.addEventListener('click', () => { list.slice(9).forEach(add); more.remove(); });
        out.appendChild(more);
      }
      if (onCategory && (kind === 'pdf' || kind === 'image') && out.scrollIntoView) out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    /* drag a file anywhere over the home page */
    let depth = 0;
    const isFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    const onEnter = (e) => { if (!isFiles(e) || !zone.isConnected) return; e.preventDefault(); depth++; zone.classList.add('over'); };
    const onOver = (e) => { if (isFiles(e) && zone.isConnected) e.preventDefault(); };
    const onLeave = () => { if (--depth <= 0) { depth = 0; zone.classList.remove('over'); } };
    const onDrop = (e) => {
      if (!zone.isConnected) { cleanup(); return; }
      if (!isFiles(e)) return;
      e.preventDefault(); depth = 0; zone.classList.remove('over');
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) show(files);
    };
    function cleanup() { ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((t, i) => document.removeEventListener(t, [onEnter, onOver, onLeave, onDrop][i])); }
    document.addEventListener('dragenter', onEnter); document.addEventListener('dragover', onOver);
    document.addEventListener('dragleave', onLeave); document.addEventListener('drop', onDrop);
    window.addEventListener('hashchange', function once() { cleanup(); window.removeEventListener('hashchange', once); });

    return { el: h('div', { class: 'nb-dropwrap' }, zone, out), show };
  }

  PW.smartDrop = { card, suggest, kindOf };
})();
