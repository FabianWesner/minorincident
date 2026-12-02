import type { InputFrame, Scheme } from '../core/InputFrame';
import { decodeLog, InputLogEncoder } from '../telemetry/codec';

/** Local recording adapter over MIR1 telemetry chunks; browser test tooling shares the production input codec. */
export interface Recording {
  format: 'MIR1';
  seed: number;
  level: string;
  checkpoint?: string;
  chunks: number[][];
}

export class Recorder {
  private recording: { seed: number; level: string; checkpoint?: string } | null = null;
  private playback: InputFrame[] | null = null;
  private chunks: Uint8Array[] = [];
  private cursor = 0;
  private readonly encoder = new InputLogEncoder(bytes => this.chunks.push(bytes));

  start(meta: { seed: number; level: string; checkpoint?: string }): void {
    this.reset();
    this.recording = { ...meta };
    this.encoder.begin(meta);
  }
  capture(frame: InputFrame, scheme: Scheme = 'keyboard'): void {
    if (!this.recording) return;
    const sample = structuredClone(frame);
    Recorder.removeLegacyCommands(sample);
    this.encoder.add(sample, scheme);
  }
  stop(): Recording {
    if (!this.recording) throw new Error('No recording in progress');
    this.encoder.end();
    const recording: Recording = {
      format: 'MIR1',
      ...this.recording,
      chunks: this.chunks.map(bytes => [...bytes]),
    };
    this.recording = null;
    this.chunks = [];
    return recording;
  }
  play(data: Recording): void {
    const decoded = Recorder.decode(Recorder.parse(Recorder.serialize(data)));
    this.reset();
    this.playback = decoded.frames;
  }
  next(): InputFrame | null {
    return this.playback?.[this.cursor++] ?? null;
  }
  get playing(): boolean {
    return this.playback !== null;
  }
  reset(): void {
    this.recording = null;
    this.playback = null;
    this.chunks = [];
    this.cursor = 0;
  }
  static serialize(data: Recording): string {
    return JSON.stringify(data);
  }
  static parse(text: string): Recording {
    const value = JSON.parse(text) as Partial<Recording> & { version?: number; frames?: InputFrame[] };
    if (value?.version !== undefined) return Recorder.migrateLegacy(value);
    if (
      value?.format !== 'MIR1' ||
      !Number.isSafeInteger(value.seed) ||
      typeof value.level !== 'string' ||
      (value.checkpoint !== undefined && typeof value.checkpoint !== 'string') ||
      !Array.isArray(value.chunks) ||
      value.chunks.some(chunk => !Array.isArray(chunk) || chunk.some(byte => !Number.isInteger(byte) || byte < 0 || byte > 255))
    )
      throw new Error('Invalid MIR1 recording');
    const data = value as Recording;
    Recorder.decode(data);
    return data;
  }
  /** Read historic .ssrec files and convert them to the shared MIR1 format. */
  private static migrateLegacy(value: Partial<Recording> & { version?: number; frames?: InputFrame[] }): Recording {
    const version = value.version;
    if (
      ![1, 2, 3].includes(version ?? 0) ||
      !Number.isSafeInteger(value.seed) ||
      typeof value.level !== 'string' ||
      (value.checkpoint !== undefined && typeof value.checkpoint !== 'string') ||
      !Array.isArray(value.frames)
    )
      throw new Error('Invalid .ssrec recording');
    const vector = (v: { x: number; z: number }) => !!v && Number.isFinite(v.x) && Number.isFinite(v.z);
    const button = (b: InputFrame['left']) =>
      !!b && typeof b.down === 'boolean' && typeof b.held === 'boolean' && typeof b.up === 'boolean';
    for (const f of value.frames) {
      if (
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
        typeof f.pause !== 'boolean'
      )
        throw new Error('Invalid .ssrec recording');
    }
    const chunks: number[][] = [];
    const encoder = new InputLogEncoder(bytes => chunks.push([...bytes]));
    const meta = { seed: value.seed!, level: value.level, ...(value.checkpoint === undefined ? {} : { checkpoint: value.checkpoint }) };
    encoder.begin(meta, version);
    for (const frame of value.frames) {
      Recorder.removeLegacyCommands(frame);
      encoder.add(frame, 'keyboard');
    }
    encoder.end();
    return { format: 'MIR1', ...meta, chunks };
  }
  static frames(data: Recording): InputFrame[] {
    return Recorder.decode(data).frames;
  }
  private static decode(data: Recording) {
    const result = decodeLog(data.chunks.map(chunk => Uint8Array.from(chunk)));
    if (result.meta?.level !== data.level || result.meta.seed !== data.seed || result.meta.checkpoint !== data.checkpoint)
      throw new Error('MIR1 recording metadata mismatch');
    return result;
  }
  /** Historical pointer-navigation and foot-lock commands remain inert when captured. */
  private static removeLegacyCommands(frame: InputFrame): void {
    delete frame.moveTarget;
    delete frame.attackTarget;
    delete frame.pointerGround;
    delete frame.pointerTarget;
    delete frame.attackInPlace;
  }
}
