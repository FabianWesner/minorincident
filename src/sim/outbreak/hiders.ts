/**
 * A few residents who still hide along the courier's way. A level's data says where and who (`HidingPlace`); one rule for
 * all: they are there before the place comes into view, crouched with their back to a lone infected or two, or rooted to
 * the spot. A place with a crowd of infected, or with one right on top of it, stays empty. What they do then is up to
 * their character (residentIntent.ts).
 */
import { isLiveInfected } from '../../core/liveInfected';
import { snapToClear } from '../../core/findClear';
import { dist } from '../../core/maths';
import { dAtan2 } from '../../core/deterministicMath';
import { ordinaryZombie } from '../../data/infected';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Nature } from '../character/character';
import type { Outbreak } from './Outbreak';

export interface HidingPlace {
  at: readonly [number, number];
  who: readonly Nature[];
}
/** What a level's data gives: its places, and how many of them are filled in one run. */
export interface HidingPlaces {
  most: number;
  places: readonly HidingPlace[];
}
export const hiders = {
  /** They are placed while she is this far off (m), out of the picture and behind a corner: from her own height one sees farther than from above. */
  fromM: 12,
  toM: 34,
  /** One or two infected within `threatM`, none nearer than `clearM`: it needs a moment to get there. */
  threatM: 12,
  clearM: 6.5,
  infected: 2,
  everyTicks: 10,
  apartM: 1.5,
} as const;

/** Fills the places she comes up to; `used` (indices, part of the level's state) holds those already filled. */
export function hidersStep(world: SimWorld, outbreak: Outbreak, { places, most }: HidingPlaces, used: number[]): void {
  if (world.tick % hiders.everyTicks || used.length >= most) return;
  const her = world.entities.get(1)!;
  if (her.health.current <= 0) return;
  for (const [i, place] of places.entries()) {
    if (used.includes(i) || used.length >= most) continue;
    const at = { x: place.at[0], z: place.at[1] },
      d = dist(her.transform, at);
    if (d < hiders.fromM || d > hiders.toM || unfit(world, at) || seen(world, place, her)) continue;
    const threat = loneThreat(world, at);
    if (!threat) continue;
    used.push(i);
    for (const [k, nature] of place.who.entries()) hide(world, outbreak, { x: at.x + k * hiders.apartM, z: at.z }, nature, threat);
  }
}

/** Off the street, or in the picture at any zoom. */
function unfit(world: SimWorld, at: { x: number; z: number }) {
  const { nav, director } = world.systems.infected!;
  return !nav.clear(at.x, at.z, 0.4) || director.inFrame({ ...at, y: 0 }, 1.1, true);
}

/** Along the street, whichever way she looks. */
function seen(world: SimWorld, { at, who }: HidingPlace, her: EntitySnapshot) {
  const { nav, director } = world.systems.infected!;
  return who.some((_, k) => {
    const spot = { x: at[0] + k * hiders.apartM, z: at[1] };
    return nav.visible(her.transform, spot, 0) || !director.hiddenFromHer(spot);
  });
}

function loneThreat(world: SimWorld, at: { x: number; z: number }) {
  let near: EntitySnapshot | undefined,
    best = Infinity,
    n = 0;
  for (const o of world.systems.infected!.active) {
    if (!isLiveInfected(o) || o.hidden) continue;
    const d = dist(o.transform, at);
    if (d < hiders.clearM) return;
    if (d > hiders.threatM) continue;
    if (++n > hiders.infected) return;
    if (d < best && ordinaryZombie(o)) [near, best] = [o, d];
  }
  return near;
}

function hide(world: SimWorld, outbreak: Outbreak, spot: { x: number; z: number }, nature: Nature, threat: EntitySnapshot) {
  const p = snapToClear(world.systems.infected!.nav, spot, 0.35),
    from = { x: threat.transform.x, z: threat.transform.z },
    e = world.entities.get(outbreak.spawnPedestrian(p, { nature, yaw: -dAtan2(from.z - p.z, from.x - p.x) }))!,
    c = e.civilian!,
    { x, z } = e.transform,
    { tick } = world;
  Object.assign(c.threat, from);
  c.panic!.noticed = tick;
  if (nature === 'timid') {
    // Rooted to the spot, where everybody can see it.
    Object.assign(c, { state: 'alarmed', entered: tick, until: tick + 24 });
    e.mind = { intent: 'freeze', target: threat.id, since: tick, frozeAt: tick };
    return;
  }
  Object.assign(c, { state: 'flee', entered: tick });
  c.panic!.haven = { route: [], leg: 0, x, z, cower: from };
  e.mind = { intent: 'hide', target: threat.id, since: tick };
}
