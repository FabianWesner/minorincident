import { Matrix4, type Camera } from 'three';

/** What a face may do this frame. Rest: off screen, turned away or too
 * small, hold a neutral open-eyed version of the last face. Hold: readable
 * but not its turn (reduced rate), keep the last face. Update: animate. */
export const FaceTick = { Rest: 0, Hold: 1, Update: 2 } as const;
export type FaceTick = (typeof FaceTick)[keyof typeof FaceTick];

/** Face height used for the screen-size test (chin to brow), metres. */
const faceM = 0.24;

export interface FaceBudgetOptions {
  /** Most faces animated per frame (the courier and `always` faces do not count). */
  cap: number;
  /** Projected face height below which a face rests, CSS px. */
  minPx: number;
  /** At or above: every frame. Half of it: every 2nd frame. Below: every 4th. */
  fullPx: number;
}

/**
 * Per-frame gate for face animation: frustum, facing (back of the head
 * skips), projected size, a hard cap with priority, and lower update rates
 * for small faces. The cap uses last frame's ranking so one pass decides.
 * Presentation only: nothing here touches the sim.
 */
export class FaceBudget {
  private readonly viewProjection = new Matrix4();
  private readonly camX = { x: 0, y: 0, z: 0 };
  private projY = 1;
  private heightPx = 900;
  private frame = 0;
  private active = false;
  private scores: number[] = [];
  private threshold = 0;
  /** Faces animated in the last finished frame and this one so far. */
  animated = 0;
  lastAnimated = 0;
  considered = 0;
  private capped = 0;
  lastConsidered = 0;
  /** Accumulated face CPU time this frame and the last finished one, ms. */
  ms = 0;
  lastMs = 0;
  /** Running totals over all finished frames (Scene Lab averages them). */
  readonly totals = { animated: 0, considered: 0, ms: 0 };
  constructor(readonly options: FaceBudgetOptions = { cap: 24, minPx: 7, fullPx: 28 }) {}

  /** Start a frame. Without a camera every face updates (tests, offline). */
  begin(camera: Camera | undefined, heightPx: number) {
    this.finish();
    this.frame++;

    this.active = !!camera;
    if (!camera) return;
    camera.updateMatrixWorld();
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = camera.matrixWorld.elements;
    this.camX.x = e[12];
    this.camX.y = e[13];
    this.camX.z = e[14];
    this.projY = camera.projectionMatrix.elements[5];
    this.heightPx = heightPx;
  }

  private finish() {
    const { cap } = this.options;
    if (this.scores.length > cap) {
      this.scores.sort((a, b) => b - a);
      this.threshold = this.scores[cap - 1];
    } else this.threshold = 0;
    this.scores.length = 0;
    this.lastAnimated = this.animated;
    this.lastConsidered = this.considered;
    this.lastMs = this.ms;
    this.totals.animated += this.animated;
    this.totals.considered += this.considered;
    this.totals.ms += this.ms;
    this.animated = this.considered = this.ms = this.capped = 0;
  }

  /** Projected face height in CSS px; 0 when outside the view or behind the camera. */
  pixels(x: number, y: number, z: number, reach = 0): number {
    const m = this.viewProjection.elements;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0.05) return 0;
    const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    const cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    // A close camera can crop out the root-based estimate even as the
    // animated head lunges into frame. Bound that displacement in metres.
    const pad = (reach * this.projY) / w;
    if (cx < -1.08 - pad || cx > 1.08 + pad || cy < -1.08 - pad || cy > 1.12 + pad) return 0;
    // Perspective: size shrinks with w; orthographic cameras keep w = 1.
    return (faceM * this.projY * this.heightPx) / (2 * w);
  }

  /** True when the camera sees the front or the side of a head at (x, y, z) facing `yaw` (+X at 0, game convention). */
  facing(x: number, y: number, z: number, yaw: number): boolean {
    const dx = this.camX.x - x,
      dy = this.camX.y - y,
      dz = this.camX.z - z;
    const length = Math.hypot(dx, dy, dz) || 1;
    return (Math.cos(yaw) * dx - Math.sin(yaw) * dz) / length > -0.12;
  }

  /** Decide one face. `id` staggers reduced-rate faces; `speaking` doubles priority; `always` skips the cap. */
  admit(id: number, x: number, y: number, z: number, yaw: number, speaking = false, always = false, reach = 0): FaceTick {
    if (!this.active) {
      this.considered++;
      this.animated++;
      return FaceTick.Update;
    }
    this.considered++;
    const px = this.pixels(x, y, z, reach);
    if (px < this.options.minPx || !this.facing(x, y, z, yaw)) return FaceTick.Rest;
    const score = px * (speaking ? 2 : 1);
    if (!always) {
      this.scores.push(score);
      // Last frame's ranking picks the cap; a small slack absorbs ranking drift, never more.
      if (score < this.threshold || this.capped >= this.options.cap + 2) return FaceTick.Rest;
      this.capped++;
    }
    const { fullPx } = this.options;
    const every = always || speaking || px >= fullPx ? 1 : px >= fullPx / 2 ? 2 : 4;
    if (every > 1 && (this.frame + id) % every !== 0) return FaceTick.Hold;
    this.animated++;
    return FaceTick.Update;
  }

  /** Camera position (for "look at the camera while speaking"). */
  get camera() {
    return this.camX;
  }
}
