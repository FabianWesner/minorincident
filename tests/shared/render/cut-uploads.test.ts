import { DataTexture, HalfFloatType, RGBAFormat } from 'three';
import { expect, test, vi } from 'vitest';
import { installTextureRanges } from '../../../src/render/TextureRanges';

test('streamed face rows use half-float byte strides and a new allocation gets the whole atlas', () => {
  const writeTexture = vi.fn(), cold = vi.fn(), data = { texture: {} };
  const backend = { device: { queue: { writeTexture } }, get: () => data, updateTexture: cold };
  installTextureRanges(backend);
  const pixels = Uint16Array.from({ length: 128 }, (_, i) => i);
  const texture = new DataTexture(pixels, 4, 8, RGBAFormat, HalfFloatType);
  texture.addUpdateRange(16, 16);
  backend.updateTexture(texture, {});
  expect(cold).toHaveBeenCalledOnce();
  texture.addUpdateRange(32, 32);
  texture.addUpdateRange(48, 32);
  backend.updateTexture(texture, {});
  expect(writeTexture).toHaveBeenCalledExactlyOnceWith(
    { texture: data.texture, origin: { x: 0, y: 2, z: 0 } },
    pixels.subarray(32, 80),
    { bytesPerRow: 32 },
    { width: 4, height: 3, depthOrArrayLayers: 1 },
  );
  data.texture = {};
  texture.addUpdateRange(64, 16);
  backend.updateTexture(texture, {});
  expect(cold).toHaveBeenCalledTimes(2);
  texture.dispose();
});
