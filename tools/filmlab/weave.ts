// Threads that no 2048 atlas can hold: one small tiling array texture, a layer per cloth (slope in x and y, height, light on the thread).
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three/webgpu';

/** Edge of a tile in metres and how strong the slopes are. */
export const weaves = {
  jersey: { layer: 0, size: 0.03, strength: 1 },
  denim: { layer: 1, size: 0.03, strength: 0.85 },
  twill: { layer: 2, size: 0.033, strength: 1 },
  terry: { layer: 3, size: 0.06, strength: 1 },
  canvas: { layer: 4, size: 0.033, strength: 0.95 },
} as const;
export type Weave = keyof typeof weaves;
const N = 256;
/** Heights 0..1 over a tile; x, y in 0..1 and everything repeats. */
const height: Record<Weave, (x: number, y: number) => number> = {
  jersey: (x, y) => stitch(x, y, 14, 18),
  denim: (x, y) => twist(x, y, 16),
  twill: (x, y) => twist(x, y, 12),
  terry: () => 0,
  canvas: (x, y) => {
    const n = 12, cx = Math.floor(x * n), cy = Math.floor(y * n), fx = x * n - cx - 0.5, fy = y * n - cy - 0.5, over = (cx + cy) % 2;
    const across = over ? fx : fy, along = over ? fy : fx;
    return Math.sqrt(Math.max(0, 1 - across * across * 3.7)) * Math.cos(along * 2.7);
  },
};
/** Two legs of yarn leaning towards each other: the V of stocking stitch. */
function stitch(x: number, y: number, columns: number, rows: number) {
  const u = x * columns, c = u - Math.floor(u) - 0.5, side = Math.abs(c);
  const v = y * rows - side * 1.5, r = v - Math.floor(v);
  const leg = Math.sqrt(Math.max(0, 1 - ((side - 0.25) / 0.27) ** 2));
  return leg * (0.35 + 0.65 * Math.sin(Math.PI * r) ** 0.7);
}
function twist(x: number, y: number, n: number) {
  const d = (x + y) * n, r = d - Math.floor(d) - 0.5, along = Math.cos((x - y) * n * 2 * Math.PI) * 0.12;
  return Math.sqrt(Math.max(0, 1 - r * r * 3.9)) * (0.88 + along);
}
/** Loops: overlapping little arches, seeded, wrapped at the edges. */
function loops(n = 900) {
  const h = new Float32Array(N * N);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < n; k++) {
    const cx = random() * N, cy = random() * N, a = random() * 6.283, long = 7 + random() * 4, wide = 3.4 + random() * 1.4, lift = 0.55 + random() * 0.45, c = Math.cos(a), s = Math.sin(a);
    for (let j = -12; j <= 12; j++)
      for (let i = -12; i <= 12; i++) {
        const u = (i * c + j * s) / long, v = (j * c - i * s) / wide, d = u * u + v * v;
        if (d >= 1) continue;
        const at = ((Math.floor(cy + j) + N) % N) * N + ((Math.floor(cx + i) + N) % N);
        h[at] = Math.max(h[at], lift * Math.sqrt(1 - d));
      }
  }
  return h;
}
let made: DataArrayTexture | undefined;
function generate() {
  const names = Object.keys(weaves) as Weave[], data = new Uint8Array(N * N * 4 * names.length);
  for (const name of names) {
    const h = name === 'terry' ? loops() : new Float32Array(N * N).map((_, i) => height[name](((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N));
    const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
    // Slopes of the tallest detail land near 1: height of a thread is about half its width.
    const steep = { jersey: 5, denim: 4, twill: 5, terry: 3.2, canvas: 5 }[name];
    let mean = 0;
    for (const v of h) mean += v / h.length;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const o = (weaves[name].layer * N * N + y * N + x) * 4, byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
        data[o] = byte(0.5 + ((at(x + 1, y) - at(x - 1, y)) * steep) / 4);
        data[o + 1] = byte(0.5 + ((at(x, y + 1) - at(x, y - 1)) * steep) / 4);
        data[o + 2] = byte(at(x, y));
        data[o + 3] = byte(0.5 + (at(x, y) - mean) * 0.5); // half: neither lighter nor darker on average
      }
  }
  return data;
}

export function weaveTexture(prepared?: Uint8Array<ArrayBuffer>) {
  if (made) return made;
  const layers = Object.keys(weaves).length;
  const data = prepared?.length === N * N * 4 * layers ? prepared : generate();
  const t = (made = new DataArrayTexture(data, N, N, layers));
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** 'terry:#6a3f8a,twill:#7a7a3a,jersey' : cloth by the painted colour, a name alone is for everything else. */
export function readWeaves(spec: string): { weave: Weave; color?: string }[] {
  return spec.split(',').map(s => s.trim().split(':')).filter(([w]) => w in weaves).map(([weave, color]) => ({ weave: weave as Weave, color }));
}
