import { expect, it } from 'vitest';
import { column, pace, falter } from '../../../tools/filmmotion/crowd/street/column';

it('keeps individual walking rhythms within a short step of ordinary cadence', () => {
  const values = Array.from({ length: 12 }, (_, i) => pace(i + 33, 0.5));
  expect(new Set(values).size).toBe(12);
  expect(Math.max(...values)).toBeLessThan(1.09);
  expect(Math.min(...values)).toBeGreaterThan(0.91);
});

it('recovers balance in just over half a second and leaves the next walker alone', () => {
  const sample = Array.from({ length: 533 }, (_, tick) => falter(33, tick));
  expect(Math.max(...sample)).toBeCloseTo(0.48);
  expect(sample.filter(x => x > 0)).toHaveLength(31);
  expect(sample.every((_, tick) => falter(34, tick) === 0)).toBe(true);
});

it('offers one hand to a nearby adult in the same pair and lets go out of reach', () => {
  type Walker = Parameters<typeof column>[2];
  function walker(id: number, slot: number, z: number) {
    return {
      e: { id, transform: { x: 0, y: 0, z, yaw: 0 }, health: { current: 1 },
        civilian: { adult: true, survivor: { leader: 1, mode: 'follow', slot } } },
      mood: { pain: 0 }, d: { figure: { mode: 'up' } },
    } as Walker;
  }
  const a = walker(34, 0, 0), b = walker(35, 1, 0.75);
  const drawn = new Map([[34, a], [35, b]]);
  const world = { tick: 60, systems: {} } as Parameters<typeof column>[0];
  const rest = { nature: { wits: 0.5, expression: 0.5, company: 0.8 } } as Parameters<typeof column>[3];
  expect(column(world, drawn, a, rest)).toBe(b.e);
  expect(column(world, drawn, b, rest)).toBeUndefined();
  b.armed = true;
  expect(column(world, drawn, a, rest)).toBeUndefined();
  b.armed = false;
  drawn.set(35, walker(35, 1, 1.2));
  expect(column(world, drawn, a, rest)).toBeUndefined();
});
