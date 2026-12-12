"""Makes the PDF samples used by the PDF tool tests (run once: python3 tests/make-pdf-samples.py).

Needs reportlab (pip install reportlab). LibreOffice, if installed, also makes office.pdf from a short text.
  pages-10.pdf  10 numbered pages: page 4 is rotated 90 degrees, page 10 is US Letter landscape,
                page 2 holds the sample photo; title, author and keywords are set.
  report.pdf    a 3-page text report with headings and paragraphs (for text extraction and numbering).
  scan.pdf      3 pages that are each one large, high-quality JPEG (for compression).
  locked.pdf    a one-page PDF with the open password "pixel".
  office.pdf    a 2-page document written by LibreOffice (a different PDF writer).
"""
import os
import shutil
import subprocess
import tempfile

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, letter, landscape
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'samples')
TINTS = ['#e4572e', '#2f5d54', '#d9a66b', '#8fb8de', '#7a5a8c', '#c0504d', '#4f7cac', '#9bbb59', '#e4572e', '#2f5d54']


def pages10():
    c = canvas.Canvas(os.path.join(OUT, 'pages-10.pdf'), pagesize=A4, invariant=1)
    c.setTitle('Ten page test')
    c.setAuthor('Pixelwell tests')
    c.setSubject('Page tools')
    c.setKeywords('pixelwell, test')
    c.setCreator('Pixelwell make-pdf-samples')
    photo = ImageReader(os.path.join(OUT, 'photo.jpg'))
    for i in range(1, 11):
        size = landscape(letter) if i == 10 else A4
        c.setPageSize(size)
        if i == 4:
            c.setPageRotation(90)
        W, H = size
        c.setFillColor(HexColor(TINTS[i - 1]))
        c.rect(0, H - 110, W, 110, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont('Helvetica-Bold', 28)
        c.drawString(40, H - 70, 'Test page %d' % i)
        c.setFillColor(HexColor(TINTS[i - 1]))
        c.setFont('Helvetica-Bold', 220)
        c.drawCentredString(W / 2, H / 2 - 80, str(i))
        if i == 2:
            c.drawImage(photo, 60, 80, width=W - 120, height=(W - 120) * 1067 / 1600)
        c.setFillColor(HexColor('#555555'))
        c.setFont('Helvetica', 11)
        c.drawString(40, 40, 'Marker P%02d. This line is here so text tools can find page %d.' % (i, i))
        c.showPage()
        c.setPageRotation(0)
    c.save()


LOREM = ('Pixelwell keeps every file on your device. These pages are plain text so the text tools have '
         'something real to read: headings, paragraphs and a short list. The quick brown fox jumps over '
         'the lazy dog, and the five boxing wizards jump quickly.')


def report():
    c = canvas.Canvas(os.path.join(OUT, 'report.pdf'), pagesize=A4, invariant=1)
    c.setTitle('Quarterly garden report')
    c.setAuthor('Pixelwell tests')
    W, H = A4
    for p in range(1, 4):
        y = H - 30 * mm
        c.setFont('Helvetica-Bold', 20)
        c.drawString(25 * mm, y, 'Chapter %d: %s' % (p, ['Seeds', 'Water', 'Harvest'][p - 1]))
        y -= 14 * mm
        c.setFont('Helvetica', 11)
        for para in range(4):
            words = (LOREM + ' Paragraph %d of chapter %d.' % (para + 1, p)).split()
            line = ''
            for w in words:
                if c.stringWidth(line + ' ' + w, 'Helvetica', 11) > W - 50 * mm:
                    c.drawString(25 * mm, y, line.strip())
                    y -= 6 * mm
                    line = ''
                line += ' ' + w
            c.drawString(25 * mm, y, line.strip())
            y -= 10 * mm
        for k, item in enumerate(['Tomatoes', 'Basil', 'Courgettes']):
            c.drawString(30 * mm, y, '%d. %s' % (k + 1, item))
            y -= 6 * mm
        c.showPage()
    c.save()


def scan():
    c = canvas.Canvas(os.path.join(OUT, 'scan.pdf'), pagesize=A4, invariant=1)
    c.setTitle('Scanned pages')
    from PIL import Image
    tmp = tempfile.mkdtemp()
    for i, name in enumerate(['photo.jpg', 'portrait.jpg', 'photo2.jpg']):
        im = Image.open(os.path.join(OUT, name)).convert('RGB')
        path = os.path.join(tmp, '%d.jpg' % i)
        im.save(path, quality=97, subsampling=0)
        W, H = A4
        r = min((W - 40) / im.width, (H - 40) / im.height)
        c.drawImage(path, (W - im.width * r) / 2, (H - im.height * r) / 2, width=im.width * r, height=im.height * r)
        c.showPage()
    c.save()
    shutil.rmtree(tmp)


def locked():
    c = canvas.Canvas(os.path.join(OUT, 'locked.pdf'), pagesize=A4, encrypt='pixel', invariant=1)
    c.setFont('Helvetica-Bold', 30)
    c.drawString(60, 700, 'Locked sample')
    c.showPage()
    c.save()


def office():
    soffice = shutil.which('soffice')
    if not soffice:
        print('LibreOffice not found, office.pdf skipped')
        return
    tmp = tempfile.mkdtemp()
    src = os.path.join(tmp, 'office.txt')
    with open(src, 'w') as f:
        for i in range(1, 120):
            f.write('Office line %d. A document written by LibreOffice for the merge and watermark tests.\n' % i)
    subprocess.run([soffice, '--headless', '--convert-to', 'pdf', '--outdir', tmp, src], check=True, capture_output=True)
    shutil.copy(os.path.join(tmp, 'office.pdf'), os.path.join(OUT, 'office.pdf'))
    shutil.rmtree(tmp)


if __name__ == '__main__':
    pages10()
    report()
    scan()
    locked()
    office()
    for n in ['pages-10.pdf', 'report.pdf', 'scan.pdf', 'locked.pdf', 'office.pdf']:
        p = os.path.join(OUT, n)
        if os.path.exists(p):
            print(n, os.path.getsize(p))
