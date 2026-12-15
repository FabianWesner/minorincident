/** Anti-spam for vehicle hits and run-overs: a pack under the wheels reads as several separate thumps, never a buzz.
 * Thumps stay at least 60 ms apart and at most five land in any 0.6 s; each further one in that window is a little
 * quieter and pitched apart so overlapping bodies stay distinct. Times are audio-context seconds. */
export const vehicleHitPacing = { gapS: 0.06, windowS: 0.6, max: 5, gains: [1, 0.88, 0.78, 0.7, 0.64], rates: [1, 0.91, 1.08, 0.95, 1.04] };

export class VehicleHitPacer {
  private readonly times: number[] = [];
  /** Gain and playback-rate multipliers for a hit at `now`, or null when it is dropped. */
  next(now: number): { gain: number; rate: number } | null {
    const p = vehicleHitPacing;
    while (this.times.length && now - this.times[0] >= p.windowS) this.times.shift();
    const last = this.times.at(-1);
    if ((last !== undefined && now - last < p.gapS) || this.times.length >= p.max) return null;
    const index = this.times.length;
    this.times.push(now);
    return { gain: p.gains[index], rate: p.rates[index] };
  }
  reset(): void {
    this.times.length = 0;
  }
}
