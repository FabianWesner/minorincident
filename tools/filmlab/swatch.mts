// Colour check end to end: patches of known sRGB colour (row 1 from a picture, row 2 from the material's colour) under white light
// from everywhere. Prints what comes out next to what went in: npx tsx tools/filmlab/swatch.mts [flat|studio|day] [webgpu|webgl]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { browser, open, out, serve } from './serve';

const colours: Record<string, string> = { skin: '#e59e7c', teal: '#2b4648', tee: '#e6dedd', shorts: '#423d49', red: '#a4303a', hair: '#4e2d20', grey: '#808080', yellow: '#dd9a22' };
const rig = process.argv[2] ?? 'flat', backend = process.argv[3] ?? 'webgpu', dir = out + '/swatch';
mkdirSync(dir, { recursive: true });
const names = Object.keys(colours), n = names.length;
execFileSync('magick', ['-size', '16x16', ...names.map(k => 'xc:' + colours[k]), '+append', 'PNG24:' + dir + '/patches.png']);
const { readFileSync } = await import('node:fs');
const png = readFileSync(dir + '/patches.png');
const linear = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const bytes: Buffer[] = [], views: object[] = [], accessors: object[] = [];
let at = 0;
const view = (b: Buffer) => {
  const pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  views.push({ buffer: 0, byteOffset: at, byteLength: b.length });
  bytes.push(b, pad);
  at += b.length + pad.length;
  return views.length - 1;
};
const floats = (v: number[], type: string, size: number) => {
  const cols = Array.from({ length: size }, (_, k) => v.filter((_x, i) => i % size === k));
  accessors.push({ bufferView: view(Buffer.from(new Float32Array(v).buffer)), componentType: 5126, count: v.length / size, type, min: cols.map(c => Math.min(...c)), max: cols.map(c => Math.max(...c)) });
  return accessors.length - 1;
};
const meshes: object[] = [], materials: object[] = [];
for (let row = 0; row < 2; row++)
  names.forEach((k, i) => {
    const x = (i - n / 2) * 0.17, y = 0.75 - row * 0.3, w = 0.15, h = 0.25, u = (i + 0.5) / n;
    accessors.push({ bufferView: view(Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer)), componentType: 5123, count: 6, type: 'SCALAR' });
    const indices = accessors.length - 1;
    materials.push({ name: 'swatch_' + k + row, pbrMetallicRoughness: row ? { baseColorFactor: [...linear(colours[k]), 1] } : { baseColorTexture: { index: 0 } } });
    meshes.push({ name: k + row, primitives: [{ attributes: { POSITION: floats([x, y, 0, x + w, y, 0, x + w, y + h, 0, x, y + h, 0], 'VEC3', 3), NORMAL: floats([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 'VEC3', 3), TEXCOORD_0: floats([u, 0.5, u, 0.5, u, 0.5, u, 0.5], 'VEC2', 2) }, indices, material: meshes.length }] });
  });
const image = view(png);
const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: meshes.map((_, i) => i) }], nodes: meshes.map((_, mesh) => ({ mesh })), meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: at }], images: [{ bufferView: image, mimeType: 'image/png' }], textures: [{ source: 0 }] }));
const jp = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
head.write('glTF');
[2, 28 + jp.length + at, jp.length].forEach((v, i) => head.writeUInt32LE(v, 4 + i * 4));
head.write('JSON', 16);
mid.writeUInt32LE(at);
mid.write('BIN\0', 4);
writeFileSync(dir + '/swatch.glb', Buffer.concat([head, jp, mid, ...bytes]));

const { origin, close } = await serve(), b = await browser();
try {
  const page = await b.newPage();
  const errors = await open(page, `${origin}/?headless=1&figure=/file${dir}/swatch.glb&rig=${rig}&backend=${backend}`);
  const w = 1400, h = 600;
  const data = await page.evaluate(o => (window as unknown as { lab: { shot(o: object): Promise<string> } }).lab.shot(o), { camera: 'front', width: w, height: h });
  if (errors.length) console.error(errors.join('\n'));
  const file = `${dir}/${rig}-${backend}.png`;
  writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
  // Patch centres on the picture, from the page's own camera.
  const centres = await page.evaluate(() => {
    const { f, camera } = (window as unknown as { lab: { f: { meshes: { geometry: { boundingBox: { getCenter(v: unknown): { project(c: unknown): { x: number; y: number } } } | null; computeBoundingBox(): void }; position: { clone(): unknown } }[] }; camera: unknown } }).lab;
    return f.meshes.map(m => {
      m.geometry.computeBoundingBox();
      const c = m.geometry.boundingBox!.getCenter(m.position.clone()).project(camera);
      return [c.x * 0.5 + 0.5, 0.5 - c.y * 0.5];
    });
  });
  const hsv = (hex: string) => execFileSync('magick', ['xc:' + hex, '-colorspace', 'HSV', '-format', '%[fx:round(p.r*360)]/%[fx:round(p.g*100)]/%[fx:round(p.b*100)]', 'info:']).toString();
  centres.forEach(([x, y], i) => {
    const k = names[i % n], got = '#' + execFileSync('magick', [file, '-crop', `12x12+${Math.round(x * w) - 6}+${Math.round(y * h) - 6}`, '+repage', '-resize', '1x1!', '-depth', '8', '-format', '%[hex:p{0,0}]', 'info:']).toString().slice(0, 6).toLowerCase();
    console.log((i < n ? 'picture ' : 'factor  ') + k.padEnd(7), colours[k], hsv(colours[k]).padEnd(10), '->', got, hsv(got));
  });
} finally {
  await b.close();
  close();
}
