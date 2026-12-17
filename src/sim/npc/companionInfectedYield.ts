/**
 * The standing companion never seals the courier off (lane/corgi-yield, L4 seed 3): an infected chasing her that has
 * been held within 1.6 m behind the dog for over a second (its 0.88 m capsule and spacing ring plug a 1 m corridor or
 * nook mouth) makes the dog step aside, to a clear spot on the courier's side away from that infected's flow route.
 * The dog stays solid; it walks out of the lane. Every level; follow/hide/fetch run as before otherwise.
 */
import { dAtan2, dHypot, dCos, dSin } from '../../core/deterministicMath';
import { actorRadius } from '../world/SolidRegistry';
import { combatHeightReachable } from '../targeting/height';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Companion as CompanionState } from './types';

type Point = { x: number; z: number };

/** An infected this close to the dog, farther from the courier than the dog, presses behind it. */
const pressReachM = 1.6;
/** Held this long (ticks) within `pressSlackM` of where the press started: the dog steps aside. */
const pressTicks = 60;
const pressSlackM = 0.5;
/** A chaser already this close to the courier is at her, not behind the dog. */
const atCourierM = 1.5;
/** The yield spot keeps this far from the presser's route (infected spacing ring vs the dog, 1.265 m, plus slack). The
 * route ends where the presser would stand to strike (`strikeM` from the courier): spots behind her are clear of it. */
const strikeM = 1.1;
const laneM = 1.4;
/** Flow-route cells of the presser checked against a spot. */
const laneCells = 48;
/** Spots on rings round the courier, nearest first. */
const rings = [1.2, 1.8, 2.4, 3];
const spokes = 16;
/** A yield leg ends after this many ticks (re-checked on the next press). */
const yieldTicks = 180;

const lane: Point[] = [];

/** True when the dog walks aside this tick (the caller skips fetch/follow). */
export function yieldToInfected(world: SimWorld, e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): boolean {
  const tick = world.tick,
    p = e.transform;
  if (c.infectedYield) {
    if (tick < c.infectedYield.until && dHypot(c.infectedYield.x - p.x, c.infectedYield.z - p.z) > 0.2) {
      world.followers.run(e, { mode: 'companion', slot: { x: c.infectedYield.x, z: c.infectedYield.z, reachM: 0.2 }, pace: { baseMs: 4.5 } });
      c.following = true;
      return true;
    }
    delete c.infectedYield;
    delete c.infectedPress;
  }
  const presser = pressing(world, e, player);
  if (!presser) {
    delete c.infectedPress;
    return false;
  }
  const mark = c.infectedPress;
  if (!mark || mark.id !== presser.id || dHypot(presser.transform.x - mark.x, presser.transform.z - mark.z) > pressSlackM) {
    c.infectedPress = { id: presser.id, x: presser.transform.x, z: presser.transform.z, at: tick };
    return false;
  }
  if (tick - mark.at < pressTicks) return false;
  const spot = asideSpot(world, e, player, presser);
  // No clear spot this tick: try again after another held second.
  mark.at = tick;
  if (!spot) return false;
  c.infectedYield = { ...spot, until: tick + yieldTicks };
  world.followers.run(e, { mode: 'companion', slot: { x: spot.x, z: spot.z, reachM: 0.2 }, pace: { baseMs: 4.5 } });
  c.following = true;
  return true;
}

/** The nearest living infected chasing the courier from behind the dog (lowest id on ties), or undefined. */
function pressing(world: SimWorld, e: EntitySnapshot, player: EntitySnapshot): EntitySnapshot | undefined {
  const ai = world.systems.infected;
  if (!ai || player.hidden || player.health.current <= 0 || e.hidden) return undefined;
  const p = e.transform,
    q = player.transform,
    dogToCourier = dHypot(p.x - q.x, p.z - q.z);
  let best: EntitySnapshot | undefined,
    bestD = pressReachM;
  for (const z of ai.active) {
    const b = z.infected;
    if (!b || z.hidden || z.health.current <= 0 || (b.state !== 'chase' && b.state !== 'attack')) continue;
    const d = dHypot(z.transform.x - p.x, z.transform.z - p.z);
    if (d >= bestD || (d === bestD && best && z.id > best.id)) continue;
    const toCourier = dHypot(z.transform.x - q.x, z.transform.z - q.z);
    if (toCourier <= dogToCourier || toCourier <= atCourierM || !combatHeightReachable(z, e)) continue;
    best = z;
    bestD = d;
  }
  return best;
}

/** A clear spot round the courier in her straight view, on her side of the presser and off its flow route to her; nearest
 * the courier first. */
function asideSpot(world: SimWorld, e: EntitySnapshot, player: EntitySnapshot, presser: EntitySnapshot): Point | undefined {
  const nav = world.systems.infected!.nav,
    q = player.transform,
    radius = actorRadius(e);
  lane.length = 0;
  lane.push({ x: presser.transform.x, z: presser.transform.z });
  let cell = nav.startCell(presser.transform, presser.combat?.radius ?? 0.35);
  for (let i = 0; i < laneCells && cell >= 0; i++) {
    const next = nav.flowNext(cell);
    if (next === cell || dHypot(nav.x(next) - q.x, nav.z(next) - q.z) < strikeM) break;
    cell = next;
    lane.push({ x: nav.x(cell), z: nav.z(cell) });
  }
  for (const ring of rings)
    for (let k = 0; k < spokes; k++) {
      const angle = (k / spokes) * Math.PI * 2,
        spot = { x: q.x + dCos(angle) * ring, z: q.z + dSin(angle) * ring };
      if (dHypot(spot.x - presser.transform.x, spot.z - presser.transform.z) <= ring) continue;
      if (laneDistance(spot) < laneM) continue;
      // In the courier's straight view: her side of the walls, not open ground behind them.
      if (!nav.visible(q, spot, 0.35)) continue;
      // The long body arrives facing away from the courier (walking out from her side).
      const yaw = dAtan2(q.z - spot.z, spot.x - q.x);
      if (!world.solids.clear({ ...spot, y: e.transform.y, yaw }, radius, e.id)) continue;
      return spot;
    }
  return undefined;
}

/** Distance from `s` to the presser's lane polyline. */
function laneDistance(s: Point): number {
  let best = Infinity;
  for (let i = 1; i < lane.length; i++) {
    const a = lane[i - 1],
      b = lane[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = dx * dx + dz * dz,
      t = l ? Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / l)) : 0;
    best = Math.min(best, dHypot(s.x - a.x - dx * t, s.z - a.z - dz * t));
  }
  return best;
}
