import type { GameEvent } from '../world/types';

/** PO 12-16 ("explosions completely lost"): a rocket that strikes a body or cover before its 5 m arming distance
 * reports where it struck (presentation only: puff and clunk). It still has no blast or damage. */
export function dudEvent(
  tick: number,
  p: { x: number; y: number; z: number; attack: { sourceId: number; id: number; def: { id: string } } },
  direction: { x: number; y: number; z: number },
  travel: number,
): GameEvent {
  return {
    type: 'combat.dud',
    tick,
    sourceId: p.attack.sourceId,
    attackId: p.attack.id,
    actionId: p.attack.def.id,
    position: { x: p.x + direction.x * travel, y: p.y + direction.y * travel, z: p.z + direction.z * travel },
  };
}
