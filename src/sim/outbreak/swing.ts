import { ticks } from '../../core/maths';
import type { CivilianProp } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** A melee windup commits to one victim. The owner checks reach again at strikeAt. */
export function beginSwing(
  world: SimWorld,
  e: EntitySnapshot,
  target: EntitySnapshot,
  clock: { nextAttack?: number; strikeAt?: number; strikeTarget?: number },
  windup: number,
  cycle: number,
  prop?: CivilianProp,
): void {
  const { tick } = world;
  clock.nextAttack = tick + ticks(cycle);
  clock.strikeAt = tick + Math.max(1, ticks(windup));
  clock.strikeTarget = target.id;
  e.civilian!.story = { clip: 'swing', start: tick, ...(prop ? { prop } : {}) };
  world.events.emit({ type: 'ally.attack', tick, sourceId: e.id, targetId: target.id, role: e.civilian!.ally?.role ?? 'civilian' });
}
