import type { InputFrame } from '../core/InputFrame';
export interface Recording {
  version: 1 | 2 | 3;
  seed: number;
  level: string;
  checkpoint?: string;
  frames: InputFrame[];
}
/** Pure .ssrec recorder/player, usable in Node and browsers. Captures own their data. */
export class Recorder {
  private recording: Recording | null = null;
  private playback: Recording | null = null;
  private cursor = 0;
  start(meta: Omit<Recording, 'version' | 'frames'>): void {
    this.reset();
    this.recording = { version: 3, ...meta, frames: [] };
  }
  capture(frame: InputFrame): void {
    if (!this.recording) return;
    const recorded = structuredClone(frame);
    Recorder.removeLegacyCommands(recorded);
    this.recording.frames.push(recorded);
  }
  stop(): Recording {
    if (!this.recording) throw new Error('No recording in progress');
    const result = this.recording;
    this.recording = null;
    return result;
  }
  play(data: Recording): void {
    this.reset();
    this.playback = Recorder.parse(Recorder.serialize(data));
  }
  next(): InputFrame | null {
    return this.playback?.frames[this.cursor++] ?? null;
  }
  get playing(): boolean {
    return this.playback !== null;
  }
  reset(): void {
    this.recording = null;
    this.playback = null;
    this.cursor = 0;
  }
  static serialize(data: Recording): string {
    return JSON.stringify(data);
  }
  /** Old recordings remain readable, but their pointer navigation and foot-lock commands are inert. */
  private static removeLegacyCommands(frame: InputFrame): void {
    delete frame.moveTarget;
    delete frame.attackTarget;
    delete frame.pointerGround;
    delete frame.pointerTarget;
    delete frame.attackInPlace;
  }
  static parse(text: string): Recording {
    const data: Recording = JSON.parse(text);
    const vector = (v: { x: number; z: number }): boolean => Boolean(v) && Number.isFinite(v.x) && Number.isFinite(v.z);
    const button = (b: InputFrame['left']): boolean =>
      Boolean(b) && typeof b.down === 'boolean' && typeof b.held === 'boolean' && typeof b.up === 'boolean';
    if (
      !data ||
      ![1, 2, 3].includes(data.version) ||
      !Number.isSafeInteger(data.seed) ||
      typeof data.level !== 'string' ||
      (data.checkpoint !== undefined && typeof data.checkpoint !== 'string') ||
      !Array.isArray(data.frames) ||
      data.frames.some(
        f =>
          !f ||
          !vector(f.move) ||
          (f.aim !== null && !vector(f.aim)) ||
          (f.aimPoint != null && !vector(f.aimPoint)) ||
          (f.moveTarget != null && !vector(f.moveTarget)) ||
          (f.attackTarget != null &&
            (!Number.isSafeInteger(f.attackTarget.id) || f.attackTarget.id < 1 || !['LEFT', 'RIGHT'].includes(f.attackTarget.side))) ||
          (f.selectorSide != null && !['LEFT', 'RIGHT'].includes(f.selectorSide)) ||
          (f.cancelMove !== undefined && typeof f.cancelMove !== 'boolean') ||
          (f.pointerGround !== undefined && typeof f.pointerGround !== 'boolean') ||
          ![null, 'pointer', 'keyboard', 'touch', 'assist'].includes(f.aimSource) ||
          !button(f.left) ||
          !button(f.right) ||
          ![-1, 0, 1].includes(f.selector) ||
          typeof f.interact !== 'boolean' ||
          typeof f.pause !== 'boolean',
      )
    )
      throw new Error('Invalid .ssrec recording');
    for (const frame of data.frames) {
      Recorder.removeLegacyCommands(frame);
      if (data.version < 3) frame.legacyWeaponOrder = true;
      if (data.version === 1 && frame.selectedWeaponKey !== undefined) {
        frame.selectedLegacyWeaponKey = frame.selectedWeaponKey;
        delete frame.selectedWeaponKey;
      }
      if (data.version === 2 && frame.selectedWeaponKey !== undefined) {
        frame.selectedPositionWeaponKey = frame.selectedWeaponKey;
        delete frame.selectedWeaponKey;
      }
    }
    data.version = 3;
    return data;
  }
}
