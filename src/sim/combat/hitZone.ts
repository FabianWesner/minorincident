/**
 * Hit zone derivation on the sim side: zone (head/torso/arm/leg), the victim's side, the height and world point of the
 * contact and the 3D direction, from the attack geometry plus one per-hit draw. The draw is a private stream keyed by
 * (seed, tick, attack, source, victim): deterministic, and it never advances a shared sim stream.
 *
 * Frame: the hit capsule spans feet (transform.y - 0.7) to feet + 1.8 m. The victim's right vector is (sin yaw, cos yaw)
 * (forward is (cos yaw, -sin yaw), see Damage's front test), so a positive lateral offset is the victim's right side.
 */
import { meleeChains, strikePlanes } from '../../data/meleeCombos';
import { infectedStrikes } from '../../data/motionTimings';
import { infectedTraits } from '../../data/infected';
import { bodyFrame, meleeDefaultM, meleeHeightM, meleeJitterM, meleePitch, shotJitter, type HitZone } from '../../data/bodyDamage';
import { Rng } from '../../core/Rng';
import { keyed } from '../world/AgentKeys';
import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';
import { crawling, isMissing } from '../body/bodyState';

export interface ZoneResult {
  zone: HitZone;
  /** The victim's own side of the contact; 'C' for head and torso. */
  side: 'L' | 'R' | 'C';
  /** Metres above the victim's feet. */
  heightM: number;
  /** World contact point (metres). */
  point: { x: number; y: number; z: number };
  /** Unit direction of travel of the blow or shot, including Y. */
  direction: { x: number; y: number; z: number };
  /** Planar distance from the attack origin (muzzle, swing body, blast centre) to the victim (m). */
  distanceM: number;
  /** Lying or crawling victim: contact on a horizontal body. */
  prone: boolean;
  /** Signed moment about the vertical axis through the hips, in metres per unit impulse. */
  moment?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Lying (downed/dead) or crawling bodies take every hit near the ground. */
export function proneBody(e: EntitySnapshot): boolean {
  return e.health.current <= 0 || lowBody(e);
}
/** A living body that moves low (both legs gone, or a crawler archetype). */
export const lowBody = (e: EntitySnapshot): boolean => crawling(e) || !!infectedTraits(e.archetype)?.view?.crawls;

/** `lying` overrides the prone test with the body's state before this hit (Damage derives the zone after dealing health). */
export function hitZone(
  seed: number,
  tick: number,
  hit: DamageEvent,
  target: EntitySnapshot,
  source: EntitySnapshot | undefined,
  lying?: boolean,
): ZoneResult {
  // Keyed by stable agent keys, not entity ids: an unrelated spawn never changes another body's zones (locality).
  const rng = new Rng(seed, `hit-zone:${tick}:${hit.attackId}:${source ? keyed(source).key : hit.sourceId}:${keyed(target).key}`);
  const u1 = rng.next(),
    u2 = rng.next(),
    u3 = rng.next();
  const t = target.transform,
    feet = t.y - 0.7,
    radius = target.combat?.radius ?? 0.35;
  const from = hit.shotOrigin ?? hit.origin,
    dx = t.x - from.x,
    dz = t.z - from.z,
    distanceM = dHypot(dx, dz);
  const planar = distanceM > 1e-6 ? { x: dx / distanceM, z: dz / distanceM } : { x: hit.direction.x, z: hit.direction.z };
  const rx = dSin(t.yaw),
    rz = dCos(t.yaw);
  const prone = lying ?? proneBody(target);
  const ray = hit.type === 'bullet' || hit.type === 'projectile' ? hit.aim : undefined;
  const beat = hit.type === 'melee' && hit.combo !== undefined ? meleeChains[hit.actionId]?.[hit.combo] : undefined;
  const plane = beat && !(source && crawling(source)) ? strikePlanes[beat] : undefined;
  const aim = ray ?? (plane && hit.aim) ?? planar;
  const length = dHypot(aim.x, aim.z) || 1,
    ax = aim.x / length,
    az = aim.z / length;
  const across = (dx * az - dz * ax) / radius;
  const sweep = plane?.sweep ?? 0;
  // A cut enters from the opposite side to its travel. Project onto the victim's
  // right axis. A broadside ray reaches the near arm before it reaches the spine.
  const towardRight = ax * rx + az * rz,
    acrossRight = ax * rz - az * rx;
  const entry = ray
    ? across
    : plane
      ? clamp(across, -0.46, 0.46) - sweep * (plane.height < 0.81 ? 0.24 : 0.57) + (u2 - 0.5) * 0.54
      : (u2 - 0.5) * 0.6;
  let lateral = clamp(entry * acrossRight - towardRight * 0.74, -1, 1);
  const speed = Math.min(1, (target.motion?.speed ?? 0) / 4);
  const stride = dSin((target.motion?.distance ?? 0) * 5.2);
  const lean = speed * (0.03 + 0.04 * Math.abs(stride)) + (target.infected?.state === 'attack' ? 0.045 : 0);
  const strike = plane
    ? plane.height + (u1 - 0.5) * 0.34 + (source ? source.transform.y - t.y : 0) - 0.14 * Math.max(0, distanceM - 1.35)
    : strikeHeight(hit, source, feet, distanceM, u1);
  const hStanding = clamp(strike, 0.05, bodyFrame.heightM - 0.05);
  const height = hStanding + lean * (ray ? 0.06 : 0.28);
  // Side-on low contacts see the nearer knee. Front-on centre hits meet the
  // advancing foot or the raised forearm, phase-locked to the victim's stride.
  const lead = stride * speed + (rng.next() - 0.5) * 0.43;
  const right = lateral + (Math.abs(lateral) < 0.2 || (plane && height < bodyFrame.legTopM) ? lead : 0) > 0;
  const side = right ? 'R' : 'L';
  let zone: HitZone;
  let along = -0.13 * (ax * rz - az * rx);
  if (prone) {
    // Project the entry onto the long axis of the body. The repaired death
    // poses have their crown along local -X. A crawler reaches ahead (+X).
    const headward = target.health.current <= 0 && target.body?.lying ? -1 : 1;
    const reach = -headward * acrossRight * 0.34 + (u3 - 0.5) * 1.12;
    along = headward * reach;
    zone = reach > 0.54 ? 'head' : reach < -0.18 ? `leg${side}` : Math.abs(lateral) > 0.42 ? `arm${side}` : 'torso';
  } else if (height < bodyFrame.legTopM || hit.part === 'leg') zone = right ? 'legR' : 'legL';
  else if (height > bodyFrame.headBottomM && Math.abs(lateral) < (plane ? 0.73 : 0.64)) zone = 'head';
  else if (Math.abs(lateral) > 0.48 || (height > 0.99 && height < 1.38 && u3 < 0.24 + 0.32 * speed)) zone = right ? 'armR' : 'armL';
  else zone = 'torso';
  if (zone !== 'torso' && isMissing(target.body, zone)) zone = 'torso';
  const limb = zone.startsWith('arm') || zone.startsWith('leg');
  if (limb) lateral = (right ? 1 : -1) * Math.max(Math.abs(lateral), zone.startsWith('arm') ? 0.65 : 0.31);
  else lateral = clamp(lateral, -0.44, 0.44);
  const h = prone ? clamp(0.21 + 0.1 * (height - 1), 0.08, bodyFrame.proneTopM) : hStanding;
  const dy = ray
    ? (ray.y ?? 0)
    : hit.type === 'explosive'
      ? 0.5
      : hit.type === 'melee'
        ? (plane?.pitch ?? meleePitch[hit.actionId] ?? 0)
        : 0;
  const fx = (ray ? ax : planar.x) - az * sweep,
    fz = (ray ? az : planar.z) + ax * sweep;
  const norm = Math.sqrt(fx * fx + fz * fz + dy * dy) || 1;
  const x = rx * lateral * radius + rz * along,
    z = rz * lateral * radius - rx * along;
  return {
    zone,
    side: limb ? side : 'C',
    heightM: h,
    point: { x: t.x + x, y: feet + h, z: t.z + z },
    direction: { x: fx / norm, y: dy / norm, z: fz / norm },
    moment: (z * fx - x * fz) / norm,
    distanceM,
    prone,
  };
}

/** Nominal contact height for the attack family plus its seeded spread. */
function strikeHeight(hit: DamageEvent, source: EntitySnapshot | undefined, feet: number, distanceM: number, u: number): number {
  const jitter = (spread: number) => (u - 0.5) * 2 * spread;
  switch (hit.type) {
    case 'melee': {
      // A crawling attacker bites at the ankles.
      if (source && crawling(source)) return 0.25 + jitter(0.15);
      const strike = source?.infected?.attackId === hit.attackId ? source.infected.strike : undefined;
      const nominal = strike ? infectedStrikes[strike.move].heightM : (meleeHeightM[hit.actionId] ?? meleeDefaultM);
      // Low strikes (kicks, the slam) keep a proportionally narrower band.
      return nominal + jitter(Math.min(meleeJitterM, nominal * 0.35));
    }
    case 'bullet':
    case 'projectile': {
      const origin = hit.shotOrigin ? (hit.origin as { y?: number }) : undefined;
      const muzzle = origin?.y ?? (source ? source.transform.y + 0.45 : feet + 1.15);
      // A swept projectile already carries its flight height at this segment.
      const remaining = hit.shotOrigin ? dHypot(hit.origin.x - hit.shotOrigin.x, hit.origin.z - hit.shotOrigin.z) : 0;
      const shotY = muzzle + (hit.aim?.y ?? 0) * Math.max(0, distanceM - remaining);
      return shotY - feet + jitter(shotJitter.baseM + shotJitter.perMetreM * distanceM + (u < 0.5 ? 0.14 : 0));
    }
    case 'explosive':
      return 1.6 * u * u;
    case 'vehicle':
      return 0.45 + u * 0.5;
    case 'status':
      return 1.0;
    default:
      return 0.6 + u;
  }
}
