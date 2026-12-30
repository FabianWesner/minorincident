import { expect, it } from 'vitest';
import { levelIds } from '../../../src/sim/level/level';
import { figureTable } from '../../../src/render/characters/film/figureTable';
import opening from '../../../tools/filmmotion/crowd/street/opening.json' with { type: 'json' };

it('covers every level and names only figures with a table entry', () => {
  const files = new Set<string>();
  for (const entry of Object.values(figureTable)) {
    for (const pair of [entry, ...(entry.also ?? [])]) {
      files.add(pair.file);
      if (pair.turned) files.add(pair.turned);
    }
  }
  expect(Object.keys(opening).sort()).toEqual([...levelIds].sort());
  for (const [level, list] of Object.entries(opening)) {
    expect(Object.keys(list).length, level).toBeGreaterThan(0);
    for (const file of Object.keys(list)) expect(files.has(file), level + ' ' + file).toBe(true);
  }
});
