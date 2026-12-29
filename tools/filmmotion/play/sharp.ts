// How many pixels the picture gets: sharp on a good screen, never more than the graphics chip keeps up with, and sharp again after a stutter that had other causes.
/** Most pixels, fewest pixels, too slow below, at full pace above (frames per second). */
const top = 3.4e6, least = 6e5, slow = 42, full = 56;
/** Up by so much at a time: 7 % in width, not seen as a jump. */
const step = 1.15;

export class Sharp {
  /** Pixels allowed now. */
  most = top;
  /** Seconds at full pace before the first step up, longer after each setback. The steps after it follow as soon as the last one has proved good. */
  patience = 5;
  /** No further tries: this device showed that more is too much, or it stutters again and again. */
  settled = false;
  private last = 0; private from = 0; private n = 0; private good = 0; private drops = 0; private refused = 0;
  /** What was allowed before a step up that is still on trial. */
  private before = 0;
  /** On the way up. */
  private rising = false;
  private dropped = -1e9;

  /** Each frame. `idle`: the pace says nothing just now. `size`: pixels the screen asks for. True: the picture has to be measured out anew. */
  frame(now: number, idle: boolean, size: number) {
    // Two seconds to settle, then a second and a half of counting.
    if (now - this.last > 400 || idle) (this.from = now + 2000), (this.n = 0), (this.good = 0);
    this.last = now;
    if (now < this.from || ++this.n < 2 || now - this.from <= 1500) return false;
    const span = now - this.from, fps = (this.n * 1000) / span, was = this.most;
    this.n = 0; this.from = now;
    if (this.before && fps < full) {
      // The step up was too much, or something else came between: back, and wait longer.
      this.most = Math.min(this.before, fps < slow ? this.less(fps, size) : this.before);
      this.setback(++this.refused > 2);
    } else if (fps < slow && this.most > least) {
      this.most = this.less(fps, size);
      // One long stutter drops it several times and counts once.
      if (now - this.dropped > 8000) this.setback(++this.drops > 4);
      this.dropped = now; this.good = 0;
    } else if (fps < full) (this.good = 0), (this.rising = false);
    else {
      this.good += span / 1000; this.before = 0;
      if (!this.settled && this.most < Math.min(size, top) && (this.rising || this.good >= this.patience)) (this.rising = true), (this.before = this.most), (this.most = Math.min(top, this.most * step)), (this.good = 0);
    }
    // The new picture gets a second to settle.
    if (this.most !== was) this.from = now + 1000;
    return this.most !== was;
  }
  private less(fps: number, size: number) { return Math.max(least, Math.min(this.most, size) * Math.max(0.5, fps / 60)); }
  private setback(enough: boolean) { this.before = 0; this.good = 0; this.rising = false; this.patience *= 2; this.settled ||= enough; }
}
