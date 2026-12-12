/*!
 * Pixelwell tool list. Each entry's code lives in tools/<id>.js and is loaded on demand.
 * To add a tool: add an entry here, then create tools/<id>.js (see README).
 */
(function (PW) {
  'use strict';

  PW.CATEGORIES = [
    { id: 'optimize', name: 'Optimize & batch', short: 'Optimize', icon: 'package', tint: 'pine', blurb: 'Smaller files, the right size, many at once.' },
    { id: 'convert', name: 'Formats & PDF', short: 'Formats', icon: 'file-image', tint: 'plum', blurb: 'One-click conversions, SVG to PNG, and images in and out of PDFs.' },
    { id: 'pdf', name: 'PDF tools', short: 'PDF', icon: 'file-text', tint: 'persimmon', blurb: 'Merge, split, compress, number and tidy up PDFs, page by page.' },
    { id: 'edit', name: 'Edit & adjust', short: 'Edit', icon: 'sliders-horizontal', tint: 'persimmon', blurb: 'Crop, rotate, retouch and fine-tune.' },
    { id: 'adjust', name: 'Quick adjustments', short: 'Adjust', icon: 'contrast', tint: 'sky', blurb: 'One job each: grayscale, invert, hue, gamma and more.' },
    { id: 'effects', name: 'Effects & filters', short: 'Effects', icon: 'sparkles', tint: 'plum', blurb: 'Looks, textures and stylised treatments.' },
    { id: 'compose', name: 'Compose & layout', short: 'Compose', icon: 'layout-grid', tint: 'ochre', blurb: 'Join, split, frame and arrange images.' },
    { id: 'frames', name: 'Frames & mockups', short: 'Mockups', icon: 'app-window', tint: 'sky', blurb: 'Present screenshots beautifully.' },
    { id: 'web', name: 'Icons & web', short: 'Web', icon: 'globe', tint: 'pine', blurb: 'Favicons, app icons, sprites and data URIs.' },
    { id: 'cutout', name: 'Cutouts & backgrounds', short: 'Cutouts', icon: 'scissors', tint: 'persimmon', blurb: 'Remove backgrounds and lift out subjects.' },
    { id: 'text', name: 'Text & fun', short: 'Text', icon: 'type', tint: 'ochre', blurb: 'Captions, memes, watermarks and ASCII art.' },
    { id: 'privacy', name: 'Inspect & privacy', short: 'Privacy', icon: 'shield-check', tint: 'sky', blurb: 'See what a file reveals, and hide it.' },
    { id: 'generate', name: 'Generators', short: 'Generate', icon: 'wallpaper', tint: 'ochre', blurb: 'Backgrounds, gradients, patterns and textures from scratch.' },
  ];

  // id, name, category, icon, one-line description, extra search keywords
  const T = [
    // Convert & optimize
    ['image-compress', 'Image Compressor', 'optimize', 'file-down', 'Shrink file size with a live before-and-after preview.', 'reduce size smaller jpeg webp avif quality'],
    ['image-convert', 'Image Converter', 'optimize', 'repeat-2', 'Convert between PNG, JPG, WebP, AVIF and BMP, one file or many.', 'png to jpg jpg to png webp avif bmp format batch'],
    ['image-resize', 'Image Resizer', 'optimize', 'scaling', 'Resize by pixels, percent or preset, with the aspect ratio locked.', 'scale dimensions width height social sizes batch'],
    ['batch-images', 'Batch Processor', 'optimize', 'layers', 'Resize, convert, compress and rename many images into one ZIP.', 'bulk folder zip rename many'],
    ['images-to-pdf', 'Images to PDF', 'optimize', 'file-text', 'Combine images into one PDF with page size, margins and order.', 'pdf document scan combine'],
    ['gif-maker', 'GIF Maker', 'optimize', 'film', 'Turn a sequence of images into an animated GIF.', 'animation animated loop frames'],
    ['gif-frames', 'GIF Frame Extractor', 'optimize', 'images', 'Split an animated GIF into frames, as PNGs or a sprite strip.', 'extract frames gif split'],
    ['image-to-base64', 'Image to Base64', 'optimize', 'binary', 'Encode an image as a data URI, HTML, CSS or Markdown, and back.', 'data uri encode decode embed'],

    // Edit & adjust
    ['photo-editor', 'Photo Editor', 'edit', 'wand-sparkles', 'Adjust, filter, crop, draw, annotate and layer, with full undo.', 'edit photo exposure contrast draw text shapes layers'],
    ['image-crop', 'Image Cropper', 'edit', 'crop', 'Crop with handles, aspect presets and exact pixel values.', 'cut trim aspect ratio square'],
    ['image-rotate', 'Rotate & Flip', 'edit', 'rotate-cw', 'Rotate, flip and straighten, with auto-fill or expand.', 'rotate flip mirror straighten level angle'],
    ['blur-image', 'Blur Image', 'edit', 'droplets', 'Soft blur, motion blur or a tilt-shift focus band.', 'blur gaussian soften tilt shift motion background'],
    ['sharpen-image', 'Sharpen Image', 'edit', 'focus', 'Bring back detail with a controllable unsharp mask.', 'sharpen crisp detail unsharp'],
    ['vignette', 'Vignette', 'edit', 'circle-dot', 'Darken or lighten the edges to draw the eye inward.', 'vignette edges fade focus'],
    ['film-grain', 'Film Grain', 'edit', 'sparkle', 'Add fine analog grain in mono or colour.', 'grain noise analog film texture'],

    // Effects & filters
    ['image-filters', 'Photo Filters', 'effects', 'aperture', 'Sixteen hand-tuned film looks with adjustable strength.', 'filter preset look noir warm matte vintage'],
    ['image-effects', 'Image Effects', 'effects', 'sparkles', 'Twenty-eight effects, from duotone and halftone to glitch, each with settings.', 'grayscale sepia invert posterize threshold solarize emboss glitch duotone halftone sketch edges'],
    ['duotone', 'Duotone', 'effects', 'blend', 'Map shadows and highlights to two colours.', 'duotone two tone color gradient map'],
    ['halftone', 'Halftone', 'effects', 'grip', 'Comic and print-style dot screens in mono or CMYK.', 'halftone dots comic print cmyk pop art'],
    ['photo-to-sketch', 'Photo to Sketch', 'effects', 'pencil', 'Turn a photo into pencil, charcoal or coloured-pencil art.', 'sketch pencil drawing charcoal'],
    ['edge-detection', 'Edge Detection', 'effects', 'scan-line', 'Find outlines with Sobel, Prewitt or Laplacian operators.', 'edges outline sobel line art'],
    ['pixel-art', 'Pixel Art Maker', 'effects', 'grid-3x3', 'Blocky pixel art with retro palettes and dithering.', 'pixelate 8-bit retro palette dither mosaic'],
    ['color-blindness', 'Colour Vision Simulator', 'effects', 'eye', 'See an image the way people with colour vision deficiencies do.', 'color blind protanopia deuteranopia tritanopia accessibility'],

    // Compose & layout
    ['image-combine', 'Image Combiner', 'compose', 'columns-2', 'Join images side by side, stacked or in a grid.', 'merge join combine collage side by side'],
    ['stitch-images', 'Screenshot Stitcher', 'compose', 'panels-top-left', 'Stitch screenshots into one long image, trimming overlaps.', 'stitch long screenshot scroll vertical horizontal'],
    ['image-split', 'Image Splitter', 'compose', 'grid-2x2', 'Cut an image into a grid of tiles or a carousel.', 'split slice tiles grid instagram carousel'],
    ['contact-sheet', 'Contact Sheet', 'compose', 'layout-grid', 'Lay out many images in a labelled grid.', 'contact sheet thumbnails proof grid'],
    ['sprite-sheet', 'Sprite Sheet Generator', 'compose', 'boxes', 'Pack icons or frames into one PNG, with CSS and JSON.', 'sprite atlas css json game'],
    ['image-compare', 'Image Compare', 'compose', 'git-compare', 'Compare two images with a slider, onion skin or difference view.', 'diff compare before after difference'],
    ['add-border', 'Border & Frame', 'compose', 'square', 'Add borders, padding, mats, shadows and polaroid frames.', 'border frame padding polaroid mat shadow'],
    ['rounded-corners', 'Rounded Corners', 'compose', 'square-dashed', 'Round the corners, or make a squircle, with transparency.', 'rounded corners radius squircle transparent'],
    ['circle-crop', 'Avatar Crop', 'compose', 'circle-user', 'Crop to a circle or shape for avatars, with a ring.', 'circle avatar profile picture round'],

    // Frames & mockups
    ['screenshot-studio', 'Screenshot Studio', 'frames', 'monitor', 'Backgrounds, padding, shadows, tilt, frames and annotations.', 'screenshot beautify background shadow annotate'],
    ['window-frame', 'Browser & Window Frame', 'frames', 'app-window', 'Wrap a screenshot in a browser, macOS or Windows window.', 'browser mockup mac window chrome safari'],
    ['device-mockup', 'Device Mockup', 'frames', 'smartphone', 'Place a screenshot on a phone, tablet or laptop.', 'phone laptop tablet device mockup'],

    // Icons & web
    ['favicon-generator', 'Favicon Generator', 'web', 'badge', 'favicon.ico, PNGs, Apple and PWA icons from an image or letter.', 'favicon ico apple touch manifest pwa letter emoji'],
    ['image-to-ico', 'Image to ICO', 'web', 'file-image', 'Make a multi-size Windows .ico file.', 'ico icon windows'],
    ['app-icon-generator', 'App Icon Generator', 'web', 'layout-dashboard', 'Every iOS and Android launcher size from one image.', 'app icon ios android mipmap adaptive'],
    ['placeholder-image', 'Placeholder Image', 'web', 'image-plus', 'Dummy images of any size in PNG, JPG, WebP or SVG.', 'placeholder dummy mock size'],
    ['image-palette', 'Palette Extractor', 'web', 'palette', 'Pull the main colours and export them as CSS, Tailwind or JSON.', 'color palette extract dominant css tailwind'],

    // Cutouts & backgrounds
    ['remove-background', 'Remove Solid Background', 'cutout', 'eraser', 'Make a plain or white background transparent.', 'remove background transparent white cutout'],
    ['green-screen', 'Green Screen Remover', 'cutout', 'clapperboard', 'Key out green or blue with spill suppression.', 'chroma key green screen blue'],
    ['signature-extractor', 'Signature Extractor', 'cutout', 'signature', 'Lift a signature off paper as a clean transparent PNG.', 'signature sign handwriting transparent'],

    // Text & fun
    ['meme-generator', 'Meme Maker', 'text', 'laugh', 'Classic top and bottom captions, plus extra text boxes.', 'meme caption impact funny'],
    ['add-text', 'Add Text', 'text', 'type', 'Styled text layers, or a caption bar above or below.', 'text caption title overlay font'],
    ['image-watermark', 'Watermark', 'text', 'stamp', 'Stamp text or a logo on one image or a whole batch.', 'watermark copyright logo stamp brand'],
    ['image-to-ascii', 'ASCII Art', 'text', 'square-terminal', 'Turn an image into plain, block or coloured text art.', 'ascii text art characters'],

    // Inspect & privacy
    ['image-metadata', 'Metadata Viewer', 'privacy', 'info', 'Read EXIF, GPS, camera, IPTC and XMP details.', 'exif metadata gps camera iptc xmp'],
    ['remove-metadata', 'Remove Metadata', 'privacy', 'shield-off', 'Strip EXIF and GPS without re-encoding the image.', 'remove exif strip gps location privacy'],
    ['blur-redact', 'Blur & Redact', 'privacy', 'eye-off', 'Blur, pixelate or black out faces, names and numbers.', 'redact blur pixelate censor hide privacy'],

    // ---- Added in the second round ----
    // Convert & optimize: batch tools
    ['image-optimizer', 'Image Optimizer', 'optimize', 'gauge', 'Smart one-click optimizing that picks the best format and quality.', 'optimize optimise smaller web auto best format'],
    ['batch-resize', 'Batch Resize', 'optimize', 'maximize-2', 'Resize a whole set of images at once into one ZIP.', 'bulk resize many scale zip'],
    ['batch-convert', 'Batch Convert', 'optimize', 'repeat', 'Convert many images to one format in one go.', 'bulk convert many format zip png jpg webp'],
    ['batch-compress', 'Batch Compress', 'optimize', 'file-archive', 'Compress many images with one quality setting.', 'bulk compress many smaller zip'],
    ['batch-rotate', 'Batch Rotate', 'optimize', 'rotate-3d', 'Rotate or flip a stack of images the same way.', 'bulk rotate flip many'],
    ['batch-crop', 'Batch Crop to Ratio', 'optimize', 'square-dashed', 'Crop many images to the same aspect ratio.', 'bulk crop ratio square 16:9 many'],
    ['image-transform', 'Rotate, Flip & Crop', 'optimize', 'square-stack', 'Rotate, flip and crop in one pass, for one image or many.', 'transform rotate flip crop batch'],

    // Format converters & PDF
    ['jpg-to-png', 'JPG to PNG', 'convert', 'file-image', 'Turn JPG photos into lossless PNG files.', 'jpeg jpg png convert'],
    ['png-to-jpg', 'PNG to JPG', 'convert', 'file-image', 'Turn PNGs into smaller JPGs, with a fill for transparency.', 'png jpg jpeg convert transparent background'],
    ['jpg-to-webp', 'JPG to WebP', 'convert', 'file-image', 'Make lighter WebP files from JPG photos.', 'jpg jpeg webp convert'],
    ['png-to-webp', 'PNG to WebP', 'convert', 'file-image', 'Make WebP files from PNGs, keeping transparency.', 'png webp convert transparent'],
    ['webp-to-jpg', 'WebP to JPG', 'convert', 'file-image', 'Open WebP files anywhere by turning them into JPGs.', 'webp jpg jpeg convert'],
    ['webp-to-png', 'WebP to PNG', 'convert', 'file-image', 'Turn WebP into PNG, keeping transparency.', 'webp png convert'],
    ['avif-to-jpg', 'AVIF to JPG', 'convert', 'file-image', 'Turn AVIF images into widely supported JPGs.', 'avif jpg jpeg convert'],
    ['avif-to-png', 'AVIF to PNG', 'convert', 'file-image', 'Turn AVIF images into lossless PNGs.', 'avif png convert'],
    ['bmp-to-png', 'BMP to PNG', 'convert', 'file-image', 'Shrink old BMP bitmaps into PNGs with no quality loss.', 'bmp bitmap png convert'],
    ['gif-to-png', 'GIF to PNG', 'convert', 'file-image', 'Save a GIF, or any of its frames, as PNG.', 'gif png convert frame'],
    ['svg-to-png', 'SVG to PNG', 'convert', 'code-xml', 'Render SVG at any size or scale as a crisp PNG.', 'svg vector png rasterize render'],
    ['pdf-to-images', 'PDF to Images', 'convert', 'file-scan', 'Turn each PDF page into a PNG or JPG.', 'pdf pages png jpg render convert'],
    ['pdf-images', 'Extract Images from PDF', 'convert', 'file-box', 'Pull out the pictures embedded in a PDF.', 'pdf extract images pictures embedded'],

    // PDF tools
    ['pdf-merge', 'Merge PDF', 'pdf', 'files', 'Join several PDFs into one, in the order you choose.', 'pdf merge combine join append documents'],
    ['pdf-split', 'Split PDF', 'pdf', 'scissors', 'Split a PDF by page ranges, every page or every few pages.', 'pdf split separate break pages ranges'],
    ['pdf-compress', 'Compress PDF', 'pdf', 'file-down', 'Make a PDF smaller by tidying it and shrinking its pictures.', 'pdf compress reduce size smaller shrink optimize'],
    ['pdf-rotate', 'Rotate PDF', 'pdf', 'rotate-cw', 'Turn all pages, or just some, by 90, 180 or 270 degrees.', 'pdf rotate turn pages landscape portrait'],
    ['pdf-delete-pages', 'Delete PDF Pages', 'pdf', 'trash-2', 'Remove the pages you do not need.', 'pdf delete remove pages'],
    ['pdf-reorder', 'Reorder PDF Pages', 'pdf', 'arrow-down-up', 'Drag pages into a new order, or reverse them.', 'pdf reorder rearrange sort move pages organize reverse'],
    ['pdf-extract-pages', 'Extract PDF Pages', 'pdf', 'file-output', 'Copy chosen pages into a new PDF, or one PDF per page.', 'pdf extract pages select save copy'],
    ['pdf-page-numbers', 'Add Page Numbers', 'pdf', 'hash', 'Number the pages, with the position, style and start you choose.', 'pdf page numbers numbering paginate footer'],
    ['pdf-watermark', 'Watermark PDF', 'pdf', 'stamp', 'Stamp text across pages: angle, opacity, size and tiling.', 'pdf watermark stamp draft confidential text'],
    ['pdf-to-text', 'PDF to Text', 'pdf', 'text', 'Pull out the text of a PDF, page by page, to copy or save.', 'pdf text extract copy txt words'],
    ['pdf-header-footer', 'Header and Footer', 'pdf', 'panel-top', 'Add a header and footer to PDF pages: titles, dates, file name or page numbers.', 'pdf header footer date title running head text'],
    ['pdf-remove-metadata', 'Remove PDF Metadata', 'pdf', 'eraser', 'See and remove the title, author, app and dates stored in a PDF.', 'pdf metadata properties author title privacy clean strip'],
    ['pdf-crop', 'Crop PDF', 'pdf', 'crop', 'Trim the edges of PDF pages by the amount you set, with a live preview.', 'pdf crop trim margins cut edges'],
    ['pdf-margins', 'Add PDF Margins', 'pdf', 'square-dashed', 'Add white space around PDF pages for binding, notes or printing.', 'pdf margins padding white space binding gutter'],
    ['pdf-resize', 'Resize PDF Pages', 'pdf', 'scaling', 'Change PDF pages to A4, Letter or another size and fit the content.', 'pdf resize page size a4 letter scale fit'],
    ['pdf-n-up', 'N-up PDF', 'pdf', 'layout-grid', 'Put 2, 4, 6, 8 or 9 PDF pages on each sheet to save paper.', 'pdf n-up pages per sheet 2-up 4-up handout print'],
    ['pdf-interleave', 'Interleave PDFs', 'pdf', 'combine', 'Mix two PDFs page by page, such as scanned fronts and backs.', 'pdf interleave alternate collate fronts backs double sided scan'],
    ['pdf-delete-blank', 'Delete Blank Pages', 'pdf', 'file-x', 'Find empty pages in a PDF and remove them in one go.', 'pdf blank empty pages remove scan clean'],
    ['pdf-flatten', 'Flatten PDF', 'pdf', 'layers', 'Turn filled-in form fields into plain page content so they cannot be changed.', 'pdf flatten form fields fillable lock annotations'],
    ['text-to-pdf', 'Text to PDF', 'pdf', 'file-type', 'Turn plain text or a .txt file into a tidy PDF with the page size and font you pick.', 'text txt to pdf convert document notes'],
    ['pdf-reverse', 'Reverse PDF', 'pdf', 'arrow-down-up', 'Put the pages in the opposite order, last page first.', 'reverse flip order backwards pages scan'],
    ['pdf-odd-even', 'Odd or Even Pages', 'pdf', 'list-ordered', 'Keep only the odd or only the even pages, for printing two-sided by hand.', 'odd even pages duplex print double sided'],
    ['pdf-duplicate-pages', 'Duplicate PDF Pages', 'pdf', 'copy', 'Repeat pages: each one twice in a row, or the whole set again.', 'duplicate repeat copy pages twice'],
    ['pdf-bates', 'Bates Numbering', 'pdf', 'hash', 'Stamp a running label like CASE-000123 on every page.', 'bates numbering legal label stamp sequence discovery'],
    ['pdf-word-count', 'PDF Word Counter', 'pdf', 'whole-word', 'Count the words, characters and lines in a PDF, page by page.', 'word count counter characters statistics length reading time'],
    ['pdf-info', 'PDF Info', 'pdf', 'info', 'See everything about a PDF: version, page sizes, fonts, images, attachments, links and metadata.', 'info inspector structure version fonts page size dimensions attachments analyze'],
    ['pdf-booklet', 'PDF Booklet', 'pdf', 'book-open', 'Arrange pages so a printed, folded stack reads as a booklet.', 'booklet imposition saddle stitch fold print zine'],
    ['markdown-to-pdf', 'Markdown to PDF', 'pdf', 'file-code', 'Turn Markdown with headings, lists, bold, links and code into a clean PDF.', 'markdown md to pdf convert readme document'],
    ['pdf-redact', 'Redact PDF', 'pdf', 'eye-off', 'Black out parts of pages for good. The pages become pictures so nothing hidden is left.', 'redact black out hide censor remove sensitive privacy'],
    ['pdf-sign', 'Sign PDF', 'pdf', 'signature', 'Draw, type or upload your signature and place it on a page.', 'sign signature esign initials fill'],
    ['pdf-protect', 'Protect PDF', 'pdf', 'lock', 'Add a password that is needed to open the PDF, with optional limits on printing and copying.', 'password protect encrypt lock secure aes'],
    ['pdf-unlock', 'Unlock PDF', 'pdf', 'lock-open', 'Take the password and limits off a PDF you can open.', 'unlock remove password decrypt unprotect restrictions'],
    ['pdf-restrict', 'Restrict PDF', 'pdf', 'shield', 'Stop printing, copying or changes, while anyone can still open it.', 'restrict permissions no print no copy owner password'],
    ['pdf-change-password', 'Change PDF Password', 'pdf', 'key-round', 'Swap the password of a locked PDF for a new one.', 'change password new password update lock'],
    ['pdf-compare', 'Compare PDFs', 'pdf', 'file-diff', 'See what changed between two versions of a PDF: text, pages and details.', 'compare diff difference versions changes'],
    ['pdf-annotate', 'Annotate PDF', 'pdf', 'message-square-plus', 'Add notes, highlights, boxes and arrows to pages.', 'annotate comment note highlight markup draw arrow'],
    ['html-to-pdf', 'HTML to PDF', 'pdf', 'code', 'Turn HTML into a clean, paged PDF with real text.', 'html web page to pdf convert'],
    ['pdf-to-html', 'PDF to HTML', 'pdf', 'file-code-2', 'Turn the text of a PDF into a simple web page.', 'pdf to html web page convert text'],
    ['pdf-to-markdown', 'PDF to Markdown', 'pdf', 'file-text', 'Turn the text of a PDF into a Markdown file with headings, lists and links.', 'pdf to markdown md convert text headings notes'],
    ['pdf-to-excel', 'PDF to Excel', 'pdf', 'layout-dashboard', 'Turn the tables in a PDF into an Excel spreadsheet, with numbers you can add up.', 'pdf to excel xlsx spreadsheet table csv convert extract data sheet'],
    ['pdf-attachments', 'PDF Attachments', 'pdf', 'paperclip', 'See and save the files tucked inside a PDF.', 'attachments embedded files extract portfolio'],
    ['pdf-presentation', 'PDF Presentation', 'pdf', 'presentation', 'Show a PDF as full-screen slides, with a timer and keyboard controls.', 'presentation slides slideshow present fullscreen'],
    ['pdf-to-jpg', 'PDF to JPG', 'pdf', 'file-image', 'Save PDF pages as JPG pictures, at the sharpness you pick.', 'pdf to jpg jpeg image picture convert pages photo'],
    ['pdf-to-png', 'PDF to PNG', 'pdf', 'image', 'Save PDF pages as crisp PNG pictures, with a see-through background if you like.', 'pdf to png image picture convert pages lossless transparent'],
    ['pdf-to-webp', 'PDF to WebP', 'pdf', 'images', 'Save PDF pages as small WebP pictures for the web.', 'pdf to webp image picture convert pages web small'],
    ['pdf-viewer', 'PDF Viewer', 'pdf', 'book-open', 'Read a PDF in your browser, with zoom, search and bookmarks.', 'pdf viewer reader open read view zoom search find bookmarks'],
    ['pdf-organize', 'Organize PDF', 'pdf', 'layout-grid', 'Reorder, turn, remove, duplicate and add pages in one place.', 'organize organizer arrange pages manage sort insert blank duplicate rotate delete combine'],
    ['pdf-add-date', 'Add Date to PDF', 'pdf', 'calendar', 'Stamp today\'s date, or any date, on PDF pages, as text or a boxed stamp.', 'date stamp received signed time day timestamp'],
    ['pdf-screenshot', 'PDF Screenshot', 'pdf', 'camera', 'Save a sharp picture of a page, or of just the part you mark.', 'screenshot snapshot capture snip crop area picture high resolution page image'],
    ['pdf-page-counter', 'PDF Page Counter', 'pdf', 'files', 'Count the pages in one PDF or a whole pile, with the total.', 'page count counter how many pages total batch files print quote'],
    ['pdf-page-sizes', 'PDF Page Sizes', 'pdf', 'ruler', 'See the width, height and paper size of every page, with odd sizes grouped.', 'page size dimensions width height a4 letter paper analyzer measure'],
    ['pdf-version', 'PDF Version', 'pdf', 'file-code-2', 'See which PDF version a file is, what made it and whether any reader can open it.', 'pdf version 1.4 1.7 2.0 pdf/a pdf/x producer creator compatibility linearized'],
    ['pdf-fonts', 'PDF Fonts', 'pdf', 'type', 'List every font in a PDF and see which ones are built into the file.', 'pdf fonts embedded subset missing typeface print check font list'],
    ['pdf-structure', 'PDF Structure', 'pdf', 'layers', 'See how a PDF is built: pages, bookmarks, fields, notes and objects.', 'pdf structure objects tree outline bookmarks annotations tags json'],
    ['pdf-colour-space', 'PDF Colour Space', 'pdf', 'droplets', 'Check a PDF for print: RGB or CMYK colour, pictures and output intent.', 'pdf color colour space cmyk rgb print ready preflight spot output intent'],
    ['pdf-size-analyzer', 'PDF Size Analyzer', 'pdf', 'file-box', 'See what makes a PDF big: pictures, fonts or pages, with tips to shrink it.', 'pdf size analyzer file size why big heavy images fonts reduce'],
    ['pdf-studio', 'PDF Studio', 'pdf', 'layout-dashboard', 'Open a PDF once, see its pages and facts, then send it to any PDF tool.', 'pdf studio workspace all in one hub dashboard open overview'],
    ['powerpoint-to-pdf', 'PowerPoint to PDF', 'pdf', 'presentation', 'Turn a .pptx slide deck into a PDF, one page per slide.', 'pptx ppt powerpoint slides deck keynote presentation to pdf convert'],
    ['pdf-editor', 'PDF Editor', 'pdf', 'pen-tool', 'Write on a PDF: add text, a signature, ticks, crosses, white boxes and highlights.', 'pdf editor edit write add text fill form tick check cross whiteout highlight sign type'],
    ['word-to-pdf', 'Word to PDF', 'pdf', 'file-type', 'Turn a Word .docx file into a clean PDF with real text, right in your browser.', 'word docx doc to pdf convert document microsoft office'],

    // Quick adjustments
    ['grayscale-image', 'Grayscale', 'adjust', 'droplet', 'Turn colour into black and white, your way.', 'grayscale greyscale black white monochrome'],
    ['sepia-filter', 'Sepia', 'adjust', 'sunset', 'Warm, faded old-photo tones.', 'sepia vintage old brown'],
    ['invert-image', 'Invert Colours', 'adjust', 'sun-moon', 'Make a negative of any image.', 'invert negative reverse colours'],
    ['posterize-image', 'Posterize', 'adjust', 'swatch-book', 'Reduce to a few flat tones per channel.', 'posterize levels poster flat'],
    ['threshold-image', 'Threshold', 'adjust', 'contrast', 'Pure black and white at a cut-off you choose.', 'threshold black white binary bitmap scan'],
    ['emboss-image', 'Emboss', 'adjust', 'mountain', 'A raised, stamped relief look.', 'emboss relief stamp 3d'],
    ['colorize-image', 'Colorize', 'adjust', 'paint-bucket', 'Tint an image with one colour.', 'colorize colourise tint monotone'],
    ['gamma-correction', 'Gamma Correction', 'adjust', 'sun', 'Lift or deepen the midtones.', 'gamma midtones brightness curve'],
    ['hue-shift', 'Hue Shift', 'adjust', 'rainbow', 'Rotate every colour around the wheel.', 'hue shift rotate colours'],
    ['solarize-image', 'Solarize', 'adjust', 'sun-medium', 'The darkroom effect that flips the highlights.', 'solarize solarise darkroom'],
    ['image-pixelate', 'Pixelate', 'adjust', 'grid-3x3', 'Big square pixels over the whole image.', 'pixelate mosaic blocks censor'],
    ['image-flip', 'Flip Image', 'adjust', 'flip-horizontal-2', 'Mirror left to right or top to bottom.', 'flip mirror horizontal vertical'],

    // Generators
    ['background-generator', 'Background Generator', 'generate', 'wallpaper', 'Gradient and blob wallpapers at any size.', 'background wallpaper gradient generator'],
    ['mesh-gradient-generator', 'Mesh Gradient', 'generate', 'blend', 'Soft, flowing multi-colour gradients.', 'mesh gradient aurora blur generator'],
    ['pattern-generator', 'Pattern Generator', 'generate', 'shapes', 'Seamless dots, stripes, grids and more.', 'pattern seamless tile generator'],
    ['noise-texture-generator', 'Noise Texture', 'generate', 'waves', 'Grain, static and cloudy noise textures.', 'noise texture grain perlin generator'],
    ['css-pattern-generator', 'CSS Pattern Maker', 'generate', 'brackets', 'Pure CSS background patterns to copy.', 'css pattern background code'],

    // Frames & mockups (dedicated pages)
    ['macos-window-frame', 'Mac Window Frame', 'frames', 'app-window-mac', 'A Mac-style window around any screenshot.', 'mac macos window traffic lights screenshot'],
    ['windows-window-frame', 'Windows-Style Frame', 'frames', 'monitor', 'A Windows-style title bar around a screenshot.', 'windows window title bar screenshot'],
    ['browser-mockup', 'Browser Mockup', 'frames', 'globe', 'Put a screenshot in a browser window with an address bar.', 'browser mockup url address bar website'],
    ['phone-mockup', 'Phone Mockup', 'frames', 'smartphone', 'Show a screenshot on a phone.', 'phone mobile mockup iphone android'],
    ['laptop-mockup', 'Laptop Mockup', 'frames', 'laptop', 'Show a screenshot on a laptop screen.', 'laptop macbook mockup notebook'],

    // Compose
    ['screenshot-stitch-horizontal', 'Side-by-Side Stitcher', 'compose', 'columns-3', 'Join screenshots left to right, with overlap removed.', 'stitch horizontal side by side panorama'],

    // Icons & web
    ['text-favicon', 'Text Favicon', 'web', 'letter-text', 'Make a favicon from letters or an emoji.', 'favicon text letter emoji icon'],
    ['color-extractor', 'Colour Picker', 'web', 'pipette', 'Pick exact colours from any point of an image.', 'color picker eyedropper hex rgb extract'],

    // Cutouts
    ['remove-white-background', 'Remove White Background', 'cutout', 'eraser', 'Make white areas transparent, cleanly.', 'remove white background transparent logo'],

    // Text
    ['add-caption', 'Add Caption', 'text', 'captions', 'A clean caption above, below or on the image.', 'caption text title subtitle'],

    // Inspect
    ['image-dimensions', 'Image Dimensions', 'privacy', 'ruler', 'Width, height, ratio and size for any number of images.', 'dimensions size width height resolution ratio'],
    ['image-viewer', 'Image Viewer', 'privacy', 'scan-eye', 'Look closely: zoom, pan, pixel grid and colour readout.', 'viewer zoom inspect pixel'],

    // Effects
    ['color-blindness-simulator', 'Colour Vision Grid', 'effects', 'eye', 'See an image through eight types of colour vision at once.', 'color blindness simulator protanopia deuteranopia tritanopia grid'],

    // Edit
    ['webcam-photo', 'Webcam Photo', 'edit', 'webcam', 'Take a photo with your camera, with timer and filters.', 'webcam camera selfie photo capture'],
  ];

  PW.REGISTRY = T.map(([id, name, cat, icon, blurb, keywords]) => ({ id, name, cat, icon, blurb, keywords }));
  PW.toolMeta = (id) => PW.REGISTRY.find((t) => t.id === id);
  PW.category = (id) => PW.CATEGORIES.find((c) => c.id === id);
})(window.PW);
