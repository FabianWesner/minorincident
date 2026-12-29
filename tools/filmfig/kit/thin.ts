// The clothes of a full figure as the street draws them from close by, for kit/light_check.py.
// node --import tsx thin.ts FOLDER [whole] : reads P N J W S F .bin there (corners, normals, joints, weights, class, triangles), writes thin.bin. `whole`: without the care for raised parts, to see that the check finds it.
import fs from 'node:fs';
import { nearby, thin, type Limit } from '../../filmlab/thin';
const [dir, whole] = process.argv.slice(2), read = (n: string) => { const b = fs.readFileSync(`${dir}/${n}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; }, real = (n: string) => new Float32Array(read(n));
const [off, slope, even, fine] = nearby.film_figure, S = real('S'), F = new Uint32Array(read('F')), cloth = (i: number) => { const c = Math.round(S[i]) % 16; return c === 2 || c === 3; }, from = performance.now();
const index = await thin({ P: real('P'), N: real('N'), J: real('J'), W: real('W'), F, cloth }, [off, slope, even, whole ? 0 : fine] as Limit);
fs.writeFileSync(`${dir}/thin.bin`, new Uint8Array(index.buffer, index.byteOffset, index.byteLength));
console.log(`${F.length / 3} -> ${index.length / 3} triangles in ${Math.round(performance.now() - from)} ms`);
