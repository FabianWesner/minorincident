import { readingTicks } from '../sim/missions/kit/speechBubble';

/** When a line may be said (`StoryPresentation.lines`), here with the world already filled in. A line without a rule waits its turn. */
export interface LineRule {
  /** Goes before what is not urgent, and takes over from it as soon as that could be read at all. */
  readonly urgent?: boolean;
  /** Longer than this, in ticks, it does not wait behind others: it is dropped unsaid. */
  readonly waits?: number;
  /** What it says is still the case. If not, it is dropped, or leaves the screen to the next one. */
  readonly holds?: () => boolean;
}

/** One spoken line as the mission state records it (`at`/`until` in sim ticks; `id` a speaker entity or a subtitle line id). */
export interface SpokenLine<Id extends number | string = number> {
  id: Id;
  text: string;
  at: number;
  until: number;
}

/** A line for the voice. */
export interface VoicedLine extends SpokenLine<string> {
  /** Who says it, where he stands in the game; without him it comes from nowhere in particular (radio). */
  speaker?: number;
  /** It belongs to a film: the camera is with him, so he is heard close by wherever he stands. */
  film?: boolean;
}

/** Ticks the bubble fades out after its display end; the next queued line starts after the fade. */
export const lineFadeOutTicks = 15;
/** Lines waiting behind an unread one; older waiting lines are dropped past this. */
const maxQueued = 3;
/** Behind a recording, which takes its own time, one more line may wait: the scene keeps the lines it had without the recording. */
const maxQueuedBehindVoice = 4;
/** A line first seen more than this after it was said starts its reading time when it is first seen. */
const lateTicks = 10;

/** The voice of the subtitle on screen (the recordings live in the audio service). */
export interface LineVoice {
  /** The line has a recording that can play now. */
  has(lineId: string): boolean;
  /** The id of the line with these words. */
  lineOf(text: string): string | undefined;
  /** Called every frame with the line on screen; returns the tick until which its recording still needs it there (0 = none). */
  speak(line: VoicedLine | undefined): number;
  /** Every frame with the speech bubble: speaks it and keeps it up for as long as that takes. `filmed`: the film says it. */
  bubble(lines: ReadableLines, say: SpokenLine | undefined, drawn: boolean, filmed: boolean): void;
  /** The scene of these words was skipped: whoever says them falls silent, the text may still be read. */
  hush(text: string): void;
  /** The game went back to a checkpoint: nobody speaks on, and lines already heard may be said again. */
  forget(): void;
  /** The line belongs to a place the courier has left: it goes on as text and yields to the lines of where she is now. */
  left(lineId: string): boolean;
}

const keyOf = (line: SpokenLine<number | string>): string => `${line.id}|${line.at}|${line.text}`;
/** The tick a line was said, whenever it was shown. */
const saidAt = (key: string): number => Number(key.split('|', 2)[1]);

/**
 * Display schedule of the story bubble (presentation only; the sim record is never changed).
 * PO 2026-12-16: "After I delivered the package, there was a speech bubble, but only visible for a fraction of a second.
 * I couldn't read what it says." A skip press cut the sim line to one tick. Every line now stays on screen for at least its
 * reading time from the moment it is shown, however early the sim ends it, and a line that arrives while another is still
 * unread waits in a short queue instead of replacing it. Returns the line to draw with its display `at`/`until`.
 * `null` means the scene cleared its line (waiting lines are dropped); `undefined` means no line right now.
 */
export class ReadableLines<Id extends number | string = number> {
  private shown: (SpokenLine<Id> & { key: string }) | null = null;
  private heldUntil = 0;
  private queue: (SpokenLine<Id> & { key: string })[] = [];
  private lastTick = -1;
  /** Lines dropped unread because too many waited. */
  readonly lost = new Set<string>();
  /**
   * `keep`: waiting lines that are dropped last when the queue overflows (those with a recording).
   * `parked`: waiting lines that take nobody's place in the queue (those of a place the courier has left).
   * `rule`: what the level says about a line.
   */
  constructor(
    private readonly keep: (id: Id) => boolean = () => false,
    private readonly parked: (id: Id) => boolean = () => false,
    private readonly rule: (id: Id) => LineRule | undefined = () => undefined,
  ) {}

  /** Keeps the shown line up to `until` while its recording plays; the lines behind it wait. */
  hold(until: number): void {
    this.heldUntil = until;
    if (this.shown) this.shown.until = Math.max(this.shown.until, until);
  }
  reset(): void {
    this.heldUntil = 0;
    this.shown = null;
    this.queue = [];
    this.lastTick = -1;
    this.lost.clear();
  }
  /**
   * Goes on to the line `ahead` shows if that one was said later than ours; the line it replaces does not come back. A
   * parked line only follows one that was on screen for the shortest reading time, and skips none that waits before it.
   */
  catchUp(ahead: ReadableLines<Id>): SpokenLine<Id> | undefined {
    const line = ahead.shown;
    if (!line || !this.shown || saidAt(line.key) <= saidAt(this.shown.key)) return this.shown ?? undefined;
    const early = this.lastTick - this.shown.at < readingTicks('') || this.queue.some(q => saidAt(q.key) < saidAt(line.key));
    if (!this.parked(line.id) || !early) {
      this.queue = this.queue.filter(q => q.key !== line.key);
      this.heldUntil = 0;
      this.shown = this.parked(line.id) ? this.show(line, this.lastTick) : { ...line };
    }
    return this.shown;
  }
  private unread(line: SpokenLine<Id>): boolean {
    return this.lastTick - line.at < readingTicks(line.text);
  }
  /** Takes out the lines that have been said elsewhere (in a film). */
  drop(said: (line: SpokenLine<Id>) => boolean): void {
    this.queue = this.queue.filter(q => !said(q));
    if (!this.shown || !said(this.shown)) return;
    this.shown = null;
    this.heldUntil = 0;
  }
  /** Removes the parked lines named in `lost`. */
  forget(lost: ReadonlySet<string>): void {
    this.queue = this.queue.filter(q => !(this.parked(q.id) && lost.has(q.key)));
  }
  /**
   * A checkpoint saved at `savedTick` was restored: what was said later will be said again and goes, what was said before
   * and is still unread starts over. `restated` is the line the restored mission itself shows.
   */
  rewind(savedTick: number, restated?: Id): void {
    const unread = [...(this.shown && this.unread(this.shown) ? [this.shown] : []), ...this.queue].filter(
      q => saidAt(q.key) <= savedTick && q.id !== restated,
    );
    this.heldUntil = 0;
    this.shown = null;
    this.queue = unread;
  }

  /**
   * `drawn` = the line returned is actually on screen this frame. While it is not (a story shot or the ending hides the
   * HUD), the shown line's clock is held, so a line said under a HUD-hiding shot keeps its whole reading time for when it
   * can be seen again.
   */
  update(tick: number, say: SpokenLine<Id> | null | undefined, drawn = true): SpokenLine<Id> | undefined {
    // A restore or a new level runs the clock back: nothing on screen belongs to the new timeline.
    if (tick < this.lastTick) this.reset();
    if (!drawn && this.shown && this.lastTick >= 0) {
      this.shown.at += tick - this.lastTick;
      this.shown.until += tick - this.lastTick;
    }
    this.lastTick = tick;
    this.queue = this.queue.filter(q => this.stands(q, tick));
    if (!this.shown && this.queue.length) this.shown = this.show(this.queue.shift()!, tick);
    // The scene cleared its line (scene cut, restore): drop what still waits, but let the shown line finish.
    if (say === null) this.queue = [];
    else if (say) this.offer(tick, say);
    if (drawn) this.giveWay(tick);
    // Once the sim has moved on (line replaced, cleared or expired), the shown line keeps only its reading time.
    if (this.shown && (!say || keyOf(say) !== this.shown.key))
      this.shown.until = Math.min(this.shown.until, Math.max(this.shown.at + readingTicks(this.shown.text), this.heldUntil, tick));
    if (this.shown && tick >= this.shown.until + lineFadeOutTicks) {
      const next = this.queue.shift();
      this.heldUntil = 0;
      this.shown = next ? this.show(next, tick) : null;
    }
    return this.shown ?? undefined;
  }

  /** Neither overtaken nor too late: it may still be said. */
  private stands({ id, key }: { id: Id; key: string }, tick: number): boolean {
    return tick - saidAt(key) <= (this.rule(id)?.waits ?? Infinity) && this.holds(id);
  }
  private holds(id: Id): boolean {
    return this.rule(id)?.holds?.() ?? true;
  }
  /**
   * The next line comes at once if it is urgent or the one on screen has been overtaken. Everybody else keeps the reading
   * time: a line that still holds has stood long enough to be taken in, and it comes back for the rest. Only an urgent line
   * breaks off a voice.
   */
  private giveWay(tick: number): void {
    const { shown, queue } = this;
    if (!shown || !queue.length) return;
    const over = !this.holds(shown.id),
      urgent = !!this.rule(queue[0].id)?.urgent;
    if (!(over ? urgent || tick >= this.heldUntil : urgent && !this.rule(shown.id)?.urgent)) return;
    if (!(over && urgent) && tick - shown.at < readingTicks('')) return;
    const unread = !over && this.unread(shown);
    this.heldUntil = 0;
    this.shown = this.show(queue.shift()!, tick);
    if (unread) queue.unshift(shown);
  }

  private offer(tick: number, say: SpokenLine<Id>): void {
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
    if (tick >= Math.max(say.until, say.at + readingTicks(say.text)) || tick < say.at) return;
    const line = { ...say, key };
    if (!this.stands(line, tick)) return;
    // A repeat of the line on screen (same speaker, same words) refreshes it rather than queueing a copy.
    if (this.shown && this.shown.id === say.id && this.shown.text === say.text) {
      this.shown = { ...this.shown, key, until: Math.max(this.shown.until, say.until, tick + readingTicks(say.text)) };
      return;
    }
    // One that still waits comes first, even if the shown line ends in this very tick.
    if (this.shown && (tick < this.shown.until + lineFadeOutTicks || this.queue.length)) {
      const behind = this.rule(say.id)?.urgent ? this.queue.findIndex(q => !this.rule(q.id)?.urgent) : -1;
      this.queue.splice(behind < 0 ? this.queue.length : behind, 0, line);
      const waiting = this.queue.filter(q => !this.parked(q.id)),
        most = this.keep(this.shown.id) || waiting.some(q => this.keep(q.id)) ? maxQueuedBehindVoice : maxQueued;
      if (waiting.length > most) {
        const dropped = waiting.find(q => !this.keep(q.id) && !this.rule(q.id)?.urgent) ?? waiting[0];
        this.lost.add(dropped.key);
        this.queue.splice(this.queue.indexOf(dropped), 1);
      }
      return;
    }
    // A line first drawn late (the HUD was hidden by a story beat when it was said) gets its full reading time from now.
    this.shown = this.show(line, tick - line.at > lateTicks ? tick : line.at);
  }

  /** Shows `line` from `at` (its own start, or the tick a queued line leaves the queue) for its sim span, at least its reading time. */
  private show(line: SpokenLine<Id> & { key: string }, at: number): SpokenLine<Id> & { key: string } {
    return { ...line, at, until: at + Math.max(line.until - line.at, readingTicks(line.text)) };
  }
}
