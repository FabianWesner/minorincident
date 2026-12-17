// Shared fitted-figure albedos (fal-integration): one texture per source map across registries, ref-counted, and LOW
// loads only the quarter-size sibling.
import { readdirSync } from 'node:fs';
import { passengerVariant } from '../../../src/render/characters/passengers';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { portraitCode } from '../../../src/render/characters/portrait';
import { renderedCrowdLook, writeCrowdAppearance } from '../../../src/render/characters/CrowdAppearance';
import { crowdAppearance } from '../../../src/data/crowdAppearance';
import { InstancedMesh, PerspectiveCamera, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, Texture } from 'three';
import { afterEach, describe, expect, test, vi } from 'vitest';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import {
  detailPortrait,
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

  test('only one nearby portrait promotes and the LOW switch drops it', async () => {
    const first = await acquireFigureAlbedo('one.portrait.webp');
    const second = await acquireFigureAlbedo('two.portrait.webp');
    const mesh = new InstancedMesh(undefined, undefined, 1);
    const eye = new PerspectiveCamera();
    const retire = vi.fn();
    first.addEventListener('dispose', retire);
    eye.position.z = 8;
    detailPortrait(first, mesh, eye);
    expect(urls).toHaveLength(2);
    eye.position.z = 1;
    detailPortrait(first, mesh, eye);
    detailPortrait(second, mesh, eye);
    await Promise.resolve();
    expect(urls.slice(2)).toEqual(['/one.portrait.webp']);
    expect(retire).toHaveBeenCalledOnce();
    setFigureAlbedoTier('low');
    await Promise.resolve();
    await Promise.resolve();
    expect((first.image as { width: number }).width).toBe(512);
    detailPortrait(first, mesh, eye);
    expect(urls.slice(3)).toEqual(['/one.portrait.low.webp', '/two.portrait.low.webp']);
  });

  test('every manifest albedo ships its HIGH and LOW siblings', () => {
    const files = new Set(readdirSync('public/assets/models/skinned'));
    const paths = (manifest as { skinAlbedo?: Record<string, string> }[]).flatMap(d => Object.values(d.skinAlbedo ?? {}));
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths)
      for (const tier of ['high', 'low'] as const) expect(files.has(albedoUrl(p, tier).split('/').pop()!), `${p} ${tier}`).toBe(true);
  });
});

test('portrait follows the entity while the existing outfit and accessory fields follow the look', () => {
  const tint = new InstancedBufferAttribute(new Float32Array(4), 4);
  const shirt = new Color(0.25, 0.5, 0.75);
  const look = crowdAppearance(19);
  const codes = new Set<number>();
  for (let id = 2; id <= 7; id++) {
    const code = portraitCode(id);
    codes.add(code);
    for (const burnt of [false, true]) {
      writeCrowdAppearance(tint, 0, 19, shirt, 3, true, burnt, code);
      expect(tint.getX(0)).toBe(0.25 + 2 * look.hair + 16 * 3 + 512 + (burnt ? 1024 : 0));
      expect(tint.getY(0)).toBe(0.5 + 2 * look.skin);
      expect(tint.getZ(0)).toBe(0.75 + 2 * look.trousers + 16 * crowdAppearance(522).shirt);
      expect(tint.getW(0)).toBe(portraitCode(id));
    }
  }
  expect(codes.size).toBe(6);
  expect(new Set([...codes].map(code => Math.floor(code / 48) % 3)).size).toBe(3);
});

test('each complexion can receive every badge and freckle combination', () => {
  const combinations = new Set<number>();
  for (let id = 1; id <= 1024; id++) {
    const code = portraitCode(id);
    combinations.add((code % 6) + 6 * Math.floor(code / 48));
  }
  expect(combinations.size).toBe(6 * 3 * 2);
});

test('a seated evacuee keeps the assigned shirt and look even when the actor id differs', () => {
  const actor = { id: 21, agent: { look: 19 }, appearance: { tint: '#6b517c' } } as EntitySnapshot;
  const variant = passengerVariant(actor.id, actor);
  const look = crowdAppearance(19);
  expect(Math.floor(variant.x / 2) % 8).toBe(look.hair);
  expect(Math.floor(variant.z / 2) % 8).toBe(look.trousers);
  expect(Math.floor(variant.z / 16)).toBe(crowdAppearance(522).shirt);
  expect(new Color(variant.x % 2, variant.y % 2, variant.z % 2).getHexString()).toBe('6b517c');
  expect(variant.w).toBe(portraitCode(actor.id));
});

test('fitted crowd probes report atlas colours without vertex tags and preserve scripted outfits', () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('_parts', new BufferAttribute(new Float32Array(4), 4));
  const shirt = new Color('#6b517c');
  const { hair, trousers } = crowdAppearance(19);
  for (const model of ['npc.civilian-man-b.aftermath', 'npc.civilian-woman-b.aftermath']) {
    expect(renderedCrowdLook(19, model, geometry, shirt, null)).toMatchObject({ hair, trousers, shirt: '6b517c' });
  }
  expect(renderedCrowdLook(19, 'npc.mia.aftermath', geometry, shirt, null)).toMatchObject({ hair: null, trousers: null, shirt: null });
});
