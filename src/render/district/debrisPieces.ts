import { Color, Mesh, Vector3, type Object3D } from 'three/webgpu';
import { palette, paletteTokens } from '../../data/palette';
import type { HullTop } from './hullTop';
import type { FacadeState, Fracture } from '../../sim/destruction/FacadeDamage';

export type LinearRgb = readonly [number, number, number];
export type DebrisShape = 'tube' | 'slat' | 'sheet' | 'shard' | 'clod' | 'leaf' | 'lump' | 'cloth';
type ColorSlot = 'primary' | 'secondary' | 'accent' | 'glass' | 'earth' | 'foliage' | 'blossom';

export interface DebrisPalette {
  /** Area-weighted distinct linear RGB colours from the model itself, most prominent first. */
  primary: LinearRgb[];
  glass?: LinearRgb;
  earth?: LinearRgb;
  foliage?: LinearRgb;
  blossom?: LinearRgb;
}

export interface DebrisContext {
  assetId?: string;
  palette?: DebrisPalette;
  /** Height of the paving above the object's own origin: many lamps and signs stand below their kerb slab. */
  floor?: number;
  /** The flattened model. Pieces that would end inside it lie on top of it. */
  hull?: HullTop;
}

interface PiecePart {
  shape: DebrisShape;
  weight: number;
  color: ColorSlot;
  /** Bent tubes have two angled segments joined in the middle. */
  bent?: boolean;
}

export interface DebrisRecipe {
  count: number;
  parts: readonly PiecePart[];
}

type Size = { x: number; y: number; z: number };

const MAX_VERTICES = 1500;

/** Fixed fallback tones used only when a model has no matching glass/earth/leaf/blossom colour. */
const FALLBACK_GLASS: LinearRgb = [0.42, 0.56, 0.62];
const FALLBACK_EARTH: LinearRgb = [0.082, 0.049, 0.026];
const FALLBACK_FOLIAGE: LinearRgb = [0.12, 0.25, 0.048];
const FALLBACK_BLOSSOM: LinearRgb = [0.64, 0.44, 0.14];
const FALLBACK_PRIMARY: readonly LinearRgb[] = [
  [0.34, 0.33, 0.31],
  [0.14, 0.15, 0.18],
  [0.26, 0.19, 0.12],
];

const part = (shape: DebrisShape, weight: number, color: ColorSlot, bent = false): PiecePart =>
  bent ? { shape, weight, color, bent } : { shape, weight, color };

const WRECK_RECIPE: DebrisRecipe = {
  count: 22,
  parts: [
    part('sheet', 5, 'primary'),
    part('sheet', 2, 'secondary'),
    part('shard', 5, 'glass'),
    part('tube', 3, 'secondary', true),
    part('tube', 2, 'accent'),
  ],
};

const FLOWER_BED_RECIPE: DebrisRecipe = {
  count: 24,
  parts: [
    part('clod', 6, 'earth'),
    part('slat', 5, 'primary'),
    part('leaf', 4, 'foliage'),
    part('leaf', 2, 'blossom'),
    part('lump', 2, 'primary'),
  ],
};

const LIGHT_TOWER_RECIPE: DebrisRecipe = {
  count: 22,
  parts: [part('tube', 5, 'secondary', true), part('tube', 3, 'accent'), part('sheet', 4, 'primary'), part('shard', 4, 'glass')],
};

const LAWN_CHAIR_RECIPE: DebrisRecipe = {
  count: 18,
  parts: [part('tube', 5, 'accent', true), part('slat', 5, 'primary'), part('slat', 3, 'secondary')],
};

/** Explicit make-up for every breakable fixture and wreck asset in the catalogue. */
export const DEBRIS_RECIPES: Readonly<Record<string, DebrisRecipe>> = {
  'prop.shopping-cart': {
    count: 22,
    parts: [part('tube', 6, 'primary', true), part('tube', 5, 'primary'), part('tube', 3, 'secondary'), part('sheet', 2, 'accent')],
  },
  'prop.folding-chair': {
    count: 18,
    parts: [part('tube', 5, 'secondary', true), part('cloth', 5, 'primary'), part('tube', 3, 'accent')],
  },
  'prop.broken-chair': {
    count: 18,
    parts: [part('slat', 6, 'primary'), part('lump', 5, 'primary'), part('slat', 2, 'secondary')],
  },
  'prop.lawn-chair-a': LAWN_CHAIR_RECIPE,
  'prop.lawn-chair-b': LAWN_CHAIR_RECIPE,
  'prop.bench': {
    count: 22,
    parts: [part('slat', 7, 'primary'), part('tube', 3, 'secondary', true), part('lump', 3, 'secondary')],
  },
  'prop.picnic-table': {
    count: 22,
    parts: [part('slat', 7, 'primary'), part('lump', 5, 'secondary')],
  },
  'prop.armory-table': {
    count: 20,
    parts: [part('sheet', 5, 'primary'), part('tube', 4, 'secondary', true), part('slat', 3, 'accent')],
  },
  'prop.crates': {
    count: 22,
    parts: [part('slat', 6, 'primary'), part('slat', 3, 'secondary'), part('lump', 4, 'primary')],
  },
  'prop.dumpster': {
    count: 22,
    parts: [part('sheet', 6, 'primary'), part('sheet', 3, 'secondary'), part('tube', 3, 'accent', true)],
  },
  'prop.trash-bin': {
    count: 20,
    parts: [part('sheet', 6, 'primary'), part('sheet', 3, 'secondary'), part('tube', 3, 'accent')],
  },
  'prop.recycling-bin': {
    count: 22,
    parts: [part('sheet', 5, 'primary'), part('sheet', 2, 'accent'), part('shard', 5, 'glass'), part('tube', 2, 'secondary')],
  },
  'prop.mailbox-blue': {
    count: 18,
    parts: [part('sheet', 7, 'primary'), part('tube', 3, 'secondary', true), part('sheet', 2, 'accent')],
  },
  'prop.vending-machine': {
    count: 22,
    parts: [part('sheet', 5, 'primary'), part('sheet', 2, 'secondary'), part('shard', 5, 'glass'), part('tube', 2, 'accent')],
  },
  'prop.vending-cart': {
    count: 22,
    parts: [part('sheet', 4, 'primary'), part('tube', 4, 'accent', true), part('cloth', 3, 'secondary'), part('slat', 2, 'primary')],
  },
  'prop.orchard-stall': {
    count: 24,
    parts: [part('slat', 6, 'primary'), part('lump', 4, 'primary'), part('cloth', 4, 'accent'), part('slat', 2, 'secondary')],
  },
  'prop.street-lamp': {
    count: 20,
    parts: [part('tube', 5, 'primary', true), part('tube', 4, 'secondary'), part('shard', 6, 'glass')],
  },
  'prop.street-sign': {
    count: 18,
    parts: [part('tube', 5, 'primary', true), part('sheet', 5, 'secondary'), part('sheet', 3, 'accent')],
  },
  'prop.light-tower': LIGHT_TOWER_RECIPE,
  'prop.light-tower-trailer': LIGHT_TOWER_RECIPE,
  'prop.l10-cure-billboard': {
    count: 22,
    parts: [part('sheet', 6, 'primary'), part('sheet', 3, 'secondary'), part('tube', 4, 'accent', true)],
  },
  'prop.laundry-line': {
    count: 20,
    parts: [part('cloth', 5, 'primary'), part('cloth', 4, 'accent'), part('tube', 4, 'secondary', true)],
  },
  'prop.bike-rack': {
    count: 22,
    parts: [part('tube', 6, 'primary', true), part('tube', 5, 'secondary'), part('tube', 3, 'accent', true)],
  },
  'prop.flower-bed': FLOWER_BED_RECIPE,
  'prop.flower-bed.large': FLOWER_BED_RECIPE,
  'prop.flower-bed.small': FLOWER_BED_RECIPE,
  'prop.flower-box': { count: 20, parts: FLOWER_BED_RECIPE.parts },
  'prop.farm-combine': {
    count: 22,
    parts: [part('sheet', 5, 'secondary'), part('sheet', 3, 'primary'), part('tube', 4, 'primary', true), part('shard', 3, 'glass')],
  },
  'prop.zoo-climbing-frame': {
    count: 22,
    parts: [part('lump', 6, 'primary'), part('slat', 5, 'secondary'), part('tube', 3, 'accent')],
  },
  'veh.wreck': WRECK_RECIPE,
  'prop.l10-abandoned-sedan-blue': WRECK_RECIPE,
  'prop.l10-abandoned-sedan-white': WRECK_RECIPE,
};

const UNKNOWN_RECIPE: DebrisRecipe = {
  count: 18,
  parts: [part('slat', 5, 'primary'), part('lump', 4, 'secondary')],
};

function recipeFor(assetId: string | undefined, role: FacadeState['role']): DebrisRecipe {
  if (assetId && DEBRIS_RECIPES[assetId]) return DEBRIS_RECIPES[assetId];
  if (role === 'wreck' || assetId?.startsWith('veh.')) return WRECK_RECIPE;
  return UNKNOWN_RECIPE;
}

const paletteCache = new WeakMap<Object3D, DebrisPalette>();
const v0 = new Vector3();
const v1 = new Vector3();
const v2 = new Vector3();
const e1 = new Vector3();
const e2 = new Vector3();
const cross = new Vector3();
const paletteRgb: LinearRgb[] = paletteTokens.map(token => {
  const c = new Color(palette[token]);
  return [c.r, c.g, c.b];
});

function materialTint(mat: unknown): LinearRgb | undefined {
  const m = mat as { name?: string; color?: Color } | undefined;
  const match = m?.name?.match(/^(?:pal|emi)_(.+)$/);
  if (match) {
    const idx = paletteTokens.indexOf(match[1] as (typeof paletteTokens)[number]);
    if (idx >= 0) return paletteRgb[idx];
  }
  if (m?.color && (m.color.r < 0.99 || m.color.g < 0.99 || m.color.b < 0.99)) {
    return [m.color.r, m.color.g, m.color.b];
  }
  return undefined;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Keep extracted linear colours out of pure black and neon territory. */
function sanitizeColor(r: number, g: number, b: number): LinearRgb {
  let cr = Math.max(0, Math.min(0.92, r));
  let cg = Math.max(0, Math.min(0.92, g));
  let cb = Math.max(0, Math.min(0.92, b));
  const lum = luminance(cr, cg, cb);
  if (lum < 0.032) {
    const lift = 0.032 - lum;
    cr += lift * 0.9;
    cg += lift * 0.95;
    cb += lift * 1.1;
  }
  const hi = Math.max(cr, cg, cb);
  const lo = Math.min(cr, cg, cb);
  if (hi > 0.65 && hi - lo > 0.55) {
    const mid = (cr + cg + cb) / 3;
    cr = cr * 0.8 + mid * 0.2;
    cg = cg * 0.8 + mid * 0.2;
    cb = cb * 0.8 + mid * 0.2;
  }
  return [cr, cg, cb];
}

function colorDistSq(a: LinearRgb, b: LinearRgb): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function buildPaletteFromRanked(ranked: LinearRgb[]): DebrisPalette {
  const primary: LinearRgb[] = [];
  for (const rgb of ranked) {
    if (primary.every(existing => colorDistSq(existing, rgb) > 0.004)) {
      primary.push(rgb);
      if (primary.length >= 6) break;
    }
  }
  let glass: LinearRgb | undefined;
  let earth: LinearRgb | undefined;
  let foliage: LinearRgb | undefined;
  let blossom: LinearRgb | undefined;
  for (const rgb of ranked) {
    const [r, g, b] = rgb;
    const lum = luminance(r, g, b);
    if (!glass && ((b > r * 1.15 && g > r * 1.05 && lum > 0.04) || (r > 0.45 && g > 0.3 && b > 0.1 && r > b * 1.8))) glass = rgb;
    if (!earth && r >= g && g >= b && lum < 0.12 && r > b * 1.15) earth = rgb;
    if (!foliage && g > r * 1.12 && g > b * 1.35) foliage = rgb;
    if (!blossom && lum > 0.22 && (r > g * 1.2 || (r > 0.4 && g > 0.25 && b < 0.12) || lum > 0.55)) blossom = rgb;
  }
  return { primary: primary.length ? primary : [...FALLBACK_PRIMARY], glass, earth, foliage, blossom };
}

/** Extract area-weighted main linear RGB colours from a model's vertex 'color' attributes. */
export function extractDebrisColors(sourceModel: Object3D): DebrisPalette {
  const cached = paletteCache.get(sourceModel);
  if (cached) return cached;

  const buckets = new Map<number, { area: number; r: number; g: number; b: number }>();
  sourceModel.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry;
    const pos = geometry.getAttribute('position');
    if (!pos || pos.count < 3) return;
    const col = geometry.getAttribute('color');
    const pal = geometry.getAttribute('_palette');
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    const tint = materialTint(mat);
    if (!col && !pal && !tint) return;

    const index = geometry.index;
    const triCount = Math.floor((index ? index.count : pos.count) / 3);
    // Stride large meshes so extraction stays well under 0.3 ms while remaining deterministic.
    const step = Math.max(1, Math.floor(triCount / 1200));
    for (let t = 0; t < triCount; t += step) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      v0.fromBufferAttribute(pos, i0);
      v1.fromBufferAttribute(pos, i1);
      v2.fromBufferAttribute(pos, i2);
      const area = 0.5 * cross.crossVectors(e1.subVectors(v1, v0), e2.subVectors(v2, v0)).length();
      if (area <= 1e-8) continue;
      let r = col ? (col.getX(i0) + col.getX(i1) + col.getX(i2)) / 3 : 1;
      let g = col ? (col.getY(i0) + col.getY(i1) + col.getY(i2)) / 3 : 1;
      let b = col ? (col.getZ(i0) + col.getZ(i1) + col.getZ(i2)) / 3 : 1;
      const grayscale = Math.abs(r - g) + Math.abs(g - b) < 0.015;
      if (grayscale && pal) {
        const idx = Math.round(pal.getX(i0));
        const swatch = paletteRgb[idx];
        if (swatch) {
          r *= swatch[0];
          g *= swatch[1];
          b *= swatch[2];
        }
      } else if (grayscale && tint) {
        r *= tint[0];
        g *= tint[1];
        b *= tint[2];
      }
      const qr = Math.min(6, Math.max(0, Math.round(Math.sqrt(Math.max(0, r)) * 6)));
      const qg = Math.min(6, Math.max(0, Math.round(Math.sqrt(Math.max(0, g)) * 6)));
      const qb = Math.min(6, Math.max(0, Math.round(Math.sqrt(Math.max(0, b)) * 6)));
      const key = (qr * 7 + qg) * 7 + qb;
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.area += area;
        bucket.r += r * area;
        bucket.g += g * area;
        bucket.b += b * area;
      } else {
        buckets.set(key, { area, r: r * area, g: g * area, b: b * area });
      }
    }
  });

  const ranked = [...buckets.values()].sort((a, b) => b.area - a.area).map(b => sanitizeColor(b.r / b.area, b.g / b.area, b.b / b.area));
  const palette = buildPaletteFromRanked(ranked);
  paletteCache.set(sourceModel, palette);
  return palette;
}

function hashSeed(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickColor(palette: DebrisPalette, slot: ColorSlot, index: number): LinearRgb {
  const list = palette.primary.length ? palette.primary : FALLBACK_PRIMARY;
  if (slot === 'glass') return palette.glass ?? FALLBACK_GLASS;
  if (slot === 'earth') return palette.earth ?? FALLBACK_EARTH;
  if (slot === 'foliage') return palette.foliage ?? FALLBACK_FOLIAGE;
  if (slot === 'blossom') return palette.blossom ?? FALLBACK_BLOSSOM;
  if (slot === 'primary') return list[0];
  if (slot === 'secondary') return list[Math.min(1, list.length - 1)];
  return list[Math.min(2 + (index % 2), list.length - 1)];
}

type Vec3Tuple = [number, number, number];

function pushTri(out: number[], a: Vec3Tuple, b: Vec3Tuple, c: Vec3Tuple): void {
  out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

function pushQuad(out: number[], a: Vec3Tuple, b: Vec3Tuple, c: Vec3Tuple, d: Vec3Tuple): void {
  pushTri(out, a, b, c);
  pushTri(out, a, c, d);
}

function addBox(
  out: number[],
  ox: number,
  oy: number,
  oz: number,
  lx: number,
  ly: number,
  lz: number,
  bendYaw = 0,
  bendPitch = 0,
  taper = 1,
): void {
  const hx = lx * 0.5;
  const hy = ly * 0.5;
  const hz = lz * 0.5;
  const cy = Math.cos(bendYaw);
  const sy = Math.sin(bendYaw);
  const cp = Math.cos(bendPitch);
  const sp = Math.sin(bendPitch);
  const corners: Vec3Tuple[] = [
    [-hx, -hy, -hz],
    [hx, -hy * taper, -hz * taper],
    [hx, hy * taper, -hz * taper],
    [-hx, hy, -hz],
    [-hx, -hy, hz],
    [hx, -hy * taper, hz * taper],
    [hx, hy * taper, hz * taper],
    [-hx, hy, hz],
  ].map(([px, py, pz]) => {
    const rx = px * cp - py * sp;
    const ry = px * sp + py * cp;
    return [ox + rx * cy - pz * sy, oy + ry, oz + rx * sy + pz * cy];
  });
  pushQuad(out, corners[4], corners[5], corners[6], corners[7]);
  pushQuad(out, corners[1], corners[0], corners[3], corners[2]);
  pushQuad(out, corners[3], corners[7], corners[6], corners[2]);
  pushQuad(out, corners[0], corners[1], corners[5], corners[4]);
  pushQuad(out, corners[5], corners[1], corners[2], corners[6]);
  pushQuad(out, corners[0], corners[4], corners[7], corners[3]);
}

function addPrism(out: number[], ox: number, oy: number, oz: number, lx: number, radius: number, sides: number, yaw = 0): void {
  const hx = lx * 0.5;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const ring: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
    ring.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  const xf = (px: number, py: number, pz: number): Vec3Tuple => [ox + px * cy - pz * sy, oy + py, oz + px * sy + pz * cy];
  const centerLeft = xf(-hx, 0, 0);
  const centerRight = xf(hx, 0, 0);
  for (let i = 0; i < sides; i++) {
    const [y0, z0] = ring[i];
    const [y1, z1] = ring[(i + 1) % sides];
    const l0 = xf(-hx, y0, z0);
    const l1 = xf(-hx, y1, z1);
    const r0 = xf(hx, y0, z0);
    const r1 = xf(hx, y1, z1);
    pushQuad(out, l0, r0, r1, l1);
    pushTri(out, centerLeft, l1, l0);
    pushTri(out, centerRight, r0, r1);
  }
}

/** Build a non-indexed triangle list for one shape in local space (length along X, height along Y, width along Z). */
function buildShapeLocal(shape: DebrisShape, length: number, height: number, width: number, bent: boolean, foldAngle: number): number[] {
  const out: number[] = [];
  if (shape === 'tube') {
    const radius = Math.max(0.012, height * 0.5);
    if (bent) {
      const half = length * 0.52;
      const bend = 0.28 + foldAngle * 0.45;
      addPrism(out, -half * 0.45, 0, 0, half, radius, 4, 0);
      addPrism(out, half * 0.45 * Math.cos(bend), 0, half * 0.45 * Math.sin(bend), half, radius, 4, bend);
    } else {
      addPrism(out, 0, 0, 0, length, radius, 5, 0);
    }
    return out;
  }
  if (shape === 'slat') {
    addBox(out, 0, 0, 0, length, height, width);
    return out;
  }
  if (shape === 'lump') {
    addBox(out, 0, 0, 0, length, height, width, 0, 0, 0.58);
    return out;
  }
  if (shape === 'sheet') {
    const half = length * 0.52;
    const pitch = 0.1 + foldAngle * 0.22;
    addBox(out, -half * 0.48, 0, 0, half, height, width, 0, 0);
    addBox(out, half * 0.48 * Math.cos(pitch), half * 0.48 * Math.sin(pitch), 0, half, height, width, 0, pitch);
    return out;
  }
  if (shape === 'cloth') {
    const half = length * 0.52;
    const ripple = 0.08 + foldAngle * 0.14;
    addBox(out, -half * 0.48, 0, 0, half, height, width, 0, ripple * 0.5);
    addBox(out, half * 0.48, 0, 0, half, height, width, 0.12 * foldAngle, -ripple);
    return out;
  }
  if (shape === 'shard') {
    const hx = length * 0.5;
    const hz = width * 0.5;
    const hy = Math.max(0.006, height * 0.5);
    const a: Vec3Tuple = [-hx, hy, -hz * 0.85];
    const b: Vec3Tuple = [hx, hy, -hz * 0.15];
    const c: Vec3Tuple = [-hx * 0.15, hy, hz];
    const a0: Vec3Tuple = [a[0], -hy, a[2]];
    const b0: Vec3Tuple = [b[0], -hy, b[2]];
    const c0: Vec3Tuple = [c[0], -hy, c[2]];
    pushTri(out, a, c, b);
    pushTri(out, a0, b0, c0);
    pushQuad(out, a0, a, b, b0);
    pushQuad(out, b0, b, c, c0);
    pushQuad(out, c0, c, a, a0);
    return out;
  }
  if (shape === 'clod') {
    const rx = length * 0.5;
    const ry = height * 0.5;
    const rz = width * 0.5;
    const top: Vec3Tuple = [rx * 0.12, ry, -rz * 0.08];
    const bot: Vec3Tuple = [-rx * 0.08, -ry * 0.65, rz * 0.1];
    const ring: Vec3Tuple[] = [
      [rx, ry * 0.1, 0],
      [rx * 0.1, -ry * 0.05, rz],
      [-rx * 0.92, ry * 0.08, rz * 0.15],
      [-rx * 0.15, -ry * 0.1, -rz * 0.9],
    ];
    for (let i = 0; i < 4; i++) {
      pushTri(out, top, ring[(i + 1) % 4], ring[i]);
      pushTri(out, bot, ring[i], ring[(i + 1) % 4]);
    }
    return out;
  }
  // leaf / blossom scrap
  const hx = length * 0.5;
  const hz = width * 0.5;
  const arch = height * 0.5;
  pushTri(out, [-hx, 0, 0], [0, arch, -hz], [hx, 0, 0]);
  pushTri(out, [-hx, 0, 0], [hx, 0, 0], [0, arch, hz]);
  return out;
}

/** Orient, clamp inside the hull footprint, seat flat on the ground, and push shaded triangles. */
function emitPiece(
  vertices: number[],
  colors: number[],
  localTris: number[],
  rgb: LinearRgb,
  cx: number,
  cz: number,
  yaw: number,
  leanPitch: number,
  hull: Size,
  base: number,
): void {
  if (vertices.length / 3 + localTris.length / 3 > MAX_VERTICES) return;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(leanPitch);
  const sp = Math.sin(leanPitch);

  const world = new Float32Array(localTris.length);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < localTris.length; i += 3) {
    const px = localTris[i];
    const py = localTris[i + 1];
    const pz = localTris[i + 2];
    const lx = px * cp - py * sp;
    const ly = px * sp + py * cp;
    const wx = lx * cy - pz * sy;
    const wz = lx * sy + pz * cy;
    world[i] = wx;
    world[i + 1] = ly;
    world[i + 2] = wz;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (ly < minY) minY = ly;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }

  // Keep every vertex inside the moving physics hull footprint without crushing long pieces.
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  let fit = 1;
  if (spanX > hull.x * 0.96 && spanX > 1e-5) fit = Math.min(fit, (hull.x * 0.96) / spanX);
  if (spanZ > hull.z * 0.96 && spanZ > 1e-5) fit = Math.min(fit, (hull.z * 0.96) / spanZ);
  if (fit < 1) {
    minX *= fit;
    maxX *= fit;
    minY *= fit;
    minZ *= fit;
    maxZ *= fit;
    for (let i = 0; i < world.length; i++) world[i] *= fit;
  }

  const shiftedX = Math.max(-hull.x * 0.5 - minX, Math.min(hull.x * 0.5 - maxX, cx));
  const shiftedZ = Math.max(-hull.z * 0.5 - minZ, Math.min(hull.z * 0.5 - maxZ, cz));
  // Rest the lowest point on its support so no piece floats or sinks.
  const shiftedY = base - minY;

  for (let i = 0; i < world.length; i += 9) {
    const ax = world[i] + shiftedX;
    const ay = world[i + 1] + shiftedY;
    const az = world[i + 2] + shiftedZ;
    const bx = world[i + 3] + shiftedX;
    const by = world[i + 4] + shiftedY;
    const bz = world[i + 5] + shiftedZ;
    const dx = world[i + 6] + shiftedX;
    const dy = world[i + 7] + shiftedY;
    const dz = world[i + 8] + shiftedZ;
    vertices.push(ax, ay, az, bx, by, bz, dx, dy, dz);

    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = dx - ax;
    const e2y = dy - ay;
    const e2z = dz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    const shade = 0.74 + ny * 0.26 + nx * 0.14;
    const r = rgb[0] * shade;
    const g = rgb[1] * shade;
    const b = rgb[2] * shade;
    colors.push(r, g, b, r, g, b, r, g, b);
  }
}

function choosePart(recipe: DebrisRecipe, roll: number): PiecePart {
  let total = 0;
  for (const item of recipe.parts) total += item.weight;
  let target = roll * total;
  for (const item of recipe.parts) {
    target -= item.weight;
    if (target <= 0) return item;
  }
  return recipe.parts[0];
}

function dimensionsFor(shape: DebrisShape, scale: number, rng: () => number): [number, number, number] {
  const s = scale * (0.85 + rng() * 0.32);
  switch (shape) {
    case 'tube':
      return [s * 1.18, Math.max(0.042, Math.min(0.082, s * 0.115)), Math.max(0.042, Math.min(0.082, s * 0.115))];
    case 'slat':
      return [s * 1.15, Math.max(0.028, Math.min(0.052, s * 0.068)), Math.max(0.09, Math.min(0.24, s * 0.26))];
    case 'sheet':
      return [s * 1.02, Math.max(0.022, Math.min(0.038, s * 0.042)), Math.max(0.18, Math.min(0.58, s * 0.62))];
    case 'shard':
      return [Math.max(0.12, Math.min(0.3, s * 0.48)), 0.018, Math.max(0.09, Math.min(0.22, s * 0.36))];
    case 'clod':
      return [Math.max(0.12, Math.min(0.3, s * 0.42)), Math.max(0.07, Math.min(0.18, s * 0.25)), Math.max(0.1, Math.min(0.26, s * 0.38))];
    case 'leaf':
      return [Math.max(0.1, Math.min(0.22, s * 0.32)), 0.024, Math.max(0.07, Math.min(0.16, s * 0.24))];
    case 'lump':
      return [s * 0.88, Math.max(0.065, Math.min(0.16, s * 0.2)), Math.max(0.08, Math.min(0.2, s * 0.24))];
    case 'cloth':
      return [s * 1.0, 0.02, Math.max(0.2, Math.min(0.54, s * 0.58))];
  }
}

/** Lay a piece on the flattened model with both ends supported, or return nothing where there is only ground. */
function restOnHull(hull: HullTop | undefined, x: number, z: number, yaw: number, length: number, floor: number) {
  const middle = hull?.at(x, z);
  if (!hull || middle === undefined || middle < floor + 0.06) return;
  const dx = Math.cos(yaw) * length * 0.35;
  const dz = Math.sin(yaw) * length * 0.35;
  const back = hull.at(x - dx, z - dz);
  const front = hull.at(x + dx, z + dz);
  // Over an edge or on a steep side it would have slid off.
  if (back === undefined || front === undefined) return;
  const lean = Math.atan2(front - back, length * 0.7);
  if (Math.abs(lean) > 0.55) return;
  const height = Math.max(middle, (back + front) / 2);
  return { lean, base: Math.max(floor, height - Math.sin(Math.abs(lean)) * length * 0.5) };
}

/** Populate vertices and linear RGB colours for a collapsed or partly-shot fixture/wreck. */
export function appendSmallDebris(vertices: number[], colors: number[], state: FacadeState, size: Size, context?: DebrisContext): void {
  const recipe = recipeFor(context?.assetId, state.role);
  const palette: DebrisPalette = context?.palette ?? { primary: [...FALLBACK_PRIMARY] };
  const rng = makeRng(hashSeed(`${context?.assetId ?? ''}:${state.id}:${state.collapsed ? 'c' : 'p'}`));
  const floor = context?.floor ?? 0;
  const longAxis = Math.max(size.x, size.z);
  const shortAxis = Math.min(size.x, size.z);
  const preferredYaw = size.x > size.z * 1.15 ? 0 : size.z > size.x * 1.15 ? Math.PI * 0.5 : Math.PI * 0.25;
  const maxLong = Math.min(1.35, longAxis * 0.68, Math.hypot(size.x, size.z) * 0.62);

  if (state.collapsed) {
    const count = recipe.count;
    for (let i = 0; i < count; i++) {
      const chosen = i < recipe.parts.length ? recipe.parts[i] : choosePart(recipe, rng());
      const tier = i < 3 ? 'long' : i < Math.floor(count * 0.55) ? 'mid' : 'small';
      const baseScale =
        tier === 'long'
          ? Math.max(0.32, maxLong * (0.72 + rng() * 0.26))
          : tier === 'mid'
            ? Math.max(0.22, Math.min(0.75, longAxis * (0.28 + rng() * 0.2)))
            : Math.max(0.12, Math.min(0.42, Math.max(shortAxis, longAxis * 0.45) * (0.18 + rng() * 0.18)));
      const [length, height, width] = dimensionsFor(chosen.shape, baseScale, rng);
      const localTris = buildShapeLocal(chosen.shape, length, height, width, Boolean(chosen.bent && tier !== 'small'), rng());
      const rgb = pickColor(palette, chosen.color, i);
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const radial = tier === 'long' ? 0.26 + rng() * 0.2 : 0.3 + rng() * 0.19;
      // Only crumbs turn freely: long pieces in every direction look like a star.
      const turn = tier === 'long' ? 0.45 : tier === 'mid' ? 1.5 : Math.PI * 2;
      const yaw = preferredYaw + (rng() - 0.5) * turn;
      const x = Math.cos(angle) * size.x * radial;
      const z = Math.sin(angle) * size.z * radial;
      const rest = i % 2 ? undefined : restOnHull(context?.hull, x, z, yaw, length, floor);
      emitPiece(vertices, colors, localTris, rgb, x, z, yaw, rest?.lean ?? 0, size, rest?.base ?? floor);
    }
    return;
  }

  const finishedCuts: Fracture[] = state.cuts.filter(c => !c.remaining);
  if (!finishedCuts.length) return;
  const perCut = Math.max(3, Math.min(6, Math.floor(24 / finishedCuts.length)));
  for (let ci = 0; ci < finishedCuts.length; ci++) {
    const cut = finishedCuts[ci];
    for (let j = 0; j < perCut; j++) {
      const chosen = choosePart(recipe, rng());
      const scale = Math.max(0.11, Math.min(0.32, Math.max(shortAxis, 0.5) * (0.2 + rng() * 0.16)));
      const [length, height, width] = dimensionsFor(chosen.shape, scale, rng);
      const localTris = buildShapeLocal(chosen.shape, length, height, width, false, rng());
      const rgb = pickColor(palette, chosen.color, ci * perCut + j);
      const spread = 0.12 + rng() * 0.28;
      const theta = (j / perCut) * Math.PI * 2 + rng() * 0.7;
      emitPiece(
        vertices,
        colors,
        localTris,
        rgb,
        cut.at[0] + Math.cos(theta) * spread,
        cut.at[2] + Math.sin(theta) * spread,
        rng() * Math.PI * 2,
        0,
        size,
        floor,
      );
    }
  }
}
