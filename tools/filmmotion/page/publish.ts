// The playground as a folder that any web server can hand out: node --import tsx tools/filmmotion/page/publish.ts [folder] [--live] [--ready]
// The shared code comes from the last commit, so that nobody's half-written edit goes out; --live takes the files as they are.
// The figures are built from the artists' newest files; --ready takes play-src as it is: the files the last sheets were made of.
// Relative addresses only, nothing from outside. Pictures lie next to the models as files and meshes are unpacked, because a strict
// content policy forbids blob: addresses and WebAssembly.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, hostname, userInfo } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { build } from 'esbuild';
import { MeshoptDecoder } from 'meshoptimizer';
import type { Character } from '../cast';
import { all, art, figures, model, ready } from '../play/models';
import { find } from '../recipes';
import { gunzipSync, gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url)), repo = resolve(here, '../../..'), play = resolve(here, '../play'), out = resolve(process.argv.slice(2).find(a => !a.startsWith('--')) ?? art + 'play'), live = process.argv.includes('--live'), fresh = !process.argv.includes('--ready');
// --row: with those of list.json that are marked `later`. --with a,b: built recipes that are not on the list yet, for a trial.
const more = process.argv.find(a => a.startsWith('--with='))?.slice(7).split(',') ?? [];
for (const who of more) figures[who] ??= { button: who[0].toUpperCase() + who.slice(1).replaceAll('-', ' '), text: 'the figure', foe: true };
const everyone = [...all, ...more], motion = Object.fromEntries(everyone.filter(who => !figures[who].file).map(who => [who, find(who).motion]));
const sizes: Record<string, number> = {}, marks: string[] = [];
const write = (name: string, plain: Uint8Array) => {
  // Models go out packed, the page unpacks them: half the way for corners and weights.
  const data = name.endsWith('.glb') ? gzipSync(plain, { level: 9 }) : plain;
  mkdirSync(dirname(`${out}/${name}`), { recursive: true });
  writeFileSync(`${out}/${name}`, data);
  if (sizes[name]) return; // the shared sheet, for the next figure
  marks.push(createHash('sha256').update(data).digest('hex'));
  if (name.startsWith('models/')) sizes[name] = data.length;
};
type Slot = { index: number };
type Gltf = { materials: { name: string; extras?: { sheet?: string }; pbrMetallicRoughness?: { baseColorTexture?: Slot; metallicRoughnessTexture?: Slot }; normalTexture?: Slot; occlusionTexture?: Slot }[]; textures?: { source?: number; extensions?: { EXT_texture_webp?: { source?: number } } }[]; images?: { bufferView?: number; uri?: string; mimeType?: string }[]; bufferViews: { byteOffset?: number; byteLength: number }[]; buffers: { byteLength: number }[] };
const kinds = ['color', 'orm', 'normal'], strands = kinds.map(kind => readFileSync(`${art}shared/strands_${kind}.webp`));
/** Takes the pictures out of a GLB. */
function unpack(who: Character) {
  const glb = readFileSync(fresh ? model(who) : `${ready}${who}.glb`), n = glb.readUInt32LE(12), json = JSON.parse(glb.toString('utf8', 20, 20 + n)) as Gltf, bin = glb.subarray(28 + n);
  const gone = new Set<number>(), shared = new Set<number>();
  // --share: pictures that are byte for byte those of the shared sheet go out once for all figures.
  const bytes = (t?: Slot) => {
    const { source, extensions } = json.textures?.[t?.index ?? -1] ?? {}, v = json.bufferViews[json.images?.[extensions?.EXT_texture_webp?.source ?? source ?? -1]?.bufferView ?? -1];
    return v && bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  };
  if (process.argv.includes('--share')) for (const m of json.materials) {
    const p = m.pbrMetallicRoughness, mine = [p?.baseColorTexture, p?.metallicRoughnessTexture, m.normalTexture].map(bytes);
    if (!mine.every((b, i) => b?.equals(strands[i]))) continue;
    m.extras = { ...m.extras, sheet: 'strands' };
    for (const t of [p!.baseColorTexture, p!.metallicRoughnessTexture, m.normalTexture]) shared.add(json.textures![t!.index].extensions?.EXT_texture_webp?.source ?? json.textures![t!.index].source!);
    delete p!.baseColorTexture; delete p!.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture;
  }
  if (json.materials.some(m => m.extras?.sheet)) kinds.forEach((kind, i) => write(`models/strands_${kind}.webp`, strands[i]));
  json.images?.forEach((image, i) => {
    if (image.bufferView === undefined) return;
    // Nothing points at it any more; the entry stays so that the numbers of the others do.
    if (shared.has(i)) return void (gone.add(image.bufferView), delete image.bufferView, (image.uri = 'strands_color.webp'));
    const v = json.bufferViews[image.bufferView], name = `${who}/${i}.${image.mimeType!.split('/')[1]}`;
    write('models/' + name, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
    gone.add(image.bufferView);
    image.uri = name;
    delete image.bufferView;
  });
  // What is left moves together; numbers of buffer views shift.
  const parts: Buffer[] = [], number = new Map<number, number>();
  let at = 0;
  json.bufferViews = json.bufferViews.filter((v, i) => {
    if (gone.has(i)) return false;
    const data = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pad = -data.length & 3;
    number.set(i, number.size);
    parts.push(data, Buffer.alloc(pad));
    v.byteOffset = at;
    at += data.length + pad;
    return true;
  });
  const shift = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) if (k === 'bufferView') (o as Record<string, unknown>)[k] = number.get(v as number); else shift(v);
  };
  shift(json);
  json.buffers = [{ byteLength: at }];
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')]);
  const top = Buffer.alloc(20), mid = Buffer.alloc(8);
  [0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a].forEach((x, i) => top.writeUInt32LE(x, i * 4));
  [at, 0x004e4942].forEach((x, i) => mid.writeUInt32LE(x, i * 4));
  write(`models/${who}.glb`, Buffer.concat([top, text, mid, ...parts]));
}
for (const who of everyone) unpack(who);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const name of ['wpn.baseball-bat', 'wpn.pistol']) {
  const doc = await io.read(`${repo}/public/assets/models/${name}.glb`);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression') e.dispose();
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  for (const x of doc.getRoot().listAccessors()) x.setBuffer(buffer);
  write(`models/${name}.glb`, await io.writeBinary(doc));
}
const version = createHash('sha256').update(marks.join()).digest('hex').slice(0, 8);
const { outputFiles } = await build({
  entryPoints: [play + '/play.ts'], bundle: true, format: 'esm', target: 'es2022', outdir: '/', write: false, minify: true, logLevel: 'error', absWorkingDir: repo, legalComments: 'eof',
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true', 'import.meta.env.BASE_URL': '"./"', SIZES: JSON.stringify(sizes), MOTION: JSON.stringify(motion), BUILD: JSON.stringify(version) },
  // Meshes arrive unpacked: the decoder, which is WebAssembly, stays out.
  plugins: [{ name: 'list', setup: b => {
    b.onLoad({ filter: /\/play\/list\.json$/ }, () => ({ contents: JSON.stringify(Object.fromEntries(everyone.map(who => { const { button, text, foe } = figures[who]; return [who, { button, text, ...(foe && { foe }) }]; }))), loader: 'json' }));
  } }, { name: 'last-commit', setup: b => {
    if (!live) b.onLoad({ filter: /\/tools\/film(lab|motion\/(core|page|life|cast\.)|fig\/figures)(.*\.)?(ts|json)$/ }, ({ path }) => ({ contents: execFileSync('git', ['show', 'HEAD:' + relative(repo, path)], { cwd: repo, encoding: 'utf8' }), loader: path.endsWith('json') ? 'json' : 'ts' }));
  } }, { name: 'no-decoder', setup: b => {
    b.onResolve({ filter: /meshopt_decoder/ }, () => ({ path: 'none', namespace: 'none' }));
    b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const MeshoptDecoder = { supported: false, ready: Promise.resolve() };' }));
  } }],
});
// Places on this Mac, for the lab, mean nothing outside.
const script = outputFiles[0].text.replaceAll(`/file${art}`, '').replaceAll(art, '');
if (/\/Users\//.test(script)) throw Error('a local path in play.js: ' + script.match(/.{30}\/Users\/.{60}/)?.[0]);
write('play.js', Buffer.from(script));
copyFileSync(play + '/play.css', out + '/play.css');
const stamp = createHash('sha256').update(marks.join()).update(readFileSync(play + '/play.css')).digest('hex').slice(0, 8);
writeFileSync(out + '/index.html', readFileSync(play + '/index.html', 'utf8').replace('./play.js', `./play.js?v=${stamp}`).replace('./play.css', `./play.css?v=${stamp}`));
// Nothing in the folder may tell whose machine it comes from, extras of the models included.
const telling = new RegExp([userInfo().username, homedir(), hostname().split('.')[0], 'mi-pixar', '/Users/', 'sourceMappingURL'].join('|'), 'i');
for (const f of ['index.html', 'play.css', 'play.js', ...Object.keys(sizes)]) {
  const file = readFileSync(`${out}/${f}`), all = f.endsWith('.glb') ? gunzipSync(file) : file, found = (f.endsWith('.glb') ? all.toString('utf8', 20, 20 + all.readUInt32LE(12)) : all.toString('latin1')).match(telling);
  if (found) throw Error(`${f} tells something private: ${found[0]}`);
}
const parts = ['index.html', 'play.css', 'play.js', ...Object.keys(sizes)].map(f => ({ f, mb: statSync(`${out}/${f}`).size / 1e6 })), total = parts.reduce((n, x) => n + x.mb, 0);
for (const { f, mb } of parts) console.warn(mb.toFixed(2).padStart(6), 'MB', f);
console.warn(total.toFixed(2).padStart(6), 'MB in all', out);
if (total > 45 || parts.some(x => x.mb > 15)) throw Error('too large: 45 MB in all, 15 MB a file');
