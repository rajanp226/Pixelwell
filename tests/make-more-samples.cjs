// Extra samples for the format converters and PDF tools: WebP, AVIF, BMP, SVG and a two-page PDF.
// Run: NODE_PATH=<dir with @napi-rs/canvas> node tests/make-more-samples.cjs
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const PDFLib = require(path.join(__dirname, '../vendor/pdf-lib/pdf-lib.min.js'));
const dir = path.join(__dirname, 'samples');

function scene(w, h, hue) {
  const c = createCanvas(w, h);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `hsl(${hue},70%,72%)`);
  g.addColorStop(1, `hsl(${hue + 40},60%,40%)`);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,240,200,.9)'; x.beginPath(); x.arc(w * 0.7, h * 0.3, h * 0.12, 0, 7); x.fill();
  x.fillStyle = `hsl(${hue + 120},35%,25%)`;
  x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.3, h * 0.45); x.lineTo(w * 0.55, h * 0.75); x.lineTo(w * 0.8, h * 0.5); x.lineTo(w, h * 0.8); x.lineTo(w, h); x.fill();
  return c;
}

function bmp24(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const row = Math.ceil(w * 3 / 4) * 4, size = 54 + row * h, b = Buffer.alloc(size);
  b.write('BM', 0); b.writeUInt32LE(size, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((h - 1 - y) * w + x) * 4, o = 54 + y * row + x * 3;
    b[o] = d[s + 2]; b[o + 1] = d[s + 1]; b[o + 2] = d[s];
  }
  return b;
}

(async () => {
  const a = scene(900, 600, 200);
  fs.writeFileSync(path.join(dir, 'sample.webp'), await a.encode('webp', 85));
  const b = scene(800, 500, 20);
  fs.writeFileSync(path.join(dir, 'sample.avif'), await b.encode('avif', { quality: 70 }));
  fs.writeFileSync(path.join(dir, 'sample.bmp'), bmp24(scene(640, 400, 300)));
  // a transparent PNG and an opaque JPEG for the PDF
  const jpg = await scene(1000, 650, 120).encode('jpeg', 88);
  const pngC = createCanvas(400, 400); const px = pngC.getContext('2d');
  px.fillStyle = '#e0552e'; px.beginPath(); px.arc(200, 200, 160, 0, 7); px.fill();
  px.fillStyle = '#fff'; px.font = 'bold 120px sans-serif'; px.textAlign = 'center'; px.textBaseline = 'middle'; px.fillText('P', 200, 210);
  const png = await pngC.encode('png');
  fs.writeFileSync(path.join(dir, 'vector.svg'),
`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f7a5b"/><stop offset="1" stop-color="#7fc4a4"/></linearGradient></defs>
  <rect x="8" y="8" width="224" height="144" rx="24" fill="url(#g)"/>
  <circle cx="80" cy="80" r="36" fill="#f6efe3"/>
  <path d="M140 110 L170 50 L200 110 Z" fill="#e0552e"/>
</svg>
`);
  const doc = await PDFLib.PDFDocument.create();
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const ji = await doc.embedJpg(jpg), pi = await doc.embedPng(png);
  const p1 = doc.addPage([595, 842]);
  p1.drawText('Pixelwell test document, page 1', { x: 50, y: 790, size: 20, font });
  p1.drawImage(ji, { x: 50, y: 380, width: 495, height: 322 });
  const p2 = doc.addPage([595, 842]);
  p2.drawText('Page 2 has a transparent PNG', { x: 50, y: 790, size: 20, font });
  p2.drawImage(pi, { x: 150, y: 350, width: 300, height: 300 });
  fs.writeFileSync(path.join(dir, 'document.pdf'), await doc.save());
  console.log('wrote sample.webp, sample.avif, sample.bmp, vector.svg, document.pdf');
})();
