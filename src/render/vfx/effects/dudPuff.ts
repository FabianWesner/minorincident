import type { Rng } from '../../../core/Rng';
import { particleShape, type FxPool } from '../FxPool';
/** Small impact puffs share this entry point (Vfx.ts is at its size budget). */
export { propImpact } from './propImpact';

/** A rocket that struck before arming (combat.dud): a dull grey puff and a few sparks where it hit, so the shot is not lost. */
export function dudPuff(particles: FxPool, rng: Rng, now: number, at: { x: number; y: number; z: number }): void {
  for (let i = 0; i < 6; i++) {
    const a = rng.next() * Math.PI * 2;
    particles.spawn(
      now,
      0.7 + rng.next() * 0.4,
      at.x,
      at.y,
      at.z,
      Math.cos(a) * 0.8,
      0.6 + rng.next() * 0.5,
      Math.sin(a) * 0.8,
      0.55 + rng.next() * 0.3,
      particleShape.smoke,
      0x5d5650,
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = rng.next() * Math.PI * 2,
      s = 2 + rng.next() * 3;
    particles.spawn(
      now,
      0.25,
      at.x,
      at.y,
      at.z,
      Math.cos(a) * s,
      1 + rng.next() * 2,
      Math.sin(a) * s,
      0.12,
      particleShape.spark,
      0xffc070,
      6,
    );
  }
}
