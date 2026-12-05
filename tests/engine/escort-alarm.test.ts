import { expect, test } from 'vitest';
import { audioCues, eventCues } from '../../src/data/audioCues';
import { raiseEscortAlarm } from '../../src/sim/npc/escortAlarm';
import { L1ArcDirector } from '../../src/levels/L1/views/L1Arc';
import type { EntitySnapshot } from '../../src/sim/world/types';

const entity = { id: 8, transform: { x: 2, z: 3 } } as EntitySnapshot;

test('all escort levels use the shared alarm cue registered in the shared bank', () => {
  for (const level of ['L5', 'L6', 'L7']) {
    expect(eventCues['follower.alarm'], `${level} alarm cue`).toBe('civilian.hey');
    expect(audioCues[eventCues['follower.alarm']!]).toBeDefined();
  }
});

test('shared escort alarm preserves re-arm timing and loss precedence', () => {
  const attack = raiseEscortAlarm(undefined, entity, 10, 'l5', 'attack', 'Attack!')!;
  expect(attack.state.until).toBe(310);
  expect(raiseEscortAlarm(attack.state, entity, 11, 'l6', 'attack', 'Attack!')).toBeUndefined();
  const lost = raiseEscortAlarm(attack.state, entity, 12, 'l7', 'lost', 'Lost!')!;
  expect(lost.state.kind).toBe('lost');
  expect(raiseEscortAlarm(lost.state, entity, 13, 'l7', 'wait', 'Wait!')).toBeUndefined();
  expect(raiseEscortAlarm(lost.state, entity, 312, 'l7', 'wait', 'Wait!')?.state.kind).toBe('wait');
});

test('L1 accident still enters its panic arc through the level event', () => {
  const arc = new L1ArcDirector(1);
  arc.event('l1.screams', 1);
  expect(arc.update(1, 10, false).plays[0]?.cue).toBe('street.panic.scream');
  expect(arc.phase).toBe('chaos');
});
