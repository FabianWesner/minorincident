/** P3-12 (pre-deploy QA 2026-12-15): "'Enter the hangar · 0 m': the step waits for the hangar conversation, the HUD does not
 * say so (playtest stood 20 s in the ring)." While the briefing runs inside the hangar the line names it and counts down. */
import { expect, test } from 'vitest';
import { hangarBriefingRemainingTicks, hangarBriefingText } from '../../../src/levels/L10/hangarBriefing';
import { cureHangar, cureHangarConversation } from '../../../src/levels/L10/data/story';
import type { Mission } from '../../../src/sim/missions/Mission';

const total = cureHangarConversation.reduce((n, [, ticks]) => n + ticks, 0);
const clock = (ticks: number): string => {
  const seconds = Math.ceil(ticks / 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

function mission(at: { x: number; z: number }, research: string, counters: Record<string, number> = {}, done = false): Mission {
  return {
    state: { steps: { research: { status: research } }, states: done ? { 'hangar-dialogue-done': true } : {}, counters },
    world: { entities: { get: (id: number) => (id === 1 ? { transform: at } : undefined) } },
  } as unknown as Mission;
}

test('hangar briefing: remaining time follows the authored conversation', () => {
  expect(hangarBriefingRemainingTicks(0, 0)).toBe(total);
  expect(hangarBriefingRemainingTicks(0, 60)).toBe(total - 60);
  expect(hangarBriefingRemainingTicks(1, 0)).toBe(total - cureHangarConversation[0][1]);
  expect(hangarBriefingRemainingTicks(cureHangarConversation.length, 0)).toBe(0);
});

test('hangar briefing: the objective line says she is being briefed, with a countdown, only inside the hangar while it runs', () => {
  const terminal = cureHangar.terminal;
  expect(hangarBriefingText(mission(terminal, 'active'))).toBe(`Hear Dr. Voss out · ${clock(total)}`);
  expect(clock(total)).toBe('0:37');
  expect(hangarBriefingText(mission(terminal, 'active', { 'hangar-line': 9, 'hangar-line-ticks': 120 }))).toBe('Hear Dr. Voss out · 0:01');
  // Outside the hangar the step still says "Enter the hangar"; after the conversation or on another step there is no briefing.
  expect(hangarBriefingText(mission(cureHangar.outside, 'active'))).toBeNull();
  expect(hangarBriefingText(mission(terminal, 'active', {}, true))).toBeNull();
  expect(hangarBriefingText(mission(terminal, 'done'))).toBeNull();
  expect(hangarBriefingText(null)).toBeNull();
});
