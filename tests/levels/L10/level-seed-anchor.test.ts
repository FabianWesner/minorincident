import { expect, test } from 'vitest';
import { cure } from '../../../src/levels/L10/district';
import { resolveSeedAnchor } from '../../../src/levels/L10/views/seedAnchor';

test('L10 browser seed anchor resolves the authored checkpoint or requested anchor', () => {
  const checkpoint = cure.regions.at(-1)!.checkpoint;
  expect(resolveSeedAnchor(checkpoint)).toEqual(cure.anchors[checkpoint]);
  expect(resolveSeedAnchor(checkpoint, 'cure-console')).toEqual(cure.anchors['cure-console']);
  expect(resolveSeedAnchor(undefined, 'cure-console')).toBeUndefined();
  expect(resolveSeedAnchor(checkpoint, 'missing-anchor')).toBeUndefined();
});
