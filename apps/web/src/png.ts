/** Browsers fail silently above their canvas limits; this stays under every current engine's. */
const MAX_SIDE = 8192;

/**
 * An SVG drawn as an image cannot see the page's fonts, so the ones its theme uses are written
 * into the copy being drawn. Only the Latin files: other scripts use the system's fonts. If
 * anything fails the image still exports, in a fallback font.
 */
async function embedFonts(moving: string): Promise<string> {
  // A picture is one moment, and without its style sheet the drawing is the still one.
  const svg = moving.replace(/<style>[^<]*<\/style>/, '');
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    let faces: CSSRule[];
    try {
      faces = [...sheet.cssRules];
    } catch {
      continue;
    }
    for (const face of faces) {
      if (!(face instanceof CSSFontFaceRule)) continue;
      const family = face.style.getPropertyValue('font-family').replace(/['"]/g, '');
      const latin = /^U\+0(?:000)?-F?F/i.test(face.style.getPropertyValue('unicode-range'));
      const source = /url\(["']?([^"')]+)/.exec(face.style.getPropertyValue('src'))?.[1];
      if (!latin || !source || !svg.includes(family)) continue;
      try {
        const file = await fetch(new URL(source, sheet.href ?? document.baseURI));
        if (!file.ok) continue;
        const data = await dataUrl(await file.blob());
        const weight = face.style.getPropertyValue('font-weight');
        rules.push(
          `@font-face{font-family:'${family}';font-weight:${weight};src:url(${data}) format('woff2')}`,
        );
      } catch {
        continue;
      }
    }
  }
  return svg.replace('<defs>', () => `<defs><style>${rules.join('')}</style>`);
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Rasterises an exported SVG with the browser's own engine. Large diagrams use a smaller scale
 * instead of failing. The SVG has no external references, so the canvas is never tainted.
 */
export async function svgToPng(
  svg: string,
  size: { width: number; height: number },
  scale = 2,
): Promise<Blob> {
  const factor = Math.min(scale, MAX_SIDE / Math.max(size.width, size.height));
  const url = URL.createObjectURL(new Blob([await embedFonts(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(size.width * factor));
    canvas.height = Math.max(1, Math.round(size.height * factor));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot draw to a canvas.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the image.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
