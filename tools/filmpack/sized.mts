// Figures in the size of the street, packed: what level.mts serves.
//   node --import tsx tools/filmpack/sized.mts MODELS WHO...
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { heightOf, resize, scaleOf } from '../filmmotion/crowd/street/size';
import { pixar } from '../filmlab/root';
import { find } from '../filmmotion/recipes';
import { fit } from './fit';
import { her } from './her';

const [models, ...whos] = process.argv.slice(2), raw = join(models, 'sized');
mkdirSync(raw, { recursive: true });
const plain = (f: string) => { const d = readFileSync(f); return d[0] === 0x1f ? gunzipSync(d) : d; };
const made: string[] = [];
for (const who of whos) {
  const own = (v: string) => join(pixar, 'figures', who, `${who}${v}.glb`), hers = who === 'heroine' ? her : undefined, k = hers?.times ?? scaleOf(who, plain(own('')));
  for (const v of ['', '.lod1', '.lod2'].filter(v => existsSync(own(v)))) {
    const to = join(raw, `${hers?.file ?? who}${v}.glb`);
    writeFileSync(to, k === 1 ? plain(own(v)) : resize(plain(own(v)), k, hers?.broad ?? heightOf(who)?.broad));
    made.push(to);
  }
  console.log(who, 'times', k.toFixed(3));
}
execFileSync('node', ['--import', 'tsx', 'tools/filmpack/pack.ts', models, ...made], { stdio: 'inherit' });
// She is never drawn with fewer triangles.
for (const who of whos.filter(w => w !== 'heroine')) for (const v of ['', '.lod1', '.lod2']) {
  const file = join(models, `${who}${v}.glb`);
  if (existsSync(file)) writeFileSync(file, await fit(readFileSync(file), find(who).motion.kg ?? 0, v !== ''));
}
console.log('fitted for the street');

execFileSync('node', ['--import', 'tsx', 'tools/filmpack/bake.mts', models, ...whos.map(w => w === 'heroine' ? her?.file ?? w : w)], { stdio: 'inherit' });
