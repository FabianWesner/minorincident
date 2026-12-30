import { expect, test } from 'vitest';
import type { Figure } from '../../../tools/filmmotion/core/figure';
import { Answers } from '../../../tools/filmmotion/crowd/street/answers';

/** The parts of her that a blow needs, and what reaches them. */
function her() {
  const hits: number[][] = [];
  const f = {
    sheet: {}, dead: false, s: { total: 40, radius: new Array(16).fill(0.1) }, body: { X: new Float64Array(48).fill(1) },
    gait: { catchStep: () => {} }, hit: (_: number, at: number[], way: number[]) => hits.push([...at, ...way]),
  };
  return { f: f as unknown as Figure, hits };
}

test('a blow without a direction comes from whoever strikes and leaves her body whole', () => {
  const { f, hits } = her(), answers = new Answers(), none = { x: NaN, z: NaN };
  answers.add({ sourceId: 7, tick: 1, amount: 9, direction: none }, { x: 0, z: 3 }, { x: 0, z: 1 });
  answers.step(f, 1, {});
  expect(hits).toHaveLength(1);
  expect(hits[0].every(Number.isFinite)).toBe(true);
  expect(hits[0][3]).toBeCloseTo(0);
  expect(hits[0][5]).toBeLessThan(0);
});

test('a blow that has no sense at all does not touch her', () => {
  const { f, hits } = her(), answers = new Answers(), none = { x: NaN, z: NaN };
  answers.add({ sourceId: 7, tick: 1, amount: 9, direction: none }, { x: 2, z: 2 }, { x: 2, z: 2 });
  answers.add({ sourceId: 7, tick: 1, amount: NaN, direction: { x: 1, z: 0 } });
  answers.add({ sourceId: 7, tick: 1, amount: 9, direction: none });
  answers.step(f, 1, { touches: { of: () => [{ by: 7, kind: 'bite', body: 2, at: [1, NaN, 1], way: [1, 0, 0], force: 1, from: 1, until: 9 }] } });
  expect(hits).toHaveLength(0);
  expect(f.pressure).toBeUndefined();
});
