/**
 * L4 line: the defence ring, the respawn escape window and the escape street geometry. Functions of the LevelFourWar controller.
 */
import { l4 } from '../data';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import type { LevelFourWar } from '../LevelFourWar';

export function insideRing(p: Point): boolean {
  const r = l4.map.ring;
  return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
}

/** A respawn in the collapse: the infected beyond `nearM` lose her for a few seconds, so she can get her bearings (PO 2026-12-16: there
 * is no route gap any more; the street groups and pursuers keep the run busy). */
export function escapeWindow(war: LevelFourWar, p: Point = war.world.entities.get(1)!.transform): void {
  const { world } = war.mission,
    e = l4.director.escape;
  for (const a of war.infected.active) {
    const b = a.infected?.human;
    if (!b || a.health.current <= 0 || dist(a.transform, p) <= e.nearM) continue;
    b.ignoreId = 1;
    b.ignoreUntil = world.tick + ticks(e.s);
    if (b.mode === 'chase' && b.targetId === 1) b.targetId = 0;
  }
}

/** Distance to the escape street (the polyline from the ring's east side to Kessler's door). */
export function escapeDistance(p: Point): number {
  const r = l4.director.escape.route;
  let best = Infinity;
  for (let i = 1; i < r.length; i++) {
    const [ax, az] = r[i - 1],
      [bx, bz] = r[i],
      dx = bx - ax,
      dz = bz - az,
      t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, dHypot(p.x - ax - dx * t, p.z - az - dz * t));
  }
  return best;
}

/** All authored L4 arrival sources must be beyond the military wire. */
export function outsidePerimeter(p: Point): boolean {
  const r = l4.perimeter;
  return p.x <= r.x0 || p.x >= r.x1 || p.z <= r.z0 || p.z >= r.z1;
}
