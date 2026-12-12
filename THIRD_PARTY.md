# Third-party software and fonts

Everything below is bundled in `vendor/` so the site works offline. Each folder holds the original licence text.

| Component | Version | Licence | Used for | Files |
|---|---|---|---|---|
| pdf.js (pdfjs-dist, legacy build) | 3.11.174 | Apache-2.0 | PDF to Images, Extract Images from PDF, PDF to Text and the previews in every PDF tool | `vendor/pdfjs/` |
| pdf-lib | 1.17.1 | MIT | Images to PDF, Contact Sheet PDF, Extract Images from PDF and the PDF tools | `vendor/pdf-lib/` |
| fflate | 0.8.4 | MIT | ZIP downloads | `vendor/fflate/` |
| gifenc | 1.0.3 | MIT | GIF Maker, GIF export | `vendor/gifenc/` |
| gifuct-js | 2.1.2 | MIT | GIF Frame Extractor | `vendor/gifuct/` |
| exifr | 7.1.3 | MIT | Metadata Viewer, Remove Metadata | `vendor/exifr/` |
| Lucide icons (lucide-static) | 1.89.0 | ISC | Interface icons (`assets/js/icons.js`) | `vendor/LICENSE-lucide.txt` |
| Fraunces | variable | SIL Open Font License 1.1 | Display type | `vendor/fonts/` |
| Instrument Sans | variable | SIL Open Font License 1.1 | Interface type | `vendor/fonts/` |
| JetBrains Mono | variable | SIL Open Font License 1.1 | Numbers and code | `vendor/fonts/` |
| Anton | 400 | SIL Open Font License 1.1 | Meme text | `vendor/fonts/` |
| Caveat | variable | SIL Open Font License 1.1 | Handwritten captions | `vendor/fonts/` |

gifenc, gifuct-js and fflate were bundled into browser scripts with esbuild without changes to their code.
