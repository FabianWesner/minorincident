/** Cab instrument mapping (pure, unit-tested): speed to the speedometer needle, heading to the compass card. */

/** Full scale of the speedometer dial (km/h). */
export const speedRange = 100;
/** The dial sweeps from 0.72π (lower left) through the top to 2.28π (lower right), clockwise on the canvas. */
const sweepStart = 0.72 * Math.PI,
  sweep = 1.56 * Math.PI;

/** Canvas angle (radians, 0 = right, clockwise) of the speedometer needle for a speed in km/h, pinned at both stops. */
export function needleAngle(kmh: number): number {
  return sweepStart + sweep * Math.max(0, Math.min(1, kmh / speedRange));
}

/** Compass bearing in degrees (0 = north, 90 = east) of a sim yaw (yaw 0 faces +X = east, π/2 faces -Z = north). */
export function bearing(yaw: number): number {
  const deg = 90 - (yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Rotation of the compass card (radians, canvas clockwise): the card turns against the heading so the lubber line at
 * the top reads the bearing, like a vehicle's magnetic compass. */
export function cardRotation(yaw: number): number {
  return (-bearing(yaw) * Math.PI) / 180;
}

/** Needle that follows the readout with a short lag and a faint engine tremble (presentation only). */
export class SpeedNeedle {
  value = 0;
  /** Advance by `seconds` towards `kmh`; `tremble` (0..1) adds an idle/engine shiver of at most ±0.6 km/h. */
  step(kmh: number, seconds: number, time: number, tremble: number): number {
    this.value += (kmh - this.value) * (1 - Math.exp(-6 * Math.max(0, seconds)));
    const shiver = tremble * 0.6 * Math.sin(time * 29) * Math.sin(time * 7.3);
    return Math.max(0, this.value + shiver);
  }
}
