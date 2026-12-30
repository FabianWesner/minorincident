// The figures the playground shows: newest files of the artists, sizes checked, joints for hair and cloth added, material extras set.
//   node --import tsx tools/filmmotion/play/models.ts [heroine,..]     writes mi-pixar/play-src/<who>.glb
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Character } from '../cast';
import { rig } from '../life/rig';
import { find } from '../recipes';
import list from './list.json' with { type: 'json' };

export const art = '/Users/wesner/Workspace/mi-pixar/', ready = art + 'play-src/';
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
/** list.json: who is on the page, in this order. `button` and `text` are how the page calls it, `foe` offers it as an opponent.
 * `later`: ready to go but not for everybody yet; only publish.ts --row puts it on the page.
 * Without `file` it is the newest build of the recipe of that name (../recipes.ts); nothing else is needed for one more figure.
 * `set`: extras by material name; `name` renames the material (its class follows the name). `step`: a script in tools/filmfig and its words, run on the file first. */
export type Shown = { button: string; text: string; foe?: boolean; later?: boolean; file?: string; step?: string[]; set?: Record<string, Record<string, unknown>> };
export const figures: Record<Character, Shown> = list;
type Picture = { source?: number; extensions?: { EXT_texture_webp?: { source?: number } } };
const hasPicture = (t?: Picture) => (t?.source ?? t?.extensions?.EXT_texture_webp?.source) !== undefined;
export const all = Object.keys(figures).filter(who => !figures[who].later || process.argv.includes('--row'));
export function model(who: Character) {
  const { step, set = {} } = figures[who], file = figures[who].file ?? find(who).file.replace(art, ''), out = ready + who + '.glb', between = `${ready}${who}.step.glb`;
  mkdirSync(ready, { recursive: true });
  if (step) execFileSync('python3', [...step, art + file, between], { cwd: repo + '/tools/filmfig', stdio: ['ignore', 'ignore', 'inherit'] });
  // A recipe's build has its joints already.
  const made = !figures[who].file, { log } = made ? { log: [] as string[] } : rig(who, step ? between : art + file, out);
  if (made) copyFileSync(step ? between : art + file, out);
  const glb = readFileSync(out), n = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + n)) as { materials: { name: string; extras?: object }[]; textures?: Picture[]; images?: { bufferView?: number }[]; bufferViews?: { byteOffset?: number }[] };
  for (const [name, { name: other, ...extras }] of Object.entries(set)) {
    const found = json.materials.filter(m => new RegExp(`^(${name})$`).test(m.name));
    if (!found.length) throw Error(`${file} has no material ${name}`);
    for (const m of found) { m.extras = { ...m.extras, ...extras }; if (other) m.name = other as string; }
  }
  // Blender writes slots whose picture is missing: the loader fails on them.
  const strip = (o: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(o)) {
      if (k.endsWith('Texture') && !hasPicture(json.textures?.[(v as { index: number }).index])) { delete o[k]; console.warn(who, file, 'no picture for', k); }
      else if (v && typeof v === 'object') strip(v as Record<string, unknown>);
    }
  };
  json.materials.forEach(m => strip(m as unknown as Record<string, unknown>));
  // A quick export has maps of half the size: fine for a trial, too soft for a portrait.
  const bin = glb.subarray(28 + n), wide = Math.max(...(json.images ?? []).map(({ bufferView: i }) => {
    const { byteOffset: o = 0 } = json.bufferViews![i!], kind = bin.toString('latin1', o + 12, o + 16);
    return kind === 'VP8X' ? bin.readUIntLE(o + 24, 3) + 1 : kind === 'VP8 ' ? bin.readUInt16LE(o + 26) & 0x3fff : 0;
  }));
  if (wide < 2048) console.warn(`${who} ${file} QUICK EXPORT: largest map ${wide}`);
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]);
  const head = Buffer.from(glb.subarray(0, 20)), rest = glb.subarray(20 + n);
  head.writeUInt32LE(20 + text.length + rest.length, 8); head.writeUInt32LE(text.length, 12);
  writeFileSync(out, Buffer.concat([head, text, rest]));
  console.warn(who, file, log.length ? 'STIFF: ' + log.join('; ') : 'ok');
  return out;
}
if (process.argv[1]?.endsWith('models.ts')) for (const who of process.argv[2]?.split(',') ?? all) model(who);
