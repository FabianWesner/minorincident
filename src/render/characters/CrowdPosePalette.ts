import { clipTexture, type CrowdClip } from '../assets/crowd';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { softenWrists, unwindElbows } from './motion/softWrists';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';

/** Freeze the last displayed pose when a clip changes, including interrupted fades.
 * Keep the transitions on the CPU and publish the finished rows in a single draw. */
export class CrowdPosePalette {
  readonly texture;
  private readonly rows: Float32Array;
  private readonly upload: Float32Array;
  private readonly rowRevisions: Float64Array;
  private revisionSequence = 0;
  /** atlas row holding every part's inverse bind (read by the vertex shader). */
  readonly bindRow: number;
  private readonly width: number;
  private readonly currentMatrix = new Matrix4();
  private readonly previousMatrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly previousPosition = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly previousRotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly previousScale = new Vector3();
  private readonly states = new EntityCache<{ clip: string; frame: number; row: number; weight: number; started: number; seen: number }>(
    () => this.epochs(),
  );
  constructor(
    readonly clip: CrowdClip,
    private readonly capacity: number,
    readonly seconds = 0.2,
    private readonly epochs: EpochClock = fixedEpoch,
  ) {
    this.width = clip.parts.length * 16;
    // one extra row holds the inverse binds; the shader multiplies joint·bind⁻¹ per influence,
    // so CPU rows and uploads stay exactly the rigid ones (a CPU premultiply cost +2.7 ms p95 on the 4x phone proxy).
    const cpuRows = clip.frames + capacity * 2;
    this.bindRow = capacity;
    const frames = this.bindRow + (clip.binds ? 1 : 0);
    this.rows = new Float32Array(cpuRows * this.width);
    this.rowRevisions = new Float64Array(cpuRows + 1);
    this.rows.set(clip.matrices);
    this.upload = new Float32Array(frames * this.width);
    if (clip.binds) this.upload.set(clip.binds, this.bindRow * this.width);
    this.texture = clipTexture({ ...clip, frames, matrices: this.upload });
  }
  /** Backends that replace an entire texture on write need only the final
   * joint matrices, never the source clip library or outgoing transitions.
   * Keep the authoritative CPU rows for contacts, held props and picking. */
  publish(index: number, frame: number, outgoing: number, weight: number): void {
    const start = index * this.width;
    if (index >= this.capacity) throw new RangeError('Missing crowd instance row');
    if (weight === 1 && Number.isInteger(frame)) {
      const from = frame * this.width;
      this.upload.set(this.rows.subarray(from, from + this.width), start);
    } else this.pose(frame, outgoing, weight, this.upload, start);
  }
  /** One contiguous update through TextureRanges. Its cold upload also
   * supplies the immutable bind row when a device or map is recreated. */
  submit(count: number): void {
    this.texture.clearUpdateRanges();
    if (!count) return;
    this.texture.addUpdateRange(0, count * this.width);
    this.texture.needsUpdate = true;
  }
  sample(id: number, clip: string, frame: number, time: number): [number, number] {
    let state = this.states.get(id);
    if (state && (time < state.seen || time - state.seen > 0.5)) {
      this.states.delete(id);
      state = undefined;
    }
    if (!state) {
      if (this.states.size >= this.capacity) {
        const oldest = [...this.states].sort((a, b) => a[1].seen - b[1].seen)[0];
        this.states.delete(oldest[0]);
      }
      const used = new Set([...this.states.values()].map(s => s.row));
      let row = this.clip.frames;
      while (used.has(row)) row++;
      this.copyFrame(frame, row * this.width);
      this.dirty(row);
      state = { clip, frame, row, weight: 1, started: time - this.seconds, seen: time };
      this.states.set(id, state);
    } else if (state.clip !== clip) {
      const offset = state.row * this.width;
      const low = Math.floor(state.frame),
        alpha = state.frame - low,
        from = low * this.width,
        to = Math.ceil(state.frame) * this.width;
      for (let i = 0; i < this.width; i++)
        this.rows[offset + i] =
          (this.rows[from + i] * (1 - alpha) + this.rows[to + i] * alpha) * state.weight + this.rows[offset + i] * (1 - state.weight);
      this.dirty(state.row);
      state.clip = clip;
      state.started = time;
      state.weight = 0;
    } else state.weight = Math.min(1, Math.max(0, (time - state.started) / this.seconds));
    state.frame = frame;
    state.seen = time;
    return [state.row, state.weight];
  }
  /** Frame bounds are shared by every component in a pose row. */
  private copyFrame(frame: number, offset: number): void {
    const low = Math.floor(frame),
      alpha = frame - low,
      from = low * this.width,
      to = Math.ceil(frame) * this.width;
    // A second layer (weapon/hand pose) often corrects the row just written by
    // locomotion. Integer rows already contain the exact float32 pose.
    if (alpha === 0) {
      if (from !== offset) this.rows.copyWithin(offset, from, from + this.width);
      return;
    }
    for (let i = 0; i < this.width; i++) this.rows[offset + i] = this.rows[from + i] * (1 - alpha) + this.rows[to + i] * alpha;
  }
  private component(frame: number, component: number): number {
    const low = Math.floor(frame),
      alpha = frame - low;
    return this.rows[low * this.width + component] * (1 - alpha) + this.rows[Math.ceil(frame) * this.width + component] * alpha;
  }
  /** Keep the last displayed pose authoritative while a phone figure holds its world transform. */
  reuse(id: number, frame: number): void {
    const state = this.states.get(id)!;
    state.frame = frame;
    state.weight = 1;
  }
  /** Per-instance contact correction in the same GPU draw. Settled poses keep
   * using the immutable atlas; only moving figures upload a corrected row. */
  correct(id: number, frame: number, outgoing: number, weight: number, correct: (pose: Float32Array) => void, blendAfter = false): number {
    const row = this.states.get(id)!.row + this.capacity;
    const pose = this.rows.subarray(row * this.width, (row + 1) * this.width);
    this.copyFrame(frame, row * this.width);
    if (blendAfter) correct(pose);
    if (weight < 1)
      for (let i = 0; i < this.width; i += 16) {
        // Matrix lerp collapses a part at opposing rotations. Blend TRS so an
        // interrupted turn/fall never shrinks a figure to zero between clips.
        this.currentMatrix.fromArray(pose, i).decompose(this.position, this.rotation, this.scale);
        this.previousMatrix
          .fromArray(this.rows, outgoing * this.width + i)
          .decompose(this.previousPosition, this.previousRotation, this.previousScale);
        this.position.lerp(this.previousPosition, 1 - weight);
        this.rotation.slerp(this.previousRotation, 1 - weight);
        this.scale.lerp(this.previousScale, 1 - weight);
        this.currentMatrix.compose(this.position, this.rotation, this.scale).toArray(pose, i);
      }
    if (!blendAfter) correct(pose);
    softenWrists(pose, this.clip);
    unwindElbows(pose, this.clip);
    this.dirty(row);
    this.states.get(id)!.frame = row;
    this.states.get(id)!.weight = 1;
    return row;
  }
  /** A last touch on the row `correct` has just written. */
  amend(row: number, change: (pose: Float32Array) => void): void {
    change(this.rows.subarray(row * this.width, (row + 1) * this.width));
    this.dirty(row);
  }
  /** Latest write to any row sampled by this displayed pose; baked rows are immutable. */
  revision(frame: number, outgoing: number, weight: number): number {
    return Math.max(
      this.rowRevisions[Math.floor(frame)] ?? 0,
      this.rowRevisions[Math.ceil(frame)] ?? 0,
      weight < 1 ? (this.rowRevisions[outgoing] ?? 0) : 0,
    );
  }
  private dirty(row: number): void {
    this.rowRevisions[row] = ++this.revisionSequence;
  }
  /** True when every matrix component of atlas row `row` is finite. */
  finite(row: number): boolean {
    for (let i = row * this.width, end = i + this.width; i < end; i++) if (!Number.isFinite(this.rows[i])) return false;
    return true;
  }
  /** One rig part's matrix of a drawn pose (click picking); same blend as pose(). */
  part(frame: number, outgoing: number, weight: number, part: number, out: Matrix4): Matrix4 {
    const e = out.elements,
      base = part * 16;
    const low = Math.floor(frame),
      alpha = frame - low,
      from = low * this.width + base,
      to = Math.ceil(frame) * this.width + base;
    if (alpha === 0 && weight === 1) return out.fromArray(this.rows, from);
    // An unblended draw may pass its fractional current frame as outgoing.
    // That unused array address is not an atlas row: undefined * 0 is NaN.
    if (weight === 1) {
      for (let i = 0; i < 16; i++) e[i] = this.rows[from + i] * (1 - alpha) + this.rows[to + i] * alpha;
      return out;
    }
    for (let i = 0; i < 16; i++)
      e[i] =
        (this.rows[from + i] * (1 - alpha) + this.rows[to + i] * alpha) * weight +
        this.rows[outgoing * this.width + base + i] * (1 - weight);
    return out;
  }
  /** CPU counterpart of the shader, shared by instance packing and probes. */
  pose(frame: number, outgoing: number, weight: number, result: Float32Array = new Float32Array(this.width), start = 0): Float32Array {
    for (let i = 0; i < this.width; i++)
      result[start + i] =
        weight === 1 ? this.component(frame, i) : this.component(frame, i) * weight + this.rows[outgoing * this.width + i] * (1 - weight);
    return result;
  }
}
