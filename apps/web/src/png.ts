/** Browsers fail silently above their canvas limits; this stays under every current engine's. */
const MAX_SIDE = 8192;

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
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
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
