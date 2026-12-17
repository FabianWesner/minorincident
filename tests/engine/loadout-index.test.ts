import { expect, test } from 'vitest';
import { Loadout } from '../../src/sim/combat/Loadout';

// A side with a rack always has a current slot: a stale selection past the rack falls back to a valid one.
test('Loadout.current never returns undefined for a side with a rack', () => {
  const loadout = new Loadout(['weapon.machete'], ['weapon.handgun']);
  loadout.state.RIGHT.index = 9;
  const slot = loadout.current('RIGHT');
  expect(slot.id).toBe('weapon.handgun');
  expect(loadout.state.RIGHT.index).toBe(0);
});

test('a retained bomb that replaces the carried bomb is selected at its own slot', () => {
  const loadout = new Loadout(['weapon.machete'], ['weapon.handgun', 'weapon.molotov']);
  loadout.collect('RIGHT', 'weapon.pipe-bomb', true);
  const rack = loadout.state.RIGHT.rack;
  expect(rack.findIndex(s => s.id === 'weapon.pipe-bomb')).toBe(1);
  expect(rack.length).toBe(2);
});
