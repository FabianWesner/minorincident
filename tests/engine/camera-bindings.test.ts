import { expect, test } from 'vitest';
import { defaultBindings } from '../../src/data/bindings';
import { Bindings } from '../../src/input/Bindings';

test('adding camera cycling preserves a saved V binding and allows rebinding', () => {
  const previous: Partial<typeof defaultBindings> = { ...defaultBindings, moveUp: ['KeyV'] };
  delete previous.cycleCamera;
  const upgraded = new Bindings({ getItem: () => JSON.stringify({ version: 1, bindings: previous }), setItem() {} });
  expect(upgraded.action('KeyV')).toBe('moveUp');
  expect(upgraded.get().cycleCamera).toHaveLength(0);
  expect(upgraded.rebind('cycleCamera', 'KeyZ').ok).toBe(true);
});
