/** Draw the two district decal textures. No source images or downloads. */
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { Rng } from '../../src/core/Rng';
import { palette } from '../../src/data/palette';

const size = 256;
const blood = Number.parseInt(palette.blood.slice(1), 16);

function stain(trail: boolean) {
  const rng = new Rng(712, trail ? 'prints' : 'spill');
  const img = new PNG({ width: size, height: size });
  const density = new Float32Array(size * size);
  // Overlapping soft drops give a coherent meniscus when shaded together.
  function dab(x: number, y: number, width: number, depth: number, alpha: number, slant = 0) {
    const spread = width + Math.abs(slant) * depth;
    for (let j = Math.max(0, Math.floor(y - depth)); j <= Math.min(size - 1, y + depth); j++) {
      for (let i = Math.max(0, Math.floor(x - spread)); i <= Math.min(size - 1, x + spread); i++) {
        const d = ((i - x + (j - y) * slant) / width) ** 2 + ((j - y) / depth) ** 2;
        if (d > 1) continue;
        const k = j * size + i;
        density[k] = Math.max(density[k], alpha * Math.min(1, (1 - d) * 6));
      }
    }
  }
  const scatter = (x: number, y: number, r: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rng.next() * Math.PI * 2;
      const length = rng.next() ** 1.5 * r;
      const width = (1 - length / r) * rng.next() ** 3 * r * 0.34 + 1;
      dab(x + Math.cos(a) * length, y + Math.sin(a) * length * 0.72, width, width * 0.725, 0.6 + rng.next() * 0.4);
    }
  };
  if (trail) {
    scatter(106, 202, 64, 62);
    for (let i = 0; i < 5; i++) {
      const k = i % 2 === 0 ? 1 : -1;
      const x = 126 + k * 19 + 11 * i,
        y = 177 - i * 37;
      const tilt = 0.18 + k * 0.165,
        weight = 0.93 - i * 0.105;
      dab(x, y, 13, 9, weight, tilt);
      dab(x - 4, y + 12, 11, 4, weight, tilt);
      for (let j = 0; j < 20; j++) dab(x + j * tilt - 4 + rng.next() * 21, y + rng.next() * 28, 1 + rng.next(), 5, weight * 0.36, tilt);
      scatter(x + 2, y, 38, 19);
    }
  } else {
    dab(114, 134, 76, 37, 0.993, 0.35);
    scatter(119, 134, 109, 270);
    scatter(167, 112, 68, 71);
    for (let i = 0; i < 18; i++) dab(82 + i * 4, 84 + rng.next() * 22, 2 + rng.next() * 2, 14 + rng.next() * 27, 0.67, 0.462);
  }
  for (const [k, d] of density.entries()) {
    if (d === 0) continue;
    const edge = k >= size && d - density[k - size] > 0.32;
    const light = (edge ? 0.88 : 0.355) + 0.218 * rng.next() + 0.066 * d;
    img.data[k * 4] = (blood >> 16) * light;
    img.data[k * 4 + 1] = ((blood >> 8) & 255) * light;
    img.data[k * 4 + 2] = (blood & 255) * light;
    img.data[k * 4 + 3] = d * (192 + 52 * rng.next());
  }
  return PNG.sync.write(img);
}
writeFileSync('public/assets/decals/oxidised-spill.png', stain(false));
writeFileSync('public/assets/decals/boot-smears.png', stain(true));
