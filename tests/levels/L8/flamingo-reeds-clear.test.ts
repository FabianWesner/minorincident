/** g-l8-playtest (pre-deploy P2-4, 'Kill flamingos 7/8 · 1 left' for minutes): from (8.9, -20.6), inside the pond behind
 * the south-east reed clump (9.5, -23.5), the last bird dived into the reeds every volley and her shots hit the reeds; the
 * scripted fight never cleared (180 s cap, seeds 1 and 2). Real level: L8 staged at the flamingo arena (uat-stage), the
 * courier standing there holding the MG on the nearest bird (god mode), as the real-input driver did. */
import { expect, test } from 'vitest';
import { scriptedFight } from '../../../tools/qa/acceptance/levels/L8/uat-fight';

test('the flamingo arena clears within 60 s for a courier standing behind the south-east reeds', async () => {
  const result = await scriptedFight('flamingo', { spot: { x: 8.9, z: -20.6 }, capS: 60, seed: 1 });
  expect(result.engagedAfterS, 'the fight starts').not.toBeNull();
  expect(result.clearedAfterS, `cleared within 60 s (left: ${result.hpLeft})`).not.toBeNull();
  expect(result.clearedAfterS!).toBeLessThan(60);
}, 240_000);
