import { expect, test } from 'vitest';
import { shots } from '../../../src/levels/L10/views/montage';

test('the wave never shows a child ill', () => {
  for (const { figures } of shots) for (const [ill, person] of figures) if (/kid|child|teen/.test(ill + person)) expect(ill).toBe('');
});
