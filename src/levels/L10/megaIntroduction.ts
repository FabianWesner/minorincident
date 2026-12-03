import type { SimWorld } from '../../sim/root/SimWorld';
import { megaAlpha } from '../../data/megaAlpha';
import { dist } from '../../core/maths';
import type { PursuitNode } from '../../sim/ai/PursuitGraph';

/** Sample the ordered pursuit route behind the courier. */
export function megaIntroduction(
  player: { x: number; z: number },
  trail: readonly PursuitNode[],
  want: number,
): { x: number; z: number } | undefined {
  if (!trail.length) return undefined;
  // Sample the ordered eastbound trail behind the courier. Choosing an
  // arbitrary graph node at least60m away could select a future node ahead.
  let segment = 0,
    progress = 0,
    nearest = Infinity;
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1],
      b = trail[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      length2 = dx * dx + dz * dz;
    if (!length2) continue;
    const t = Math.max(0, Math.min(1, ((player.x - a.x) * dx + (player.z - a.z) * dz) / length2));
    const distance2 = (player.x - a.x - dx * t) ** 2 + (player.z - a.z - dz * t) ** 2;
    if (distance2 < nearest) {
      nearest = distance2;
      segment = i;
      progress = t * Math.sqrt(length2);
    }
  }
  let remaining = want;
  for (let i = segment; i > 0; i--) {
    const a = trail[i - 1],
      b = trail[i],
      length = dist(a, b),
      along = i === segment ? progress : length;
    if (length && along >= remaining) {
      const t = (along - remaining) / length;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    remaining -= along;
  }
  return { x: trail[0].x, z: trail[0].z };
}

/** Keep a restored pursuer behind the courier on the authored route. */
export function megaRespawnPolicy(
  world: SimWorld,
  player: { x: number },
): { gapM: number; maxX: number; direction: { x: number; z: number } } {
  const reduced = world.rules.mega.trailGaps.find(entry => world.systems.missions?.state.states[entry.state])?.gapM;
  const gapM = reduced !== undefined ? reduced : Math.max(megaAlpha.respawnGapM, 500);
  return { gapM, maxX: player.x - gapM * 0.75, direction: { x: -1, z: 0 } };
}
