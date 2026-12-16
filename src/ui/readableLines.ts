import { readingTicks } from '../sim/missions/kit/speechBubble';

/** One spoken line as the mission state records it (`at`/`until` in sim ticks). */
export interface SpokenLine {
  id: number;
  text: string;
  at: number;
  until: number;
}

/** Ticks the bubble fades out after its display end; the next queued line starts after the fade. */
export const lineFadeOutTicks = 15;
/** Lines waiting behind an unread one; older waiting lines are dropped past this. */
const maxQueued = 3;

const keyOf = (line: SpokenLine) => `${line.id}|${line.at}|${line.text}`;

/**
 * Display schedule of the story bubble (presentation only; the sim record is never changed).
 * PO 2026-12-16: "After I delivered the package, there was a speech bubble, but only visible for a fraction of a second.
 * I couldn't read what it says." A skip press cut the sim line to one tick. Every line now stays on screen for at least its
 * reading time from the moment it is shown, however early the sim ends it, and a line that arrives while another is still
 * unread waits in a short queue instead of replacing it. Returns the line to draw with its display `at`/`until`.
 */
export class ReadableLines {
  private shown: (SpokenLine & { key: string }) | null = null;
  private queue: (SpokenLine & { key: string })[] = [];
  private lastTick = -1;

  reset(): void {
    this.shown = null;
    this.queue = [];
    this.lastTick = -1;
  }

  update(tick: number, say: SpokenLine | null | undefined): SpokenLine | undefined {
    // A restore or a new level runs the clock back: nothing on screen belongs to the new timeline.
    if (tick < this.lastTick) this.reset();
    this.lastTick = tick;
    // The scene cleared its line (scene cut, restore): drop what still waits, but let the shown line finish.
    if (say === null) this.queue = [];
    else if (say) this.offer(tick, say);
    if (this.shown && tick >= this.shown.until + lineFadeOutTicks) {
      const next = this.queue.shift();
      this.shown = next ? this.show(next, tick) : null;
    }
    return this.shown ?? undefined;
  }

  private offer(tick: number, say: SpokenLine): void {
    const key = keyOf(say);
    // The same record: follow the sim when it holds the line longer (never shorter than the reading time).
    if (this.shown?.key === key) {
      this.shown.until = Math.max(this.shown.until, say.until);
      return;
    }
    const queued = this.queue.find(q => q.key === key);
    if (queued) {
      queued.until = Math.max(queued.until, say.until);
      return;
    }
    // A record first seen after its reading time has passed (loaded save, a long hidden HUD) is not news.
    if (tick >= say.at + readingTicks(say.text) || tick < say.at) return;
    const line = { ...say, key };
    // A repeat of the line on screen (same speaker, same words) refreshes it rather than queueing a copy.
    if (this.shown && this.shown.id === say.id && this.shown.text === say.text) {
      this.shown = { ...this.shown, key, until: Math.max(this.shown.until, say.until, tick + readingTicks(say.text)) };
      return;
    }
    if (this.shown && tick < this.shown.until + lineFadeOutTicks) {
      this.queue.push(line);
      if (this.queue.length > maxQueued) this.queue.shift();
      return;
    }
    this.shown = this.show(line, line.at);
  }

  /** Shows `line` from `at` (its own start, or the tick a queued line leaves the queue) for its sim span, at least its reading time. */
  private show(line: SpokenLine & { key: string }, at: number): SpokenLine & { key: string } {
    return { ...line, at, until: at + Math.max(line.until - line.at, readingTicks(line.text)) };
  }
}
