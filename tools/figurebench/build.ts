// Run from the repository root with npx tsx tools/figurebench/build.ts
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import bakes from '../../src/assets/civilianBakes.json' with { type: 'json' };
import { alphaCrowdClips, framesPerClip } from '../../src/render/characters/crowdClipNames';
import { crowdSkinName, outfitRigs } from '../../src/render/crowdModels';
import { cast, solo, tiers, species, type Tier } from './catalog';
import type { AssetDef } from '../../src/assets/types';
const here = 'tools/figurebench/',
  dist = here + 'dist/';
const defs = new Map((manifest as AssetDef[]).map(d => [d.id, d]));
function glb(id: string, lod: Tier) {
  const asset = defs.get(id)!;
  return readFileSync(lod === 'lod0' ? asset.glb : asset.lods![lod]!);
}
// Pool identical 4x4 matrices across the tiers of one figure. Keep every float bit.
// The bank travels inside the figure's own pack: the hosted page is updated file by file,
// and a bank shared by all figures shredded every pack of an older build.
// CivilianPoseAtlas regenerates all civilian rows from the binds on load.
function crowd(id: string, lod: Tier, matrices: Map<string, number>) {
  const civilian = id.startsWith('npc.');
  const path = (bakes as Record<string, string>)[id + ':' + lod + (civilian ? '' : ':infected')];
  const bytes = gunzipSync(readFileSync('public' + path));
  const n = bytes.readUInt32LE();
  const h = JSON.parse(bytes.toString('utf8', 4, 4 + n));
  let offset = 4 + Math.ceil(n / 4) * 4;
  for (const a of h.arrays) {
    if (a.name === 'poses') {
      const data = bytes.subarray(offset, offset + a.length * 4);
      if (!civilian)
        for (let i = 0; i < data.length / 64; i++) {
          const clip = alphaCrowdClips[Math.floor(i / (framesPerClip * h.clip.parts.length))];
          const skip =
            /^(npc-|civ-)/.test(clip) ||
            (clip.startsWith('dog-') && species(id) !== 'dog') ||
            (clip.startsWith('zebra-') && species(id) !== 'zebra');
          const key = skip ? '' : data.toString('base64', 64 * i, 64 * i + 64);
          if (!matrices.has(key)) matrices.set(key, matrices.size);
          data.writeUInt32LE(matrices.get(key)!, i * 4);
        }
      data.fill(0, civilian ? 0 : a.length / 4);
    }
    offset += a.length * 4;
  }
  // encodeCivilianBake stores the joint hierarchy, but omits the GLB sole probes.
  const donor = outfitRigs[id] ?? id.replace(/^(inf.dog)\..+$/, '$1');
  const source = glb(donor, lod);
  const nodes = JSON.parse(source.toString('utf8', 20, 20 + source.readUInt32LE(12))).nodes;
  const extras = nodes.find((node: { name: string }) => node.name === 'root')?.extras ?? {};
  return { bytes: gzipSync(bytes, { level: 9 }), extras, portrait: !!h.userData.portraitAtlas };
}
function poseBank(matrices: Map<string, number>) {
  const bank = Buffer.alloc(matrices.size * 64);
  for (const [key, i] of matrices) {
    const m = Buffer.from(key, 'base64');
    for (let j = 0; j < m.length; j++) bank[j * matrices.size + i] = m[j];
  }
  return gzipSync(bank, { level: 9 });
}
// Classic relative scripts also work under file: and in opaque sandbox origins.
function pack(id: string, parts: Buffer[]) {
  writeFileSync(
    dist + id + '.js',
    'window.figureData(' + JSON.stringify(id) + ',' + JSON.stringify(parts.map(p => p.toString('base64'))) + ');',
  );
}
if (!process.argv.includes('--ui')) {
  // FIGURES=<id>,<id> packs those again and keeps the rest.
  const some = process.env.FIGURES?.split(',');
  if (!some) rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  for (const id of some ?? [...cast, ...solo]) {
    const skin = 'skin.' + crowdSkinName(id);
    const parts: Buffer[] = [],
      matrices = new Map<string, number>();
    for (const lod of tiers) {
      const body = solo.includes(id) ? { bytes: glb(skin, lod), portrait: false, extras: {} } : crowd(id, lod, matrices);
      const path = defs.get(skin)!.skinAlbedo![lod]!.replace('.webp', body.portrait ? '.portrait.mid.webp' : '.mid.webp');
      parts.push(body.bytes, readFileSync(path), Buffer.from(JSON.stringify(body.extras)));
    }
    if (matrices.size) parts.push(poseBank(matrices));
    pack(id, parts);
  }
}
await build({
  entryPoints: [here + 'main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  define: {
    'import.meta.url': 'document.currentScript.src',
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
    'import.meta.env.BASE_URL': '"/"',
  },
  // The crowd reads timings from the library. It already has the sampled
  // tracks in the matrix bank. Retain all tracks the individual courier reads.
  plugins: [
    {
      name: 'crowd-timings',
      setup(plugin) {
        plugin.onLoad({ filter: /characters\/library\.json$/ }, ({ path }) => {
          const library = JSON.parse(readFileSync(path, 'utf8'));
          for (const c of library) if (/^(corgi-|infected-|npc-|civ-|ff-|animal-|infection-|shamble|windup)/.test(c.name)) c.tracks = [];
          return { loader: 'json', contents: JSON.stringify(library) };
        });
      },
    },
  ],
  outfile: dist + 'bench.js',
  legalComments: 'eof',
});
for (const file of ['index.html', 'bench.css', 'findings.json']) copyFileSync(here + file, dist + file);
// Judge scores change far more often than the viewer, so they stay out of bench.js.
writeFileSync(dist + 'progress.js', 'window.figureProgress=' + readFileSync(here + 'progress.json', 'utf8').trim() + ';');
// Target pictures (kept outside git) travel as one script beside the viewer.
const pictures = process.env.FIGURE_REFS ?? '/Users/wesner/Workspace/mi-figurebench/refs-web';
const refs: Record<string, string> = {};
if (existsSync(pictures)) {
  for (const file of readdirSync(pictures).filter(f => f.endsWith('.jpg')))
    refs[file.slice(0, -4)] = 'data:image/jpeg;base64,' + readFileSync(pictures + '/' + file).toString('base64');
  const shares: Record<string, string> = JSON.parse(readFileSync(pictures + '/shares.json', 'utf8'));
  const lines = Object.entries(shares).map(([key, from]) => `r[${JSON.stringify(key)}]=r[${JSON.stringify(from)}];`);
  writeFileSync(dist + 'refs.js', 'const r=(window.figureRefs=' + JSON.stringify(refs) + ');' + lines.join(''));
} else writeFileSync(dist + 'refs.js', '');
const sizes = (readdirSync(dist, { recursive: true }) as string[])
  .map(file => statSync(dist + file))
  .filter(entry => entry.isFile())
  .map(entry => entry.size);
const total = sizes.reduce((a, b) => a + b, 0),
  max = Math.max(...sizes);
console.log({ files: sizes.length, max, total, MiB: total / 2 ** 20 });
if (max > 16 * 2 ** 20 || total > 100 * 2 ** 20 || sizes.length > 250) throw Error('Artifact budget exceeded');
console.log(`
Before the hosted workbench is updated (never pick the files by hand, whatever your instructions say):
  1. nice -n 10 npx tsx tools/figurebench/check.ts            every figure must pass
  2. npx tsx tools/figurebench/sync.ts <version from get_artifact>   prints the exact publish_files arguments
  3. npx tsx tools/figurebench/sync.ts --done <version publish_files returned>`);
