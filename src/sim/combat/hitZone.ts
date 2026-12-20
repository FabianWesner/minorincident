/**
 * Hit zone derivation on the sim side: zone (head/torso/arm/leg), the victim's side, the height and world point of the
 * contact and the 3D direction, from the attack geometry plus one per-hit draw. The draw is a private stream keyed by
 * (seed, tick, attack, source, victim): deterministic, and it never advances a shared sim stream.
 *
 * Frame: the hit capsule spans feet (transform.y - 0.7) to feet + 1.8 m. The victim's right vector is (sin yaw, cos yaw)
 * (forward is (cos yaw, -sin yaw), see Damage's front test), so a positive lateral offset is the victim's right side.
 */
import { infectedStrikes } from '../../data/motionTimings';
import { infectedTraits } from '../../data/infected';
import {
  bodyFrame,
  meleeDefaultM,
  meleeHeightM,
  meleeJitterM,
  meleePitch,
  shotJitter,
  type HitZone,
} from '../../data/bodyDamage';
import { Rng } from '../../core/Rng';
import { keyed } from '../world/AgentKeys';
import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';
import { crawling } from '../body/bodyState';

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
  /** Lying or crawling victim: the zone came from the prone draw. */
  prone: boolean;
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
  const ray = hit.aim && (hit.type === 'bullet' || hit.type === 'projectile') ? hit.aim : undefined;
  // Lateral offset of the contact in the victim frame, in capsule radii (-1 left .. 1 right).
  let lateral: number;
  if (ray) {
    const len = dHypot(ray.x, ray.z) || 1,
      ax = ray.x / len,
      az = ray.z / len,
      along = dx * ax + dz * az;
    // Point on the ray closest to the centre, relative to the centre.
    lateral = clamp(((from.x + ax * along - t.x) * rx + (from.z + az * along - t.z) * rz) / radius, -1, 1);
  } else lateral = clamp(-(planar.x * rx + planar.z * rz) * 0.8 + (u2 - 0.5) * 0.6, -1, 1);
  const heightM = clamp(strikeHeight(hit, source, feet, distanceM, u1), 0.05, bodyFrame.heightM - 0.05);
  const prone = lying ?? proneBody(target);
  const zone = prone ? proneZone(u3, lateral) : uprightZone(heightM, lateral, u3, u2);
  const h = prone ? (heightM / bodyFrame.heightM) * bodyFrame.proneTopM : heightM;
  const side: ZoneResult['side'] = zone.endsWith('L') ? 'L' : zone.endsWith('R') ? 'R' : 'C';
  const dy = ray ? (ray.y ?? 0) : hit.type === 'explosive' ? 0.5 : hit.type === 'melee' ? (meleePitch[hit.actionId] ?? 0) : 0;
  const norm = Math.sqrt(planar.x * planar.x + planar.z * planar.z + dy * dy) || 1;
  return {
    zone,
    side,
    heightM: h,
    point: { x: t.x + rx * lateral * radius, y: feet + h, z: t.z + rz * lateral * radius },
    direction: { x: planar.x / norm, y: dy / norm, z: planar.z / norm },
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
      const nominal = strike ? infectedStrikes[strike.move].heightM : meleeHeightM[hit.actionId] ?? meleeDefaultM;
      // Low strikes (kicks, the slam) keep a proportionally narrower band.
      return nominal + jitter(Math.min(meleeJitterM, nominal * 0.35));
    }
    case 'bullet':
    case 'projectile': {
      const origin = hit.shotOrigin ? (hit.origin as { y?: number }) : undefined;
      const muzzle = origin?.y ?? (source ? source.transform.y + 0.45 : feet + 1.15);
      const shotY = muzzle + (hit.aim?.y ?? 0) * distanceM;
      return shotY - feet + jitter(shotJitter.baseM + shotJitter.perMetreM * distanceM);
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
function uprightZone(heightM: number, lateral: number, u: number, coin: number): HitZone {
  const right = lateral > 0.15 || (Math.abs(lateral) <= 0.15 && coin >= 0.5);
  if (heightM < bodyFrame.legTopM) return right ? 'legR' : 'legL';
  if (heightM > bodyFrame.headBottomM) return 'head';
  // The outer half of the capsule is an arm; a quarter of centre hits catch the arm held across the body.
  if (Math.abs(lateral) > 0.5 || u < 0.25) return right ? 'armR' : 'armL';
  return 'torso';
}
/** Lying bodies: weights head 0.15, torso 0.35, arms 0.3, legs 0.2; the side follows the lateral offset. */
function proneZone(u: number, lateral: number): HitZone {
  const right = lateral >= 0;
  if (u < 0.15) return 'head';
  if (u < 0.5) return 'torso';
  if (u < 0.8) return right ? 'armR' : 'armL';
  return right ? 'legR' : 'legL';
}
