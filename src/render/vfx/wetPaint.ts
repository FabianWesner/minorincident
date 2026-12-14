import { CanvasTexture, SRGBColorSpace } from 'three/webgpu';
import { Rng } from '../../core/Rng';

type Mark = 'pool' | 'trail' | 'splats';

/** A single filled silhouette per layer prevents an outline around every
 * constituent bead. Coordinates in a 256px swatch, muzzle-facing side +x. */
export function wetSilhouette(kind: Mark, dab: (x: number, y: number, rx: number, ry: number, angle: number) => void) {
  const rng = new Rng(317, kind),
    roll = () => rng.next();
  if (kind === 'trail') {
    for (let i = 0; i < 18; i++) {
      const y = 43 * (roll() + roll() - 1),
        len = 22 + roll() * 51;
      dab(109 + roll() * 25, 128 + y, len, 2 + roll() * 6, -0.36);
    }
    dab(76, 149, 39, 28, -0.36);
    for (let i = 0; i < 49; i++) {
      const x = 18 + roll() * 208,
        y = 128 - 0.36 * (x - 128) + 135 * (roll() - 0.5);
      const r = 2 + roll() ** 2 * 6;
      dab(x, y, r * 1.6, r, -0.36);
    }
    return;
  }
  const pool = kind === 'pool';
  dab(128, 128, pool ? 70 : 49, pool ? 57 : 41, -0.37);
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * (i + roll())) / 24,
      d = pool ? 49 + roll() * 21 : 40 + roll() * 14;
    const r = pool ? 12 + roll() * 21 : 18 + roll() * 38;
    dab(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, pool ? r * 0.8 : 4 + roll() * 8, a);
  }
  for (let i = 0; i < 50; i++) {
    const a = 2 * Math.PI * roll(),
      r = 2 + roll() ** 3 * 9,
      d = 74 + roll() * 37;
    dab(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r * 1.15, r, a);
  }
}

export function wetPaint(kind: Mark) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const surface = c.createRadialGradient(114, 123, 12, 128, 128, 110);
  surface.addColorStop(0, '#7c071c');
  surface.addColorStop(0.71, '#aa0f26');
  surface.addColorStop(1, '#ce1d2b');
  for (const [dy, width, ink] of [
    [3, 3, '#580d20'],
    [-2, 1.4, '#ff6160'],
    [0, 0, surface],
  ] as const) {
    c.beginPath();
    wetSilhouette(kind, (x, y, rx, ry, a) => {
      c.moveTo(x + Math.cos(a) * (rx + width), y + dy + Math.sin(a) * (rx + width));
      c.ellipse(x, y + dy, rx + width, ry + width, a, 0, Math.PI * 2);
    });
    c.fillStyle = ink;
    c.fill();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
