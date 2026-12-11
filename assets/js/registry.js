/*!
 * Pixelwell tool list. Each entry's code lives in tools/<id>.js and is loaded on demand.
 * To add a tool: add an entry here, then create tools/<id>.js (see README).
 */
(function (PW) {
  'use strict';

  PW.CATEGORIES = [
    { id: 'optimize', name: 'Convert & optimize', short: 'Optimize', icon: 'package', tint: 'pine', blurb: 'Smaller files, the right format, the right size.' },
    { id: 'edit', name: 'Edit & adjust', short: 'Edit', icon: 'sliders-horizontal', tint: 'persimmon', blurb: 'Crop, rotate, retouch and fine-tune.' },
    { id: 'effects', name: 'Effects & filters', short: 'Effects', icon: 'sparkles', tint: 'plum', blurb: 'Looks, textures and stylised treatments.' },
    { id: 'compose', name: 'Compose & layout', short: 'Compose', icon: 'layout-grid', tint: 'ochre', blurb: 'Join, split, frame and arrange images.' },
    { id: 'frames', name: 'Frames & mockups', short: 'Mockups', icon: 'app-window', tint: 'sky', blurb: 'Present screenshots beautifully.' },
    { id: 'web', name: 'Icons & web', short: 'Web', icon: 'globe', tint: 'pine', blurb: 'Favicons, app icons, sprites and data URIs.' },
    { id: 'cutout', name: 'Cutouts & backgrounds', short: 'Cutouts', icon: 'scissors', tint: 'persimmon', blurb: 'Remove backgrounds and lift out subjects.' },
    { id: 'text', name: 'Text & fun', short: 'Text', icon: 'type', tint: 'ochre', blurb: 'Captions, memes, watermarks and ASCII art.' },
    { id: 'privacy', name: 'Inspect & privacy', short: 'Privacy', icon: 'shield-check', tint: 'sky', blurb: 'See what a file reveals, and hide it.' },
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
  ];

  PW.REGISTRY = T.map(([id, name, cat, icon, blurb, keywords]) => ({ id, name, cat, icon, blurb, keywords }));
  PW.toolMeta = (id) => PW.REGISTRY.find((t) => t.id === id);
  PW.category = (id) => PW.CATEGORIES.find((c) => c.id === id);
})(window.PW);
