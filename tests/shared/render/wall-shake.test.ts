import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { WallShake } from '../../../src/render/game/wallShake';

const run = (at: (tick: number) => { x: number; z: number }, ticks: number[]) => {
  const shake = new WallShake();
  return ticks.map((t, i) => ({ ...shake.place(at(t), 1 / 60, i === 0, new Vector3()), t }));
};
const every = Array.from({ length: 180 }, (_, i) => i);

test('the lens is exactly at her body on free ground', () => {
  for (const q of run(t => ({ x: t * 0.075, z: Math.sin(t / 30) }), every)) {
    expect(q.x).toBeCloseTo(q.t * 0.075, 9);
    expect(q.z).toBeCloseTo(Math.sin(q.t / 30), 9);
  }
});

test.each([0.03, 0.12])('a body that a wall pushes %s m to and fro does not shake the lens', wide => {
  const at = (t: number) => ({ x: t % 2 ? wide : 0, z: t * 0.05 });
  // Pictures that waited for two ticks, too.
  for (const ticks of [every, every.filter(t => t % 7 !== 3)]) {
    const rows = run(at, ticks).slice(20);
    const steps = rows.slice(1).map((q, i) => Math.abs(q.x - rows[i].x));
    expect(Math.max(...steps)).toBeLessThan(wide * 0.12);
    for (const q of rows) expect(Math.abs(q.z - q.t * 0.05)).toBeLessThan(0.06);
  }
});

test('one push out of a wall is eased, a quick turn at a run is not held back', () => {
  const push = run(t => ({ x: t < 60 ? 0 : 0.14, z: t * 0.075 }), every);
  expect(Math.max(...push.slice(1).map((q, i) => Math.abs(q.x - push[i].x)))).toBeLessThan(0.03);
  expect(push.at(-1)!.x).toBeCloseTo(0.14, 2);
  for (const q of run(t => ({ x: Math.max(0, t - 60) * 0.075, z: Math.min(60, t) * 0.075 }), every)) expect(q.x).toBeCloseTo(Math.max(0, q.t - 60) * 0.075, 9);
});
