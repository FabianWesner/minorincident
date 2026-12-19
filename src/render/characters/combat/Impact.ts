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

// Legacy events have no ray height. Keep the centre-mass fallback here, outside both pose paths.
export function impact(hit: Hit, entity: EntitySnapshot): Impact {
  const profile = impactProfile(hit);
  const reaction = entity.combat?.reaction;
  const current = reaction && reaction.started >= hit.tick ? reaction : undefined;
  const d = hit.direction ?? current?.direction ?? { x: 1, z: 0 };
  const yaw = entity.transform.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
  const length = Math.hypot(d.x, d.z) || 1;
  const lateral = (d.x * s + d.z * c) / length;
  const side = lateral < 0 ? -1 : 1;
  return {
    tick: hit.tick,
    until: Math.min(hit.tick + (current?.heavy || hit.type === 'combat.kill' ? 30 : 21), current?.until ?? Infinity),
    forward: (d.x * c - d.z * s) / length,
    lateral, side, spin: side * profile.spin,
    family: profile.family, lift: profile.lift,
    strength: profile.force * (hit.type === 'combat.kill' ? 1.15 : current?.heavy ? 1.1 : current ? 1 : 0.76),
    zone: 'torso',
  };
}
