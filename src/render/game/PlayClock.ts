/** What the pictures need to know of the level's clock. */
export class PlayClock {
  /** Seconds of running play since the level loaded (menus/briefing/pause excluded). */
  seconds = 0;
  private last?: number;
  private held = true;
  /** After each step of the clock, with the tick the world is at. */
  step(tick: number): void {
    this.held = this.last === undefined || tick === this.last;
    this.last = tick;
  }
  /** The clock goes on while a mission briefing, a film or a result card holds the world, and with it the
   * fraction between two ticks. Nothing has moved since the last tick then: blended by that fraction, every
   * figure went back and forth over its last step, up to sixty times a second. A world that stands still is
   * drawn where it is. The camera keeps the fraction, because it moves on. */
  blend(alpha: number): number {
    return this.held ? 1 : alpha;
  }
  reset(): void {
    this.seconds = 0;
    this.last = undefined;
    this.held = true;
  }
}
