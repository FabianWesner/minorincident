import { expect, test } from 'vitest';
import { defaultBindings } from '../../src/data/bindings';
import { Bindings } from '../../src/input/Bindings';
import { viewText } from '../../src/game/playerInput';
import { viewKeyEntry } from '../../src/ui/cameraControl';
import type { Game } from '../../src/game/Game';

test('adding camera cycling preserves a saved V binding and allows rebinding', () => {
  const previous: Partial<typeof defaultBindings> = { ...defaultBindings, moveUp: ['KeyV'] };
  delete previous.cycleCamera;
  const upgraded = new Bindings({ getItem: () => JSON.stringify({ version: 1, bindings: previous }), setItem() {} });
  expect(upgraded.action('KeyV')).toBe('moveUp');
  expect(upgraded.get().cycleCamera).toHaveLength(0);
  expect(upgraded.rebind('cycleCamera', 'KeyZ').ok).toBe(true);
});

test('printed key lists name the view key the player has, and only where the game has more than one view', () => {
  const bindings = new Bindings();
  const game = (perspective: object | undefined) => ({ view: { view: { perspective } }, input: { bindings } }) as unknown as Game;
  expect(viewKeyEntry(game({}), ' · ', 'change view')).toBe(' · V change view');
  expect(viewKeyEntry(game(undefined), ' · ', 'change view')).toBe('');
  expect(bindings.rebind('cycleCamera', 'KeyZ').ok).toBe(true);
  expect(viewKeyEntry(game({}), ' · ', 'change view')).toBe(' · Z change view');
});

test('the name of a view says how to turn it with the device in use', () => {
  expect(viewText('behind', false, 'V')).toBe('From behind · the camera follows her · V next view');
  expect(viewText('eyes', true, 'V')).toBe('Through your eyes · drag to look around');
  // At the wheel the mouse aims the gun on the roof and turns nothing.
  expect(viewText('eyes', false, 'V', true)).toBe('Through your eyes · V next view');
  expect(viewText('behind', false, 'V', true)).toBe('From behind · the camera follows the vehicle · V next view');
  expect(viewText('game', false, '')).toBe('View from above');
});
