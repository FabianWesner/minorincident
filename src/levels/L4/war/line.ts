/**
 * L4 line: the defence ring, the line break (time, beats or forced), the escape window and the gap in the
 * perimeter the player leaves through. Functions of the LevelFourWar controller.
 */
import { l4 } from '../data';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import type { LevelFourWar } from '../LevelFourWar';
import { clearingStreet, setClearingStreet } from '../actorState';

export function insideRing(p: Point): boolean {
  const r = l4.map.ring;
  return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
}

/** Alone after "Fall back!": the infected beyond `nearM` are busy with the army for a few seconds, so a way out opens (also after a respawn in the collapse). */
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
  war.s.director.gapUntil = world.tick + ticks(e.gapS);
  clearGap(war, p);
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

export function gapOpen(war: LevelFourWar): boolean {
  const g = war.s.director.gapUntil ?? 0;
  return g > 0 && war.world.tick < g;
}

/** While the gap is open nothing emerges on the escape street. */
export function inGap(war: LevelFourWar, p: Point): boolean {
  return gapOpen(war) && escapeDistance(p) < l4.director.escape.gapM;
}

/** All authored L4 arrival sources must be beyond the military wire. */
export function outsidePerimeter(p: Point): boolean {
  const r = l4.perimeter;
  return p.x <= r.x0 || p.x >= r.x1 || p.z <= r.z0 || p.z >= r.z1;
}

/**
 * The gap: infected on the escape street farther than `nearM` from the courier run off toward the army (the nearest soldier or armed
 * civilian off the street, else back into the ring), so the street reads as a way out; the ones on her heels keep chasing.
 */
export function clearGap(war: LevelFourWar, p: Point = war.world.entities.get(1)!.transform): void {
  const { world } = war.mission,
    ai = war.infected,
    e = l4.director.escape;
  const allies = war.allyEntities().filter(a => escapeDistance(a.transform) >= e.gapM + 2);
  for (const a of ai.active) {
    const brain = a.infected!,
      open = gapOpen(war),
      outside = escapeDistance(a.transform) >= e.gapM,
      near = dist(a.transform, p) <= e.nearM;
    if (clearingStreet(a) && (!open || outside || near || a.health.current <= 0)) {
      setClearingStreet(a, false);
      delete brain.scripted;
    }
    if (!open || a.health.current <= 0 || a.hidden || a.archetype === 'infected.alpha' || near || outside) continue;
    if (a.emerging || brain.human?.mode === 'bite' || brain.state === 'attack') continue;
    // A scripted street arrival can land in the corridor after it has begun
    // moving. The escape window owns that body now; discard the old approach
    // so the visible gap is cleared with the same physical side step.
    if (brain.scripted) delete brain.scripted;
    // Off the street first (ally-combat-feel: allies no longer shoot the runners down off screen, so they must leave the corridor
    // themselves): the nearest clear point beside the route, then on toward the fight.
    const side = offStreet(war, a.transform);
    const to =
      side ??
      (allies.length
        ? allies.reduce((q, b) => (dist(b.transform, a.transform) < dist(q.transform, a.transform) ? b : q)).transform
        : { x: -26, z: 0 });
    // rush() deliberately refuses an ongoing chase. Own only this short physical walk, then return the
    // body to ordinary perception beyond the street; close pursuers, bites and Alpha jobs keep their combat.
    if (side) {
      brain.scripted = { ...side };
      setClearingStreet(a, true);
    } else {
      if (brain.human?.mode === 'chase') {
        brain.human.mode = 'wander';
        brain.human.targetId = 0;
        brain.human.hasGoal = false;
      }
      ai.rush(a.id, { x: to.x, z: to.z }, world.tick + ticks(10));
    }
  }
}

/** A clear point `gapM + 3` m from the escape route on the side `p` is on (null when the street is walled in there). */
export function offStreet(war: LevelFourWar, p: Point): Point | null {
  const r = l4.director.escape.route,
    nav = war.infected.nav,
    want = l4.director.escape.gapM + 3;
  let best = Infinity,
    qx = p.x,
    qz = p.z,
    nx = 0,
    nz = 0;
  for (let i = 1; i < r.length; i++) {
    const [ax, az] = r[i - 1],
      [bx, bz] = r[i],
      dx = bx - ax,
      dz = bz - az,
      t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    const cx = ax + dx * t,
      cz = az + dz * t,
      d = dHypot(p.x - cx, p.z - cz);
    if (d < best) {
      best = d;
      qx = cx;
      qz = cz;
      const l = dHypot(dx, dz) || 1;
      nx = -dz / l;
      nz = dx / l;
    }
  }
  const away = best > 0.3 ? { x: (p.x - qx) / best, z: (p.z - qz) / best } : { x: nx, z: nz };
  // Prefer its own side, including a slide along the frontage. A blocked
  // frontage needs the other side of the clear street, not an unreachable goal.
  for (const s of [1, -1])
    for (const k of [1, 0.9, 0.8])
      for (const along of [0, 3, -3, 6, -6]) {
        const x = qx + away.x * s * want * k - away.z * along,
          z = qz + away.z * s * want * k + away.x * along;
        if (escapeDistance({ x, z }) > l4.director.escape.gapM + 0.5 && nav.clear(x, z, 0.5) && nav.visible(p, { x, z }, 0.45))
          return { x, z };
      }
  return null;
}
