import { expect, test } from 'vitest';
import { filmStage } from '../../../src/render/filmStage';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { World } from '../../../tools/filmmotion/core/world';
import { read, size, Words, write } from '../../../tools/filmmotion/crowd/street/letter';
import { Moves } from '../../../tools/filmmotion/crowd/street/moves';

test('people of the film only are on the stage and never in the game', () => {
  const people = new Map<number, EntitySnapshot>(),
    game = { tick: 5, entities: { get: (id: number) => people.get(id), iterate: () => people.values() } } as unknown as SimWorld,
    stage = filmStage(game);
  stage.extra(900000, 'npc.civilian-man-a', [1, 2, 0], true);
  expect(stage.world.entities.get(900000)?.infected?.state).toBe('idle');
  stage.extra(900000, 'npc.civilian-man-a', [1, 2, 0]);
  stage.play(900000, { at: [1.1, 2, 0], does: 'stand' });
  const [healed] = stage.world.entities.iterate();
  expect(healed.infected).toBeUndefined();
  expect(healed.transform.x).toBe(1.1);
  expect(people.size).toBe(0);
  stage.clear();
  expect([...stage.world.entities.iterate()]).toEqual([]);
});

test('whoever stands on the roof of a car is drawn there', () => {
  const rider = { id: 9, attachedTo: 2, transform: { x: 3, y: 3.7, z: 1, yaw: 0 }, health: { current: 10 }, infected: { state: 'idle' } } as unknown as EntitySnapshot,
    words = new Words(),
    told = (e: EntitySnapshot) => {
      const d = new Float64Array(size);
      expect(write(e, d, 0, words)).toBe(size);
      return read(d, 0, words.all);
    },
    moves = new Moves({ tick: 0, entities: { get: () => undefined } }, new World(), () => 2);
  expect(moves.carried(told(rider))).toBeCloseTo(3);
  expect(moves.carried(told({ ...rider, attachedTo: undefined }))).toBe(0);
});
