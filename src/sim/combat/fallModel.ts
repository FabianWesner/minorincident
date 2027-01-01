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
import { ticks } from '../../core/maths';
import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { boxContact, type Contact, type SolidBox } from '../world/SolidGeometry';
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
  /** Signed turn from the struck stance to the swept landing, radians. */
  turn?: number;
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

/** Whole lying body in the body's local frame (head toward -x, forward = +x; human lying height ~1.45 m): head, torso,
 * hips, splayed arms and legs/feet. The footprint is the union of these circles plus `fallModel.bodyMarginM`. */
export const lyingBodyCircles: readonly { readonly x: number; readonly z: number; readonly r: number }[] = [
  { x: -0.82, z: 0, r: 0.18 }, // crown / head
  { x: -0.62, z: 0, r: 0.22 }, // chest / shoulders
  { x: -0.34, z: 0, r: 0.22 }, // waist
  { x: -0.08, z: 0, r: 0.22 }, // hips / upper legs
  { x: -0.6, z: 0.24, r: 0.13 }, // splayed arms
  { x: -0.6, z: -0.24, r: 0.13 },
  { x: -0.52, z: 0.44, r: 0.14 }, // hands (corpse side)
  { x: -0.52, z: -0.44, r: 0.14 },
  { x: -0.28, z: 0.42, r: 0.15 }, // hands (knockdown)
  { x: -0.28, z: -0.42, r: 0.15 },
  { x: -0.28, z: 0.15, r: 0.16 }, // knees / shins
  { x: -0.28, z: -0.15, r: 0.16 },
  { x: 0, z: 0.18, r: 0.18 }, // lower legs / feet (knockdown reaches behind the root)
  { x: 0, z: -0.18, r: 0.18 },
  { x: 0.26, z: 0.2, r: 0.16 },
  { x: 0.26, z: -0.2, r: 0.16 },
];
interface FootprintBox extends SolidBox {
  y: number;
  halfY: number;
}
interface BlockHit {
  box: FootprintBox;
  nx: number;
  nz: number;
  px: number;
  pz: number;
}
interface FootprintTrace {
  blocked: boolean;
  /** Distance along the travel direction of the last clear root position (may be negative when the fall must slump back). */
  dist: number;
  hit?: BlockHit;
  stuck?: boolean;
}
const contactScratch: Contact = { depth: 0, nx: 0, nz: 0, inside: false };
/** The real oriented solids (static cover, nav solids, props, barriers and vehicle/prop hulls) around a fall. */
function footprintBoxes(world: SimWorld, e: EntitySnapshot, at: { x: number; z: number }, reach: number): FootprintBox[] {
  const boxes: FootprintBox[] = [],
    y = e.transform.y,
    bottom = y - 0.6,
    top = y + 0.65;
  world.solids.visitSolids({ x: at.x, y, z: at.z }, reach + 2.5, e, box => {
    if (box.y + box.halfY <= bottom || box.y - box.halfY >= top) return;
    boxes.push({ ...box });
  });
  const query = world.systems.combat!.query;
  for (const list of [query.walls, query.dynamicWalls])
    for (const wall of list) {
      const f = wall.navFootprint,
        box: FootprintBox = f
          ? { x: f.x, y: wall.y, z: f.z, halfX: f.halfX, halfY: wall.halfY, halfZ: f.halfZ, yaw: f.yaw }
          : { x: wall.x, y: wall.y, z: wall.z, halfX: wall.halfX, halfY: wall.halfY, halfZ: wall.halfZ };
      if (box.y + box.halfY <= bottom || box.y - box.halfY >= top) continue;
      const extent = box.halfX + box.halfZ + reach + 0.1;
      if (Math.abs(box.x - at.x) > extent || Math.abs(box.z - at.z) > extent) continue;
      boxes.push(box);
    }
  return boxes;
}
/** Deepest overlap of the whole lying body at `(x, z, yaw)` with an obstacle (penetration beyond the margin). */
function probeFootprint(boxes: readonly FootprintBox[], x: number, z: number, yaw: number, margin: number): BlockHit | undefined {
  const c = dCos(yaw),
    s = dSin(yaw);
  let best: BlockHit | undefined,
    bestDepth = 0;
  for (const circle of lyingBodyCircles) {
    const cx = x + c * circle.x + s * circle.z,
      cz = z - s * circle.x + c * circle.z,
      radius = circle.r + margin;
    for (const box of boxes) {
      const coarse = box.halfX + box.halfZ + radius;
      if (Math.abs(cx - box.x) > coarse || Math.abs(cz - box.z) > coarse) continue;
      const hit = boxContact(box, cx, cz, radius, contactScratch);
      if (!hit.inside && hit.depth <= 0) continue;
      if (hit.depth > bestDepth) {
        bestDepth = hit.depth;
        best = {
          box,
          nx: hit.nx,
          nz: hit.nz,
          px: cx + hit.nx * (hit.depth - radius),
          pz: cz + hit.nz * (hit.depth - radius),
        };
      }
    }
  }
  return best;
}
const traceStep = 0.05,
  traceBackM = 3.5;
/** Sweep the whole lying body along a direction. Starting blocked lets the pose slump backward (negative distance). */
function traceFootprint(
  boxes: readonly FootprintBox[],
  start: { x: number; z: number },
  dir: { x: number; z: number },
  max: number,
  yaw: number,
  margin: number,
  allowBack: boolean,
): FootprintTrace {
  const probe = (t: number) => probeFootprint(boxes, start.x + dir.x * t, start.z + dir.z * t, yaw, margin);
  const first = probe(0);
  if (first) {
    if (!allowBack) return { blocked: true, dist: 0, hit: first, stuck: true };
    let blockedT = 0,
      blockedHit = first;
    for (let s = traceStep; s <= traceBackM + 1e-9; s += traceStep) {
      const t = -s,
        hit = probe(t);
      if (!hit) {
        // Refine the clear boundary between blockedT (closer to the origin) and this clear t.
        let lo = blockedT,
          hi = t,
          hitAt = blockedHit;
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) / 2,
            m = probe(mid);
          if (m) {
            lo = mid;
            hitAt = m;
          } else hi = mid;
        }
        return { blocked: true, dist: hi, hit: hitAt };
      }
      blockedT = t;
      blockedHit = hit;
    }
    return { blocked: true, dist: 0, hit: first, stuck: true };
  }
  let clearT = 0;
  for (let t = traceStep; t < max - 1e-9; t += traceStep) {
    const step = Math.min(t, max),
      hit = probe(step);
    if (hit) return refineTrace(probe, clearT, step, hit);
    clearT = step;
  }
  if (clearT < max - 1e-9) {
    const hit = probe(max);
    if (hit) return refineTrace(probe, clearT, max, hit);
  }
  return { blocked: false, dist: max };
}
function refineTrace(probe: (t: number) => BlockHit | undefined, lo: number, hi: number, hitAt: BlockHit): FootprintTrace {
  let blockedT = hi,
    hit = hitAt;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + blockedT) / 2,
      m = probe(mid);
    if (m) {
      blockedT = mid;
      hit = m;
    } else lo = mid;
  }
  return { blocked: true, dist: lo, hit };
}
/** The lying body touches no obstacle, and lies outside the room a level keeps free round its convoy vehicles: whoever came to lie
 * inside that room stood in a solid for everybody who asks the registry. */
function roomToLie(world: SimWorld, e: EntitySnapshot, boxes: readonly FootprintBox[], x: number, z: number, yaw: number, margin: number): boolean {
  if (probeFootprint(boxes, x, z, yaw, margin)) return false;
  return world.solids.clearance.clear({ x, y: e.transform.y, z }, e.combat?.radius ?? 0.35, e);
}
/** The nav slide can round a wall end into thin geometry: search nearby clear lying poses, never leaving the body inside. */
function settleLanding(
  world: SimWorld,
  e: EntitySnapshot,
  landing: { x: number; z: number },
  yaw: number,
  margin: number,
): { x: number; z: number; yaw: number } {
  const all = footprintBoxes(world, e, landing, 4);
  if (roomToLie(world, e, all, landing.x, landing.z, yaw, margin)) return { ...landing, yaw };
  const angles = 16;
  for (let ring = 0.1; ring <= 3.6; ring += 0.1) {
    for (let i = 0; i < angles; i++) {
      const a = (i * Math.PI * 2) / angles,
        x = landing.x + dCos(a) * ring,
        z = landing.z + dSin(a) * ring;
      if (!roomToLie(world, e, all, x, z, yaw, margin)) continue;
      e.transform.x = x;
      e.transform.z = z;
      world.solids.wrote(e, 'combat.fall');
      world.spatial.set(e.id, x, z);
      return { x, z, yaw };
    }
  }
  // Rotate the lying pose (slump along the wall) if no nearby translation fits.
  for (const delta of [Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2])
    for (let ring = 0; ring <= 2; ring += 0.25)
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8,
          x = landing.x + dCos(a) * ring,
          z = landing.z + dSin(a) * ring,
          y = yaw + delta;
        if (!roomToLie(world, e, all, x, z, y, margin)) continue;
        e.transform.x = x;
        e.transform.z = z;
        world.solids.wrote(e, 'combat.fall');
        world.spatial.set(e.id, x, z);
        return { x, z, yaw: y };
      }
  return { ...landing, yaw };
}

/** A body with no room to lie at a thin barrier slumps back until it is clear, which can be the far side. Barriers that ask for it
 * (`holdsBodies`) keep the whole lying body on the side it stood on: moved out along the barrier's thin axis. */
function keepSide(boxes: readonly FootprintBox[], start: { x: number; z: number }, at: { x: number; z: number }, yaw: number, margin: number) {
  const c = dCos(yaw),
    s = dSin(yaw);
  let moved = false;
  for (const box of boxes) {
    if (!box.holdsBodies) continue;
    const axis = box.halfX <= box.halfZ ? 'x' : 'z',
      along = axis === 'x' ? 'z' : 'x',
      half = axis === 'x' ? box.halfX : box.halfZ;
    if (Math.abs(start[along] - box[along]) > (axis === 'x' ? box.halfZ : box.halfX)) continue;
    const side = start[axis] >= box[axis] ? 1 : -1;
    let reach = -Infinity;
    for (const circle of lyingBodyCircles) {
      const offset = axis === 'x' ? c * circle.x + s * circle.z : c * circle.z - s * circle.x;
      reach = Math.max(reach, circle.r - side * offset);
    }
    const nearest = half + reach + margin;
    if ((at[axis] - box[axis]) * side >= nearest) continue;
    at[axis] = box[axis] + side * nearest;
    moved = true;
  }
  return moved;
}

/** Resolve impulse at the hit point before tracing the lying footprint. A leg
 * removes support on its side, a shoulder takes torque about the spine. */
function balance(e: EntitySnapshot, zone: ZoneResult, travelM: number, jitter: number) {
  const { direction: d, moment = 0, heightM, prone } = zone;
  const start = e.transform.yaw,
    c = dCos(start),
    s = dSin(start);
  const v = velocityOf(e),
    speed = dHypot(v.x, v.z);
  const leg = zone.zone.startsWith('leg'),
    arm = zone.zone.startsWith('arm');
  const side = zone.side === 'L' ? -1 : zone.side === 'R' ? 1 : 0;
  const force = Math.min(1, travelM / 1.2);
  const high = Math.max(-1, Math.min(1, (heightM - 0.92) / 0.67));
  const low = leg && !prone;
  const forward = d.x * c - d.z * s;
  const drive = travelM * (low ? 0.23 + force * 0.26 : 1 - Math.max(0, high) * 0.28 * (1 - force));
  const carry = (low ? 1.36 : zone.zone === 'head' ? 0.58 : 1) * fallModel.momentumS;
  // Only the transverse component trips the body. A broadside impact
  // must still drive it away from the shooter.
  const tip = side * Math.abs(forward) * (low ? 0.4 - high * 0.16 : arm ? 0.09 + 0.12 * force : 0) * (prone ? 0.2 : 1);
  // Redirection spends the same impulse. Only the body's own momentum
  // and a lost support can add travel beyond the authored shove.
  const pushX = d.x * drive + s * tip,
    pushZ = d.z * drive + c * tip;
  const scale = low ? 1 : Math.min(1, travelM / (dHypot(pushX, pushZ) || 1));
  const vx = pushX * scale + v.x * carry,
    vz = pushZ * scale + v.z * carry;
  const angle = dAtan2(vz, vx) + jitter * (low ? 0.5 : 1);
  const dir = { x: dCos(angle), z: dSin(angle) };
  const facing = dir.x * c - dir.z * s;
  const twist = moment * (2.2 + force + Math.min(speed, 5) * 0.08);
  let turn = dAtan2(-(dir.x * s + dir.z * c), facing);
  if (facing < 0) turn += turn > 0 ? -Math.PI : Math.PI;
  if (arm) {
    const sign = Math.abs(moment) > 0.035 ? Math.sign(moment) : -side;
    turn = sign * (1.46 + Math.min(1.32, Math.abs(twist) + 0.4 * force)) + jitter * 0.32;
  } else if (low) {
    turn = -side * (0.6 + 0.56 / (1 + speed)) + 0.21 * twist + jitter;
  } else if (zone.zone === 'head') {
    // When support drops out, the shoulders roll over the loaded hip.
    // A centred ray has no reliable moment. Follow the initial lean instead
    // of letting roundoff in the world coordinates choose a shoulder.
    const roll = Math.abs(moment) > 1e-5 ? Math.sign(moment) : Math.sign(turn || -jitter || 1);
    turn += twist * 0.94 + roll * (0.62 - 0.26 * force);
  } else turn += twist * 0.52;
  if (prone) turn *= 0.34;
  const yaw = start + turn;
  const supine = prone ? false : low ? speed < 0.7 && facing < 0 : dir.x * dCos(yaw) - dir.z * dSin(yaw) < 0;
  return { dir, total: dHypot(vx, vz), yaw, supine };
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
  const jitter = (rng.next() - 0.5) * 2 * fallModel.headingJitter;
  const startYaw = e.transform.yaw;
  const result = balance(e, zone, d0, jitter);
  const { dir, total, supine } = result;
  let yaw = result.yaw;
  // A pending multi-tick shove is part of this fall now.
  const slide = e.knockbackSlide ? dHypot(e.knockbackSlide.x, e.knockbackSlide.z) : 0;
  delete e.knockbackSlide;
  const moved = dHypot(e.transform.x - from.x, e.transform.z - from.z);
  const remaining = Math.max(0, Math.max(total, moved + slide) - moved);
  const landTicks = ticks(humanKnockdown.fallS);
  // The replayed path starts at the pre-hit pose (the hit's own first shove step is part of it).
  const start = { x: from.x, z: from.z };
  const planStart = { x: e.transform.x, z: e.transform.z };
  const boxes = footprintBoxes(world, e, planStart, Math.max(remaining, traceBackM) + 1.3);
  const margin = fallModel.bodyMarginM,
    trace = traceFootprint(boxes, planStart, dir, remaining, yaw, margin, true);
  let mid: { x: number; z: number } | undefined, other: EntitySnapshot | undefined;
  const free = clearAlong(world, e, dir, remaining, true, body => (other ??= body)),
    r = e.combat?.radius ?? 0.35;
  let contact: FallContact | undefined, reboundM: number | undefined;
  const circleHit = free < remaining - 0.01,
    bodyHit = !!other && other.health.current > 0 && circleHit,
    staticFirst = trace.blocked && (!circleHit || trace.dist <= free + 1e-4);
  if (trace.blocked || circleHit) {
    const contactDist = Math.min(trace.blocked ? trace.dist : Infinity, circleHit ? free : Infinity);
    const fromContact = Math.max(0, contactDist),
      at_tick = Math.min(
        tick + landTicks,
        tick + Math.max(1, Math.round((landTicks * (moved + fromContact)) / Math.max(1e-3, moved + remaining))),
      );
    if (bodyHit && !staticFirst) {
      const at = { x: planStart.x + dir.x * (contactDist + r), z: planStart.z + dir.z * (contactDist + r) };
      contact = { kind: 'body', point: { ...at, y: e.transform.y }, normal: { x: -dir.x, z: -dir.z }, tick: at_tick, otherId: other!.id };
      bump(world, other!, dir);
    } else if (trace.blocked && staticFirst && trace.hit && Math.abs(trace.dist - contactDist) < 1e-3) {
      const hit = trace.hit;
      contact = { kind: 'wall', point: { x: hit.px, y: e.transform.y, z: hit.pz }, normal: { x: hit.nx, z: hit.nz }, tick: at_tick };
    } else {
      const at = { x: planStart.x + dir.x * (contactDist + r), z: planStart.z + dir.z * (contactDist + r) };
      contact = {
        kind: 'wall',
        point: { ...at, y: e.transform.y },
        normal: wallNormal(world, e, dir, Math.max(0, contactDist) + r + 0.05),
        tick: at_tick,
      };
    }
    if (contactDist >= 0) move(world, e, dir, contactDist);
    else move(world, e, { x: -dir.x, z: -dir.z }, -contactDist);
    mid = { x: e.transform.x, z: e.transform.z };
    const n = contact.normal,
      dot = dir.x * n.x + dir.z * n.z,
      rx = dir.x - 2 * dot * n.x,
      rz = dir.z - 2 * dot * n.z,
      rl = dHypot(rx, rz) || 1,
      back = { x: rx / rl, z: rz / rl };
    const want = Math.min(fallModel.reboundMaxM, Math.max(0, remaining - fromContact) * fallModel.restitution);
    const backTrace = traceFootprint(boxes, { x: e.transform.x, z: e.transform.z }, back, want, yaw, margin, false);
    reboundM = backTrace.blocked ? Math.max(0, backTrace.dist) : want;
    move(world, e, back, reboundM);
  } else move(world, e, dir, remaining);
  let landing = { x: e.transform.x, z: e.transform.z };
  if (!roomToLie(world, e, boxes, landing.x, landing.z, yaw, margin)) {
    const settled = settleLanding(world, e, landing, yaw, margin);
    landing = { x: settled.x, z: settled.z };
    yaw = settled.yaw;
    world.spatial.set(e.id, landing.x, landing.z);
  }
  if (keepSide(boxes, start, landing, yaw, margin)) {
    mid = undefined;
    e.transform.x = landing.x;
    e.transform.z = landing.z;
  }
  replay(world, e, start, mid ?? landing, mid ? landing : undefined);
  e.transform.yaw = yaw;
  return {
    started: tick,
    landsAt: tick + landTicks,
    from: { ...from },
    direction: dir,
    travelM: Math.max(total, moved + slide),
    landing: { x: landing.x, y: e.transform.y, z: landing.z, yaw },
    supine,
    turn: yaw - startYaw,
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
/** True when the body's centre sits inside cover or its whole lying footprint overlaps a solid at `at`. */
export function embedded(world: SimWorld, e: EntitySnapshot, at = e.transform): boolean {
  const r = e.combat?.radius ?? 0.35,
    query = world.systems.combat!.query;
  if (probeDirs.some(d => query.clearDistance(at, d, r * 0.6) < 1e-3)) return true;
  if (!world.solids.clear(at, r * 0.8, e.id, false)) return true;
  const yaw = at.yaw ?? e.transform.yaw;
  return !!probeFootprint(footprintBoxes(world, e, at, 1.4), at.x, at.z, yaw, 0);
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
): void {
  if (e.id === 1) return;
  const end = second ?? first,
    l1 = dHypot(first.x - start.x, first.z - start.z),
    l2 = second ? dHypot(second.x - first.x, second.z - first.z) : 0;
  if (l1 + l2 < 0.02) return;
  // The fall animation is the natural landing deadline (humanKnockdown.fallS): replay over the same ticks so the
  // eased path, wall-contact tick and the rendered fall agree and no tick snaps a large share of the travel.
  const total = Math.max(2, ticks(humanKnockdown.fallS)),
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
