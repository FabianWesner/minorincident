import { expect, test } from 'vitest';
import { l2RescueView } from '../../../src/levels/L2/data';

test('close zoom opens for the climb only after boarding, then returns during the ride film', () => {
  const l2 = { phase: 'alarm', seated: false, doorsOpenAt: 0 };
  const world = { tick: 1, systems: { missions: { state: { l2 } } } };
  let floor = 0;
  const frame = () => (floor = l2RescueView(world, 0.5, floor, 1 / 60));
  expect(frame()).toBe(0);
  l2.seated = true;
  for (let i = 0; i < 60; i++) frame();
  expect(floor).toBeGreaterThan(0.95);
  expect(floor).toBeLessThan(1.1);
  l2.phase = 'ride';
  for (let i = 0; i < 300; i++) frame();
  expect(floor).toBe(0);
});
