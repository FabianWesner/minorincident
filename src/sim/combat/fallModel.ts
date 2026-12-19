/**
 * Natural fall model (PO 2026-12-19: "people might fall in other directions than before" / "if somebody is getting a hit
 * from the left side and then falls to the right, and the right is a wall, they need to hit the wall and then bounce
 * back"). For a knockdown or a death the sim computes the landing: direction from the blow (incl. its pitch) plus the
 * victim's own momentum, travel from the blow family and strength (data/motionTimings.ts, calibrated on the motion
 * workbench), a seeded variation, and a swept path against walls, static solids, vehicles and standing bodies. A blocked
 * fall contacts the obstacle (point, plane normal, tick), rebounds along the reflected direction and lands on the near
 * side. The landing is the body's real position (corpse, downed footprint, where it gets up); presentation converges to it.
 */
import { chopHeadKillM, fallFamilyOf, fallModel, fallTravelM, humanKnockdown, type FallFamily } from '../../data/motionTimings';
import { Rng } from '../../core/Rng';
import { keyed } from '../world/AgentKeys';
import { actionTraits } from '../../data/actions/catalog';
import { ticks } from '../../core/maths';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';
import type { ZoneResult } from './hitZone';

export interface FallContact {
  kind: 'wall' | 'body';
  /** Contact point on the obstacle surface at hip height (m), its unit plane normal (pointing back at the body) and tick. */
  point: { x: number; y: number; z: number };
  normal: { x: number; z: number };
  tick: number;
  /** The standing figure that was run into (`kind: 'body'`); it is bumped. */
  otherId?: number;
}
export interface FallResult {
  /** Impact tick and the tick the body is on the ground (impact + `humanKnockdown.fallS`). */
  started: number;
  landsAt: number;
  from: { x: number; z: number };
  /** Unit heading of the fall (before any rebound) and the planned hip travel (m). */
  direction: { x: number; z: number };
  travelM: number;
  /** Final resting transform; `yaw` is the body's facing (supine: toward where it came from). */
  landing: { x: number; y: number; z: number; yaw: number };
  /** On its back (pushed backwards) or face down. */
  supine: boolean;
  contact?: FallContact;
  /** Rebound leg after a wall contact (m along the reflected direction). */
  reboundM?: number;
}

function family(hit: DamageEvent, source: EntitySnapshot | undefined): FallFamily {
  const named = fallFamilyOf[hit.actionId];
  if (named) return named;
  if (hit.type === 'explosive') return 'blast';
  if (hit.type === 'vehicle') return 'vehicle';
  if (hit.type === 'bullet' || hit.type === 'projectile') return 'pistol';
  return source?.infected ? 'creature' : 'blunt';
}
/** Planned hip travel for this blow (m), before momentum and obstacles. */
function travel(hit: DamageEvent, source: EntitySnapshot | undefined, target: EntitySnapshot, zone: ZoneResult, headLost: boolean, u: number): number {
  const fam = family(hit, source);
  let d = fam === 'chop' && headLost ? chopHeadKillM : fallTravelM[fam];
  if (fam === 'shotgun') {
    const k = Math.min(1, Math.max(0, (zone.distanceM - fallModel.shotgunFullM) / (fallModel.shotgunFarM - fallModel.shotgunFullM)));
    d *= 1 - k * (1 - fallModel.shotgunFarFactor);
  }
  if (fam === 'blast') d *= Math.max(0.3, 1 - zone.distanceM / Math.max(1, hit.radius ?? 4));
  if (zone.prone) d *= fallModel.proneFactor;
  // Authored shoves stay the floor of the travel (charges, kicks, blasts keep their gameplay displacement, unvaried).
  return Math.max(d * (fallModel.spread[0] + (fallModel.spread[1] - fallModel.spread[0]) * u), hit.knockback);
}

function velocityOf(e: EntitySnapshot): { x: number; z: number } {
  const v = e.survivor?.velocity ?? e.motion?.velocity;
  if (v) return v;
  return e.locomotion ? { x: e.locomotion.vx, z: e.locomotion.vz } : { x: 0, z: 0 };
}

/** Free distance along `dir` before the body's footprint meets cover, a static solid, a vehicle or a standing body. */
function clearAlong(
  world: SimWorld,
  e: EntitySnapshot,
  dir: { x: number; z: number },
  d: number,
  bodies: boolean,
  hitBody?: (other: EntitySnapshot) => void,
): number {
  if (d <= 0) return 0;
  const r = e.combat?.radius ?? 0.35;
  const cover = world.systems.combat!.query.clearDistance(e.transform, dir, d + r) - r;
  const solids = world.solids.sweep(e, dir, d, r, false, bodies, hitBody);
  return Math.max(0, Math.min(d, cover, solids));
}
/** The obstacle's plane normal from two probes either side of the blocked heading (falls back to facing the fall). */
function wallNormal(world: SimWorld, e: EntitySnapshot, dir: { x: number; z: number }, reach: number): { x: number; z: number } {
  const a = dAtan2(dir.z, dir.x),
    r = e.combat?.radius ?? 0.35,
    t = e.transform;
  const probe = (angle: number) => {
    const d = { x: dCos(angle), z: dSin(angle) },
      free = clearAlong(world, e, d, reach * 2, false);
    return free < reach * 2 - 1e-3 ? { x: t.x + d.x * (free + r), z: t.z + d.z * (free + r) } : undefined;
  };
  const p1 = probe(a - fallModel.probeAngle),
    p2 = probe(a + fallModel.probeAngle);
  if (!p1 || !p2) return { x: -dir.x, z: -dir.z };
  const tx = p2.x - p1.x,
    tz = p2.z - p1.z,
    len = dHypot(tx, tz);
  if (len < 1e-4) return { x: -dir.x, z: -dir.z };
  let nx = -tz / len,
    nz = tx / len;
  if (nx * dir.x + nz * dir.z > 0) {
    nx = -nx;
    nz = -nz;
  }
  return { x: nx, z: nz };
}
function move(world: SimWorld, e: EntitySnapshot, dir: { x: number; z: number }, d: number): void {
  if (d <= 1e-4) return;
  if (e.id === 1) {
    world.knockback.apply(e, dir, d);
    return;
  }
  world.solids.wrote(e, 'combat.knockback');
  const nav = e.infected ? world.systems.infected?.infectedNav : world.systems.infected?.nav;
  if (nav) nav.move(e.transform, dir.x * d, dir.z * d, e.combat?.radius ?? 0.3);
  else {
    e.transform.x += dir.x * d;
    e.transform.z += dir.z * d;
  }
  world.spatial.set(e.id, e.transform.x, e.transform.z);
}

/**
 * Plans and applies the fall of `e` for this hit. `from` is the pre-hit position (the record's displacement start).
 * One private stream per contact: Rng(seed, "fall:<tick>:<attack>:<source>:<target>").
 */
export function fall(
  world: SimWorld,
  e: EntitySnapshot,
  hit: DamageEvent,
  source: EntitySnapshot | undefined,
  zone: ZoneResult,
  from: { x: number; z: number },
  headLost: boolean,
): FallResult {
  const tick = world.tick,
    rng = new Rng(world.seed, `fall:${tick}:${hit.attackId}:${source ? keyed(source).key : hit.sourceId}:${keyed(e).key}`);
  if (e.id === 1) return courierFall(world, e, zone, from);
  const d0 = travel(hit, source, e, zone, headLost, rng.next());
  const v = velocityOf(e),
    jitter = (rng.next() - 0.5) * 2 * fallModel.headingJitter;
  const base = dHypot(zone.direction.x, zone.direction.z) > 1e-6 ? { x: zone.direction.x, z: zone.direction.z } : { x: hit.direction.x, z: hit.direction.z };
  const bl = dHypot(base.x, base.z) || 1;
  let vx = (base.x / bl) * d0 + v.x * fallModel.momentumS,
    vz = (base.z / bl) * d0 + v.z * fallModel.momentumS;
  const a = dAtan2(vz, vx) + jitter,
    total = dHypot(vx, vz);
  vx = dCos(a);
  vz = dSin(a);
  const dir = { x: vx, z: vz };
  // A pending multi-tick shove is part of this fall now.
  const slide = e.knockbackSlide ? dHypot(e.knockbackSlide.x, e.knockbackSlide.z) : 0;
  delete e.knockbackSlide;
  const moved = dHypot(e.transform.x - from.x, e.transform.z - from.z);
  const remaining = Math.max(0, Math.max(total, moved + slide) - moved);
  const landTicks = ticks(humanKnockdown.fallS);
  // The replayed path starts at the pre-hit pose (the hit's own first shove step is part of it).
  const start = { x: from.x, z: from.z };
  let mid: { x: number; z: number } | undefined;
  let other: EntitySnapshot | undefined;
  const free = clearAlong(world, e, dir, remaining, true, body => (other ??= body));
  let contact: FallContact | undefined, reboundM: number | undefined;
  const r = e.combat?.radius ?? 0.35;
  if (free < remaining - 0.01) {
    const at = { x: e.transform.x + dir.x * (free + r), z: e.transform.z + dir.z * (free + r) };
    const at_tick = tick + Math.max(1, Math.round((landTicks * (moved + free)) / Math.max(1e-3, moved + remaining)));
    if (other && other.health.current > 0) {
      contact = { kind: 'body', point: { ...at, y: e.transform.y }, normal: { x: -dir.x, z: -dir.z }, tick: at_tick, otherId: other.id };
      bump(world, other, dir);
    } else contact = { kind: 'wall', point: { ...at, y: e.transform.y }, normal: wallNormal(world, e, dir, free + r + 0.05), tick: at_tick };
    move(world, e, dir, free);
    mid = { x: e.transform.x, z: e.transform.z };
    const n = contact.normal,
      dot = dir.x * n.x + dir.z * n.z,
      rx = dir.x - 2 * dot * n.x,
      rz = dir.z - 2 * dot * n.z,
      rl = dHypot(rx, rz) || 1,
      back = { x: rx / rl, z: rz / rl };
    const want = Math.min(fallModel.reboundMaxM, (remaining - free) * fallModel.restitution);
    reboundM = clearAlong(world, e, back, want, true);
    move(world, e, back, reboundM);
  } else move(world, e, dir, remaining);
  backOff(world, e, from);
  const landing = { x: e.transform.x, z: e.transform.z };
  replay(world, e, start, mid ?? landing, mid ? landing : undefined, hit);
  const forward = { x: dCos(e.transform.yaw), z: -dSin(e.transform.yaw) };
  const supine = dir.x * forward.x + dir.z * forward.z < 0;
  // Facing: on its back the body faces back along the fall, face down it faces along it (yaw: forward = (cos, -sin)).
  const yaw = supine ? -dAtan2(-dir.z, -dir.x) : -dAtan2(dir.z, dir.x);
  if (e.id !== 1) e.transform.yaw = yaw;
  return {
    started: tick,
    landsAt: tick + landTicks,
    from: { ...from },
    direction: dir,
    travelM: Math.max(total, moved + slide),
    landing: { x: landing.x, y: e.transform.y, z: landing.z, yaw: e.id === 1 ? e.transform.yaw : yaw },
    supine,
    ...(contact ? { contact } : {}),
    ...(reboundM !== undefined ? { reboundM } : {}),
  };
}
/** A standing figure the falling body runs into takes a short shove and stagger (never the courier). */
function bump(world: SimWorld, other: EntitySnapshot, dir: { x: number; z: number }): void {
  if (other.id === 1 || !other.combat || other.health.current <= 0) return;
  world.knockback.apply(other, dir, fallModel.bumpM);
  other.combat.staggerUntil = Math.max(other.combat.staggerUntil, world.tick + ticks(fallModel.bumpS));
  other.combat.attacking = false;
}

const probeDirs = Array.from({ length: 8 }, (_, i) => ({ x: dCos((i * Math.PI) / 4), z: dSin((i * Math.PI) / 4) }));
/** True when the body's centre sits inside cover or its footprint overlaps a static solid. */
export function embedded(world: SimWorld, e: EntitySnapshot, at = e.transform): boolean {
  const r = e.combat?.radius ?? 0.35,
    query = world.systems.combat!.query;
  if (probeDirs.some(d => query.clearDistance(at, d, r * 0.6) < 1e-3)) return true;
  return !world.solids.clear(at, r * 0.8, e.id, false);
}
/** The nav slide can round a wall end into thin geometry: walk the landing back toward the start until it is clear. */
function backOff(world: SimWorld, e: EntitySnapshot, from: { x: number; z: number }): void {
  if (!embedded(world, e)) return;
  const t = e.transform,
    dx = from.x - t.x,
    dz = from.z - t.z,
    len = dHypot(dx, dz);
  for (let s = 0.05; s <= len + 1e-6; s += 0.05) {
    const at = { x: t.x + (dx / len) * s, y: t.y, z: t.z + (dz / len) * s, yaw: t.yaw };
    if (!embedded(world, e, at)) {
      t.x = at.x;
      t.z = at.z;
      world.spatial.set(e.id, t.x, t.z);
      return;
    }
  }
  t.x = from.x;
  t.z = from.z;
  world.spatial.set(e.id, t.x, t.z);
}

/**
 * The path was validated by moving the body; now it travels it over fixed ticks like any multi-tick shove (the view
 * follows `knockbackSlide`): the first leg (to the wall), then the rebound leg, ending on the planned landing. The
 * courier keeps the instant move (her capsule is swept by Rapier). Leg ticks: the action's knockback ticks, else 12.
 */
function replay(
  world: SimWorld,
  e: EntitySnapshot,
  start: { x: number; z: number },
  first: { x: number; z: number },
  second: { x: number; z: number } | undefined,
  hit: DamageEvent,
): void {
  if (e.id === 1) return;
  const end = second ?? first,
    l1 = dHypot(first.x - start.x, first.z - start.z),
    l2 = second ? dHypot(second.x - first.x, second.z - first.z) : 0;
  if (l1 + l2 < 0.02) return;
  const total = Math.max(2, actionTicksOf(hit) ?? 12),
    n1 = Math.max(1, Math.round((total * l1) / (l1 + l2))),
    n2 = Math.max(1, total - n1);
  e.transform.x = start.x;
  e.transform.z = start.z;
  world.spatial.set(e.id, start.x, start.z);
  e.knockbackSlide = {
    x: first.x - start.x,
    z: first.z - start.z,
    ticks: n1,
    ...(second && l2 > 1e-4 ? { then: { x: second.x - first.x, z: second.z - first.z, ticks: n2 } } : {}),
    to: { ...end },
  };
  world.knockback.slide(e);
}
const actionTicksOf = (hit: DamageEvent) => actionTraits(hit.actionId)?.knockbackTicks;

/**
 * The courier's capsule and controller own her displacement (the authored, Rapier-swept knockback), so her fall is not
 * re-planned: the record describes the fall along the blow to where the knockback leaves her (L8 fairness 12-19: the
 * extra travel of the natural model put her back into the lions; 8-12 deaths vs 1 on main).
 */
function courierFall(world: SimWorld, e: EntitySnapshot, zone: ZoneResult, from: { x: number; z: number }): FallResult {
  const t = e.transform,
    slide = e.knockbackSlide,
    landing = { x: t.x + (slide?.x ?? 0), y: t.y, z: t.z + (slide?.z ?? 0), yaw: t.yaw };
  const dl = dHypot(zone.direction.x, zone.direction.z) || 1,
    dir = { x: zone.direction.x / dl, z: zone.direction.z / dl };
  const forward = { x: dCos(t.yaw), z: -dSin(t.yaw) };
  return {
    started: world.tick,
    landsAt: world.tick + ticks(humanKnockdown.fallS),
    from: { ...from },
    direction: dir,
    travelM: dHypot(landing.x - from.x, landing.z - from.z),
    landing,
    supine: dir.x * forward.x + dir.z * forward.z < 0,
  };
}
