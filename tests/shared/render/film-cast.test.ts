import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { figureTable } from '../../../src/render/characters/film/figureTable';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { levelIds } from '../../../src/sim/level/level';
import { castOf, looksOf } from '../../../tools/filmmotion/crowd/street/appear';
import { registeredCast } from '../../../tools/qa/registeredCast';
import { loadLevel } from '../../../tools/sim-runner/load';

/** Every person whom the level's own files name, in data and in code. Not `views`, which put nobody into the world (the ending's pictures
 * draw their own figures); and no infected: those are always drawn as one of the crowd that the level registers. */
function namedIn(folder: string): string[] {
  const code = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(ts|json)$/.test(file) && !file.startsWith('views'))
    .map(file => readFileSync(join(folder, file), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''))
    .join('\n');
  return [...new Set([...code.matchAll(/['"`]([\w.-]+)['"`]/g)].map(match => match[1]))].filter(
    name => name.startsWith('person.') || (name.startsWith('npc.') && name in figureTable),
  );
}

/** Only these film figures are loaded for a level (tools/filmmotion/crowd/street/appear.ts). `npm run qa:figures` plays each level to its end for the same question. */
describe('the film figures of a level', () => {
  it.each([...levelIds])('%s loads everybody it can show', async id => {
    const world = await loadLevel(id, 1, startCampaign(id, 1));
    const looks = looksOf(world, registeredCast(world).definitions, figureTable);
    const named = namedIn(`src/levels/${id}`);
    expect(named.filter(look => !looks.has(look))).toEqual([]);
    for (const role of world.level?.presentation?.cast?.looks?.(world) ?? []) expect(figureTable[role.look], role.look).toBeDefined();
  });
  it('takes an infected twin along, and leaves out who has none', () => {
    const table = { a: { file: 'a', turned: 'a2', also: [{ file: 'b', turned: 'b2' }] } } as never;
    expect(castOf(['a'], table, { heroine: 1, a: 1, a2: 1, b: 1 })).toEqual(['heroine', 'a', 'a2']);
  });
});
