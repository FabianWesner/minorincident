/** Held equipment poses and the shared procedural torch glow texture. */
import { DataTexture, RGBAFormat } from 'three/webgpu';

const restTilt = 0.9;
const tiltRetentionPerTick = 0.75;

/** Count simulated time once, including when a frozen tick draws twice. */
export function gripTilt(current: number, lastTick: number, tick: number, resting: boolean, angle = restTilt) {
  const target = resting ? angle : 0;
  if (lastTick < 0 || lastTick > tick) return target;
  return target + (current - target) * tiltRetentionPerTick ** (tick - lastTick);
}

export const holsters = {
  back: { rot: [0, 0, 2.2] as const, pos: [-0.14, 0.02, 0] as const },
  hip: { rot: [0, 0, -0.3] as const, pos: [0.02, -0.05, 0.2] as const },
};

let torchGlowMap: DataTexture | null = null;
/** Soft round lens flare: a smooth hot core fading to nothing, generated once (no DOM needed). */
export function torchGlowTexture(): DataTexture {
  if (torchGlowMap) return torchGlowMap;
  const n = 64,
    data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = ((x + 0.5) / n) * 2 - 1,
        v = ((y + 0.5) / n) * 2 - 1,
        a = Math.max(0, 1 - Math.hypot(u, v)) ** 2.4;
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  torchGlowMap = new DataTexture(data, n, n, RGBAFormat);
  torchGlowMap.needsUpdate = true;
  return torchGlowMap;
}
