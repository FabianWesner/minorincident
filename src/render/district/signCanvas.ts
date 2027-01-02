import { CanvasTexture, SRGBColorSpace } from 'three/webgpu';

type Brush = CanvasRenderingContext2D;
export function paint(width: number, height: number, art: (c: Brush) => void) {
  const panel = document.createElement('canvas');
  panel.width = width;
  panel.height = height;
  const c = panel.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  art(c);
  const texture = new CanvasTexture(panel);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export const bone = '#fff2ce',
  honey = '#ffbf52',
  sea = '#154c51';
export function disc(c: Brush, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
export function medicalRing(c: Brush, x: number, y: number, radius: number, color: string) {
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.arc(x, y, radius * 0.66, 0, Math.PI * 2, true);
  c.fillStyle = color;
  c.fill('evenodd');
}
export function box(c: Brush, x: number, y: number, w: number, h: number, color: string, r: number | number[] = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

/** Enamel sunrise used on shop and civic signs. */
export function sunrise(c: Brush) {
  disc(c, 128, 128, 128, sea);
  disc(c, 128, 128, 120, honey);
  c.save();
  c.clip();
  const sky = c.createLinearGradient(0, 0, 0, 170);
  sky.addColorStop(0, '#e84446');
  sky.addColorStop(1, '#ffb438');
  c.fillStyle = sky;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 13; i++) {
    c.save();
    c.translate(128, 168);
    c.rotate((i - 6) * 0.226);
    box(c, -2, -123, 4, 50, '#ffe295', 2);
    c.restore();
  }
  disc(c, 128, 168, 62, '#fff5b4');
  disc(c, 205, 364, 228, '#40906f');
  disc(c, 15, 375, 213, '#196463');
  for (const [x, y, r] of [
    [48, 115, 17],
    [83, 138, 9],
    [200, 97, 11],
    [224, 125, 14],
  ]) {
    box(c, x - 4, y, 8, 90, sea);
    disc(c, x, y, r * 1.35, sea);
    disc(c, x + 3, y - r, r, sea);
  }
  box(c, 0, 188, 256, 70, sea);
  for (const [x, y, w] of [
    [19, 142, 36],
    [126, 214, 85],
    [97, 202, 26],
    [80, 220, 15],
    [150, 109, 66],
    [64, 84, 38],
  ])
    box(c, x, y, w, 6, bone, 3);
  c.restore();
  c.strokeStyle = bone;
  c.lineWidth = 7;
  c.beginPath();
  c.arc(128, 128, 119, 0, Math.PI * 2);
  c.stroke();
}
