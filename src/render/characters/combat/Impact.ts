import type { ResolvedHit } from '../../../sim/combat/BodyDamage';
import type { EntitySnapshot } from '../../../sim/world/types';

import { impactProfile, type Hit } from '../../../presentation/impactProfile';
import { ease, pulse } from '../motion/pose';
import type { JointOffsets } from './JointOffsets';
export type { Hit };
export interface Impact {
  action?: string;
  beat?: number;
  tick: number;
  until: number;
  forward: number;
  lateral: number;
  spin: number;
  strength: number;
  family: ReturnType<typeof impactProfile>['family'];
  lift: number;
  zone: 'head' | 'torso' | 'arm' | 'leg';
  side: number;
  prone: boolean;
  falling: boolean;
}

// Keep the legacy centre-mass fallback for scripted hits outside Damage.
export function impact(hit: Hit, entity: EntitySnapshot, resolved?: ResolvedHit): Impact {
  const profile = impactProfile(resolved?.held ? { ...hit, actionId: resolved.held } : hit);
  const zone = resolved?.zone ?? 'torso';
  const force = resolved ? { light: 0.7, medium: 0.95, heavy: 1.14, massive: 1.32 }[resolved.strength] : 1;
  const reaction = entity.combat?.reaction;
  const current = reaction && reaction.started >= hit.tick ? reaction : undefined;
  const d = resolved?.direction ?? hit.direction ?? current?.direction ?? { x: 1, z: 0 };
  const yaw = (resolved?.landing.yaw ?? entity.transform.yaw) - (resolved?.fall?.turn ?? 0),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const length = Math.hypot(d.x, d.z) || 1;
  const lateral = (d.x * s + d.z * c) / length;
  const side = resolved?.side === 'L' ? -1 : resolved?.side === 'R' ? 1 : lateral < 0 ? -1 : 1;
  const fall = resolved ? ['downed', 'killed', 'permanent'].includes(resolved.outcome) : hit.type === 'combat.kill';
  return {
    tick: hit.tick,
    action: entity.infected ? (resolved?.held ?? hit.actionId) : undefined,
    beat: (hit.attackId ?? hit.tick) % 2 ? -1 : 1,
    until: Math.min(
      hit.tick + (current?.heavy || fall ? 30 : 21),
      resolved?.recoverAt ?? Infinity,
      // Under firearm poise the sim grants only one tick of stun. Finish
      // the local upper-body motion while the brain continues its attack.
      Math.max(
        entity.infected && !fall && hit.damageType === 'bullet' ? hit.tick + 13 : 0,
        resolved?.reaction?.until ?? current?.until ?? Infinity,
      ),
    ),
    forward: (d.x * c - d.z * s) / length,
    lateral,
    side,
    spin: resolved?.moment === undefined ? side * profile.spin : resolved.moment * 3.6,
    prone: resolved?.prone ?? false,
    falling: !!resolved?.fall,
    family: profile.family,
    lift: profile.lift + (resolved?.direction.y ?? 0) * 0.24,
    strength:
      profile.force *
      force *
      (fall ? 1.15 : current?.heavy ? 1.1 : current ? 1 : 0.76) *
      (1 - 0.32 * ease(2, 12, resolved?.distanceM ?? 0)),
    zone: zone === 'torso' || zone === 'head' ? zone : zone.startsWith('arm') ? 'arm' : 'leg',
  };
}

/** Local deflection around the struck joint. The sim owns root rotation. Decay
 * before the repaired end pose so freezing a corpse cannot change its shape. */
export function deflect(hit: Impact, age: number, fade: number, out: JointOffsets) {
  const { side, spin, forward, lateral, zone } = hit;
  const force = Math.min(1.35, Math.sqrt(hit.strength)) * fade;
  const snap = force * pulse(-1, 3, 14, age);
  const follow = force * pulse(2, 9, hit.falling ? 30 : 20, age);
  const bend = hit.prone ? 0.35 : 1;
  followThrough(hit, snap * bend, follow * bend, out);
  out.add('torso', 0, 0, hit.lift * snap * bend);
  if (zone === 'head') {
    out.add('head', lateral * snap * 0.68, spin * snap * 0.52, -forward * snap * 0.71);
    out.add('torso', lateral * follow * 0.35, spin * follow * 0.28, -forward * follow * 0.38 * bend);
  } else if (zone === 'arm') {
    out.add('torso', side * 0.17 * follow, spin * (0.39 * snap + 0.48 * follow), -0.1 * follow);
    out.add(side < 0 ? 'armL' : 'armR', -side * (0.86 * snap + 0.36 * follow), 0, -0.87 * snap - 0.43 * follow);
    out.add(side < 0 ? 'foreArmL' : 'foreArmR', 0, 0, -0.5 * follow);
  } else if (zone === 'leg') {
    const knee = 0.46 * snap + 0.94 * follow;
    out.add(side < 0 ? 'legL' : 'legR', -side * 0.26 * knee, 0, 0.65 * knee);
    out.add(side < 0 ? 'shinL' : 'shinR', 0, 0, -1.23 * knee);
    out.add('torso', side * 0.5 * knee * bend, spin * 0.14 * knee, -0.49 * follow * bend);
    out.add(side < 0 ? 'armR' : 'armL', side * 0.83 * follow, 0, 0.36 * follow);
  } else {
    const fold = bend * (0.46 * snap + 0.27 * follow);
    out.add('torso', lateral * fold, spin * fold, forward * fold);
    out.add('head', 0, 0, 0.23 * forward * follow);
    out.add('armL', 0, 0, 0.43 * follow);
    out.add('armR', 0, 0, 0.43 * follow);
  }
}

/** Follow-through on top of the local wound. Keep the root and landing under sim control. */
function followThrough(hit: Impact, snap: number, follow: number, out: JointOffsets) {
  const { side, action, beat = side } = hit;
  const near = side < 0 ? 'armL' : 'armR';
  const arms = (spread: number, swing: number) => {
    out.add('armL', spread, 0, swing);
    out.add('armR', -spread, 0, swing);
  };
  switch (action) {
    case 'weapon.fists':
      out.add(near, -side * 0.32 * snap, 0, 0.94 * follow);
      out.add(side < 0 ? 'foreArmL' : 'foreArmR', 0, 0, 1.32 * follow);
      out.add('head', 0, side * 0.34 * snap, -0.37 * follow);
      break;
    case 'weapon.kick':
      arms(0.35 * follow, 1.04 * follow);
      out.add('torso', 0, 0, -0.43 * snap);
      out.add(side < 0 ? 'legR' : 'legL', 0, 0, 0.58 * follow);
      break;
    case 'weapon.bat':
      out.add('head', side * snap * 0.37, side * (0.96 * snap + 0.43 * follow), 0);
      out.add('torso', 0, side * 0.64 * follow, -0.18 * follow);
      break;
    case 'weapon.machete':
      out.add(near, -side * 0.85 * snap, side * follow, -0.31 * follow);
      out.add('torso', -side * 0.38 * follow, -side * 0.52 * snap, 0);
      break;
    case 'weapon.fire-axe':
      out.add('torso', side * 0.14 * snap, 0, -0.64 * follow);
      out.add('head', 0, 0, -0.46 * snap);
      break;
    case 'weapon.army-mg':
      out.add('torso', beat * 0.22 * snap, beat * 0.47 * snap, 0.43 * snap);
      out.add(beat < 0 ? 'armL' : 'armR', -beat * 0.95 * snap, 0, -0.84 * snap);
      break;
    case 'weapon.assault-rifle':
      arms(0.81 * snap, -0.58 * snap);
      out.add('head', 0, beat * 0.23 * snap, 0.39 * snap);
      break;
    case 'weapon.rotary-minigun':
      out.add('torso', beat * 0.52 * snap, -beat * 0.5 * snap, 0.22 * snap);
      arms(0.38 * snap, beat * snap * 0.66);
      break;
    case 'weapon.hunting-rifle':
      arms(0.46 * follow, -1.08 * snap);
      out.add('torso', 0, 0, 0.74 * snap);
      out.add('head', 0, 0, 0.53 * follow);
      break;
    case 'weapon.shotgun':
      arms(0.94 * snap, -0.94 * snap);
      out.add('torso', 0, 0, 0.51 * follow);
      break;
    case 'weapon.pipe-bomb':
    case 'explosion.pipe-bomb':
      arms(0.36 * follow, 1.38 * follow);
      out.add('foreArmL', -0.53 * follow, 0, 1.41 * follow);
      out.add('foreArmR', 0.53 * follow, 0, 1.41 * follow);
      out.add('head', 0, 0, -0.61 * follow);
      break;
    case 'weapon.rocket-launcher':
    case 'explosion.rocket':
      arms(1.19 * snap, 1.4 * follow);
      out.add('legL', 0.25 * snap, 0, 0.88 * follow);
      out.add('legR', -0.25 * snap, 0, -0.36 * follow);
      break;
  }
}
