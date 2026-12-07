import type { LevelController, LevelInteraction } from '../level/level';
import type { AnyMissionDef, MissionState, Trigger } from './types';
import { dHypot } from '../../core/deterministicMath';

/**
 * Active mission interactions. The input predicate (`Mission.interactStepInRange`) and the presentation rings
 * (`InteractionView`) both read this list, so a ring is drawn exactly where an `E` press would count.
 */
type ActiveInteraction = LevelInteraction;

function interactTrigger(t: Trigger): Extract<Trigger, { kind: 'interact' }> | undefined {
  if (t.kind === 'interact') return t;
  if (t.kind === 'all')
    for (const child of t.triggers) {
      const found = interactTrigger(child);
      if (found) return found;
    }
  return undefined;
}

type InteractiveMission = { def: AnyMissionDef; state: MissionState; controller?: LevelController | null; anchor(name: string): { x: number; z: number; radius: number } };

export function activeInteractions(mission: InteractiveMission): ActiveInteraction[] {
  const { def, state } = mission,
    out: ActiveInteraction[] = [...(mission.controller?.interactions?.() ?? [])];
  for (const step of def.steps) {
    const trigger = state.steps[step.id]?.status === 'active' ? interactTrigger(step.complete) : undefined;
    if (trigger)
      out.push({
        step: { ...step, complete: trigger },
        trigger,
        ring: !step.optional || !!step.ring,
      });
  }
  return out;
}

/** True while `p` is within an active, ringed interaction's anchor (presentation: which entity wears the ground ring). */
export function isRingedInteraction(mission: InteractiveMission, p: { x: number; z: number }): boolean {
  if (mission.state.phase !== 'playing') return false;
  return activeInteractions(mission).some(i => {
    const anchor = mission.anchor(i.trigger.anchor);
    return i.ring && !!anchor && dHypot(anchor.x - p.x, anchor.z - p.z) <= 0.75;
  });
}

/** Only the interactive gate the running mission currently targets offers its prompt (LevelController.gateIsCurrent). */
export function gateIsCurrent(mission: { controller?: LevelController | null } | null | undefined, id: number): boolean {
  return !!mission?.controller?.gateIsCurrent?.(id);
}
