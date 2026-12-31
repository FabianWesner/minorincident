import { describe, expect, it } from 'vitest';
import { carries, handled, inGame, known, type Handled } from '../../../tools/filmmotion/checkHold';
import { weapons } from '../../../tools/filmmotion/core/weapons';

/** Metres on the drawn skin. Her figure lies outside git (MI_PIXAR), so a machine without it cannot measure. */
const calm = new Set(['rest', 'walk', 'run', 'turn']);

describe.skipIf(!known)('what she carries by a handle', () => {
  it.each(Object.keys(handled) as Handled[])('%s stays out of head, hair, trunk and backpack', async name => {
    const all = await carries(name, inGame());
    for (const held of all) {
      const quiet = calm.has(held.scene);
      expect(held.head, `${held.scene}: head and hair at ${held.headAt} s`).toBeGreaterThan(quiet ? 0.1 : 0.005);
      if (quiet && held.scene !== 'turn') expect(held.trunk, `${held.scene}: trunk and backpack at ${held.trunkAt} s`).toBeGreaterThan(0.005);
      if (weapons[name].kind === 'two') expect(held.left, `${held.scene}: left palm off the handle`).toBeLessThan(quiet ? 0.04 : 0.1);
    }
  }, 180_000);
});
