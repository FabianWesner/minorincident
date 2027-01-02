import { readingTicks } from '../sim/missions/kit/speechBubble';

/** `lineId`: of the mission's line, if it is one. */
type Line = { text: string; at: number; until: number; lineId?: string };

/** The line said during a film shot. It stands below the picture for its reading time at least, even if the film is skipped, and the speech bubble leaves it out. */
export class FilmLine {
  private line?: Line;
  /** Said by the game while a recording still speaks: they come up after it. */
  private waiting: Line[] = [];
  /** The recording of the line needs it up to here. */
  private voiced = 0;
  private readonly heard = new Set<string>();
  /** The player skipped the scene of these words: they may still be read, but nobody speaks them any more. */
  silent?: string;
  /** While the film runs. A skipped scene cuts its line short: it still stays until it can have been read. */
  say({ text, at, until, lineId }: Line, tick: number): void {
    if (this.line?.text === text && this.line.at <= tick) {
      this.line.until = Math.max(until, this.line.at + readingTicks(text), this.voiced);
      return;
    }
    if (tick >= until || this.waiting.some(line => line.text === text)) return;
    this.heard.add(text);
    const line = { text, lineId, at: Math.max(at, tick), until: Math.max(until, tick + readingTicks(text)) };
    if (this.line && this.voiced > tick) this.waiting.push(line);
    else this.show(line);
  }
  private show(line: Line | undefined): void {
    this.line = line;
    this.voiced = 0;
  }
  /** Keeps the line that is up until its recording has been heard. */
  hold(until: number): void {
    if (!this.line || !until) return;
    this.voiced = until;
    this.line.until = Math.max(this.line.until, until);
  }
  /** The line on screen. One that no longer `holds` leaves it as soon as nobody speaks it any more. */
  shown(tick: number, holds: (id: string) => boolean = () => true): Readonly<Line> | undefined {
    if (this.line?.lineId !== undefined && tick >= this.voiced && !holds(this.line.lineId)) this.show(undefined);
    // The last spoken word can also retire the current caption. Its successor must still get a turn.
    while (this.waiting.length && tick >= Math.max(this.voiced, this.line?.at ?? 0)) {
      const next = this.waiting.shift()!;
      if (next.lineId !== undefined && !holds(next.lineId)) continue;
      this.show({ ...next, at: tick, until: tick + Math.max(next.until - next.at, readingTicks(next.text)) });
      break;
    }
    return this.line && tick >= this.line.at && tick < this.line.until ? this.line : undefined;
  }
  at(tick: number): string | undefined {
    return this.shown(tick)?.text;
  }
  /** Said in this film or in an earlier one of this level: no bubble that waited meanwhile says it again. */
  said(line: Pick<Line, 'text'> | null | undefined): boolean {
    return !!line && this.heard.has(line.text);
  }
  skip(): void {
    if (this.line) this.silent = this.line.text;
    this.waiting = [];
    this.voiced = 0;
  }
  clear(): void {
    this.show(undefined);
    this.waiting = [];
    this.heard.clear();
  }
}
