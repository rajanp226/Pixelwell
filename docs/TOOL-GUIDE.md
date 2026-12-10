# Writing a Pixelwell tool

Every tool is one file, `tools/<id>.js`, loaded on demand when someone opens `#/t/<id>`.
The id, name, category, icon and one-line description live in `assets/js/registry.js`.
Everything runs in the browser. Nothing is uploaded and nothing is fetched from the network.

Read `tools/image-compress.js`, `tools/vignette.js` and `tools/image-crop.js` first. They are the reference tools.

## Ground rules

- Plain ES2020 in an IIFE: `(function (PW) { 'use strict'; ... })(window.PW);`. Classic script, no modules, no build step, works over `file://`.
- Always create canvases with `PW.createCanvas(w, h)` and encode with `PW.encode(canvas, format, { quality })`. Never `document.createElement('canvas')`, never `canvas.toBlob` directly. The tests replace these.
- Use `PW.loadImageElement(blobOrUrl)` to decode a Blob you made, `PW.readImage(file)` to turn a File into a source.
- Libraries: `await PW.lib('fflate' | 'gifenc' | 'gifuct' | 'exifr' | 'pdflib')` gives you `window.fflate`, `window.gifenc`, `window.gifuct`, `window.exifr`, `window.PDFLib`. Do not add other libraries.
- Tool-specific CSS: `PW.addStyle('<id>', cssText)` at the top of the file. Use the theme variables (`--ink`, `--ink-2`, `--muted`, `--faint`, `--line`, `--line-2`, `--paper`, `--paper-2`, `--surface`, `--surface-2`, `--persimmon`, `--pine`, `--ochre`, `--sky`, `--plum` and their `-soft` / `-ink` variants, `--r-sm`, `--r`, `--r-lg`, `--mono`, `--display`, `--font`, `--sh-1..3`, `--ease`, `--spring`). Do not edit `assets/css/style.css`, `core.js`, `ui.js` or `app.js`; if you really need a shared helper, put it in your tool file.
- Fonts for canvas text: `PW.FONTS` lists `[family, label]`. Bundled ones are Instrument Sans, Fraunces, Anton, Caveat, JetBrains Mono. Call `await PW.fontsReady('700 64px Anton')` before drawing with a web font.
- Icons: `PW.icon('lucide-name', size)`. Any Lucide name used as a quoted string in a tool file gets bundled when `node scripts/build-icons.mjs <lucide icons dir>` runs.
- Copy: short, plain, friendly. American spelling for UI words like "color" is fine but be consistent within a file (the site uses "colour" in prose and "Color" is acceptable in labels; prefer "colour"). No em dashes in UI text. No marketing fluff.
- Every option a user can set must actually do something, and must be reflected in the exported file.
- Preview fast, export full size. Process at the preview size while previewing (`ctx.final === false`, `ctx.scale` < 1 means the preview is smaller than the original, so scale pixel-based options like radius by `ctx.scale`). On export (`ctx.final === true`) you get the full-size source.

## The source object

```js
{ canvas, width, height, name, base, size, type, file, full? }
```
`full` is set on preview copies and points to the full-size source.

## Simple tools: `PW.simpleTool(spec)`

For "image in, options, image out". You get the dropzone, paste, the sample button, a before/after slider, zoom, a settings panel, presets, remembered options, the export bar (format, quality, size estimate, download, copy) and, with `multiple: true`, a thumbnail strip with reorder and "Download all as ZIP".

```js
PW.define('my-tool', PW.simpleTool({
  title: 'Drop a photo',            // dropzone heading
  hint: '...',                      // optional dropzone hint
  multiple: false, reorder: false,
  defaults: { amount: 50, mode: 'a' },
  presets: [{ label: 'Soft', values: { amount: 20 } }],
  controls: [ /* panel schema, see below */ ],
  compare: true,                    // before/after slider
  previewMax: 1400,
  formats: ['png', 'jpeg', 'webp', 'avif'], format: 'png', quality: 90, qualityControl: true,
  exportScale: false,               // adds 0.5x/1x/2x/3x export size
  suffix: '-edited',
  process(src, opts, ctx) { return canvas /* or ImageData, or a Promise of either */ },
  caption(src, out, opts) { return 'text under the image'; },
  setup(api) {}, onLoad(api) {}, afterRender(api, out, prev) {}, onOption(api, key) {},
  renderOnExport: false,
  selfTest(t) { return [{ name: '...', ok: true, info: '' }]; },   // see Testing
}));
```
`ctx = { scale, final, index, sources, ex, api }`. `ex` is the export state `{ format, quality, scale }`.
`api = { opts, ex, render(), lastBlob, exportBar, sources, selected, stage, panel, workspace, last, load(files, sample) }`.

## Panel schema (`PW.ui.panel(schema, state, onChange)`)

Each item: `{ type, key, label, hint, when(state) }` plus:

| type | extra fields |
|---|---|
| `slider` | `min, max, step, unit, reset` (double-click resets), `fmt(v)` |
| `number` | `min, max, step, unit` |
| `text`, `textarea` | `placeholder, maxlength, rows` |
| `select` | `options: [[value, label], ...]` or a function of state |
| `seg` | `options: [[value, label, icon?], ...]`, `iconOnly` |
| `color` | `swatches: ['#hex', ...]` |
| `toggle` | |
| `chips` | `options: [{ label, value, swatch?, thumb?, icon? }]`, `grid`, `apply(option, state)` (then `key` is just for highlighting) |
| `file` | `accept, button` (state gets a source object) |
| `button` | `label, icon, style, onClick(state, emit)` |
| `section` | `label, aside` |
| `note` | `text` (string or fn), `tone` |
| `row` | `items: [...]` (two or more controls side by side) |
| `custom` | `render(state, set) -> element`, `sync(el, state)` |

The returned element has `.refresh()` and `.set(key, value)`.

## Custom tools: `PW.shell(root, options)`

For anything that is not a single image out (several outputs, text output, ZIPs, PDFs, GIFs, a full editor, tools that start without a file):

```js
PW.define('my-tool', {
  mount(root, app) {
    let panel, bar;
    const state = { ... };
    const sh = PW.shell(root, {
      multiple: true, accept: 'image/*', title: 'Drop images', hint: '...',
      mode: 'image',        // or 'file' to receive raw File objects (metadata, GIF decoding, base64 of the exact bytes)
      wide: false, stage: true, start: false,
      onReady(sh) { /* build panel into sh.panelBody, export into sh.footer, extra UI into sh.main */ },
      async onLoad(items, sh) { /* items just added; sh.items is everything */ },
      onReset(sh) {},
    });
    return { load: sh.load, /* anything selfTest needs */ };
  },
  selfTest(t) { ... },
});
```
`mount` must return an object with `load(files, sampleSource)`. With `start: true` the workspace is built immediately (for generators that need no input, like placeholder images); `load` may then be a no-op.

UI building blocks (all on `PW.ui`): `stage()`, `panel()`, `exportBar({ state, formats, getCanvas, filename, onDownloadAll, ... })`, `progress()`, `fileStrip({ reorder, onAdd, onSelect, onRemove, onReorder })`, `cropBox(stage, rect, opts)`, `regions(stage, opts)`, `error(msg)`, `pickFiles({ multiple, accept })`.
Stage: `stage.show(canvas, beforeCanvasOrNull)`, `stage.caption(text)`, `stage.overlay` (absolutely positioned layer over the image, in % of the image box), `stage.toImage(pointerEvent) -> {x, y}` in canvas pixels, `stage.current()`.
The export bar also accepts a Blob from `getCanvas` (for ZIP/PDF/GIF/ICO downloads) and `fullName(format)` to set the whole file name; use `label` to rename the button and `formats: ['zip']`-style single entries to hide the format picker (a one-item list shows no picker).

Useful CSS classes already in the theme: `btn btn-primary|btn-soft|btn-ghost btn-sm|btn-lg btn-block`, `icon-btn`, `input`, `select`, `seg`, `chips`/`chip`, `panel-section`, `panel-note`, `out-card`, `code` (pre with copy), `kv` (two-column key/value table), `tag`, `grid-out` (responsive grid of result cards), `mono`, `tiny`.

Helpers on `PW`: `h(tag, props, ...children)`, `icon`, `$`, `$$`, `clear`, `debounce`, `rafThrottle`, `nextFrame`, `sleep`, `createCanvas`, `ctx2d(canvas, readFrequently)`, `cloneCanvas(src, w, h)`, `getData`, `putData`, `newImageData`, `encode`, `flatten(canvas, color)`, `encodeBMP`, `canEncode(fmt)`, `readImage`, `loadImageElement`, `makeSource(canvas, name)`, `readFileAs(file, 'text'|'dataurl'|'buffer')`, `isImageFile`, `baseName`, `extOf`, `fileName(base, fmt)`, `formatBytes`, `download(blob, name)`, `zip([{name, blob|data}])`, `copyText`, `copyImage`, `blobToDataURL`, `toast(msg, 'error'|'ok')`, `clamp`, `hexToRgb -> {r,g,b}`, `rgbToHex`, `rgbToHsl`, `hslToRgb`, `luma`, `px.copy/map/blur/convolve/grayscale/sharpen/sobel/histogram`, `rng(seed)`, `fit(w, h, maxW, maxH, allowUp)`, `roundRect(ctx, x, y, w, h, r)`, `wrapText(ctx, text, maxW)`, `checker(ctx, w, h, size)`, `store.get/set`, `sampleImage(w, h, variant)`, `FONTS`, `fontsReady(font)`, `addStyle(id, css)`, `MIME`, `EXT`, `FORMAT_LABEL`.

## Testing

`tests/run-tools.cjs` loads the real site in jsdom with a real canvas and, for every tool:

1. Simple tools: runs `process` once per option value (every select/seg/chips value, each toggle flipped, each slider at min and max, presets, a colour, a text, a file option) on a 360px sample. Each must return a non-empty canvas without throwing.
2. Mounts the tool and calls `load()` with a sample (or `def.testFiles: ['photo.jpg', ...]` for real files, `def.testSample: 'logo.png'` for a different sample source).
3. Runs `def.selfTest(t)` if present. Return an array (or a Promise of one) of `{ name, ok, info }`. `t` has `PW, window, document, files` (File objects by sample name), `sources` (decoded sample sources by name), `small(name, maxSide)` (a small source), `stats(canvas) -> { w, h, mean, transparent }`, `diff(a, b)` (0..1), `blobBytes(blob)`, `sleep(ms)`, `downloads` (every `PW.download` call is captured as `{ blob, name }`).

Custom tools must have a `selfTest` that checks the real output (file bytes, dimensions, pixel values), not just that nothing threw. Examples: an ICO file starts with `00 00 01 00` and lists the right sizes; a ZIP unzips with `fflate.unzipSync` to the right file names; a PDF starts with `%PDF` and pdf-lib reports the right page count; a GIF decodes back with gifuct to the right frame count; stripped metadata is gone when re-read with exifr.

Samples (in `tests/samples`, made by `tests/make-samples.cjs`): `photo.jpg` (1600×1067 with EXIF and GPS), `photo2.jpg`, `portrait.jpg`, `logo.png` (transparent), `white-bg.png`, `greenscreen.jpg`, `signature.jpg`, `screenshot.png`, `shot-top.png` + `shot-bottom.png` (300px overlap), `animation.gif` (8 frames), `icon-1..4.png`.

Run: `cd tests && npm install && node run-tools.cjs <id> <id>`.
Note: in the test runner, WebP and AVIF encoding return nothing (node canvas limitation), so test with PNG/JPEG.
