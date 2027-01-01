/** The zebras as a herd: who runs when, and where each of them stands between two stampedes. */
import { angleDelta } from '../../../core/MotionResponse';
import { dAtan2, dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { dist } from '../../../core/maths';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { L8ArenaState, L8BossArenas } from '../L8BossArenas';
import { start, walk } from './moves';
import { unwedge } from './tactics';

/** PO 2026-12-16 ("Zebras made this doing attacking, so they run into the wall. Something is wrong with ... when you calculate
 * the attack target"): a stampede is a straight run, so it only starts on a body-clear line toward her (the first 6 m, or
 * up to her); otherwise the zebra hops clear to a spot with a free line (`unwedge`, a visible arc) or walks her route. */
function zebraStampede(arenas: L8BossArenas, e: EntitySnapshot, windup: number): boolean {
  const w = arenas.w,
    p = w.entities.get(1)!,
    dx = p.transform.x - e.transform.x,
    dz = p.transform.z - e.transform.z,
    d = dHypot(dx, dz) || 1,
    need = Math.min(d - 0.5, 6);
  if (need <= 0 || w.solids.sweep(e, { x: dx / d, z: dz / d }, need, e.combat!.radius, false, false) + 0.3 >= need) {
    start(arenas, e, 'zebra.stampede', windup, 36, 0.9);
    return true;
  }
  if (unwedge(arenas, e, p.transform, 'l8.zebra-unwedge')) return true;
  walk(arenas, e, p.transform, 7);
  return false;
}

/** They all run at her, so abreast they would end up inside each other: the nearest first, each next one about 5 m behind. */
export function stampede(arenas: L8BossArenas, herd: readonly EntitySnapshot[]): void {
  const her = arenas.w.entities.get(1)!.transform;
  [...herd]
    .sort((a, b) => dist(a.transform, her) - dist(b.transform, her) || a.id - b.id)
    .forEach((zebra, n) => zebraStampede(arenas, zebra, 60 + 20 * n));
}

/** Where a zebra stands between stampedes: the nearest within reach of a kick, the others round her, a body's length apart. */
export function herdPlace(arenas: L8BossArenas, e: EntitySnapshot, arena: L8ArenaState): { x: number; z: number } {
  const her = arenas.w.entities.get(1)!.transform,
    bearing = (at: { x: number; z: number }) => dAtan2(at.z - her.z, at.x - her.x),
    own = bearing(e.transform),
    off = dist(e.transform, her);
  let turn = 0,
    first = true;
  for (const id of arena.ids) {
    const mate = arenas.w.entities.get(id);
    if (!mate?.infected || mate.health.current <= 0 || id === e.id) continue;
    const theirs = dist(mate.transform, her);
    if (theirs < off || (theirs === off && id < e.id)) first = false;
    const between = angleDelta(bearing(mate.transform), own);
    if (Math.abs(between) < herdSpread) turn += (between < 0 || (between === 0 && id > e.id) ? -1 : 1) * (herdSpread - Math.abs(between));
  }
  const angle = own + Math.max(-1, Math.min(1, turn)),
    r = first ? 2.1 : 4.2;
  return { x: her.x + dCos(angle) * r, z: her.z + dSin(angle) * r };
}
const herdSpread = 0.9;
