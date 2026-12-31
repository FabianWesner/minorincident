import { readingTicks } from '../sim/missions/kit/speechBubble';

type Line = { text: string; at: number; until: number };

/** The line said during a film shot. It stands below the picture for its reading time at least, even if the film is skipped, and the speech bubble leaves it out. */
export class FilmLine {
  private line?: Line;
  private readonly heard = new Set<string>();
  /** While the film runs. A skipped scene cuts its line short: it still stays until it can have been read. */
  say({ text, at, until }: Line, tick: number): void {
    if (this.line?.text === text && this.line.at <= tick) {
      this.line.until = Math.max(until, this.line.at + readingTicks(text));
      return;
    }
    if (tick >= until) return;
    this.heard.add(text);
    this.line = { text, at: Math.max(at, tick), until: Math.max(until, tick + readingTicks(text)) };
  }
  at(tick: number): string | undefined {
    return this.line && tick >= this.line.at && tick < this.line.until ? this.line.text : undefined;
  }
  /** Said in this film or in an earlier one of this level: no bubble that waited meanwhile says it again. */
  said(line: Pick<Line, 'text'> | null | undefined): boolean {
    return !!line && this.heard.has(line.text);
  }
  clear(): void {
    this.line = undefined;
    this.heard.clear();
  }
}
