import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carries, guardClearance, handled, inGame, known, type Handled } from '../../../tools/filmmotion/checkHold';
import { weapons } from '../../../tools/filmmotion/core/weapons';
import { find } from '../../../tools/filmmotion/recipes';

function available(body: string) {
  if (body === 'heroine') return known;
  try { return existsSync(find(body).file); }
  catch (e) {
    if (e instanceof Error && e.message.startsWith('no figure "')) return false;
    throw e;
  }
}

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

describe('one hand free, tool clear of face through ±30°', () => {
  for (const body of ['firefighter', 'policeman', 'marcus', 'okafor', 'mrs-alvarez', 'resident-a']) {
    it.skipIf(!available(body))(`${body} signals with the free hand`, async () => {
      for (const tool of ['crowbar', 'bat', 'baton', 'knife', 'machete'] as const)
        expect.soft(await guardClearance(body, tool), tool).toBeGreaterThan(0);
    }, 30_000);
  }
});
