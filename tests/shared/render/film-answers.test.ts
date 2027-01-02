import { expect, test } from 'vitest';
import type { Figure } from '../../../tools/filmmotion/core/figure';
import { newPose, P } from '../../../tools/filmmotion/core/pose';
import { Answers } from '../../../tools/filmmotion/crowd/street/answers';

test('a blow or a hold without a sound place, direction or force never gets into her body', () => {
  const hits: number[][] = [], answers = new Answers();
  const f = {
    sheet: {}, dead: false, s: { total: 40, radius: new Array(16).fill(0.1) }, body: { X: new Float64Array(48).fill(1) },
    gait: { catchStep: () => {} }, hit: (_: number, at: number[], way: number[]) => hits.push([...at, ...way]),
  } as unknown as Figure;
  answers.add({ sourceId: 7, tick: 1, amount: NaN, direction: { x: 1, z: 0 } });
  answers.add({ sourceId: 7, tick: 1, amount: 9, direction: { x: NaN, z: NaN } });
  answers.step(f, 1, { touches: { of: () => [{ by: 7, kind: 'bite', body: 2, at: [1, NaN, 1], way: [1, 0, 0], force: 1, from: 1, until: 9 }] } });
  expect(hits).toHaveLength(0);
  expect(f.pressure).toBeUndefined();
  answers.add({ sourceId: 7, tick: 2, amount: 9, direction: { x: 1, z: 0 } });
  answers.step(f, 2, {});
  expect(hits).toHaveLength(1);
});

test('a shove moves the chest before the head and keeps its world direction through a turn', () => {
  const answers = new Answers();
  const f = {
    sheet: {}, s: { total: 48 }, gait: { catchStep: () => {} }, hit: () => {},
  } as unknown as Figure;
  const shove = { by: 7, kind: 'shove', body: 2, at: [0, 1, 0], way: [0, 0, -1], force: 1, from: 1, until: 1 };
  answers.step(f, 1, { touches: { of: () => [shove] } });
  const first = newPose();
  f.pressure!(first);
  expect(first[P.chest]).toBeLessThan(0);
  expect(Math.abs(first[P.head + 1])).toBeLessThan(Math.abs(first[P.chest]));
  answers.step(f, 2, {});
  const turned = newPose();
  turned[P.yaw] = Math.PI;
  f.pressure!(turned);
  expect(turned[P.chest]).toBeGreaterThan(0);
  answers.step(f, 21, {});
  expect(f.pressure).toBeUndefined();
});
