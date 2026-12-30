// Rebuild the small sidecars without touching the GLBs. Arguments are a packed folder and optional figure names.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { weaveTexture } from '../filmlab/weave';
import { fittedOf, markOf, measures } from './fitted';
import { rehearseRise } from './holds';
import { handholds } from '../filmmotion/core/down';

const source = (name: string) =>
  readFileSync(new URL('../filmmotion/' + (name === 'joints' ? 'page' : 'core') + '/' + name + '.ts', import.meta.url), 'utf8');
const mark = markOf(measures.map(source));
const version = mark + ':' + markOf([source('down')]);
const [dir, ...names] = process.argv.slice(2);
const weave = markOf([readFileSync(new URL('../filmlab/weave.ts', import.meta.url), 'utf8')]);
writeFileSync(join(dir, 'weave-' + weave + '.gz'), gzipSync(weaveTexture().image.data as Uint8Array));
let count = 0;
for (const name of names.length
  ? names
  : readdirSync(dir)
      .filter(n => /^[^.]+\.glb$/.test(n))
      .map(n => n.slice(0, -4))) {
  const path = join(dir, name + '.glb');
  const raw = readFileSync(path),
    data = raw[0] === 31 ? gunzipSync(raw) : raw;
  const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  const fitted = fittedOf({ userData: json.scenes[json.scene ?? 0]?.extras ?? {} });
  if (!fitted?.skeleton || fitted.mark !== mark) continue;
  const digest = createHash('sha256').update(data).digest('hex');
  rehearseRise(fitted.skeleton);
  const holds = handholds(fitted.skeleton);
  writeFileSync(join(dir, name + '.rise.json'), JSON.stringify({ version, digest, holds }));
  count++;
}
console.log('Baked handholds', count, version);
