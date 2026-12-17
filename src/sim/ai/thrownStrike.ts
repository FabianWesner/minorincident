/**
 * Who a thrown object strikes. PO 2026-12-17: "When the Mega throws a stone and hits a zombie or a regular civilian, they
 * should also get hurt by it, not only the player." Stones, debris, cars and living missiles hurt whoever they strike:
 * the courier, civilians, soldiers, survivors and other infected (never the thrower or the body it threw).
 */
import { dHypot, dHypot3 } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import { storyProtected } from '../targeting/storyProtection';
import type { EntitySnapshot } from '../world/types';

/** Living humans within `r` of `p`, then other living infected (deduplicated). */
export function* struckBodies(
  world: SimWorld,
  p: { x: number; z: number },
  r: number,
  source: { id: number },
  f: { objectId: number },
): Iterable<EntitySnapshot> {
  const seen = new Set<number>();
  for (const human of world.systems.infected!.hearing.humans.within(p, r)) {
    const e = world.entities.get(human.id);
    if (e && !seen.has(e.id)) {
      seen.add(e.id);
      yield e;
    }
  }
  for (const id of world.spatial.query({ x: p.x, z: p.z, r })) {
    const e = world.entities.get(id);
    if (!e?.infected || seen.has(id) || id === source.id || id === f.objectId || e.hidden || e.health.current <= 0) continue;
    if (dHypot(e.transform.x - p.x, e.transform.z - p.z) > r) continue;
    seen.add(id);
    yield e;
  }
}

/** A physical prop in flight (an Alpha's car or crate): the courier on contact or within `reach`, else the first other figure. */
export function flightStruck(
  world: SimWorld,
  p: { x: number; y: number; z: number },
  reach: number,
  sourceId: number,
  contact: boolean,
): EntitySnapshot | undefined {
  const player = world.entities.get(1)!;
  if (contact || dHypot3(p.x - player.transform.x, p.y - player.transform.y, p.z - player.transform.z) < reach) return player;
  for (const e of struckBodies(world, p, reach, { id: sourceId }, { objectId: -1 })) {
    if (e.id === 1 || e.companion || e.escort?.child || storyProtected(world, e)) continue;
    if (dHypot3(p.x - e.transform.x, p.y - e.transform.y, p.z - e.transform.z) < reach) return e;
  }
  return undefined;
}
