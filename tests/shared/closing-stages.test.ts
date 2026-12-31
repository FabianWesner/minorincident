import { expect, test } from 'vitest';
import { closingStages } from '../../src/levels/L10/views/closingStages';
import type { StagedHero } from '../../src/render/levelView';
import type { SimWorld } from '../../src/sim/root/SimWorld';

test('closing character stages follow the ending clock and clear afterward', () => {
  const player = { id: 1, survivor: { animation: 'walk', velocity: { x: 2, z: 3 } } };
  const companion = { id: 2, companion: {} };
  const state = { epilogue: { phase: 'thanks', phaseTicks: 60 }, counters: { 'epilogue-ticks': 2700 } };
  const world = { entities: { get: (id: number) => id === 1 ? player : companion, iterate: () => [player, companion] },
    levelServices: {}, systems: { missions: { state, def: { anchors: { 'cure-console': { x: 100, z: 50 } } } } } } as unknown as SimWorld;
  const heroes = new Map<number, StagedHero>(), courier = closingStages(world, heroes)!;
  expect(courier.pose.animation).toBe('idle'); expect(courier.pose.scriptedClip).toBe('npc-sit');
  const seat = courier.seat!, dog = heroes.get(2)!;
  expect(dog.x).toBeCloseTo(seat.x + 3.48); expect(dog.z).toBeCloseTo(seat.z + 0.48);
  expect(dog.headTarget).toEqual({ x: seat.x + 0.26, z: seat.z + 0.52, pitch: -0.2 });
  expect(dog.speed).toBe(1.5); expect(dog.distance).toBe(1.5);
  state.epilogue.phaseTicks = 180; closingStages(world, heroes);
  expect(heroes.get(2)?.speed).toBe(0);
  state.counters['epilogue-ticks'] = 2699;
  expect(closingStages(world, heroes)).toBeUndefined(); expect(heroes.size).toBe(0);
});
