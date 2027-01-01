/**
 * P3-12 (pre-deploy QA 2026-12-15: "'Enter the hangar · 0 m': the step waits for the hangar conversation, the HUD does not
 * say so"): while the courier is inside the hangar and the authored conversation runs, the objective line says she is being
 * briefed and how long it still takes (the L10 HUD widget drops the "0 m" distance meanwhile; the ring stays).
 * Presentation only: the research step still completes on `hangar-dialogue-done` (LevelTenStory).
 */
import type { Mission } from '../../sim/missions/Mission';
import { cureHangarConversation, insideCureHangar } from './data/story';

/** Ticks of the hangar conversation still to play from line `line`, `ticksIntoLine` ticks into it. */
export function hangarBriefingRemainingTicks(line: number, ticksIntoLine: number): number {
  let total = 0;
  for (let i = Math.max(0, line); i < cureHangarConversation.length; i++) total += cureHangarConversation[i][1];
  return Math.max(0, total - (line < cureHangarConversation.length ? Math.max(0, ticksIntoLine) : 0));
}

/** Voss talks to the courier, who stands and listens (a press ends it: `LevelTenStory`). */
export function hangarTalk(mission: Mission): boolean {
  const { state, world } = mission;
  return (
    state.steps.research?.status === 'active' &&
    !state.states['hangar-dialogue-done'] &&
    !!(state.counters['hangar-line'] || state.counters['hangar-line-ticks']) &&
    insideCureHangar(world.entities.get(1)!.transform)
  );
}

/** The objective line during the hangar briefing, or null when no briefing is running for the courier. */
export function hangarBriefingText(mission: Mission | null | undefined): string | null {
  if (!mission) return null;
  const { state, world } = mission;
  if (state.steps.research?.status !== 'active' || state.states['hangar-dialogue-done']) return null;
  const p = world?.entities.get(1)?.transform;
  if (!p || !insideCureHangar(p)) return null;
  const ticks = hangarBriefingRemainingTicks(state.counters['hangar-line'] ?? 0, state.counters['hangar-line-ticks'] ?? 0),
    seconds = Math.ceil(ticks / 60);
  return `Hear Dr. Voss out · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
