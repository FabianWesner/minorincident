import type { Mesh } from 'three/webgpu';

/** Metres: how far a brow's strokes lie above the skin at least, and up to where they are still lifted a little. */
const least = 0.0012,
  free = 0.003;

/**
 * Eyebrows are thin strokes half a millimetre above the skin. When a face lifts its brows or is afraid the skin moves further than
 * they do, comes through them and leaves shards. Here they are laid higher, and no shape of the face brings the skin nearer to them
 * than it is at rest. Works on the loaded buffers, once for each.
 */
export function wholeBrows(brows: Mesh, face: Mesh, above: number): void {
  const g = brows.geometry,
    s = face.geometry;
  if (g.userData.wholeBrows) return;
  g.userData.wholeBrows = true;
  const at = g.attributes.position,
    skin = s.attributes.position,
    normal = s.attributes.normal,
    mine: number[] = [],
    near: number[] = [];
  for (let i = 0; i < at.count; i++) if (at.getY(i) > above) mine.push(i);
  if (!mine.length) return;
  let low = Infinity,
    high = -Infinity;
  for (const i of mine) {
    low = Math.min(low, at.getY(i));
    high = Math.max(high, at.getY(i));
  }
  for (let k = 0; k < skin.count; k++) if (skin.getZ(k) > 0 && skin.getY(k) > low - 0.01 && skin.getY(k) < high + 0.01) near.push(k);
  if (!near.length) return;
  const under = mine.map(i => {
    const x = at.getX(i),
      y = at.getY(i),
      z = at.getZ(i);
    let best = near[0],
      d = Infinity;
    for (const k of near) {
      const e = (skin.getX(k) - x) ** 2 + (skin.getY(k) - y) ** 2 + (skin.getZ(k) - z) ** 2;
      if (e < d) [best, d] = [k, e];
    }
    return best;
  });
  const shapes = Object.entries(brows.morphTargetDictionary ?? {}).flatMap(([name, k]) => {
    const own = g.morphAttributes.position?.[k],
      its = s.morphAttributes.position?.[face.morphTargetDictionary?.[name] ?? -1];
    return own && its ? [{ own, its }] : [];
  });
  for (const [n, i] of mine.entries()) {
    const k = under[n],
      nx = normal.getX(k),
      ny = normal.getY(k),
      nz = normal.getZ(k),
      gap = (at.getX(i) - skin.getX(k)) * nx + (at.getY(i) - skin.getY(k)) * ny + (at.getZ(i) - skin.getZ(k)) * nz,
      // One above the other they stay in their order.
      up = gap >= free ? 0 : gap <= 0 ? least - gap * 0.9 : least * (1 - gap / free);
    at.setXYZ(i, at.getX(i) + nx * up, at.getY(i) + ny * up, at.getZ(i) + nz * up);
    for (const { own, its } of shapes) {
      const lost = (its.getX(k) - own.getX(i)) * nx + (its.getY(k) - own.getY(i)) * ny + (its.getZ(k) - own.getZ(i)) * nz;
      if (lost > 0) own.setXYZ(i, own.getX(i) + nx * lost, own.getY(i) + ny * lost, own.getZ(i) + nz * lost);
    }
  }
  at.needsUpdate = true;
}
