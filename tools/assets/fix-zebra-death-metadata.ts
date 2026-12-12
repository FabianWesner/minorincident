/** Preserve the TRELLIS geometry; declare the quadruped skin contract used by the other zoo animals. */
import { readFileSync, writeFileSync } from 'node:fs';
import { skinCrowdBakes } from './skin-crowd-bakes';
import type { AssetDef } from '../../src/assets/types';

const defs = (JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')) as AssetDef[]).filter(d => ['inf.zebra', 'amb.zebra'].includes(d.id));
for (const def of defs) {
  for (const path of [def.glb, ...Object.values(def.lods ?? {})]) {
    const raw = readFileSync(path),
      length = raw.readUInt32LE(12),
      json = JSON.parse(raw.subarray(20, 20 + length).toString());
    const root = json.nodes.find((n: { name: string }) => n.name === 'root');
    root.extras = { ...root.extras, crowdQuadruped: true };
    // Replace only the JSON chunk. Retain the compressed mesh, skin and texture bytes exactly.
    const text = Buffer.from(JSON.stringify(json)),
      padded = Buffer.alloc(Math.ceil(text.length / 4) * 4, 32);
    text.copy(padded);
    const header = Buffer.from(raw.subarray(0, 20));
    header.writeUInt32LE(raw.length - length + padded.length, 8);
    header.writeUInt32LE(padded.length, 12);
    writeFileSync(path, Buffer.concat([header, padded, raw.subarray(20 + length)]));
  }
}
const path = 'src/assets/civilianBakes.json',
  bakes = JSON.parse(readFileSync(path, 'utf8'));
for (const def of defs) Object.assign(bakes, await skinCrowdBakes(def));
writeFileSync(path, JSON.stringify(bakes, null, 2) + '\n');
