# Pocketnimbus

_Formerly called Pixelwell. The repository keeps its old name for now._

101 image tools and 60 PDF tools that run entirely in your browser. Compress, convert, resize, crop, edit, add effects, make mockups, favicons and GIFs, merge, split, compress, crop, resize and number PDFs, redact, sign, annotate, compare, lock and unlock, present and make booklets, manage attachments, read, organize, date-stamp and snapshot PDFs, count pages and measure page sizes, turn PDFs into JPG, PNG, WebP, text, Markdown, Excel or web pages and Word, PowerPoint, text, Markdown or HTML into PDFs, write on PDFs, check a PDF's version, fonts, structure, colours and what takes up its size, open any PDF in the PDF Studio, generate backgrounds and patterns, remove backgrounds, read or strip metadata, and more. Nothing is uploaded: every image and PDF stays on your device, and the site works offline.

- Plain HTML, CSS and JavaScript. No build step, no server code, no tracking, no network requests.
- Every library is bundled in `vendor/` with its licence.
- Each tool is one file in `tools/`, loaded only when you open it.

## Run it

**Windows (nothing to install):** double-click `run.bat`. It starts a small local server using PowerShell, which comes with Windows, and opens the site in your browser. Close the black window to stop it.

**Any computer:** you can also just double-click `index.html`. Everything works from the file too; a local server is only a little more reliable in some browsers.

**macOS or Linux with Node.js:** `node scripts/serve.mjs` then open http://localhost:8765/

**Python:** `python3 -m http.server 8765` in this folder, then open http://localhost:8765/

## Put it online

It is a static site, so any static host works. Upload the whole folder as it is.

- **GitHub Pages:** in the repository settings, open Pages, choose "Deploy from a branch", pick a branch (`main`, or a `gh-pages` copy of it) and `/ (root)`, and save. The site appears at `https://<user>.github.io/<repo>/`. The `.nojekyll` file is already there.
- **Netlify:** drag the folder onto app.netlify.com/drop, or connect the repository. `netlify.toml` already sets the publish folder and useful headers. No build command is needed.
- **Cloudflare Pages, Vercel, any web server:** publish the folder root. No build command, no output directory other than the root.

Links use the `#/t/<tool-id>` form, so no server rewrites are needed.

## The tools

| Group | Tools |
|---|---|
| Optimize and batch | Image Compressor, Image Converter, Image Resizer, Batch Processor, Images to PDF, GIF Maker, GIF Frame Extractor, Image to Base64, Image Optimizer, Batch Resize, Batch Convert, Batch Compress, Batch Rotate, Batch Crop to Ratio, Rotate Flip and Crop |
| PDF tools | Merge PDF, Split PDF, Compress PDF, Rotate PDF Pages, Delete PDF Pages, Reorder PDF Pages, Extract PDF Pages, Add Page Numbers, Watermark PDF, PDF to Text, Header and Footer, Remove PDF Metadata, Crop PDF, Add PDF Margins, Resize PDF Pages, N-up PDF, Interleave PDFs, Delete Blank Pages, Flatten PDF, Text to PDF, Reverse PDF, Odd or Even Pages, Duplicate PDF Pages, Bates Numbering, PDF Word Counter, PDF Info, PDF Booklet, Markdown to PDF, Redact PDF, Sign PDF, Protect PDF, Unlock PDF, Restrict PDF, Change PDF Password, Compare PDFs, Annotate PDF, HTML to PDF, PDF to HTML, PDF Attachments, PDF Presentation, PDF to JPG, PDF to PNG, PDF to WebP, PDF Viewer, Organize PDF, Add Date to PDF, PDF Screenshot, PDF Page Counter, PDF Page Sizes, Word to PDF |
| Formats and PDF | JPG to PNG, PNG to JPG, JPG to WebP, PNG to WebP, WebP to JPG, WebP to PNG, AVIF to JPG, AVIF to PNG, BMP to PNG, GIF to PNG, SVG to PNG, PDF to Images, Extract Images from PDF |
| Edit and adjust | Photo Editor, Image Cropper, Rotate and Flip, Blur Image, Sharpen Image, Vignette, Film Grain, Webcam Photo |
| Quick adjustments | Grayscale, Sepia, Invert Colours, Posterize, Threshold, Emboss, Colorize, Gamma Correction, Hue Shift, Solarize, Pixelate, Flip Image |
| Effects and filters | Photo Filters, Image Effects, Duotone, Halftone, Photo to Sketch, Edge Detection, Pixel Art Maker, Colour Vision Simulator, Colour Vision Grid |
| Compose and layout | Image Combiner, Screenshot Stitcher, Side-by-Side Stitcher, Image Splitter, Contact Sheet, Sprite Sheet Generator, Image Compare, Border and Frame, Rounded Corners, Avatar Crop |
| Frames and mockups | Screenshot Studio, Browser and Window Frame, Device Mockup, Mac Window Frame, Windows-Style Frame, Browser Mockup, Phone Mockup, Laptop Mockup |
| Icons and web | Favicon Generator, Text Favicon, Image to ICO, App Icon Generator, Placeholder Image, Palette Extractor, Colour Picker |
| Cutouts and backgrounds | Remove Solid Background, Remove White Background, Green Screen Remover, Signature Extractor |
| Text and fun | Meme Maker, Add Text, Add Caption, Watermark, ASCII Art |
| Inspect and privacy | Metadata Viewer, Remove Metadata, Blur and Redact, Image Dimensions, Image Viewer |
| Generators | Background Generator, Mesh Gradient, Pattern Generator, Noise Texture, CSS Pattern Maker |

The home page lists every tool with search (press `/`), and `Ctrl+K` (or `Cmd+K`) opens a quick tool switcher from anywhere.

## Project layout

```
index.html            the page shell
assets/css/style.css  the design system (light theme)
assets/css/nimbus.css the animated look: water, ripples, cursor glow, scroll reveals
assets/js/core.js     helpers: DOM, image reading and encoding, pixel operations, ZIP, storage
assets/js/ui.js       UI kit: dropzone, settings panel, preview stage, export bar, crop box, simple-tool runner
assets/js/registry.js the list of tools (id, name, group, icon, description)
assets/js/app.js      home page, tool pages, About page and tool guide, search, router
assets/js/fx.js       the animations (water hero, ripples, tilt, counters, scroll reveals)
assets/js/smartdrop.js the "drop any file" card that suggests the tools that fit
assets/js/guide.js    one line on how to use each tool, for the About page
assets/js/icons.js    Lucide icons used by the site (generated)
tools/<id>.js         one file per tool
tools/_pdf-kit.js     shared code for the PDF tools (page grid, previews, text and page placement)
tools/_pdf-crypt.js   PDF password locking and unlocking (RC4 and AES), used by the password tools
tools/_pdf-pages-out.js  shared code for PDF to JPG, PDF to PNG and PDF to WebP
tools/_pdf-scan.js    reads a PDF's insides for the Version, Fonts, Structure, Colour Space and Size tools
vendor/               bundled libraries and fonts, each with its licence
tests/                headless tests for every tool
docs/TOOL-GUIDE.md    how to write a tool
run.bat, scripts/     local servers and the icon build script
```

## Add a tool

1. Add a line to `assets/js/registry.js` with the id, name, group, Lucide icon name and a one-line description.
2. Create `tools/<id>.js`. Most tools are a few dozen lines with `PW.simpleTool`; see `docs/TOOL-GUIDE.md` and the reference tools `tools/vignette.js` and `tools/image-crop.js`.
3. Add a one-line "how to use" to `assets/js/guide.js`, so the tool shows up properly in the tool guide on the About page.
4. If you used new icons, rebuild the icon file: `npm i lucide-static` somewhere, then `node scripts/build-icons.mjs <path to lucide-static/icons>`.

## Tests

```
cd tests
npm install
node run-tools.cjs            # every tool
node run-tools.cjs vignette   # just one
```

The runner loads the real site in jsdom with a real canvas. For every tool it tries each option value, mounts the tool with a sample image, and runs the tool's own checks on the output (pixel values, file bytes, ZIP and PDF contents, GIF frames, and so on). Sample images and PDFs are in `tests/samples`; `tests/make-pdf-samples.py` rebuilds the PDFs (needs Python with reportlab and Pillow, and LibreOffice for `office.pdf`). WebP and AVIF encoding cannot be tested in Node, so those paths are covered only in real browsers.

## Browser support

Current Chrome, Edge, Firefox and Safari. PDF pages are drawn with pdf.js and PDFs are edited with pdf-lib. Password-locked PDFs can be read by PDF to Text and PDF to Images if you know the password, but the editing tools cannot change them. Page numbers and watermarks use the standard PDF fonts, which cover Latin letters only; a PDF that relies on fonts it does not embed is drawn with your system's fonts. Webcam Photo needs camera permission and a secure page (https or localhost, which run.bat gives you). AVIF export appears only in browsers that can encode it (Chrome and Edge at the time of writing); WebP export is not available in older Safari versions. The site hides formats your browser cannot save.

## Credits and licences

Pocketnimbus's own code is released under the MIT licence (see `LICENSE`). Bundled third-party software and fonts keep their own licences, listed in `THIRD_PARTY.md`.
