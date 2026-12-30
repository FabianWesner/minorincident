import { expect, test } from 'vitest';
import { edgeTurn } from '../../src/game/playerInput';

test('a pointer the browser keeps still turns the view all the way round', () => {
  expect(edgeTurn(0, 1000)).toBe(-1);
  expect(edgeTurn(1000, 1000)).toBe(1);
  for (const x of [80, 300, 500, 920]) expect(edgeTurn(x, 1000)).toBeCloseTo(0);
  expect(edgeTurn(40, 1000)).toBeCloseTo(-0.5);
  expect(edgeTurn(-20, 1000)).toBe(-1);
});
