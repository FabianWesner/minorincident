/** Finale assault arrivals charge immediately after admission. The level issues an ordinary pursuit/press through the
 * infected API, then owns its entrance staging; shared perception never asks which level requested the pursuit. */
import type { InfectedSystem } from '../../../sim/ai/infected/InfectedSystem';

function charge(ai: InfectedSystem, id: number, targetId: number, until: number, send: () => boolean): boolean {
  const entity = ai.world.entities.get(id),
    state = entity?.infected;
  if (!entity || !state || entity.health.current <= 0 || !ai.world.entities.get(targetId)) return false;
  state.pressureTarget = { id: targetId, until };
  const sent = send();
  if (!sent) return false;
  const brain = state.human;
  state.state = 'chase';
  state.heardTargetId = targetId;
  if (brain) {
    brain.mode = 'chase';
    brain.targetId = targetId;
    brain.pauseUntil = 0;
    brain.looking = false;
    brain.hasGoal = false;
  } else state.until = 0;
  return true;
}

/** Clear the authored entrance leg and charge the target. */
export function chargeArrival(ai: InfectedSystem, id: number, targetId: number): boolean {
  return charge(ai, id, targetId, ai.world.tick + 3600, () => ai.pursueTarget(id, targetId));
}

/** Charge an already-admitted body for the requested pressure window. */
export function chargeAt(ai: InfectedSystem, id: number, targetId: number, until: number): boolean {
  return charge(ai, id, targetId, until, () => ai.press(id, targetId, until));
}
