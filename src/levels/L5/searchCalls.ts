/** L5 search pressure: the streets come for a courier who idles (l5.idleCall) or keeps moving (l5.searchCall, L5-05). */
import { l5 } from './data';
import type { L5State } from './state';
import type { Mission } from '../../sim/missions/Mission';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Point } from '../../sim/npc/types';
import { dist, ticks } from '../../core/maths';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';

/** A courier standing still in the search is heard: the nearest reachable street infected come for her (l5.idleCall). */
export function idleCall(mission: Mission, s: L5State): void {
  const { world } = mission,
    courier = world.entities.get(1),
    cfg = l5.idleCall,
    tick = world.tick;
  if (!courier || courier.health.current <= 0) return;
  const at = courier.transform,
    anchor = s.idleAnchor;
  // Freeing a survivor is standing still on purpose (first rescue stays quiet, PO 11-10): it never counts as idling.
  // PO 2026-11-28 ("Keep quiet zone"): the quiet first-rescue pocket stays; the call only starts once Mia (firstRescue.route[0]) is found.
  if (!s.survivors.some(r => r.key === l5.firstRescue.route[0] && r.status !== 'hidden')) {
    delete s.idleAnchor;
    return;
  }
  if (s.survivors.some(r => r.status === 'hidden' && dist(mission.def.anchors[`l5-ring-${r.key}`], at) < cfg.rescueM)) {
    delete s.idleAnchor;
    return;
  }
  // Shooting from a spot is fighting, not idling: only a courier who neither moves nor fires is called on.
  if (tick - Math.max(s.lastShot[1] ?? -Infinity, s.courierAttackAt ?? -Infinity) < ticks(cfg.afterS)) {
    delete s.idleAnchor;
    return;
  }
  if (!anchor || dHypot(at.x - anchor.x, at.z - anchor.z) > cfg.moveM) {
    s.idleAnchor = { x: at.x, z: at.z, tick };
    return;
  }
  if (tick - anchor.tick < ticks(cfg.afterS) || (s.idleCallAt !== undefined && tick - s.idleCallAt < ticks(cfg.everyS))) return;
  // Already found: no more callers while infected are on her (a growing pile behind them could not reach her anyway).
  if (infectedNear(world, s, at, cfg.busyM) >= cfg.count) return;
  if ((s.idleCalled ?? 0) >= cfg.maxSpawned) return;
  s.idleCallAt = tick;
  s.idleCalled = (s.idleCalled ?? 0) + callSearchers(world, s, at, cfg.count);
}
/** Living infected within `m` metres of the courier. */
function infectedNear(world: SimWorld, s: L5State, at: Point, m: number): number {
  return s.infectedIds.filter(id => {
    const e = world.entities.get(id);
    return !!e?.infected && e.health.current > 0 && dHypot(e.transform.x - at.x, e.transform.z - at.z) <= m;
  }).length;
}
/**
 * L5-05 (PO: "I can just walk, pick up the survivors and walk away"): once Mia is found, the streets keep finding a courier
 * who keeps moving too. Every `everyS` a small pack of searchers comes for her from off screen, unless a pack is already on her.
 */
export function searchCall(mission: Mission, s: L5State): void {
  const world = mission.world,
    courier = world.entities.get(1),
    cfg = l5.searchCall,
    tick = world.tick;
  if (!courier || courier.health.current <= 0 || s.phase !== 'search') return;
  const mia = s.survivors.find(r => r.key === l5.firstRescue.route[0]);
  if (!mia || mia.status === 'hidden' || mia.foundAt === undefined) return;
  if (tick - Math.max(mia.foundAt, s.searchCallAt ?? -Infinity) < ticks(cfg.everyS)) return;
  if ((s.searchCalled ?? 0) >= cfg.maxSpawned) return;
  s.searchCallAt = tick;
  if (infectedNear(world, s, courier.transform, cfg.busyM) >= cfg.count) return;
  s.searchCalled =
    (s.searchCalled ?? 0) + callSearchers(world, s, courier.transform, Math.min(cfg.count, cfg.maxSpawned - (s.searchCalled ?? 0)));
}
/** Fresh searchers prefer cover 18–26 m away on her reachable streets and pursue the courier; returns how many came. */
function callSearchers(world: SimWorld, s: L5State, at: { x: number; y: number; z: number }, count: number): number {
  const ai = world.systems.infected!,
    cfg = l5.idleCall;
  let called = 0;
  // A short straight line across a row of houses can be a long walk.
  // Compare the routes around the corners before filling the call.
  const goal = ai.nav.startCell(at, 0.45),
    station = { x: l5.metro.stationX, z: l5.metro.stationZ },
    path: number[] = [],
    points: { p: Point; walk: number }[] = [];
  for (let r = cfg.spawnM[0]; r <= cfg.spawnM[1] + 24 && (r <= cfg.spawnM[1] || points.length < count); r += 4)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2,
        p = { x: at.x + dCos(a) * r, z: at.z + dSin(a) * r };
      if (!ai.nav.clear(p.x, p.z, 0.45) || !ai.director.covered(p)) continue;
      if (points.some(q => dist(q.p, p) < 3)) continue;
      if (ai.nav.path(ai.nav.startCell(p, 0.45), goal, path, Infinity)) points.push({ p, walk: path.length });
    }
  // As the last rescue approaches, favour corners on the way to the Metro.
  const lastRescue = s.found >= l5.survivors.count - 1;
  const cost = ({ p, walk }: (typeof points)[number]) => walk * ai.nav.cellSize + (lastRescue ? dist(p, station) : 0);
  for (const { p } of points.sort((a, b) => cost(a) - cost(b))) {
    if (called === count || !ai.population.admits(1, 'reserved')) break;
    const id = ai.spawn('infected.runner', p),
      e = world.entities.get(id);
    if (!e?.infected) continue;
    if (!ai.director.covered(e.transform)) {
      ai.release(e);
      continue;
    }
    s.infectedIds.push(id);
    called++;
    ai.pursueTarget(id, 1);
    if (e.infected.human) e.infected.human.search.completeApproach = true;
  }
  return called;
}
