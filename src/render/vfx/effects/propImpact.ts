import type { GameEvent } from '../../../sim/world/types';
import { particleShape } from '../FxPool';
import type { VfxGore } from './VfxGore';
import type { VfxState } from './VfxState';

/** Chip colours of a rammed prop by its sound material. */
const chipColors: Partial<Record<string, number>> = {
  wood: 0x9a6a3c,
  metal: 0x8d9296,
  plastic: 0x4f8a5b,
  glass: 0xcfe6ee,
  rubber: 0xe8662b,
  sandbag: 0xb9a57c,
};

/**
 * l9-impact-feel (PO 2026-12-17: "the things should just go flying"): a vehicle ram (prop.impact, impulse >= 20) bursts chips of the
 * prop's material off the impact point, metal and glass strike sparks, and a dust puff kicks up; a flung prop landing (impulse 8)
 * kicks dust where it comes down. Render RNG only.
 */
export function propImpact(state: VfxState, gore: VfxGore, event: Extract<GameEvent, { type: 'prop.impact' }>): void {
  if (!state.enabled) return;
  const { particles, rng, time: now, world } = state,
    low = state.quality === 'low';
  const { x, z } = event.position,
    ground = world.systems.districts?.groundHeight(x, z) ?? 0,
    ram = event.impulse >= 20,
    y = Math.max(ground + 0.3, event.position.y ?? 0.5);
  if (ram) {
    const power = Math.min(1.6, event.impulse / 40);
    gore.burst(x, y, z, chipColors[event.material] ?? 0x8a7a66, Math.round(14 * power), 0.09, 0.9, 9.81, 0, 2.2 * power, 2.5);
    if (event.material === 'metal' || event.material === 'glass')
      gore.burst(x, y, z, 0xffd27a, Math.round(16 * power), 0.05, 0.4, 9.81, particleShape.spark, 2.6, 3.5);
  }
  const puffs = low ? (ram ? 4 : 2) : ram ? 9 : 5;
  for (let i = 0; i < puffs; i++) {
    const a = (i / puffs) * Math.PI * 2 + rng.next() * 0.5,
      v = (ram ? 1.6 : 0.9) + rng.next() * 0.8;
    particles.spawn(
      now,
      0.7 + rng.next() * 0.3,
      x,
      ground + 0.15,
      z,
      Math.cos(a) * v,
      0.35,
      Math.sin(a) * v,
      ram ? 1.2 : 0.8,
      particleShape.smoke,
      0xa8977f,
      -0.15,
    );
  }
}
