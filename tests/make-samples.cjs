const { createCanvas } = require('canvas');
const fs = require('fs');
const piexif = require('piexifjs');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const out = process.argv[2];
function landscape(w, h, seed) {
  const c = createCanvas(w, h), x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, h * .7); sky.addColorStop(0, '#f3b38a'); sky.addColorStop(.45, '#f6d7b0'); sky.addColorStop(1, '#cfe0da');
  x.fillStyle = sky; x.fillRect(0, 0, w, h);
  x.fillStyle = '#fff6e2'; x.beginPath(); x.arc(w * .68, h * .36, w * .05, 0, 7); x.fill();
  [['#9bb3a2', .55, .06, 1.3], ['#5f8a78', .63, .07, 2.1], ['#2f5d54', .72, .05, 3.3], ['#1d3b37', .83, .04, 4.7]].forEach(([col, b, a, f], k) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, h);
    for (let i = 0; i <= 64; i++) { const t = i / 64; x.lineTo(t * w, h * (b - a * Math.sin(t * Math.PI * f + k + seed))); }
    x.lineTo(w, h); x.fill();
  });
  x.fillStyle = '#c0392b'; x.fillRect(w * .15, h * .55, w * .08, h * .12); x.fillStyle = '#7a2a1e'; x.beginPath(); x.moveTo(w * .14, h * .55); x.lineTo(w * .19, h * .48); x.lineTo(w * .24, h * .55); x.fill();
  x.font = `bold ${Math.round(h / 14)}px sans-serif`; x.fillStyle = '#1d3b37'; x.fillText('ACCOUNT 4021-7788', w * .05, h * .12);
  const d = x.getImageData(0, 0, w, h); let s = seed * 9973 + 1;
  for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; const n = (s / 2147483647 - .5) * 14; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  x.putImageData(d, 0, 0); return c;
}
// 1. photo JPEG with EXIF + GPS
const photo = landscape(1600, 1067, 1);
let jpg = photo.toBuffer('image/jpeg', { quality: 0.92 }).toString('binary');
const exif = { '0th': { [piexif.ImageIFD.Make]: 'Pixelwell Test Cam', [piexif.ImageIFD.Model]: 'PW-1', [piexif.ImageIFD.Software]: 'make-samples', [piexif.ImageIFD.Orientation]: 1, [piexif.ImageIFD.Artist]: 'Sample Author' },
  Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2026:06:14 17:42:10', [piexif.ExifIFD.FNumber]: [28, 10], [piexif.ExifIFD.ExposureTime]: [1, 250], [piexif.ExifIFD.ISOSpeedRatings]: 200, [piexif.ExifIFD.FocalLength]: [35, 1], [piexif.ExifIFD.LensModel]: 'PW 35mm f/1.8' },
  GPS: { [piexif.GPSIFD.GPSLatitudeRef]: 'N', [piexif.GPSIFD.GPSLatitude]: [[43, 1], [39, 1], [1200, 100]], [piexif.GPSIFD.GPSLongitudeRef]: 'W', [piexif.GPSIFD.GPSLongitude]: [[79, 1], [23, 1], [3000, 100]] } };
jpg = piexif.insert(piexif.dump(exif), jpg);
fs.writeFileSync(out + '/photo.jpg', Buffer.from(jpg, 'binary'));
fs.writeFileSync(out + '/photo2.jpg', landscape(1600, 1067, 2).toBuffer('image/jpeg', { quality: 0.9 }));
fs.writeFileSync(out + '/portrait.jpg', landscape(900, 1350, 3).toBuffer('image/jpeg', { quality: 0.9 }));
// 2. transparent logo PNG
{ const c = createCanvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#e0552e'; x.beginPath(); x.arc(256, 256, 200, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 220px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('P', 256, 270);
  fs.writeFileSync(out + '/logo.png', c.toBuffer('image/png')); }
// 3. logo on white background (for remove background)
{ const c = createCanvas(800, 600), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600);
  x.fillStyle = '#1f6b5c'; x.beginPath(); x.arc(400, 300, 180, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(400, 300, 70, 0, 7); x.fill();
  x.fillStyle = '#e0552e'; x.font = 'bold 60px sans-serif'; x.textAlign = 'center'; x.fillText('LOGO', 400, 560);
  fs.writeFileSync(out + '/white-bg.png', c.toBuffer('image/png')); }
// 4. green screen
{ const c = createCanvas(1000, 700), x = c.getContext('2d'); x.fillStyle = '#16c440'; x.fillRect(0, 0, 1000, 700);
  x.fillStyle = '#d9a37a'; x.beginPath(); x.ellipse(500, 280, 120, 150, 0, 0, 7); x.fill();
  x.fillStyle = '#2f3e64'; x.beginPath(); x.ellipse(500, 650, 260, 230, 0, 0, 7); x.fill();
  x.fillStyle = '#3a2618'; x.beginPath(); x.ellipse(500, 170, 130, 70, 0, 0, 7); x.fill();
  fs.writeFileSync(out + '/greenscreen.jpg', c.toBuffer('image/jpeg', { quality: .92 })); }
// 5. signature on paper
{ const c = createCanvas(900, 400), x = c.getContext('2d'); x.fillStyle = '#f2eee4'; x.fillRect(0, 0, 900, 400);
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(120,100,70,${Math.random() * .08})`; x.fillRect(Math.random() * 900, Math.random() * 400, 2, 2); }
  x.strokeStyle = '#1b2a6b'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(120, 260);
  for (let t = 0; t < 1; t += .01) x.lineTo(120 + t * 640, 230 + Math.sin(t * 22) * 60 * (1 - t * .5) + Math.cos(t * 7) * 20);
  x.stroke(); x.beginPath(); x.moveTo(140, 300); x.lineTo(760, 290); x.lineWidth = 3; x.stroke();
  x.fillStyle = '#9a9488'; x.font = '18px sans-serif'; x.fillText('Signature', 120, 340);
  fs.writeFileSync(out + '/signature.jpg', c.toBuffer('image/jpeg', { quality: .9 })); }
// 6. screenshot-like UI
{ const c = createCanvas(1280, 800), x = c.getContext('2d'); x.fillStyle = '#fafafa'; x.fillRect(0, 0, 1280, 800);
  x.fillStyle = '#1f2937'; x.fillRect(0, 0, 1280, 64); x.fillStyle = '#fff'; x.font = 'bold 26px sans-serif'; x.fillText('Dashboard', 32, 42);
  for (let i = 0; i < 3; i++) { x.fillStyle = '#fff'; x.fillRect(32 + i * 410, 100, 380, 180); x.strokeStyle = '#e5e7eb'; x.strokeRect(32 + i * 410, 100, 380, 180);
    x.fillStyle = ['#2563eb', '#16a34a', '#dc2626'][i]; x.fillRect(56 + i * 410, 230, 300 * (0.4 + i * .2), 18); x.fillStyle = '#111'; x.font = '22px sans-serif'; x.fillText(['Revenue $48,210', 'Users 12,840', 'Errors 37'][i], 56 + i * 410, 150); }
  x.fillStyle = '#111'; x.font = '20px sans-serif'; for (let r = 0; r < 12; r++) x.fillText(`row ${r + 1}   jane.doe${r}@example.com   +1 416 555 01${10 + r}`, 40, 340 + r * 36);
  fs.writeFileSync(out + '/screenshot.png', c.toBuffer('image/png'));
  // overlapping halves for stitching
  const top = createCanvas(1280, 500); top.getContext('2d').drawImage(c, 0, 0);
  const bot = createCanvas(1280, 500); bot.getContext('2d').drawImage(c, 0, -300);
  fs.writeFileSync(out + '/shot-top.png', top.toBuffer('image/png')); fs.writeFileSync(out + '/shot-bottom.png', bot.toBuffer('image/png')); }
// 7. animated GIF
{ const w = 200, h = 140, enc = GIFEncoder();
  for (let f = 0; f < 8; f++) { const c = createCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#f6f2eb'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e0552e'; x.beginPath(); x.arc(30 + f * 20, 70 + Math.sin(f) * 30, 22, 0, 7); x.fill(); x.fillStyle = '#1f6b5c'; x.fillRect(0, 120, w, 20);
    const d = x.getImageData(0, 0, w, h).data; const pal = quantize(d, 32); enc.writeFrame(applyPalette(d, pal), w, h, { palette: pal, delay: 120 }); }
  enc.finish(); fs.writeFileSync(out + '/animation.gif', Buffer.from(enc.bytes())); }
// 8. small icons for sprite sheet
for (let i = 0; i < 4; i++) { const c = createCanvas(64, 64), x = c.getContext('2d'); x.fillStyle = ['#e0552e', '#1f6b5c', '#2f6fa8', '#c98a1b'][i];
  if (i % 2) x.fillRect(8, 8, 48, 48); else { x.beginPath(); x.arc(32, 32, 24, 0, 7); x.fill(); } fs.writeFileSync(out + `/icon-${i + 1}.png`, c.toBuffer('image/png')); }
// 9. webp and bmp-ish variants via png only (browser converts)
console.log(fs.readdirSync(out).join(' '));
