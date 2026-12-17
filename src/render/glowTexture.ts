import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three/webgpu';

/** White sprite with a procedural alpha profile in normalized coordinates. */
export function glowTexture(alpha: (u: number, v: number) => number): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      data[(y * size + x) * 4 + 3] = Math.round(alpha(u, v) * 255);
    }
  // Three shares the material.map reference across draws. Nearest-only
  // DataTexture defaults would drop its WGSL sampler during shader builds.
  const map = new DataTexture(data, size, size, RGBAFormat);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
