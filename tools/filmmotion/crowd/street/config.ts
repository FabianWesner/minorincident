// The live game with the film figures in it, for this machine only; nothing under src/ knows of it:
//   VITE_QA_HOOKS=1 NODE_ENV=production npx vite build --config tools/filmmotion/crowd/street/config.ts --configLoader runner
// Takes the game's own configuration and puts four modules that draw figures and what they hold in place of its own. crowd.mts serves the build, and
// takes models and everything under public/ from the live build beside it.
//   CAST=table              every look of the game by its entry in src/render/characters/film/figureTable.json, as far as its figure is built in mi-pixar/figures; for the rest today's stand-ins
//   CAST=nadia,sam,brute    only these (and the player), first those nearest to her: for a look at new figures; look.mts builds, opens and photographs it
// Without CAST the first figures, from the playground in FILM.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin, UserConfig } from 'vite';
import live from '../../../../vite.config';
import { find } from '../../recipes';
import { ill, people } from './cast';
import table from '../../../../src/render/characters/film/figureTable.json' with { type: 'json' };

const here = resolve('tools/filmmotion/crowd/street'), home = '/Users/wesner/Workspace/mi-pixar/', render = resolve('src/render');
const built = (w: string) => ['', '.lod1', '.lod2'].every(l => [process.env.FIGURES, `${home}figures`].some(f => f && existsSync(`${f}/${w}/${w}${l}.glb`))), cast = process.env.CAST;
const entries = Object.values(table as Record<string, { file: string; turned: string | null; also?: { file: string; turned: string | null }[] }>).flatMap(f => [f, ...(f.also ?? [])]);
const asked = !cast ? undefined : cast === 'table' ? [...new Set([...people, ...ill, 'trial-kid', 'trial-alpha', ...entries.flatMap(f => [f.file, f.turned ?? f.file])])].filter(built) : cast.split(',');
const missing = asked?.filter(w => !built(w));
if (missing?.length) throw new Error(`not built with its light bodies in ${home}figures: ${missing.join(', ')}`);
const whos = asked ? ['heroine', ...asked.filter(w => w !== 'heroine')] : readdirSync(home + (process.env.FILM ?? 'play-1b-final') + '/models').filter(f => f.endsWith('.glb') && !f.startsWith('wpn')).map(f => f.slice(0, -4));
/** Whether it is ill, by its recipe, or by the one that is taken from: names say nothing. */
const sick = (who: string): boolean => { const r = JSON.parse(readFileSync(`tools/filmfig/figures/${who}.json`, 'utf8')); return !!(r.infected ?? (r.from && sick(r.from))); };
/** Module of the game, who asks for it (nothing: everybody), and what they get. */
const swaps: [string, RegExp | undefined, string][] = [
  ['CrowdView.ts', undefined, 'CrowdView.ts'],
  ['ActionView.ts', undefined, 'ActionView.ts'],
  ['characters/CharacterView.ts', undefined, 'CharacterView.ts'],
  ['npc/civilian/shared.ts', /npc\/(CivilianCrowd|civilian\/CivilianBatch)\.ts$/, 'people.ts'],
];
const street: Plugin = {
  name: 'film-street',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    if (!importer || importer.startsWith(here)) return;
    const found = await this.resolve(id, importer, { ...options, skipSelf: true }), swap = found && swaps.find(([own, who]) => found.id === `${render}/${own}` && (!who || who.test(importer)));
    return swap ? `${here}/${swap[2]}` : undefined;
  },
};
const own = live as UserConfig;
export default {
  ...own,
  define: {
    ...own.define,
    FILM: JSON.stringify(Object.fromEntries(whos.map(w => [w, { motion: find(w).motion, ill: sick(w), light: w !== 'heroine' && (!!asked || existsSync(`${home}light/${w}.lod1.glb`)) }]))),
    CAST: JSON.stringify(!asked ? null : cast === 'table' ? { table } : { asked: asked.filter(w => w !== 'heroine') }),
  },
  plugins: [street, ...own.plugins!],
  build: { ...own.build, outDir: process.env.OUT_DIR ?? home + (process.env.OUT ?? 'crowd/street'), emptyOutDir: true, copyPublicDir: false },
} satisfies UserConfig;
