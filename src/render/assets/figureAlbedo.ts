/**
 * Shared UV-matched figure albedos (manifest `skinAlbedo`, FAL/TRELLIS figures). One GPU texture per source map for the
 * whole game, however many AssetRegistry instances (crowd, NPCs, civilians, passengers, wardrobe) ask for it: each
 * registry acquires a path once and releases it when it is disposed; the texture is disposed when the last holder
 * releases it (level unload). HIGH loads the half-size `.mid.webp`, LOW the quarter-size `.low.webp` sibling
 * (tools/assets/albedo-low.py), never the full map; a tier switch swaps the image behind the live textures. Render-only: the simulation never sees it.
 */
import { SRGBColorSpace, TextureLoader, type Texture } from 'three';

type Tier = 'high' | 'low';
interface Entry {
  refs: number;
  texture: Promise<Texture>;
  /** The tier whose image the texture holds (or is loading). */
  tier: Tier;
}

let tier: Tier = 'high';
const entries = new Map<string, Entry>();
const textureLoader = new TextureLoader();
/** The image loader (tests replace `load`). */
export const albedoLoader = { load: (url: string): Promise<Texture> => textureLoader.loadAsync(url) };
/** Shared albedo textures that finished loading (diagnostics). */
const settled = new Set<Texture>();


/** Shipped size per tier (tools/assets/albedo-low.py): HIGH draws the half-size `.mid` map, LOW the quarter-size `.low`
 * map; the full authored map stays the source. PROD texture budget (fal-integration 12-16): full maps cost 132 MB on L1. */
const tierSuffix: Record<Tier, string> = { high: '.mid.webp', low: '.low.webp' };

/** URL of a manifest albedo path for a tier. */
export function albedoUrl(path: string, which: Tier): string {
  return '/' + path.replace(/^public\//, '').replace(/\.webp$/, tierSuffix[which]);
}

/** The tier new albedos load at; live ones swap their image (Game quality, before the view uses it). Returns `next`. */
export function setFigureAlbedoTier<T extends Tier>(next: T): T {
  if (next === tier) return next;
  tier = next;
  for (const [path, entry] of entries) {
    if (entry.tier === next) continue;
    entry.tier = next;
    void Promise.all([entry.texture, albedoLoader.load(albedoUrl(path, next))]).then(([texture, swap]) => {
      // A later switch or the last release may have overtaken this load.
      if (entries.get(path) !== entry || entry.tier !== next) return swap.dispose();
      const old = texture.image as { close?: () => void } | undefined;
      texture.image = swap.image;
      texture.needsUpdate = true;
      swap.dispose();
      old?.close?.();
    });
  }
  return next;
}

/** One reference to the shared texture of `path` (pair with `releaseFigureAlbedo`). */
export function acquireFigureAlbedo(path: string): Promise<Texture> {
  let entry = entries.get(path);
  if (!entry) {
    const loading: Tier = tier;
    entry = {
      refs: 0,
      tier: loading,
      texture: albedoLoader.load(albedoUrl(path, loading)).then(map => {
        map.colorSpace = SRGBColorSpace;
        map.flipY = false;
        map.anisotropy = 8;
        settled.add(map);
        return map;
      }),
    };
    entries.set(path, entry);
  }
  entry.refs++;
  return entry.texture;
}

export function releaseFigureAlbedo(path: string): void {
  const entry = entries.get(path);
  if (!entry || --entry.refs > 0) return;
  entries.delete(path);
  void entry.texture.then(texture => {
    settled.delete(texture);
    (texture.image as { close?: () => void } | undefined)?.close?.();
    texture.dispose();
  });
}

/** Decoded allocation (RGBA8 plus mips) of the loaded shared albedos: each source map counts once. */
export function figureAlbedoMemory(): { count: number; decodedBytes: number } {
  let decodedBytes = 0;
  for (const texture of settled) decodedBytes += decodedSize(texture);
  return { count: settled.size, decodedBytes };
}

export function decodedSize(map: Texture): number {
  const image = map.image as { width?: number; height?: number } | undefined;
  let width = image?.width ?? 0,
    height = image?.height ?? 0,
    bytes = 0;
  if (!width || !height) return 0;
  do {
    bytes += width * height * 4;
    if (!map.generateMipmaps || (width === 1 && height === 1)) break;
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
  } while (true);
  return bytes;
}

/** Test hook: the live shared entries (path -> refs). */
export function figureAlbedoRefs(): Map<string, number> {
  return new Map([...entries].map(([path, e]) => [path, e.refs]));
}
