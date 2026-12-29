import { expect, test } from 'vitest';
import { audioCues, categoryDuration } from '../../src/data/audioCues';

test('shared panic cues own a manifest-derived sprite independent of level installation', () => {
  const shared = Object.values(audioCues).filter(cue => cue.category === 'street-panic');
  expect(shared.map(cue => cue.id)).toEqual([
    'street.panic.glass', 'street.panic.scream', 'street.panic.loop', 'street.panic.infected',
    'street.panic.run', 'street.panic.car-alarm', 'street.panic.fall', 'street.panic.distant', 'facility.alarm-bell',
  ]);
  expect(shared[0]?.offset).toBe(0);
  expect(shared.slice(1).every((cue, index) => cue.offset > shared[index]!.offset)).toBe(true);
  expect(categoryDuration('street-panic')).toBeCloseTo(shared.at(-1)!.offset + shared.at(-1)!.duration + 0.08);
  expect(Object.values(audioCues).filter(cue => cue.category === 'l1arc').every(cue => cue.id.startsWith('l1.'))).toBe(true);
});
