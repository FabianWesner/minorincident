// Renew after a cast or encounter change with SIM_SLOTS=4 node --import tsx tools/filmmotion/crowd/opening.mts
// Every level is a job of its own behind the simulation lock, which decides how many run at once.
// First entry into the street renderer's 26 m admission radius, with 6 m for shadows and turns.
import '../../../src/levels/install';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { levelPackages } from '../../../src/sim/level/levelRegistry';
import { runLevel } from '../../sim-runner/levels';
import { identityOf, looksInfected } from './street/appear';
import { registeredCast } from '../../qa/registeredCast';
import { lookModelOf } from '../../../src/render/npc/civilian/shared';
import { figureTable } from '../../../src/render/characters/film/figureTable';

async function arrivals(id: Parameters<typeof runLevel>[0]) {
  const level: Record<string, number> = {};
  for (const seed of [1, 2, 3]) {
    let cast: ReturnType<typeof registeredCast> | undefined;
    const run = await runLevel(id, 'complete', seed, 120, 'auto', undefined, undefined, 0, {
      quality: 'high',
      onTick(world) {
        cast ??= registeredCast(world);
        const here = world.entities.get(1)?.transform;
        if (!here) return;
        for (const e of world.entities.iterate()) {
          if (e.hidden || e.infected?.hidden || e.civilian?.pet || e.civilian?.enclosureAnimal) continue;
          if (!e.companion && Math.hypot(e.transform.x - here.x, e.transform.z - here.z) > 32) continue;
          const look = identityOf(world, e) ?? lookModelOf(e) ?? (e.infected ? cast.definitions.get(cast.figureKey(e))?.asset : undefined);
          const entry = look && figureTable[look];
          if (!entry) continue;
          const choices = [entry, ...(entry.also ?? [])];
          const pair = choices[e.id % choices.length];
          const file = looksInfected(e) && pair.turned ? pair.turned : pair.file;
          level[file] = Math.min(level[file] ?? Infinity, world.tick);
        }
      },
    });
    if (run.outcome === 'load-error') throw Error(JSON.stringify(run.blocker));
    console.log(id, seed, run.outcome, Object.keys(level).length);
  }
  return level;
}

const [one, file] = process.argv.slice(2);
if (one) {
  writeFileSync(file, JSON.stringify(await arrivals(one as Parameters<typeof runLevel>[0])));
} else {
  const own = fileURLToPath(import.meta.url), room = mkdtempSync(join(tmpdir(), 'opening-')), run = promisify(execFile);
  const levels = levelPackages().map(({ id }) => id);
  const found = await Promise.all(levels.map(async id => {
    const out = join(room, `${id}.json`);
    const { stdout } = await run('sh', ['tools/sim-lock.sh', process.execPath, '--import', 'tsx', own, id, out], { maxBuffer: 1 << 26 });
    console.log(stdout.trim());
    return [id, JSON.parse(readFileSync(out, 'utf8'))];
  }));
  writeFileSync(new URL('./street/opening.json', import.meta.url), JSON.stringify(Object.fromEntries(found), null, 2) + '\n');
}
