import { expect, it } from 'vitest';
import { matching, type Prepared } from '../../../tools/filmpack/holds';

it('requires the same body, motion code and finite handholds', () => {
  const data: Prepared = { version: 'v', digest: 'abc', holds: [['back', { spot: [0, 0.1], a: 0.5, b: -0.5, least: 0 }]] };
  expect(matching(data, 'abc', 'v')).toEqual(data.holds);
  expect(matching(undefined, 'abc', 'v')).toBeUndefined();
  expect(matching(data, 'abc', 'older')).toBeUndefined();
  expect(matching(data, 'other', 'v')).toBeUndefined();
  data.holds[0][1].a = NaN;
  expect(matching(data, 'abc', 'v')).toBeUndefined();
});
