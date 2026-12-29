import { expect, test } from 'vitest';
import { MeshBasicNodeMaterial, Texture } from 'three/webgpu';
import { torchGlowTexture } from '../../../src/render/actionAppearance';
import { GlowPuffs } from '../../../src/levels/L10/views/CureGlow';
import { Scene } from 'three';
import { Lighting } from '../../../src/render/Lighting';
import { eveningGrade, eveningProgress, eveningSun } from '../../../src/levels/L10/views/cureLighting';
import { cure } from '../../../src/levels/L10/district';

test('Evening light follows the route on a seek and stays at dusk in the off-route ending', () => {
  const lighting = new Lighting(new Scene());
  function sample(x: number, released = false) {
    const progress = eveningProgress(x, released);
    eveningSun(lighting, progress);
    eveningGrade(lighting, progress, x);
    expect(lighting.field.staticBrightness).toBe(lighting.lamps.brightness);
    return {
      sun: lighting.sun.intensity,
      height: lighting.direction.value.y,
      sky: lighting.fogColorA.value.getHex(),
      lamps: lighting.lamps.brightness,
      pools: lighting.field.strength.value,
      rim: lighting.heroRim.value,
    };
  }
  try {
    const start = sample(cure.start[0]);
    const middle = sample(cure.anchors["cure-industrial"][0]);
    const end = sample(cure.anchors["cure-console"][0]);
    expect(start.lamps).toBe(0);
    expect(middle.lamps).toBeGreaterThan(0);
    expect(middle.lamps).toBeLessThan(1);
    expect(end.lamps).toBe(1);
    expect(end.sun).toBeLessThan(middle.sun);
    expect(middle.sun).toBeLessThan(start.sun);
    expect(end.height).toBeLessThan(start.height);
    expect(end.rim).toBeGreaterThan(start.rim);
    expect(end.pools).toBeGreaterThan(start.pools);
    expect(end.sky).not.toBe(start.sky);
    expect(sample(cure.anchors["cure-industrial"][0])).toEqual(middle);
    expect(sample(0, true)).toEqual(end);

    // Leaving midway must not dim a subsequent district that reuses the rig.
    sample(cure.anchors["cure-industrial"][0]);
    lighting.set('night-run');
    expect(lighting.lamps.brightness).toBe(1);
    expect(lighting.field.staticBrightness).toBe(1);
  } finally {
    lighting.dispose();
  }
});

test('cure and torch sprites keep the default material map sampler through draw changes', () => {
  const puffs = new GlowPuffs(1, '#ffffff');
  const standard = new Texture();
  for (const map of [(puffs.material as MeshBasicNodeMaterial).map!, torchGlowTexture()]) {
    expect([map.type, map.format, map.minFilter, map.magFilter]).toEqual([
      standard.type,
      standard.format,
      standard.minFilter,
      standard.magFilter,
    ]);
    expect(map.generateMipmaps).toBe(true);
  }
  puffs.dispose();
});
