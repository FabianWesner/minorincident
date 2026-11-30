import type { Placement } from '../../levels/districts/types';
import type { SimWorld } from '../world/SimWorld';
import { cure } from '../../levels/L10/district';
import type { CureRegion } from '../../levels/L10/alphaContracts';

export interface FarmScareState {
  [site: string]: { due: number; actor?: number };
}
const sites = new WeakMap<readonly Placement[], { id: string; x: number; z: number }[]>();
export function farmScareSites(placements: readonly Placement[]) {
  let list = sites.get(placements);
  if (list) return list;
  list = [];
  const walking = [
    ...cure.regions[0].route.slice(0, 4),
    cure.anchors['farmhouse-rifle'],
    [774, 26],
    [918, 21],
    [936, -12],
    cure.anchors['shed-molotov'],
  ];
  // Two separated corn-lane stalkers replace four evenly spaced pop-outs.
  // The intervening action now belongs to authored groups.
  for (const [i, targetX] of [615, 1115].entries()) {
    const segment = walking.slice(1).findIndex((p, n) => walking[n][0] <= targetX && p[0] >= targetX && p[0] > walking[n][0]);
    const a = walking[Math.max(0, segment)],
      b = walking[Math.max(0, segment) + 1];
    const targetZ = a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (targetX - a[0]) / (b[0] - a[0] || 1)));
    const tiles = placements.filter(p => p.assetId === 'veg.corn-block');
    // Choose the crop beside the actual marker-bearing crossing. Sorting only
    // by X selected the parallel northern road, up to 80 m out of the walk.
    tiles.sort(
      (a, b) => Math.hypot(a.position[0] - targetX, a.position[2] - targetZ) - Math.hypot(b.position[0] - targetX, b.position[2] - targetZ),
    );
    const tile = tiles.find(p => !list!.some(s => Math.hypot(s.x - p.position[0], s.z - p.position[2]) < 45));
    if (!tile) continue;
    let x = tile.position[0],
      z = tile.position[2],
      d = Infinity;
    // Use the edge nearest a mown lane. It remains inside the same standing block, 4–6 m past the lane verge.
    for (const [dx, dz] of [
      [-4.55, 0],
      [4.55, 0],
      [0, -4.55],
      [0, 4.55],
    ]) {
      const distance = Math.hypot(tile.position[0] + dx - targetX, tile.position[2] + dz - targetZ);
      if (distance < d) {
        x = tile.position[0] + dx;
        z = tile.position[2] + dz;
        d = distance;
      }
    }
    list.push({ id: `corn-scare-${i}`, x, z });
  }
  // Beyond the sheds, ambushes resume at the restricted perimeter. The old
  // workshop/shed pop-outs duplicated both authored groups and the Alpha beat.
  for (const [i, [x, z]] of [
    [2040, 27],
    [2405, -20],
    [2640, 32],
    [2840, 65],
    [3155, 72],
    [3440, 73],
    [3730, 0],
  ].entries())
    list.push({ id: `route-ambush-${i}`, x, z });
  sites.set(placements, list);
  return list;
}
/** The scare ledger is checkpointed with LevelTenEncounters; nothing is spawned waiting in view. */
export function updateFarmScares(world: SimWorld, ledger: FarmScareState): void {
  const ai = world.infected,
    hero = world.entities.get(1),
    layout = world.districts?.districts.find(d => d.id === 'D-CURE')?.layout;
  if (!ai || !hero || !layout || hero.health.current <= 0) return;
  for (const site of farmScareSites(layout.placements)) {
    let entry = ledger[site.id];
    if (entry?.actor) continue;
    // Rebuilt layouts can put a sill or wreck under the nearest crop edge.
    // Retain the authored crop, choosing a clear emergence point beside it.
    const cell = ai.nav.nearestCell(site.x, site.z, 0.65);
    const at = ai.nav.clear(site.x, site.z, 0.65)
      ? site
      : cell >= 0 && Math.hypot(ai.nav.x(cell) - site.x, ai.nav.z(cell) - site.z) <= 4
        ? { x: ai.nav.x(cell), z: ai.nav.z(cell) }
        : null;
    if (!at) continue;
    const available = ai.pool.length > 0 && ai.director.count < ai.director.cap - ai.director.reserved - ai.director.pendingTurns;
    const corn = site.id.startsWith('corn-'),
      safe = corn || ai.director.safe('infected.sprinter', at);
    if (!entry) {
      const last = Math.max(0, ...Object.values(ledger).map(s => s.due - 90));
      if (
        !available ||
        !safe ||
        world.tick < 3600 ||
        world.tick - last < 3600 ||
        Math.hypot(hero.transform.x - at.x, hero.transform.z - at.z) > (corn ? 30 : 38)
      )
        continue;
      entry = ledger[site.id] = { due: world.tick + 90 };
      world.events.emit({ type: 'music.stinger', tick: world.tick, kind: 'scare', level: 'L10' });
    }
    if (world.tick < entry.due) continue;
    // A delayed admission needs a fresh warning, rather than a burst long after its sting.
    if (!available || !safe || !world.chunks?.resident(at.x, at.z) || !ai.nav.clear(at.x, at.z, 0.65)) {
      delete ledger[site.id];
      continue;
    }
    const region = ([...cure.regions].reverse().find(r => site.x >= r.envelope[0][0])?.id ?? 'crash-outskirts') as CureRegion;
    const id = ai.spawn('infected.sprinter', at, { perched: false, birds: 1, cureRegion: region });
    entry.actor = id;
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: `l10-scare-emerged:${site.id}` });
    if (!ai.rush(id, hero.transform, world.tick + 480)) {
      ai.press(id, 1, world.tick + 480);
      // Start the archetype chase before its first presented frame.
      world.entities.get(id)!.infected!.state = 'chase';
    }
  }
}
