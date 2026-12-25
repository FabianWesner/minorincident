import { ReadableLines, type LineVoice, type SpokenLine } from './readableLines';

/**
 * The story subtitle: spoken lines hold their text, so a scene with recordings runs longer than its text alone. That is
 * right while the courier stands in the scene. Once she has left it (`LineVoice.left`), its remaining lines go on as plain
 * text and every line of the place she is in now appears when it would have appeared had nobody spoken.
 */
export class StoryCaptions {
  private readonly spoken: ReadableLines<string>;
  /** The same lines at reading pace, without any recording. */
  private readonly read = new ReadableLines<string>();
  constructor(private readonly voice: () => LineVoice | undefined) {
    const left = (id: string): boolean => !!this.voice()?.left(id);
    this.spoken = new ReadableLines<string>(id => !left(id) && !!this.voice()?.has(id), left);
  }
  update(tick: number, say: SpokenLine<string> | undefined): SpokenLine<string> | undefined {
    const read = this.read.update(tick, say),
      shown = this.spoken.update(tick, say),
      voice = this.voice();
    this.spoken.forget(this.read.lost);
    if (!shown || !read || !voice?.left(shown.id) || voice.left(read.id)) return shown;
    this.spoken.overtake(read, this.read.shownKey);
    return read;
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
