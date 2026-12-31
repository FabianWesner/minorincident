import type { Texture } from 'three';

/** Both expression panels share this bag label. Keep the white print
 * and its shading. Only the red cloth underneath changes hue. */
export function tealCloth(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i], green = data[i + 1], blue = data[i + 2];
    if (red <= 2.3 * Math.max(green, blue)) continue;
    data[i] = green;
    data[i + 1] = red;
    data[i + 2] = Math.round(red * 0.9);
  }
}

export function medicalLabel(texture: Texture, [u, v]: readonly [number, number]) {
  const image = texture.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  // The tier maps have a second row for the turned faces. The source
  // has just the healthy row. Coordinates are relative to one panel.
  const rows = image.width === 2 * image.height ? 1 : 2;
  const w = image.width / 2, h = image.height / rows;
  for (let row = 0; row < rows; row++) {
    for (const panel of [0, 1]) {
      const x = Math.floor((panel + u - 0.045) * w);
      const y = Math.floor((row + v - 0.045) * h);
      const label = ctx.getImageData(x, y, Math.ceil(w * 0.09), Math.ceil(h * 0.09));
      tealCloth(label.data);
      ctx.putImageData(label, x, y);
    }
  }
  texture.image = canvas;
}
