import { ReadableLines, type LineRule, type LineVoice, type SpokenLine } from './readableLines';
import { presentationOf } from '../presentation/levelPresentation';
import { ticks } from '../core/maths';
import type { SimWorld } from '../sim/root/SimWorld';

/** What the level declares about this line, for this world. */
export function lineRule(world: SimWorld, id: string): LineRule | undefined {
  const rule = presentationOf(world).story?.line?.(world, id);
  return rule && { urgent: rule.urgent, waits: rule.waitsS === undefined ? undefined : ticks(rule.waitsS), holds: () => rule.holds?.(world) ?? true };
}

/**
 * The story subtitle: spoken lines hold their text, so a scene with recordings runs longer than its text alone. That is
 * right while the courier stands in the scene. Once she has left it (`LineVoice.left`), the captions catch up with the
 * schedule without recordings: the rest of the scene is plain text, and the lines of the place she is in now are not late.
 */
export class StoryCaptions {
  private readonly spoken: ReadableLines<string>;
  /** The same lines at reading pace, without any recording. */
  private readonly read: ReadableLines<string>;
  constructor(
    private readonly voice: () => LineVoice | undefined,
    rule?: (id: string) => LineRule | undefined,
  ) {
    const left = (id: string): boolean => !!this.voice()?.left(id);
    this.spoken = new ReadableLines<string>(id => !left(id) && !!this.voice()?.has(id), left, rule);
    this.read = new ReadableLines<string>(undefined, undefined, rule);
  }
  update(tick: number, say: SpokenLine<string> | undefined, drawn = true): SpokenLine<string> | undefined {
    this.read.update(tick, say, drawn);
    const shown = this.spoken.update(tick, say, drawn);
    this.spoken.forget(this.read.lost);
    return shown && this.voice()?.left(shown.id) ? this.spoken.catchUp(this.read) : shown;
  }
  /** See `ReadableLines.drop`. */
  drop(said: (line: SpokenLine<string>) => boolean): void {
    this.spoken.drop(said);
    this.read.drop(said);
  }
  hold(until: number): void {
    this.spoken.hold(until);
  }
  reset(): void {
    this.spoken.reset();
    this.read.reset();
  }
  /** See `ReadableLines.rewind`. */
  rewind(savedTick: number, restated?: string): void {
    this.spoken.rewind(savedTick, restated);
    this.read.rewind(savedTick, restated);
  }
}
