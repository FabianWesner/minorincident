// Shared fitted-figure albedos (fal-integration): one texture per source map across registries, ref-counted, and LOW
// loads only the quarter-size sibling.
import { readdirSync } from 'node:fs';
import { Texture } from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import {
  acquireFigureAlbedo,
  albedoLoader,
  albedoUrl,
  figureAlbedoMemory,
  figureAlbedoRefs,
  releaseFigureAlbedo,
  setFigureAlbedoTier,
} from '../../../src/render/assets/figureAlbedo';
import { AssetRegistry } from '../../../src/render/assets/registry';

const urls: string[] = [];
albedoLoader.load = async (url: string) => {
  urls.push(url);
  const t = new Texture();
  t.image = { width: url.endsWith('.low.webp') ? 512 : 1024, height: url.endsWith('.low.webp') ? 512 : 1024 };
  return t;
};
const path = 'public/assets/models/skinned/skin.civilian-man-a.lod0.webp';

afterEach(() => {
  for (const [p, refs] of figureAlbedoRefs()) for (let i = 0; i < refs; i++) releaseFigureAlbedo(p);
  setFigureAlbedoTier('high');
  urls.length = 0;
});

describe('shared figure albedo', () => {
  test('two registries share one texture; the last release disposes it', async () => {
    const a = new AssetRegistry(() => {}),
      b = new AssetRegistry(() => {});
    const [ta, tb] = await Promise.all([a.skinAlbedo(path), b.skinAlbedo(path)]);
    expect(ta).toBe(tb);
    expect(urls).toEqual(['/assets/models/skinned/skin.civilian-man-a.lod0.mid.webp']);
    expect(figureAlbedoMemory().count).toBe(1);
    const disposed = vi.fn();
    ta.addEventListener('dispose', disposed);
    await a.dispose();
    expect(figureAlbedoRefs().get(path)).toBe(1);
    await b.dispose();
    await Promise.resolve();
    await Promise.resolve();
    expect(disposed).toHaveBeenCalledOnce();
    expect(figureAlbedoRefs().has(path)).toBe(false);
  });

  test('LOW loads only the quarter-size sibling', async () => {
    setFigureAlbedoTier('low');
    const t = await acquireFigureAlbedo(path);
    expect(urls).toEqual(['/assets/models/skinned/skin.civilian-man-a.lod0.low.webp']);
    expect((t.image as { width: number }).width).toBe(512);
  });

  test('every manifest albedo ships its HIGH and LOW siblings', () => {
    const files = new Set(readdirSync('public/assets/models/skinned'));
    const paths = (manifest as { skinAlbedo?: Record<string, string> }[]).flatMap(d => Object.values(d.skinAlbedo ?? {}));
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths)
      for (const tier of ['high', 'low'] as const) expect(files.has(albedoUrl(p, tier).split('/').pop()!), `${p} ${tier}`).toBe(true);
  });
});
