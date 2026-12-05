import { expect, test } from 'vitest';
import { audioCues, categoryDuration } from '../../src/data/audioCues';

test('shared panic slices and the full sprite duration exist without level installation', () => {
  expect(audioCues['facility.alarm-bell']?.offset).toBeCloseTo(17.93);
  expect(audioCues['street.panic.glass']?.offset).toBeCloseTo(13.81);
  expect(audioCues['street.panic.scream']?.offset).toBeCloseTo(16.17);
  expect(audioCues['street.panic.distant']?.offset).toBeCloseTo(24.21);
  expect(categoryDuration('l1arc')).toBeCloseTo(29.95);
});
