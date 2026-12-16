import type { SimWorld } from '../../sim/root/SimWorld';
import { megaAlpha } from './mega/constants';
import { dist } from '../../core/maths';
import type { PursuitNode } from './mega/PursuitGraph';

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

/** Keep a restored pursuer behind the courier on the authored route. PO 2026-12-16 ("after I died the first time, the Mega is
 * gone. I am not hunted by the Mega anymore"): on the road chase a retry puts it back at its off-screen hunting distance
 * (`megaAlpha.retryGapM`), so it is on her heels again within ~15 s; the old 500 m left it out of play for minutes. The finale
 * (cure installed) keeps its 300 m console fairness gap (s244). */
export function megaRespawnPolicy(
  world: SimWorld,
  player: { x: number },
): { gapM: number; maxX: number; direction: { x: number; z: number } } {
  const gapM = world.systems.missions?.state.states['cure-installed'] ? 300 : Math.max(megaAlpha.respawnGapM, megaAlpha.retryGapM);
  return { gapM, maxX: player.x - gapM * 0.75, direction: { x: -1, z: 0 } };
}

/** The road chase's retry spot: straight back along the authored trail by `gap` (the nearest sparse route node could lie 240 m
 * back), placed clear by `place`, at least ~`gap` from her and out of frame; null lets the caller fall back to its node search. */
export function megaRetrySpot(
  world: SimWorld,
  player: { x: number; z: number },
  trail: readonly PursuitNode[],
  gap: number,
  place: (at: { x: number; z: number }) => { x: number; z: number } | null,
): { x: number; z: number } | null {
  const at = megaIntroduction(player, trail, gap),
    spot = at && place(at);
  return spot && dist(spot, player) >= gap * 0.9 && spot.x <= player.x && !world.systems.infected!.director.inFrame(spot, 1, true)
    ? spot
    : null;
}
