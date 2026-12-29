import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { Point } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import { actorRadius } from '../world/SolidRegistry';
import type { EntitySnapshot } from '../world/types';
import { ordinalOf } from '../world/AgentKeys';
import { planPace } from './pace';
import type { CompanionFollow, FollowResult, PaceRule } from './types';

/**
 * The companion's follow plan (FollowMode 'companion') run by the follower controller: the follow band hysteresis, the
 * spot beside an escorted courier, a threshold to clear, the resting spot away from loot, the lead ahead of the
 * courier (yielding ahead of her when it blocks her), the escort shoulder trot and the rider side, each with its pace
 * rule. The companion (npc/Companion.ts) builds the plan from its level's rules and hooks and keeps the presentation.
 */

/** The courier's progress the companion's yield reads (transient, per world). */
export interface CompanionPace {
  progress: { x: number; z: number; tick: number };
  yieldUntil: number;
}

/** Records the courier's progress once per tick (a stalled courier with the dog ahead of her makes it yield). */
export function observeCourierProgress(world: SimWorld, state: CompanionPace): void {
  const player = world.entities.get(1)!,
    progress = state.progress,
    speed = dHypot(player.survivor?.velocity.x ?? 0, player.survivor?.velocity.z ?? 0);
  if (world.tick < progress.tick) state.yieldUntil = 0;
  if (
    speed <= 0.5 ||
    world.tick < progress.tick ||
    !Number.isFinite(progress.x) ||
    dHypot(player.transform.x - progress.x, player.transform.z - progress.z) > 0.05
  ) {
    progress.x = player.transform.x;
    progress.z = player.transform.z;
    progress.tick = world.tick;
  }
}

interface Courier {
  player: EntitySnapshot;
  distance: number;
  velocity: Point | undefined;
  speed: number;
}

/** One tick of the companion's follow plan. */
export function runCompanion(world: SimWorld, e: EntitySnapshot, f: CompanionFollow, state: CompanionPace): FollowResult {
  const c = e.companion!,
    nav = world.systems.infected!.nav,
    player = world.entities.get(1)!;
  // Follow the survivor's position with a distance band. Never flip a
  // trailing offset to a world-axis offset when velocity falls to zero.
  const distance = dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
  const velocity = player.survivor?.velocity,
    speed = dHypot(velocity?.x ?? 0, velocity?.z ?? 0);
  const courier: Courier = { player, distance, velocity, speed };
  const beside = f.besideM !== undefined ? besideSpot(world, e, courier, f.besideM) : undefined;
  const seen = nav.visible(e.transform, player.transform, 0.35);
  if (f.threshold || speed > 0.5 || distance > f.band.startM || !seen) c.following = true;
  if (!f.threshold && speed <= 0.5 && distance < f.band.stopM && seen) c.following = false;
  if (beside && dHypot(beside.x - e.transform.x, beside.z - e.transform.z) > 0.6) c.following = true;
  // A warning may hold a standing companion; a departing courier takes priority over the warning.
  const frozen = f.warning && !c.rejoining && speed < 0.5 && distance < 6;
  if (f.rider === null && speed < 0.5 && f.rest && restSpot(world, e, player)) return 'rest';
  if (frozen || !c.following) {
    if (c.velocity) c.velocity.x = c.velocity.z = 0;
    return frozen ? 'frozen' : 'idle';
  }
  followMove(world, e, f, courier, beside, state);
  return 'walked';
}

/** Park beside an escort, including at stops: following the courier's centre leaves the dog in the survivors' lane at
 * the next start. The clear side spot nearest the dog. */
function besideSpot(world: SimWorld, e: EntitySnapshot, courier: Courier, besideM: number): Point | undefined {
  const nav = world.systems.infected!.nav,
    { player, velocity, speed } = courier;
  const hx = speed > 0.5 ? velocity!.x / speed : dCos(-player.transform.yaw);
  const hz = speed > 0.5 ? velocity!.z / speed : dSin(-player.transform.yaw);
  return [-besideM, besideM]
    .map(side => ({
      x: player.transform.x - hz * side + (velocity?.x ?? 0) * 0.25,
      z: player.transform.z + hx * side + (velocity?.z ?? 0) * 0.25,
    }))
    .filter(at => nav.clear(at.x, at.z, 0.35) && nav.visible(player.transform, at, 0.35))
    .sort((a, b) => dHypot(a.x - e.transform.x, a.z - e.transform.z) - dHypot(b.x - e.transform.x, b.z - e.transform.z))[0];
}

/** Following: lead the courier by the response time (escort shoulder trot, rider side, threshold, yielding ahead). */
function followMove(
  world: SimWorld,
  e: EntitySnapshot,
  f: CompanionFollow,
  courier: Courier,
  beside: Point | undefined,
  state: CompanionPace,
): void {
  const c = e.companion!,
    ai = world.systems.infected!,
    { player, distance, velocity, speed } = courier;
  // A pet in front must walk on, rather than stop within its usual follow band and seal the departing courier's route.
  const ahead =
    f.rider === null &&
    speed > 0.5 &&
    distance < 2.5 &&
    (e.transform.x - player.transform.x) * velocity!.x + (e.transform.z - player.transform.z) * velocity!.z > distance * speed * 0.5;
  // Change the normal following route only after actual courier progress stalls.
  if (ahead && world.tick - state.progress.tick >= 6) state.yieldUntil = world.tick + 30;
  const yielding = ahead && world.tick < state.yieldUntil;
  const lead = yielding ? (distance + 1.5) / speed : leadS(world, e, f, speed);
  const target = beside ??
    f.threshold ?? { x: player.transform.x + (velocity?.x ?? 0) * lead, z: player.transform.z + (velocity?.z ?? 0) * lead };
  // A separated dog can need a long detour around fixed fences; the ordinary short search leaves it stationary.
  const budget = f.farBudget !== null && distance > 6 ? f.farBudget : 1600;
  const walk = (to: Point, rule: PaceRule, stop: number) =>
    world.followers.move(e, to, planPace(rule, 0, speed, distance), c, stop, budget);
  // On an escort the dog trots the courier's trail at her shoulder in short bursts: it stops to sniff for 2/3 s every
  // 3 1/3 s while nothing infected is near, then catches up at the survivors' 1.2x pace (gliding at exactly her pace it
  // read as the one slow member of the group).
  const shoulder = f.rider === null && !yielding && !beside && speed > 0.8 && distance <= 10 ? f.shoulder : null;
  if (shoulder && ai.nav.clear(shoulder.x, shoulder.z, actorRadius(e))) {
    const calm = !ai.active.some(
      en => en.health.current > 0 && !en.hidden && dHypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 12,
    );
    if (calm && distance < 4 && (world.tick + ordinalOf(e) * 37) % 200 < 40) {
      if (c.velocity) c.velocity.x = c.velocity.z = 0;
    } else walk(shoulder, { baseMs: 0, courierK: 1.2 }, 0);
  } else if (f.rider !== null) {
    // While the player rides, the corgi's speed cap rises (a short 15 % catch-up when it falls > 4 m behind) and it runs
    // alongside (spec 5.10): right of the heading, slightly behind, never in the cargo box.
    const cap = f.riderCapMs,
      h = f.rider,
      p = player.transform;
    const side = { x: p.x + dSin(h) * -1.5 - dCos(h) * 0.6, z: p.z + dCos(h) * 1.5 - dSin(h) * 0.6 };
    walk(side, { baseMs: cap * 0.9, ramp: { fromM: 3, perM: 2 }, rampFrom: 'courier', capMs: cap * (distance > 4 ? 1.15 : 1) }, 1.5);
  } else {
    const phase = f.phase && distance < f.phase.paceWithinM ? f.phase : undefined;
    // A scripted walking phase keeps its base pace and the same small catch-up ramp as a level column, capped just above
    // the column pace: after the courier pauses and moves on, the companion closes with the survivors instead of trailing
    // at the base speed alone, without sprinting after her when she outruns the column.
    const rule: PaceRule = phase
      ? { baseMs: phase.paceMs, ramp: { fromM: 1, perM: 0.4 }, rampFrom: 'courier', capMs: phase.paceMs * 1.2 }
      : { baseMs: f.minPaceMs, courierK: 1, ramp: { fromM: 2, perM: 3 }, rampFrom: 'courier', capMs: 8 };
    walk(target, rule, f.threshold ? 0.1 : beside || yielding ? 0.5 : 2);
  }
}

/** Lead (s) ahead of the moving courier: at a sprint with infected at its heels it runs at her side, a little ahead,
 * instead of trailing into the pursuers behind her. */
function leadS(world: SimWorld, e: EntitySnapshot, f: CompanionFollow, speed: number): number {
  const lead = f.lead;
  if (
    lead.underThreatS !== null &&
    speed > 2 &&
    world.systems.infected!.active.some(
      en => en.health.current > 0 && !en.hidden && dHypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 4,
    )
  )
    return lead.underThreatS;
  if (f.phase) return f.phase.leadS;
  return lead.movingS !== null && speed > 0.5 ? lead.movingS : lead.baseS;
}

/** Loot has no collision body: a resting dog near a medkit or inside the courier's reach walks to a clear spot 2 m from
 * her (the nearest of 16) instead of holding a warning pose inside them; true = it walks there. */
function restSpot(world: SimWorld, e: EntitySnapshot, player: EntitySnapshot): boolean {
  const p = player.transform,
    radius = actorRadius(e);
  const kits = world.spatial
    .query({ x: e.transform.x, z: e.transform.z, r: 1.2 }, [])
    .map(id => world.entities.get(id))
    .filter(
      (item): item is EntitySnapshot =>
        !!item && !item.hidden && !!item.pickup && 'kind' in item.pickup && item.pickup.kind === 'medkit' && !item.pickup.collected,
    );
  if (!kits.length && dHypot(e.transform.x - p.x, e.transform.z - p.z) >= 1.2) return false;
  let best: Point | null = null,
    nearest = Infinity;
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8,
      at = { x: p.x + dCos(angle) * 2, y: e.transform.y, z: p.z + dSin(angle) * 2 };
    const distance = dHypot(at.x - e.transform.x, at.z - e.transform.z);
    if (
      distance >= nearest ||
      kits.some(kit => dHypot(at.x - kit.transform.x, at.z - kit.transform.z) < 1.2) ||
      !world.solids.clear(at, radius, e.id, false, 0) ||
      !world.systems.infected!.nav.visible(e.transform, at, radius)
    )
      continue;
    best = at;
    nearest = distance;
  }
  if (!best) return false;
  world.followers.move(e, best, 3, e.companion!, 0.1);
  return true;
}
