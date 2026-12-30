// The pictures of a figure that `pack.ts` has written go to the graphics card packed, a quarter to an eighth of their size there.
import {
  CompressedTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RED_GREEN_RGTC2_Format, RGB_ETC2_Format, RGB_S3TC_DXT1_Format, RGBA_BPTC_Format,
  RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Mesh, type MeshStandardMaterial, type Object3D, type Texture,
} from 'three/webgpu';
import { read, remember } from './cache';
import { encoder, type Kind, type Made, type Order, type Pixels } from './blocks';

const ways = {
  bc: { colour: ['bc7', RGBA_BPTC_Format], slopes: ['bc5', RED_GREEN_RGTC2_Format], surface: ['bc7', RGBA_BPTC_Format] },
  /** A light body on a computer: small in the picture, half the memory will do. */
  small: { colour: ['bc1', RGB_S3TC_DXT1_Format], slopes: undefined, surface: ['bc1', RGB_S3TC_DXT1_Format] },
  /** Phones. Slopes are only in full figures, and phones never load those. */
  etc: { colour: ['etc2', RGB_ETC2_Format], slopes: undefined, surface: ['etc2', RGB_ETC2_Format] },
  /** A card that reads neither. */
  none: { colour: undefined, slopes: undefined, surface: undefined },
} as const;
type Way = keyof typeof ways;
let known: 'bc' | 'etc' | 'none' | undefined;
/** What the card of this device reads. WebGL tells it without the renderer, and WebGPU sees the same card. */
export function card() {
  if (known) return known;
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2'), has = (name: string) => !!gl?.getExtension(name);
  known = ['EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb'].every(has) ? 'bc' : has('WEBGL_compressed_texture_etc') ? 'etc' : 'none';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return known;
}
/** For trials: reads as if the device had this card. */
export const pretend = (to: 'bc' | 'etc' | 'none') => void (known = to);

/** Reading, making smaller and packing takes a fifth of a second for a full figure: it is done beside the game, on as many threads as the device can spare. A small phone keeps two. */
type Reply = { made?: Made; error?: string };
let crew: { worker: Worker; waiting: ((r: Reply) => void)[] }[] | undefined;
function hire() {
  const text = `const { make } = (${encoder})(); onmessage = ({ data }) => { try { const made = make(data); postMessage({ made }, [...new Set([...made.levels, made.plain, made.small].filter(Boolean).map(l => l.data.buffer))]); } catch (e) { postMessage({ error: String(e) }); } };`;
  // Some builders wrap every function in a helper called __name.
  const url = URL.createObjectURL(new Blob(['globalThis.__name = f => f;', text], { type: 'text/javascript' }));
  return Array.from({ length: Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 2) - 3)) }, () => {
    const one = { worker: new Worker(url), waiting: [] as ((r: Reply) => void)[] };
    one.worker.onmessage = e => one.waiting.shift()!(e.data as Reply);
    one.worker.onerror = e => { for (const w of one.waiting.splice(0)) w({ error: e.message }); };
    return one;
  });
}
const order = (o: Order) => new Promise<Made>((done, failed) => {
  const { worker, waiting } = (crew ??= hire()).reduce((a, b) => (b.waiting.length < a.waiting.length ? b : a));
  waiting.push(r => (r.made ? done(r.made) : failed(Error(`picture not packed: ${r.error}`))));
  worker.postMessage(o, [o.image]);
});
async function packed(from: Texture, kind: Kind, to: Way, edge?: number, key?: string): Promise<Texture> {
  const way = ways[to][kind];
  let result = key ? await read<Made>(key) : undefined;
  if (result) (from.image as ImageBitmap).close();
  else {
    result = await order({ image: from.image as ImageBitmap, kind, format: way?.[0], edge });
    if (key) void remember(key, result, result.levels.reduce((n, l) => n + l.data.byteLength, 1024) + (result.small?.data.byteLength ?? 0) + (result.plain?.data.byteLength ?? 0));
  }
  const { levels, plain, small } = result;
  let t: Texture;
  if (way) t = new CompressedTexture(levels as never, levels[0].width, levels[0].height, way[1], UnsignedByteType);
  else {
    t = new DataTexture(plain!.data as never, plain!.width, plain!.height);
    t.generateMipmaps = true;
  }
  // For whoever needs a painted colour (filmlab/cut.ts).
  if (kind === 'colour') (t.image as { plain?: Pixels }).plain = small;
  t.colorSpace = kind === 'colour' ? SRGBColorSpace : NoColorSpace;
  t.name = from.name;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = from.anisotropy;
  t.needsUpdate = true;
  return t;
}
const materials = (root: Object3D) => {
  const all = new Set<MeshStandardMaterial>();
  root.traverse(o => {
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (m?.isMaterial && m.roughnessMap?.name === 'surface.stack') all.add(m);
  });
  return all;
};
/** The sheet that all hair shares, colour with transparent tips, surface and slopes, `edge` pixels wide: at 1024 and 2048 the heroine's portrait looks the same. Only full figures wear it, so phones never ask. */
export const packSheet = ([colour, surface, slopes]: Texture[], edge = 1024, hashes: (string | undefined)[] = []) => {
  const to = card() === 'bc' ? 'bc' : 'none';
  const key = (i: number) => hashes[i] && [hashes[i], 'sheet', to, edge, i].join('/');
  return Promise.all([packed(colour, 'colour', to, edge, key(0)), packed(surface, 'surface', to, edge, key(1)), packed(slopes, 'slopes', to, edge, key(2))]);
};
/** Is this a file of `pack.ts`? */
export const packable = (root: Object3D) => materials(root).size > 0;
/** Changes the pictures of its materials; returns what they take on the card, in bytes. */
export async function pack(root: Object3D, digest?: string) {
  const to = card(), all = materials(root), done = new Map<unknown, Promise<Texture>>();
  // Only a full figure has slopes.
  const way = to === 'bc' && ![...all].some(m => m.normalMap) ? 'small' : to;
  const one = async (t: Texture | null, kind: Kind) => {
    if (!t) return t;
    let made = done.get(t.source);
    if (!made) done.set(t.source, (made = packed(t, kind, way, undefined, digest && [digest, way, kind, done.size].join('/'))));
    return made;
  };
  await Promise.all([...all].map(async m => {
    const [colour, slopes, surface] = await Promise.all([one(m.map, 'colour'), one(m.normalMap, 'slopes'), one(m.roughnessMap, 'surface')]);
    m.map = colour;
    m.normalMap = slopes;
    m.roughnessMap = m.metalnessMap = m.aoMap = surface;
  }));
  const made = await Promise.all(done.values());
  return { pictures: made.length, bytes: made.reduce((n, t) => n + ((t as CompressedTexture).isCompressedTexture ? (t.mipmaps as { data: Uint8Array }[]).reduce((k, m) => k + m.data.length, 0) : ((t.image as Pixels).data.length * 4) / 3), 0) };
}
