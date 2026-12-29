import { expect, test } from 'vitest';
import { l4, l4FireSpots } from '../../src/levels/L4/data';
import { escapeDistance } from '../../src/levels/L4/war/line';

// g-headless-qa: the line-break street fires burn for the rest of the level; one sat 2 m beside the escape street right
// after its checkpoint and cost the fleeing courier 125-331 HP (burning, 35 HP/s for 4 s) in 4 of 6 headless bot runs.
test('L4 street fires lit at the line break stay at least 4 m off the escape street (same rule as burning cars)', () => {
  const lit = l4FireSpots.slice(0, l4.collapse.fires);
  expect(lit).toHaveLength(l4.collapse.fires);
  for (const [x, z] of lit) expect(escapeDistance({ x, z }), `fire at (${x}, ${z})`).toBeGreaterThanOrEqual(4);
});
