// The retarget without a browser: npx tsx tools/filmlab/motion/check.ts [figure.glb] prints sole, grip and reach numbers per clip and
// writes the finished motions to <figure folder>/../lab/motion/<figure>.<clip>.json.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Texture } from 'three';
import { targetOf } from './target';
import { retarget, type Recording } from './retarget';

const file = process.argv[2] ?? '/Users/wesner/Workspace/mi-pixar/heroine/heroine.glb', dir = '/Users/wesner/Workspace/mi-pixar/lab/motion';
const bytes = readFileSync(file);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(parser => {
  void parser;
  return { name: 'no-pictures', loadTexture: async () => new Texture() } as never;
});
// Only this plug-in may answer for pictures.
Object.assign(globalThis, { self: globalThis });
const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
const target = targetOf(scene);
for (const f of readdirSync(dir).filter(f => /^[a-z]+\.json$/.test(f))) {
  const m = retarget(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as Recording, target);
  writeFileSync(`${dir}/${basename(file, '.glb')}.${f}`, JSON.stringify(m));
  console.log(m.clip.padEnd(7), String(m.frames.length).padStart(4), 'frames', JSON.stringify(m.checks));
}
