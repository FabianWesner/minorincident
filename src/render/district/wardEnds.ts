import type { BufferGeometry } from 'three';
import { paletteTokens } from '../../data/palette';

/** Both canvas ends are at local Z ±3.74 m in all three LODs. The red
 * entrance piping is on the long side, less than a metre from the middle. */
export function wardEnds(geometry: BufferGeometry, whole = false) {
  const { position, _palette: paint } = geometry.attributes;
  if (!paint) return;
  const red = paletteTokens.indexOf('survivorRed');
  const teal = paletteTokens.indexOf('tealDark');
  for (let i = 0; i < paint.count; i++) {
    if (paint.getX(i) === red && (whole || Math.abs(position.getZ(i)) > 3.6)) paint.setX(i, teal);
  }
}
