import type { ResolvedHit } from '../../../sim/combat/BodyDamage';
import type { EntitySnapshot } from '../../../sim/world/types';

import { impactProfile, type Hit } from '../../../presentation/impactProfile';
export type { Hit };
export interface Impact {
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
}

// Keep the legacy centre-mass fallback for scripted hits outside Damage.
export function impact(hit: Hit, entity: EntitySnapshot, resolved?: ResolvedHit): Impact {
  const profile = impactProfile(resolved?.held ? { ...hit, actionId: resolved.held } : hit);
  const zone = resolved?.zone ?? 'torso';
  const force = resolved ? { light: 0.7, medium: 0.95, heavy: 1.14, massive: 1.32 }[resolved.strength] : 1;
  const reaction = entity.combat?.reaction;
  const current = reaction && reaction.started >= hit.tick ? reaction : undefined;
  const d = resolved?.direction ?? hit.direction ?? current?.direction ?? { x: 1, z: 0 };
  const yaw = resolved?.landing.yaw ?? entity.transform.yaw,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const length = Math.hypot(d.x, d.z) || 1;
  const lateral = (d.x * s + d.z * c) / length;
  const side = resolved?.side === 'L' ? -1 : resolved?.side === 'R' ? 1 : lateral < 0 ? -1 : 1;
  const fall = resolved ? ['downed', 'killed', 'permanent'].includes(resolved.outcome) : hit.type === 'combat.kill';
  return {
    tick: hit.tick,
    until: Math.min(
      hit.tick + (current?.heavy || fall ? 30 : 21),
      resolved?.recoverAt ?? Infinity,
      resolved?.reaction?.until ?? current?.until ?? Infinity,
    ),
    forward: (d.x * c - d.z * s) / length,
    lateral,
    side,
    spin: side * profile.spin,
    family: profile.family,
    lift: profile.lift + (resolved?.direction.y ?? 0) * 0.24,
    strength: profile.force * force * (fall ? 1.15 : current?.heavy ? 1.1 : current ? 1 : 0.76),
    zone: zone === 'torso' || zone === 'head' ? zone : zone.startsWith('arm') ? 'arm' : 'leg',
  };
}
