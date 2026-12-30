/** Who draws a look in a film build: the new figure, or still the old one, and why. For `figure-census.ts --film`. */
import { existsSync, readFileSync } from 'node:fs';
import { figureTable } from '../../src/render/characters/film/figureTable';

const pixar = process.env.MI_PIXAR ?? '/Users/wesner/Workspace/mi-pixar';
/** The figures a build serves; without a build every finished one counts. */
export const served = (cast = `${pixar}/qa-build/dist/film/cast.json`): ReadonlySet<string> | undefined =>
  existsSync(cast) ? new Set(Object.keys(JSON.parse(readFileSync(cast, 'utf8')) as object)) : undefined;
const finished = (file: string) => existsSync(`${pixar}/figures/${file}/${file}.glb`);

/** Undefined when the new figure draws it. The same rule as `filmed` in tools/filmmotion/crowd/street/who.ts: a person needs the twin too. */
export function whyOld(look: string, id: number, given: ReadonlySet<string> | undefined): string | undefined {
  const entry = figureTable[look];
  if (!entry) return 'no line in figureTable.json';
  const all = [entry, ...(entry.also ?? [])],
    one = all[id % all.length],
    files = [one.file, ...(one.turned ? [one.turned] : [])];
  const unbuilt = files.filter(file => !finished(file)),
    absent = files.filter(file => given && !given.has(file));
  if (unbuilt.length) return `not built: ${unbuilt.join(', ')}`;
  return absent.length ? `built, not in the QA build: ${absent.join(', ')}` : undefined;
}
