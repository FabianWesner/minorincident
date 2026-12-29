import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { emptyInput } from '../../src/core/InputFrame';
import { canonicalJson } from '../../src/sim/world/stateHash';
import { loadLevel } from '../../tools/sim-runner/load';
import type { LevelId } from '../../src/sim/level/level';

// Include the reported first L2 divergence (tick 1440). Yielding between ticks and
// delaying initialization changes event-loop and JIT scheduling without changing input.
async function samples(level: LevelId, perturbed: boolean): Promise<string[]> {
  if (perturbed) await delay(17);
  const world = await loadLevel(level, 1);
  const hashes: string[] = [];
  try {
    for (let tick = 0; tick <= 1800; tick++) {
      if (world.tick % 120 === 0 || tick === 0) hashes.push(createHash('sha256').update(canonicalJson(world.getState())).digest('hex'));
      if (tick === 1800) break;
      if (perturbed && tick % 37 === 0) await delay(tick % 5);
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    }
    return hashes;
  } finally {
    world.dispose();
  }
}

for (const level of ['L2', 'L9'] as const)
  test(`${level}: full simulation state survives async timing perturbation`, async () => {
    const expected = await samples(level, false);
    expect(await samples(level, true)).toEqual(expected);
  });
