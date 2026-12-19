import type { EntitySnapshot, GameEvent } from '../../../sim/world/types';

export type Hit = Extract<GameEvent, { type: 'combat.hit' | 'combat.kill' }>;
export interface Impact {
  tick: number;
  until: number;
  forward: number;
  lateral: number;
  spin: number;
  strength: number;
  zone: 'head' | 'torso' | 'arm' | 'leg';
  side: number;
}

// Legacy events have no ray height. Keep the centre-mass fallback here, outside both pose paths.
export function impact(hit: Hit, entity: EntitySnapshot): Impact {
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
    lateral, side, spin: side * 0.6,
    strength: Math.min(1.3, 0.4 + hit.amount / 100 + (hit.knockback ?? 0) * 0.3),
    zone: 'torso',
  };
}
