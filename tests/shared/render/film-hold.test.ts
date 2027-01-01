import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carries, foes, guardClearance, handled, inGame, known, pauses, quietScenes, type Handled } from '../../../tools/filmmotion/checkHold';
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

// All her original scenes. Short arms on a long shaft, broad shoulders on a short grip.
describe('what they carry by a handle', () => {
  for (const body of ['heroine', 'mrs-alvarez', 'okafor']) {
    const tools: Handled[] = body === 'heroine' ? Object.keys(handled) as Handled[] : body === 'mrs-alvarez' ? ['shovel'] : ['bat'];
    for (const name of tools) it.skipIf(!available(body))(`${body} carries ${name}`, async () => {
      const who = body === 'heroine' ? inGame() : body;
      const grounds = ['flat', 'slope', 'stairs'] as const;
      for (const ground of grounds) for (const held of await carries(name, who, undefined, undefined, ground)) {
        const quiet = quietScenes.includes(held.scene), where = `${ground} ${held.scene}`;
        if (quiet) expect.soft(held.ground, `${where}: ground at ${held.groundAt} s`).toBeGreaterThanOrEqual(0.03);
        if (weapons[name].kind === 'two') expect.soft(held.left, `${where}: left palm off the handle`).toBeLessThan(quiet ? 0.04 : 0.1);
        if (ground !== 'flat') continue;
        expect.soft(held.head, `${where}: head and hair at ${held.headAt} s`).toBeGreaterThan(quiet ? 0.1 : 0.005);
        if (quiet && held.scene !== 'turn') expect.soft(held.trunk, `${where}: trunk and backpack at ${held.trunkAt} s`).toBeGreaterThan(0.005);
      }
    }, 180_000);
  }
});

// A tester saw the axe stand at her cheek between two swings. The whole of every chain, twice round, held down, clicked and as slow as
// it still goes on, at nobody and at somebody near: what she strikes with stays 6 cm from her face, and its blade from the locks.
describe('between two swings', () => {
  const scenes = pauses.flatMap(gap => ['', ...foes.map(foe => ` foe ${foe}`)].map(foe => `pause ${gap}${foe}`));
  for (const name of ['axe', 'bat', 'crowbar', 'shovel'] as const)
    it.skipIf(!known)(`the ${name} stays clear of her head`, async () => {
      const all = await carries(name, inGame(), undefined, scenes);
      expect(all).toHaveLength(scenes.length);
      for (const held of all) expect.soft(held.close.map(([tick, m]) => `tick ${tick}: ${(m * 100).toFixed(1)} cm`), held.scene).toEqual([]);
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
